import AVFoundation

/// The newer throwing APIs require both a current SDK and a 27+ runtime.
/// Keep the minimum OS path here so playback, recording and monitoring agree.
enum AudioEngineAPI3 {
  static func connect(
    _ engine: AVAudioEngine, _ source: AVAudioNode, to destination: AVAudioNode, format: AVAudioFormat
  ) throws {
    #if compiler(>=6.4)
      if #available(macOS 27, iOS 27, *) {
        try engine.connectNode(source, to: destination, format: format)
      } else {
        Earlier.connect(engine, source, destination, format)
      }
    #else
      Earlier.connect(engine, source, destination, format)
    #endif
  }

  static func play(_ node: AVAudioPlayerNode, at time: AVAudioTime) throws {
    #if compiler(>=6.4)
      if #available(macOS 27, iOS 27, *) {
        try node.playAudio(at: time)
      } else {
        Earlier.play(node, time)
      }
    #else
      Earlier.play(node, time)
    #endif
  }

  #if os(macOS)
    static func withUnit<T>(_ node: AVAudioIONode, _ body: (AUAudioUnit) throws -> T) rethrows -> T {
      #if compiler(>=6.4)
        if #available(macOS 27, *) {
          return try node.withAUAudioUnit { try body($0) }
        } else {
          return try Earlier.withUnit(node, body)
        }
      #else
        return try Earlier.withUnit(node, body)
      #endif
    }
  #endif

  // An SDK predating connectNode still requires these methods on every OS.
  // Mirror the framework's availability only where its replacement exists.
  #if compiler(>=6.4)
    @available(macOS, deprecated: 27.0)
    @available(iOS, deprecated: 27.0)
  #endif
  private enum Earlier {
    static func connect(
      _ engine: AVAudioEngine, _ source: AVAudioNode, _ destination: AVAudioNode, _ format: AVAudioFormat
    ) {
      engine.connect(source, to: destination, format: format)
    }

    static func play(_ node: AVAudioPlayerNode, _ time: AVAudioTime) {
      node.play(at: time)
    }

    #if os(macOS)
      static func withUnit<T>(_ node: AVAudioIONode, _ body: (AUAudioUnit) throws -> T) rethrows -> T {
        try body(node.auAudioUnit)
      }
    #endif
  }
}

let rate = 44100
func sampleFrame(_ seconds: Double) -> Int { Int((seconds * 44100).rounded()) }
func decode(_ data: Data, hz: Double = 44100) throws -> [Float] {
  let url = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
  try data.write(to: url)
  defer { try? FileManager.default.removeItem(at: url) }
  let file = try AVAudioFile(forReading: url)
  let src = file.processingFormat
  guard file.length > 0, Double(file.length) / src.sampleRate <= 616.1 else {
    throw Failure.invalid
  }
  let fmt = AVAudioFormat(standardFormatWithSampleRate: hz, channels: 1)!
  guard let converter = AVAudioConverter(from: src, to: fmt),
    let input = AVAudioPCMBuffer(pcmFormat: src, frameCapacity: 8192),
    let output = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: 8192)
  else { throw Failure.invalid }
  var samples = [Float]()
  var err: NSError?
  while true {
    let status = converter.convert(to: output, error: &err) { count, state in
      do { try file.read(into: input, frameCount: min(count, 8192)) } catch {
        state.pointee = .endOfStream
        return nil
      }
      if input.frameLength == 0 {
        state.pointee = .endOfStream
        return nil
      }
      state.pointee = .haveData
      return input
    }
    if let err { throw err }
    samples.append(
      contentsOf: UnsafeBufferPointer(
        start: output.floatChannelData![0], count: Int(output.frameLength)))
    if status == .endOfStream || output.frameLength == 0 { break }
  }
  guard !samples.isEmpty, samples.allSatisfy({ $0.isFinite && abs($0) <= 64 }) else {
    throw Failure.invalid
  }
  return samples
}
/// Studio owns the transport. Only Tempo's pulse pattern and short, dry click
/// are shared by the stage and the recording lead-in (Tempo/Web/model.js, clock.js).
/// One position is a written beat, including each eighth of a compound bar.
struct StudioClick3: Equatable, Codable, Sendable {
  enum Mark: Int, Codable { case accent, normal, mute }
  enum Voice: Int, Codable, CaseIterable { case wood, electronic, bell, rim }
  enum Division: Int, Codable, CaseIterable { case beat, halves, thirds, quarters, dotted }
  enum Hit { case accent, normal, sub }
  struct Pulse {
    let start: Int, end: Int, hit: Hit
  }

  var marks: [Mark]
  var voice = Voice.wood
  var division = Division.beat
  var volume = 0.7
  let denominator: Int
  var compound: Bool { denominator == 8 && [6, 9, 12].contains(marks.count) }
  var divisions: [Division] { compound ? [.beat, .halves, .thirds] : Division.allCases }

  init(_ n: Int = 4, _ d: Int = 4) {
    denominator = d
    marks = Array(repeating: .normal, count: n)
    let accents: [Int]
    switch (n, d) {
    case (5, 4): accents = [0, 3]
    case (5, 8): accents = [0, 2]
    case (7, 4): accents = [0, 4]
    case (7, 8): accents = [0, 2, 4]
    default: accents = compound ? Array(stride(from: 0, to: n, by: 3)) : [0]
    }
    for i in accents { marks[i] = .accent }
    if compound { division = .halves }
  }

  // Never write click settings into a Song, an Opus or the standalone trainer.
  private var key: String { "bunla.studio.click.v1.\(marks.count).\(denominator)" }
  func restored(from store: UserDefaults = .standard) -> Self {
    guard let data = store.data(forKey: key),
      let value = try? JSONDecoder().decode(Self.self, from: data),
      value.marks.count == marks.count, value.denominator == denominator,
      divisions.contains(value.division), (0...1).contains(value.volume)
    else { return self }
    return value
  }
  func save(to store: UserDefaults = .standard) {
    if let data = try? JSONEncoder().encode(self) { store.set(data, forKey: key) }
  }

  func enabled(_ index: Int) -> Bool { !compound || division != .beat || index % 3 == 0 }

  /// The host computes both edges from absolute beat positions. Never add
  /// rounded sample intervals or adjust the host's tempo for compound meters.
  func pulses(_ index: Int, frame: (Double) -> Int) -> [Pulse] {
    guard marks.indices.contains(index), enabled(index), marks[index] != .mute, volume > 0 else { return [] }
    let count = compound ? (division == .thirds ? 2 : 1) : (division == .dotted ? 2 : division.rawValue + 1)
    func phase(_ j: Int) -> Double {
      if compound && division == .beat { return Double(j * 3) }
      if division == .dotted && j == 1 { return 0.75 }
      return Double(j) / Double(count)
    }
    return (0..<count).map { j in
      Pulse(start: frame(phase(j)), end: frame(phase(j + 1)),
        hit: j > 0 ? .sub : (marks[index] == .accent ? .accent : .normal))
    }
  }

  /// Prepare on the control/render worker, never inside Mixer.fill's audio lock.
  func samples(_ pulse: Pulse) -> [Float] {
    let base: Double, ratio: Double, duration: Double
    switch voice {
    case .wood: (base, ratio, duration) = (860, 1.52, 0.062)
    case .electronic: (base, ratio, duration) = (1240, 2, 0.062)
    case .bell: (base, ratio, duration) = (1380, 2.71, 0.17)
    case .rim: (base, ratio, duration) = (610, 2.16, 0.032)
    }
    let pitch = pulse.hit == .accent ? 1.28 : (pulse.hit == .sub ? 0.81 : 1)
    let level = pulse.hit == .accent ? 1 : (pulse.hit == .sub ? 0.42 : 0.68)
    let length = min(sampleFrame(duration), pulse.end - pulse.start)
    guard length > 0 else { return [] }
    return (0..<length).map { i in
      let t = Double(i) / 44100
      let angle = 2 * Double.pi * t * base * pitch
      let a = voice == .wood ? angle * (1 - 1.9 * t) : angle
      let envelope = min(1, t * 1800) * exp(-7 * Double(i) / Double(length))
      return Float(0.42 * volume * level * envelope * (sin(a) + 0.32 * sin(ratio * angle)))
    }
  }
}

private let sine = (0..<2048).map { Float(sin(Double($0) * Double.pi / 1024)) }
private func wave(_ phase: Double) -> Float { sine[Int(phase) & 2047] }
// A voice normally streams a multisample. Voice takes and the metronome use a direct path.
final class Sound {
  let sampleVoice: SampleVoice?
  // Non-guitar voices predate the board and have their fader baked into
  // the sample amplitude. The board normalizes it before nonlinear stages.
  let fader: Float
  let t: Int, n: Int, id: UUID, start: Int, space: Float, offset: Int, table: [Float], gain: Float
  var stop: Int, finished = false
  init(
    _ e: Note, _ sample: Int, _ length: Int, _ tone: [Double], _ mic: [Float], _ variation: Int,
    _ song: Song, fader: Float = 1
  ) {
    self.fader = fader
    t = e.t
    n = e.n
    id = e.id
    start = sample
    stop = sample + length
    if e.t == 3 || e.t == 21 { stop = sample + sampleFrame(4) }
    offset = sampleFrame(e.sourceOffset ?? 0)
    space = Float(tone[3]) / 3
    gain = Float(Double(e.v) / 96 * tone[0] / 0.75) * (e.t == 4 ? 0.85 : 0.105)
    table = e.t == 4 || e.t < 0 ? mic : []
    sampleVoice =
      e.t < 0 || e.t == 4 ? nil : SampleVoice(e, tone, variation, song.rig.source, song.piano)
  }
  func mix(
    _ buffer: UnsafeMutableBufferPointer<Float>, _ first: Int, _ volume: Float,
    _ send: UnsafeMutableBufferPointer<Float>, _ wet: Float,
    right: UnsafeMutableBufferPointer<Float>?, pan: Float
  ) {
    let a = max(0, start - first)
    let z = min(buffer.count, stop + 4000 - first)
    let leftGain = right == nil ? 1 : sqrtf(1 - pan)
    let rightGain = sqrtf(1 + pan)
    if a >= z { return }
    for i in a..<z {
      let age = first + i - start
      if t < 0 {
        guard age < table.count else { finished = true; return }
        buffer[i] += table[age]
        right?[i] += table[age]
      } else if t == 4 {
        guard offset + age < table.count else {
          finished = true
          return
        }
        let r = min(1, Float(stop - first - i + 4000) / 4000)
        let voice = table[offset + age] * gain * r
        buffer[i] += voice * leftGain
        right?[i] += voice * rightGain
        send[i] += voice * wet
      } else {
        let hz: Double = 440 * pow(2, Double(n - 69) / 12)
        let click =
          wave(Double(age) * hz * 2048 / 44100) * expf(-Float(age) / 15360) * gain
        buffer[i] += click
        right?[i] += click
      }
    }
  }
}
/// One private stereo processor for all active voices on a performance
/// instrument. The owner serializes this state with Mixer.fill.
private final class PerformanceBoard3 {
  let track: Int
  var preset: FXPreset3
  let engine: FXGraphDSP3
  var fader: Float = 1, space: Float = 0
  var started = false
  private var wet: Double
  private let quietLimit: Int
  private var quietFrames = 0

  init(track: Int, preset: FXPreset3) {
    self.track = track
    self.preset = preset
    engine = FXGraphDSP3(preset.graph, rate: 44_100)
    // Allow a whole chain of fully wet delays (up to 900 ms each)
    // to deliver its first echo before deciding the input has gone quiet.
    quietLimit = preset.graph.nodes.reduce(11_025) { total, node in
      switch node.kind {
      case .delay: return total + 44_100
      case .chorus, .flanger, .reverb: return total + 2_205
      default: return total
      }
    }
    wet = preset.bypass ? 0 : 1
  }

  func reset() {
    started = false
    quietFrames = 0
    engine.reset()
    wet = preset.bypass ? 0 : 1
  }

  func process(
    _ mono: UnsafeMutableBufferPointer<Float>, output: UnsafeMutableBufferPointer<Float>,
    side: UnsafeMutableBufferPointer<Float>?, send: UnsafeMutableBufferPointer<Float>,
    volume: Float, pan: Float, room: Float, hasVoice: Bool
  ) {
    guard started else { return }
    var quiet = !hasVoice
    let left = sqrtf(1 - pan), right = sqrtf(1 + pan)
    let inputScale: Double = fader > 0 ? 1 / Double(fader) : 0
    let amount = preset.bypass ? -1.0 / 220 : 1.0 / 220
    for i in mono.indices {
      let dry = SIMD2(repeating: Double(mono[i]) * inputScale)
      let previous = wet
      wet = min(1, max(0, wet + amount))
      if previous > 0 && wet == 0 { engine.reset() }
      let value = wet == 0 ? dry : dry + (engine.process(dry) - dry) * wet
      if quiet && (abs(value.x) > 1e-7 || abs(value.y) > 1e-7) { quiet = false }
      let l = Float(value.x) * volume, r = Float(value.y) * volume
      let mid = (l + r) * 0.5
      output[i] += side == nil ? mid : l * left
      side?[i] += r * right
      send[i] += mid * room
    }
    quietFrames = quiet ? quietFrames + mono.count : 0
    if quietFrames >= quietLimit { reset() }
  }
}

final class Mixer {
  private var boards = [PerformanceBoard3]()
  private var routed = Set<Int>()

  /// Compile changed topologies on the control thread, before taking the
  /// render lock. Keep other instruments' delay lines and ongoing voices.
  func setBoards(_ presets: [Int: FXPreset3]) {
    let old = lock.withLock { boards }
    var replacement = [PerformanceBoard3]()
    for t in presets.keys.sorted() where cn.indices.contains(t) && t != 4 {
      guard let preset = presets[t], preset.valid else { continue }
      if let lane = old.first(where: { $0.track == t }),
        lane.preset.graph.sameTopology(as: preset.graph)
      {
        replacement.append(lane)
      } else {
        replacement.append(PerformanceBoard3(track: t, preset: preset))
      }
    }
    let targets = Set(replacement.map(\.track))
    lock.withLock {
      for lane in replacement {
        guard let next = presets[lane.track], lane.preset != next else { continue }
        lane.engine.update(next.graph)
        lane.preset = next
      }
      if targets.contains(1) != routed.contains(1) { bus.reset() }
      boards = replacement
      routed = targets
    }
    withExtendedLifetime(old) {}
  }
  private let lock = NSLock()
  private var bus = GuitarBus()
  private var pending = [(frame: Int, rig: GuitarRig)]()
  private var changes = [(frame: Int, bus: GuitarBus, space: Float)]()
  private var baseSpace: Float = 0
  private var pans = Array(repeating: Float(0), count: cn.count)
  private var hall = Hall.original
  private var hallDSP = HallDSP()
  private var volumes = Array(repeating: Float(0.15), count: cn.count)
  private var cues = [HallCue]()
  private var nextCue = 0
  private func applyRoom(_ cue: HallCue) {
    hall = cue.hall
    volumes = cue.sends
    if !hall.legacy { hallDSP.configure(hall) }
  }
  func setRoom(_ song: Song, origin: Int = 0, first: Int = 0, sequence: Bool = false) {
    let list = sequence && song.reverbAutomation ? song.halls : []
    let current = song.hallCue(list.last { $0.bar * 16 <= first }, frame: 0)
    let changes = list.filter { $0.bar * 16 > first }.map {
      song.hallCue($0, frame: origin + sampleFrame(Double($0.bar * 16) * song.step))
    }
    let balance = cn.indices.map { Float(song.pan[$0] ?? 0) }
    lock.lock()
    pans = balance
    applyRoom(current)
    cues = changes
    nextCue = 0
    lock.unlock()
  }
  // Prepare processors off the audio callback, only for the short look-ahead window.
  func sequence(_ song: Song, origin: Int, first: Int, stem: Bool = false) {
    var patch = song
    patch.rig = song.rigAt(first)
    setBoards(song.boards)
    setGuitar(patch, stem: stem)
    setRoom(song, origin: origin, first: first, sequence: true)
    pending =
      song.automation
      ? song.scenes.filter { $0.step > first }.map {
        (origin + sampleFrame(Double($0.step) * song.step), $0.rig)
      } : []
    prime()
  }
  func prime() {
    guard !pending.isEmpty else { return }
    let until = now + 11200
    while let change = pending.first, change.frame <= until {
      let next = GuitarBus()
      next.configure(change.rig)
      lock.lock()
      changes.append((change.frame, next, change.rig.bypass ? 0 : baseSpace))
      lock.unlock()
      pending.removeFirst()
    }
  }
  private var room = Room()
  private var guitarVolume: Float = 1
  private var guitarSpace: Float = 0
  private var guitar = [Float](repeating: 0, count: 8192)
  private var sends = [Float](repeating: 0, count: 8192)
  private var roomTail = 0
  // Guitar effects are downstream of summed strings and upstream of the channel fader.
  func setGuitar(_ song: Song, stem: Bool = false) {
    lock.lock()
    defer { lock.unlock() }
    bus.configure(song.rig)
    guitarVolume = stem ? 1 : song.audible(1) ? Float(song.volume[1]) : 0
    baseSpace = Float((song.tones[1] ?? standard)[3])
    guitarSpace = song.rig.bypass ? 0 : baseSpace
  }
  private var sounds = [Sound](), counter = 0, index = 0
  var now: Int {
    lock.lock()
    defer { lock.unlock() }
    return counter
  }
  func add(_ e: Note, _ start: Int, _ len: Int, _ song: Song, _ voice: [Float], _ volume: Float = 1)
  {
    var tone = song.tones[e.t] ?? standard
    if e.t != 1 { tone[0] *= Double(volume) }
    var patch = song
    if e.t == 1 && e.s >= 0 && !song.scenes.isEmpty { patch.rig = song.rigAt(e.s) }
    let s = Sound(e, start, len, tone, voice, index, patch, fader: e.t == 1 ? 1 : volume)
    if e.t >= 0 { index += 1 }
    lock.lock()
    defer { lock.unlock() }
    if e.t == 3 && [2, 10].contains(e.n) {
      for x in sounds where x.t == 3 && x.n == 5 {
        x.stop = min(x.stop, start - (x.sampleVoice?.release ?? 4000) + 500)
      }
    }
    if sounds.count >= 64 { sounds.removeFirst() }
    sounds.append(s)
  }
  func off(_ id: UUID, delay: Int = 0) {
    lock.lock()
    defer { lock.unlock() }
    for s in sounds where s.id == id && s.t != 3 && s.t != 21 {
      s.stop = min(s.stop, counter + delay)
    }
  }
  func advance(to sample: Int) {
    lock.lock()
    counter = max(counter, sample)
    sounds.removeAll { $0.stop + 4000 <= counter }
    lock.unlock()
  }
  func clear() {
    lock.lock()
    changes = []
    pending = []
    sounds.removeAll()
    bus.reset()
    for board in boards { board.reset() }
    room = Room()
    hallDSP = HallDSP()
    cues = []
    nextCue = 0
    roomTail = 0
    index = 0
    lock.unlock()
  }
  func fill(
    _ buf: UnsafeMutableBufferPointer<Float>, right: UnsafeMutableBufferPointer<Float>? = nil
  ) {
    lock.lock()
    defer { lock.unlock() }
    buf.initialize(repeating: 0)
    right?.initialize(repeating: 0)
    var offset = 0
    while offset < buf.count {
      while let first = changes.first, first.frame <= counter {
        bus = first.bus
        guitarSpace = first.space
        changes.removeFirst()
      }
      while nextCue < cues.count, cues[nextCue].frame <= counter {
        applyRoom(cues[nextCue])
        nextCue += 1
      }
      let boundary = nextCue < cues.count ? cues[nextCue].frame : counter + 8192
      let end = min(
        buf.count, offset + 8192,
        offset + min(boundary, changes.first?.frame ?? counter + 8192) - counter)
      let output = UnsafeMutableBufferPointer(rebasing: buf[offset..<end])
      let side = right.map { UnsafeMutableBufferPointer(rebasing: $0[offset..<end]) }
      guitar.withUnsafeMutableBufferPointer { str in
        sends.withUnsafeMutableBufferPointer { snd in
          let g = UnsafeMutableBufferPointer(rebasing: str[..<output.count])
          let wet = UnsafeMutableBufferPointer(rebasing: snd[..<output.count])
          wet.initialize(repeating: 0)
          // Reuse the guitar scratch lane as mono board input. Every voice
          // is rendered once. Silence continues through active delay lines.
          for lane in boards {
            let t = lane.track
            var hasVoice = false
            for s in sounds where s.t == t {
              if !hasVoice {
                g.initialize(repeating: 0)
                hasVoice = true
                lane.started = true
              }
              lane.fader = s.fader
              lane.space = s.space * 3
              if let layer = s.sampleVoice {
                s.finished = !layer.render(
                  g, send: wet, from: counter, start: s.start, stop: s.stop, space: 0)
              } else {
                s.mix(g, counter, 1, wet, 0, right: nil, pan: 0)
              }
            }
            guard lane.started else { continue }
            if !hasVoice { g.initialize(repeating: 0) }
            lane.process(g, output: output, side: side, send: wet,
              volume: t == 1 ? guitarVolume : lane.fader, pan: pans[t],
              room: hall.legacy ? lane.space : volumes[t], hasVoice: hasVoice)
          }
          g.initialize(repeating: 0)
          var active = false
          for s in sounds where !routed.contains(s.t) {
            let isGuitar = s.t == 1
            if isGuitar { active = true }
            if let layer = s.sampleVoice {
              s.finished = !layer.render(
                isGuitar ? g : output, send: wet, from: counter, start: s.start, stop: s.stop,
                space: isGuitar ? 0 : hall.legacy ? s.space * 3 : volumes[s.t],
                right: isGuitar ? nil : side, pan: pans[s.t])
            } else {
              s.mix(
                isGuitar ? g : output, counter, 1, wet, (s.t < 0 || hall.legacy) ? 0 : volumes[s.t],
                right: isGuitar ? nil : side, pan: s.t < 0 ? 0 : pans[s.t])
            }
          }
          if !routed.contains(1) { bus.run(g, active: active) }
          let guitarL = sqrtf(1 - pans[1])
          let guitarR = sqrtf(1 + pans[1])
          for i in output.indices {
            let dry = g[i] * guitarVolume
            let send = wet[i] + dry * (hall.legacy ? guitarSpace : volumes[1])
            if abs(send) > 0.00001 { roomTail = rate * (hall.legacy ? 3 : 8) }
            var l: Float = 0
            var r: Float = 0
            if roomTail > 0 {
              if hall.legacy {
                l = hall.enabled ? room.run(send, 0.819, 0.49) * 0.58 : 0
                r = l
              } else {
                (l, r) = hallDSP.run(send)
              }
              roomTail -= 1
            }
            if let side {
              output[i] = tanhf(output[i] + dry * guitarL + l)
              side[i] = tanhf(side[i] + dry * guitarR + r)
            } else {
              output[i] = tanhf(output[i] + dry + (l + r) * 0.5)
            }
          }
        }
      }
      counter += output.count
      offset = end
      sounds.removeAll { $0.finished || $0.stop + ($0.sampleVoice?.release ?? 4000) <= counter }
    }
  }
}
final class Audio {
  // Only the device queue creates the engine. In particular, opening an
  // arrangement on iOS must not initialize RemoteIO for the unused Stage.
  private lazy var engine = AVAudioEngine()
  let mix = Mixer()
  private var route: (AVAudioEngine) throws -> Void
  private var outputUID = ""
  private var routeGeneration = 0

  // The audio server may stall during device discovery or start. Only the worker
  // touches AVAudioEngine. A bounded wait on the first press preserves fast starts.
  private let worker = DispatchQueue(label: "bandroom.device", qos: .userInitiated)
  private var attached = false
  private var starting = false
  private var online = false
  private var heartbeat: DispatchSourceTimer?
  var onOutputChanged: ((Bool) -> Void)?
  private var fallback: DispatchSourceTimer?
  private var silentTime = 0.0
  var silent: Bool { fallback != nil }
  private func useSilentClock() {
    guard fallback == nil else { return }
    let timer = DispatchSource.makeTimerSource(queue: .main)
    silentTime = ProcessInfo.processInfo.systemUptime - Double(mix.now) / 44100
    timer.schedule(deadline: .now(), repeating: 0.01)
    timer.setEventHandler { [weak self] in
      guard let self else { return }
      self.mix.advance(to: sampleFrame(ProcessInfo.processInfo.systemUptime - self.silentTime))
    }
    fallback = timer
    timer.resume()
  }
  init(output: @escaping (AVAudioEngine) throws -> Void = { _ in }) {
    route = output
    #if os(macOS)
      worker.async { [self] in prepare() }
    #endif
  }
  // Called between performance sessions. Discard callbacks for a previous output.
  func chooseOutput(_ uid: String, configure: @escaping (AVAudioEngine) throws -> Void) {
    guard uid != outputUID else { return }
    outputUID = uid
    shutdown()
    worker.async { [self] in
      engine = AVAudioEngine()
      attached = false
      route = configure
      prepare()
    }
  }
  func shutdown() {
    routeGeneration &+= 1
    heartbeat?.cancel()
    heartbeat = nil
    fallback?.cancel()
    fallback = nil
    starting = false
    online = false
    worker.async { [self] in if attached { engine.stop() } }
  }
  private func prepare() {
    guard !attached else { return }
    do {
      try route(engine)
      try Self.attachSource(engine, mix)
      attached = true
    } catch { attached = false }
  }
  static func attachSource(_ engine: AVAudioEngine, _ mix: Mixer) throws {
    #if os(macOS)
      var description = AudioComponentDescription(
        componentType: kAudioUnitType_Output,
        componentSubType: kAudioUnitSubType_DefaultOutput,
        componentManufacturer: kAudioUnitManufacturer_Apple,
        componentFlags: 0, componentFlagsMask: 0)
      guard AudioComponentFindNext(nil, &description) != nil else { throw Failure.invalid }
    #endif
    let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!
    let node = AVAudioSourceNode(format: format) { [mix] _, _, count, list in
      let buffers = UnsafeMutableAudioBufferListPointer(list)
      let bytes = Int(count) * MemoryLayout<Float>.stride
      guard count > 0, buffers.count >= 2, let data = buffers[0].mData,
        let right = buffers[1].mData,
        Int(buffers[0].mDataByteSize) >= bytes, Int(buffers[1].mDataByteSize) >= bytes
      else { return kAudio_ParamError }
      mix.fill(
        UnsafeMutableBufferPointer(
          start: data.assumingMemoryBound(to: Float.self), count: Int(count)),
        right: UnsafeMutableBufferPointer(
          start: right.assumingMemoryBound(to: Float.self), count: Int(count)))
      return noErr
    }
    engine.attach(node)
    do {
      try AudioEngineAPI3.connect(engine, node, to: engine.mainMixerNode, format: format)
    } catch {
      engine.detach(node)
      throw error
    }
  }
  private func didStart(_ ok: Bool) {
    starting = false
    online = ok
    heartbeat?.cancel()
    heartbeat = nil
    if ok {
      fallback?.cancel()
      fallback = nil
      var last = mix.now
      let timer = DispatchSource.makeTimerSource(queue: .main)
      timer.schedule(deadline: .now() + 0.65, repeating: 0.5)
      timer.setEventHandler { [weak self] in
        guard let self else { return }
        let sample = self.mix.now
        if sample == last { self.didStart(false) }
        last = sample
      }
      heartbeat = timer
      timer.resume()
    } else {
      useSilentClock()
    }
    onOutputChanged?(!ok)
  }
  func start() throws {
    guard !online, !starting else { return }
    starting = true
    let generation = routeGeneration
    let ready = DispatchSemaphore(value: 0)
    worker.async { [self] in
      var ok = false
      do {
        #if os(iOS)
          let session = AVAudioSession.sharedInstance()
          if session.category != .playAndRecord {
            try session.setCategory(
              .playAndRecord, options: [.defaultToSpeaker, .allowBluetoothA2DP])
          }
          try session.setActive(true)
        #endif
        prepare()
        if attached {
          if !engine.isRunning { try engine.start() }
          ok = engine.isRunning
        }
      } catch { ok = false }
      let result = ok
      DispatchQueue.main.async { [weak self] in
        guard let self, self.routeGeneration == generation else { return }
        self.didStart(result)
      }
      if result { ready.signal() }
    }
    if ready.wait(timeout: .now() + .milliseconds(30)) != .success { useSilentClock() }
  }
}
extension Song {
  func wav(_ track: Int? = nil) throws -> Data {
    let count = sampleFrame(Double(bars * 16) * step)
    let mic = try voice.map { try decode($0) } ?? []
    let mix = Mixer()
    mix.sequence(self, origin: 0, first: 0, stem: track == 1)
    let channels = stereo ? 2 : 1
    guard count >= 0, count <= (Int(UInt32.max) - 36) / (2 * channels) else { throw Failure.invalid }
    let pcmBytes = count * 2 * channels
    // Reserve the complete PCM payload once for repeated Stage exports.
    var data = Data(capacity: 44 + pcmBytes)
    func write(_ number: Int, _ len: Int = 4) {
      for j in 0..<len { data.append(UInt8(truncatingIfNeeded: number >> (8 * j))) }
    }
    data.append(contentsOf: "RIFF".utf8)
    write(36 + pcmBytes)
    data.append(contentsOf: "WAVEfmt ".utf8)
    write(16)
    write(1, 2)
    write(channels, 2)
    write(rate)
    write(rate * 2 * channels)
    write(2 * channels, 2)
    write(16, 2)
    data.append(contentsOf: "data".utf8)
    write(pcmBytes)
    func onset(_ e: Note) -> Int { sampleFrame(Double(e.s) * step + e.lag) }
    let list = events.filter { track == nil ? audible($0.t) : track == $0.t }.sorted {
      onset($0) < onset($1)
    }
    var p = 0
    while mix.now < count {
      mix.prime()
      let start = mix.now
      let size = min(2048, count - start)
      while p < list.count && onset(list[p]) < start + size {
        let e = list[p]
        mix.add(
          e, onset(e), sampleFrame(Double(e.d) * step), self, mic,
          track == nil ? Float(volume[e.t]) : 1)
        p += 1
      }
      var block = Array(repeating: Float(0), count: size)
      var right = Array(repeating: Float(0), count: channels == 2 ? size : 0)
      right.withUnsafeMutableBufferPointer { r in
        block.withUnsafeMutableBufferPointer { mix.fill($0, right: channels == 2 ? r : nil) }
      }
      for i in block.indices {
        let fade = min(1, Float(count - start - i) / 441)
        write(Int(block[i] * 32767 * fade), 2)
        if channels == 2 { write(Int(right[i] * 32767 * fade), 2) }
      }
    }
    return data
  }
  func midi() -> Data {
    var data = Data("MThd".utf8)
    let parts = tracks.filter { $0 != 4 }
    data.append(contentsOf: [0, 0, 0, 6, 0, 1, 0, UInt8(parts.count + 1), 3, 192])
    func vl(_ n: Int) -> [UInt8] {
      var a = [UInt8(n & 127)]
      var k = n >> 7
      while k > 0 {
        a.insert(UInt8(128 + k % 128), at: 0)
        k >>= 7
      }
      return a
    }
    typealias Event = (Int, [UInt8])
    func track(_ events: [Event]) {
      var bytes = [UInt8]()
      var prev = 0
      for (time, msg) in events.sorted(by: { $0.0 < $1.0 }) {
        bytes += vl(time - prev) + msg
        prev = time
      }
      bytes += vl(max(0, bars * 3840 - prev)) + [255, 47, 0]
      data.append(contentsOf: "MTrk".utf8)
      for i in (0...3).reversed() { data.append(UInt8(truncatingIfNeeded: bytes.count >> (8 * i))) }
      data.append(contentsOf: bytes)
    }
    func label(_ s: String, _ type: UInt8 = 6) -> [UInt8] {
      [255, type] + vl(s.utf8.count) + Array(s.utf8)
    }
    let m = 60_000_000 / bpm
    var conductor: [Event] = [
      (0, [255, 81, 3, UInt8(m >> 16), UInt8((m >> 8) & 255), UInt8(m & 255)]),
      (0, [255, 88, 4, 4, 2, 24, 8]),
    ]
    for i in markers.indices { conductor.append((markers[i] * 3840, label(sections[i]))) }
    for i in chords.indices where !chords[i].isEmpty {
      conductor.append((i * 3840, label(chords[i])))
    }
    track(conductor)
    var channel = 0
    for t in parts {
      if channel % 16 == 9 { channel += 1 }
      let c = UInt8(t == 3 ? 9 : channel % 16)
      var seq: [Event] = [(0, [255, 33, 1, UInt8(channel / 16)]), (0, label(en[t], 3))]
      if t != 3 {
        let programs: [UInt8] = [
          0, 24, 33, 0, 0, 19, 46, 107, 110, 40, 41, 42, 43, 73, 68, 71, 70, 60, 56, 57, 58, 47,
        ]
        seq.append(
          (
            0,
            [
              192 + c,
              t == 1
                ? rig.program
                : t == 0 ? piano.program : t >= 22 ? UInt8(extras[t - 22].program) : programs[t],
            ]
          ))
        channel += 1
      }
      for e in events where e.t == t {
        let s = e.s * 240 + Int((e.lag * Double(bpm * 16)).rounded())
        let n = UInt8(t == 3 ? drums[e.n] : e.n)
        seq.append((s, [144 + c, n, UInt8(e.v)]))
        seq.append((s + e.d * 240, [128 + c, n, 0]))
      }
      track(seq)
    }
    return data
  }
}
