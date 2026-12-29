import Foundation

@main enum SketchPlacement {
  static func check(_ ok: Bool, _ name: String) throws {
    guard ok else { throw OpusError("FAIL " + name) }
    print("PASS " + name)
  }

  // Independent mono PCM16 writer, with a short pulse after an initial rest.
  static func mono(rate: Int, frames: Int) -> Data {
    var file = Data()
    func word(_ n: Int, _ bytes: Int = 4) {
      for i in 0..<bytes { file.append(UInt8(truncatingIfNeeded: n >> (8 * i))) }
    }
    file.append(contentsOf: "RIFF".utf8)
    word(frames * 2 + 36)
    file.append(contentsOf: "WAVEfmt ".utf8)
    word(16); word(1, 2); word(1, 2)
    word(rate); word(rate * 2); word(2, 2); word(16, 2)
    file.append(contentsOf: "data".utf8)
    word(frames * 2)
    file.append(Data(count: frames * 2))
    if frames > 1024 { file[44 + 1024 * 2 + 1] = 48 }
    return file
  }

  @MainActor static func main() {
    do { try run() }
    catch { print(error.localizedDescription); exit(1) }
  }

  @MainActor static func run() throws {
    let root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: false)
    defer { try? FileManager.default.removeItem(at: root) }
    let url = root.appending(path: "Bunla-Sketch-T2-B4.wav")
    let samples = Array(repeating: Float(0.02), count: 22050)
    let wav = try Bounce3(left: samples, right: samples, lufs: -30, peakDB: -25)
      .wav(rate: 44100, bits: 16)
    try wav.write(to: url)
    var original = Opus()
    original.bars = [Bar3(n: 3), Bar3(n: 5, d: 8, bpm: 120, endBPM: 156)]
    original.parts[0].notes = [Tone3(pitch: 60, start: 0, duration: 0.5)]
    original.parts.append(Part3(name: "Keep", instrument: 4,
      clips: [Clip3(name: "Existing", audio: wav, start: 0, duration: 0.5)]))
    let d = Desk3(exercise: try original.checked())
    d.seek(3.25)
    let revision = d.controlRevision
    func select(_ file: URL) {
      d.error = ""
      d.request("clip")
      d.importing = false
      d.load(file)
    }
    func pick() throws -> SketchTake3 {
      select(url)
      guard let draft = d.incomingSketch, d.sheet == .sketchImport else { throw OpusError("Missing draft " + d.error) }
      return draft
    }
    let cancelled = try pick()
    try check(d.error.isEmpty && cancelled.hint.take == 2 && cancelled.hint.bar == 4 &&
      cancelled.clip.duration == 0.5 && d.score == original &&
      d.controlRevision == revision && !d.canUndo, "Sketch selection is a draft")
    d.sheet = nil
    try check(d.incomingSketch == nil && d.score == original && d.controlRevision == revision &&
      !d.canUndo && d.at == 3.25, "Cancel leaves the arrangement untouched")
    let draft = try pick()
    try check((try? cancelled.insert(on: d, bar: 1)) == nil && d.score == original,
      "Reopening the same file invalidates a discarded preview")
    try Data([0]).write(to: url)
    try draft.insert(on: d, bar: draft.hint.bar)
    let after = d.score
    let added = d.part
    let start = after.clock.start(of: 3)
    let extra = Bar3(n: 5, d: 8, bpm: 156, endBPM: 156)
    try check(after.bars == original.bars + [extra, extra] && start == 8 &&
      Array(after.parts.dropLast()) == original.parts && after.parts.last == added && added.instrument == 4 &&
      added.clips.count == 1 && added.clips[0].start == start && added.clips[0].audio == wav &&
      added.clips[0].duration == 0.5 && d.at == start && d.undo.count == 1,
      "B4 adds only one audio track and extends the last meter at its final tempo")
    try check(try Opus.read(after.data3()) == after, "Embedded excerpt survives a project round trip")
    try check((try? draft.insert(on: d, bar: 4)) == nil && d.undo.count == 1, "Confirmation is single use")
    d.sheet = nil
    d.history(false)
    try check(d.score == original && d.at == 3.25 && !d.canUndo && d.canRedo,
      "A single undo restores the cursor, tracks and bar count")
    d.history(true)
    try check(d.score == after && d.focus == added.id && d.at == start, "Redo needs no source file")
    d.history(false)

    let mono48 = mono(rate: 48000, frames: 96000)
    try mono48.write(to: url)
    let edited = try pick()
    try check((try? edited.insert(on: d, bar: 0)) == nil && (try? edited.insert(on: d, bar: 513)) == nil &&
      (try? edited.insert(on: d, bar: 512)) == nil && d.score == original && d.canRedo,
      "Out-of-range starts and overflowing tails preserve the redo branch")
    try edited.insert(on: d, bar: 2)
    let sound = try Render3.render(d.score, solo: d.focus)
    let onset = sampleFrame(d.score.clock.seconds(3))
    try check(d.part.clips.first?.duration == 2 && d.part.clips.first?.start == 3 &&
      d.score.bars.count == 3 && sound.left.prefix(onset).allSatisfy { abs($0) < 0.000001 } &&
      sound.left.dropFirst(onset).contains { abs($0) > 0.0001 },
      "Edited placement plays the 48 kHz mono excerpt on a ramp and extends the tail in seconds")
    d.sheet = nil
    let stale = try pick()
    d.setLoop(BarLoop3(first: 0, count: 1))
    let token = d.controlRevision
    try check((try? stale.insert(on: d, bar: 1)) == nil && d.controlRevision == token,
      "A changed destination invalidates the preview")
    d.sheet = nil
    d.request("clip")
    d.importing = false
    d.history(false)
    d.load(url)
    try check(!d.error.isEmpty && d.sheet == nil && d.canRedo, "An edit during file selection rejects the draft")

    let preserved = d.controlRevision
    func reject(_ bytes: Data) throws {
      try bytes.write(to: url)
      select(url)
      guard !d.error.isEmpty && d.incomingSketch == nil && d.sheet == nil &&
        d.controlRevision == preserved && d.canRedo else { throw OpusError("Invalid input reached the editor") }
    }
    for index in [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40] {
      var broken = wav
      broken[index] ^= 1
      try reject(broken)
    }
    for broken in [Data(), Data(wav.prefix(43)), Data(wav.dropLast()), wav + Data([0]),
      mono(rate: 48000, frames: 0), mono(rate: 7999, frames: 1100), mono(rate: 96001, frames: 1100),
      mono(rate: 8000, frames: 720001)] { try reject(broken) }
    try check(d.controlRevision == preserved, "Corrupt headers, extra bytes, missing audio and overlong takes fail closed")
    for bad in ["T0-B1", "T100-B1", "T1-B0", "T2-B513", "T01-B04"] {
      let invalid = root.appending(path: "Bunla-Sketch-\(bad).wav")
      try wav.write(to: invalid)
      select(invalid)
      try check(!d.error.isEmpty && d.sheet == nil && d.controlRevision == preserved, "Reject " + bad)
    }
    for rate in [8000, 96000] {
      let end = root.appending(path: "Bunla-Sketch-T99-B512.wav")
      try mono(rate: rate, frames: rate == 8000 ? rate * 90 : rate).write(to: end)
      select(end)
      try check(d.incomingSketch?.hint.take == 99 && d.incomingSketch?.hint.bar == 512 &&
        d.incomingSketch?.clip.duration == (rate == 8000 ? 90 : 1), "Accept boundary rate \(rate)")
      d.sheet = nil
    }
    for suffix in [" (1)", " (2)"] {
      let copy = root.appending(path: "Bunla-Sketch-T2-B4\(suffix).wav")
      try wav.write(to: copy)
      select(copy)
      try check(d.incomingSketch?.hint.take == 2 && d.incomingSketch?.hint.bar == 4 &&
        d.controlRevision == preserved, "A duplicate download still previews the original take and bar" + suffix)
      d.sheet = nil
    }
    let plain = root.appending(path: "ordinary.wav")
    try wav.write(to: plain)
    let tracks = d.score.parts.count, cursor = d.at, count = d.part.clips.count
    select(plain)
    try check(d.error.isEmpty && d.sheet == nil && d.score.parts.count == tracks &&
      d.part.clips.count == count + 1 && d.part.clips.last?.start == cursor &&
      d.part.clips.last?.audio == wav, "Ordinary WAV still goes directly to the selected track at the cursor")

    // Optional cross-host evidence using the synthetic browser export.
    if let path = ProcessInfo.processInfo.environment["BUNLA_SKETCH_FIXTURE"] {
      let fixture = URL(filePath: path)
      let studio = Desk3(exercise: original)
      studio.request("clip")
      studio.importing = false
      studio.load(fixture)
      guard let web = studio.incomingSketch else { throw OpusError("Browser import failed " + studio.error) }
      let bytes = web.clip.audio
      try check(web.hint.take == 2 && web.hint.bar == 4 && web.clip.duration == 0.8 &&
        bytes.count == 44 + 38400 * 4 && bytes[22..<28] == Data([2, 0, 0x80, 0xbb, 0, 0]) &&
        studio.score == original && !studio.canUndo, "Browser WAV previews as T2 B4, 48 kHz stereo, 38400 frames")
      try web.insert(on: studio, bar: web.hint.bar)
      try check(studio.score.parts.count == original.parts.count + 1 &&
        studio.part.clips.first?.audio == bytes && studio.part.clips.first?.start == studio.score.clock.start(of: 3) &&
        studio.undo.count == 1, "Studio places the browser excerpt at bar 4 unchanged in one edit")
      studio.sheet = nil
      studio.history(false)
      try check(studio.score == original && !studio.canUndo, "One undo removes the browser import")
    }
  }
}
