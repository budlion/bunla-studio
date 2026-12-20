import AVFoundation

/// Keep corrections local until the entire reviewed take is accepted.
struct MelodyReview3 {
  typealias Event = AudioTranscription3.Event
  private let detected: [Event]
  private(set) var events: [Event]
  private(set) var index = 0

  init(_ events: [Event] = []) {
    self.detected = events
    self.events = events
  }

  var current: Event? { events.indices.contains(index) ? events[index] : nil }
  var corrected: Bool { current != nil && events[index] != detected[index] }

  mutating func select(_ i: Int) {
    if events.indices.contains(i) { index = i }
  }

  /// Resolve narrow notes and gaps by time since this is a single melodic line.
  mutating func pick(at time: Double) {
    guard time.isFinite, !events.isEmpty else { return }
    func distance(_ e: Event) -> Double { max(0, e.start - time, time - e.end) }
    index = events.indices.min { distance(events[$0]) < distance(events[$1]) } ?? 0
  }

  mutating func adjust(_ delta: Int, instrument: Int) {
    guard let e = current, delta == 1 || delta == -1,
      cn.indices.contains(instrument), instrument != 3, instrument != 4,
      (low[instrument]...high[instrument]).contains(e.pitch + delta) else { return }
    events[index] = Event(start: e.start, duration: e.duration, pitch: e.pitch + delta,
      velocity: e.velocity, confidence: e.confidence)
  }

  mutating func reset() {
    if corrected { events[index] = detected[index] }
  }

  /// Both players use the same short lead-in, even late in a long selection.
  func window(length: Double) -> Range<Double> {
    let start = min(length, max(0, (current?.start ?? 0) - 0.35))
    return start..<min(start + 30, length)
  }
}

/// A non-destructive selection on the source timeline. The clip offset belongs
/// to the file, while the left edge belongs to the current project's clock.
struct AudioSelection3: Identifiable {
  let id = UUID()
  let revision, source: UUID
  let clip: Clip3
  let left, right: Double
  var length: Double { right - left }
  var fileStart: Double { clip.offset + left }

  init(_ desk: Desk3, clip: Clip3, left: Double, right: Double) throws {
    guard desk.part.clips.contains(clip), left >= 0, right <= clip.duration,
      right - left >= 0.08, right - left <= 900 else {
      throw OpusError(tr("请在当前音频轨选择至少 80 毫秒的旋律。", "Select at least 80 ms on the current audio track."))
    }
    guard desk.score.parts.count < Opus.trackLimit else {
      throw OpusError(tr("请先腾出一条音轨。", "Make room for one more track first."))
    }
    revision = desk.revision
    source = desk.focus
    self.clip = clip
    self.left = left
    self.right = right
  }

  /// Decode only the selected interval. Keep the loudest channel of a stereo
  /// pair so an empty first input or phase-inverted return cannot erase a take.
  func read() throws -> [Float] {
    let url = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: url) }
    try clip.audio.write(to: url)
    let file = try AVAudioFile(forReading: url)
    let src = file.processingFormat
    let hz = src.sampleRate
    guard (1...2).contains(src.channelCount), (1000...384000).contains(hz), file.length > 0,
      Double(file.length) / hz <= 900.001, fileStart + length <= Double(file.length) / hz + 0.002,
      let fmt = AVAudioFormat(standardFormatWithSampleRate: 12000, channels: src.channelCount),
      let converter = AVAudioConverter(from: src, to: fmt),
      let input = AVAudioPCMBuffer(pcmFormat: src, frameCapacity: 8192),
      let output = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: 8192)
    else { throw OpusError(tr("请检查选区和音频长度。", "Check the selection and recording length.")) }
    file.framePosition = AVAudioFramePosition((fileStart * hz).rounded())
    let end = min(file.length, AVAudioFramePosition(((fileStart + length) * hz).rounded()))
    let cap = Int((length * 12000).rounded())
    var channels = Array(repeating: [Float](), count: Int(src.channelCount))
    var energy = Array(repeating: 0.0, count: channels.count)
    for i in channels.indices { channels[i].reserveCapacity(cap) }
    while channels[0].count < cap {
      try Task.checkCancellation()
      var failure: Error?
      var error: NSError?
      let status = converter.convert(to: output, error: &error) { count, state in
        let available = end - file.framePosition
        guard available > 0 else { state.pointee = .endOfStream; return nil }
        do { try file.read(into: input, frameCount: min(count, 8192, UInt32(available))) }
        catch { failure = error; state.pointee = .endOfStream; return nil }
        guard input.frameLength > 0 else { state.pointee = .endOfStream; return nil }
        state.pointee = .haveData
        return input
      }
      if let problem = failure ?? error { throw problem }
      let n = min(cap - channels[0].count, Int(output.frameLength))
      guard status != .error, let data = output.floatChannelData else { throw Failure.invalid }
      for ch in channels.indices {
        let slice = UnsafeBufferPointer(start: data[ch], count: n)
        channels[ch].append(contentsOf: slice)
        if channels.count == 2 { energy[ch] += slice.reduce(0.0) { $0 + Double($1 * $1) } }
      }
      if status == .endOfStream || n == 0 { break }
    }
    guard channels[0].count >= cap - 32 else { throw Failure.invalid }
    return channels[channels.count == 2 && energy[1] > energy[0] ? 1 : 0]
  }

  func detect() throws -> [AudioTranscription3.Event] {
    let notes = AudioTranscription3.analyze(try read(), sampleRate: 12000)
    try Task.checkCancellation()
    guard !notes.isEmpty else {
      throw OpusError(tr("未找到稳定单音。请缩短选区，或试试更干净的独奏。", "No stable notes found. Select a shorter phrase or try a cleaner solo."))
    }
    return notes
  }

  /// Reconstruct onsets and releases separately across meter and tempo changes.
  func insert(_ events: [AudioTranscription3.Event], instrument: Int, into desk: Desk3) throws {
    guard desk.focus == source, desk.revision == revision, desk.part.clips.contains(clip),
      !desk.isGrouping, desk.progress == nil else {
      throw OpusError(tr("工程或音轨已变更，请重新选择波形。", "The project or track changed. Select the waveform again."))
    }
    guard !events.isEmpty, cn.indices.contains(instrument), instrument != 4, instrument != 3,
      events.allSatisfy({ (low[instrument]...high[instrument]).contains($0.pitch) }) else {
      throw OpusError(tr("请改用音域更宽的音色。", "Choose an instrument that covers the whole melody."))
    }
    var score = desk.score
    let clock = score.clock
    let base = clock.seconds(clip.start) + left
    var part = Part3(name: tr("旋律 · ", "Melody · ") + tr(cn[instrument], en[instrument]), instrument: instrument)
    part.solo = desk.part.solo
    for e in events {
      guard e.start >= 0, e.duration > 0, e.end <= length + 0.002, base + e.end <= clock.duration + 0.002
      else { throw OpusError(tr("请先增加小节或缩短选区。", "Add bars or select a shorter phrase.")) }
      let start = clock.beat(base + e.start)
      let end = clock.beat(base + e.end)
      part.notes.append(Tone3(pitch: e.pitch, start: start, duration: end - start, velocity: e.velocity))
    }
    score.parts.insert(part, at: desk.index + 1)
    try desk.commit(.score(score, .recording))
    desk.focus = part.id
    desk.seek(part.notes[0].start)
    desk.tab = 0
    desk.hint = tr("已插入旋律。原录音仍在，可独奏新轨或一步撤销。", "Melody added. Solo it to compare, or undo to keep only the recording.")
  }

  /// Bound the preview independently of the project length or plug-in graph.
  func preview(_ review: MelodyReview3, instrument: Int) throws -> Data {
    let window = review.window(length: length)
    let seconds = window.upperBound - window.lowerBound
    guard seconds > 0, cn.indices.contains(instrument), instrument != 3, instrument != 4
    else { throw Failure.invalid }
    var preview = Opus()
    preview.bars = Array(repeating: Bar3(bpm: 60, endBPM: 60), count: Int(ceil(seconds / 4)))
    var part = Part3(name: "Melody", instrument: instrument)
    for e in review.events {
      let start = max(window.lowerBound, e.start)
      let end = min(window.upperBound, e.end)
      guard end - start >= 0.001 else { continue }
      part.notes.append(Tone3(pitch: e.pitch, start: start - window.lowerBound,
        duration: end - start, velocity: e.velocity))
    }
    guard !part.notes.isEmpty else {
      throw OpusError(tr("请从第一声附近开始选区。", "Start the selection closer to the first note."))
    }
    preview.parts = [part]
    return try Render3.render(preview.checked()).wav(rate: 44100, bits: 16)
  }
}
