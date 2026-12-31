import AVFoundation
import SwiftUI

#if !BUNLA_DEBUG_SUITES
@main
#endif
struct StudioCheck {
  @MainActor private static func checkWorkspaceTitle(_ check: (Bool, String) throws -> Void) throws {
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 720, height: 540),
      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    let host = WindowPalette3.Host()
    host.skin = .mint
    window.contentView = host
    for workspace in SuiteWorkspace3.allCases + [.studio] {
      host.suite = SuiteActions3(current: workspace, choose: { _ in nil })
      host.syncPalette()
      let expected: StudioSkin = workspace.isWeb ? .candy : .mint
      let titles = window.titlebarAccessoryViewControllers.compactMap { $0 as? StudioTitle3 }
      try check(window.titlebarAppearsTransparent && window.titlebarSeparatorStyle == .none
        && window.appearance?.name == (expected.isLight ? .aqua : .darkAqua)
        && window.backgroundColor.usingColorSpace(.sRGB) == NSColor(expected.base).usingColorSpace(.sRGB)
        && titles.count == 1
        && titles[0].label.textColor?.usingColorSpace(.sRGB) == NSColor(expected.titleInk).usingColorSpace(.sRGB)
        && window.standardWindowButton(.closeButton) != nil && host.skin == .mint,
        "Title follows the visible workspace without changing Studio preferences: " + workspace.name)
    }
  }

  @MainActor private static func checkStudioClick(_ check: (Bool, String) throws -> Void) throws {
    var sound = StudioClick3()
    sound.marks = [.accent, .mute, .normal, .normal]
    sound.division = .dotted
    let pair = sound.pulses(0) { sampleFrame($0 * 0.5) }
    try check(pair.count == 2 && pair[0].hit == .accent && pair[1].hit == .sub &&
      pair[1].start == sampleFrame(0.375) && sound.pulses(1) { _ in 0 }.isEmpty,
      "Tempo dotted subdivision lands at 75% and a muted beat silences its subdivisions")
    var voices = Set<[Float]>()
    for voice in StudioClick3.Voice.allCases {
      sound.voice = voice
      let pcm = sound.samples(pair[0])
      voices.insert(pcm)
      try check(pcm.allSatisfy { $0.isFinite && abs($0) < 1 } && pcm.contains { abs($0) > 0.1 },
        "Tempo voice renders bounded audible samples")
    }
    try check(voices.count == 4, "Tempo has four distinct click timbres")
    let suite = "bunla.click.test." + UUID().uuidString
    guard let defaults = UserDefaults(suiteName: suite) else { throw Failure.invalid }
    defer { defaults.removePersistentDomain(forName: suite) }
    sound.save(to: defaults)
    try check(StudioClick3().restored(from: defaults) == sound &&
      StudioClick3(7, 8).restored(from: defaults) == StudioClick3(7, 8),
      "Tempo stores local click settings by meter")
    var compound = StudioClick3(6, 8)
    compound.division = .beat
    try check((0..<6).filter(compound.enabled) == [0, 3] &&
      compound.pulses(0) { Int($0 * 1000) }.first?.end == 3000, "6/8 groups main beats without changing duration")
    compound.division = .thirds
    try check((0..<6).flatMap { compound.pulses($0) { Int($0 * 1000) } }.count == 12,
      "6/8 supports sixths of a dotted beat")
    sound.division = .thirds
    sound.voice = .wood
    let s = Studio(restore: false)
    s.song = Song(bpm: 137)
    s.stageClick = sound
    let bar = sampleFrame(16 * s.song.step)
    s.origin = bar
    s.beat = -16
    s.queueStart = 0
    s.limit = 16
    // Simulate the recording lead-in with the transport click off, then
    // turn it on. No physical output or recording session is started.
    s.scheduleClicks(through: bar - 1)
    s.metro = true
    s.scheduleClicks(through: 2 * bar)
    var output = [Float](repeating: 0, count: 2 * bar)
    output.withUnsafeMutableBufferPointer { s.audio.mix.fill($0) }
    let grid = (-4..<4).allSatisfy { beat in
      let index = (beat + 4) % 4
      return (0..<3).allSatisfy { slot in
        let step = (Double(beat) + Double(slot) / 3) * 4
        let i = bar + sampleFrame(step * s.song.step)
        let audible = abs(output[i + 8]) > 0.01
        return audible == (index != 1) && output[i] == 0
      }
    }
    try check(grid, "Stage and lead-in use the same frame grid")
    try check(!s.dirty && s.song.events.isEmpty, "Tempo monitoring adds no score events")
  }

  // REC-01 | Production desk, Opus v3, both languages. Synthetic host times,
  // no audio device, no microphone, no wall-clock sleeps.
  @MainActor private static func checkPhraseRecording(_ check: (Bool, String) throws -> Void) throws {
    let desk = Desk3(vault: nil)
    var score = Opus()
    score.bars = [
      Bar3(n: 1, bpm: 160, endBPM: 148), Bar3(n: 7, d: 8, bpm: 148, endBPM: 182),
      Bar3(n: 3, bpm: 182, endBPM: 170), Bar3(n: 2, bpm: 170, endBPM: 150),
      Bar3(n: 6, d: 8, bpm: 150, endBPM: 155), Bar3(n: 2, bpm: 155, endBPM: 155),
    ]
    score.parts[0].notes = [Tone3(pitch: 53, start: 0, duration: 3)]
    score.parts[0].solo = true
    desk.install(score)
    let revision = desk.revision
    desk.at = score.clock.beats[4]
    try check((try? PhraseSelection3(desk).timing()) == nil, "refuse a partial four-bar range")
    desk.setLoop(BarLoop3(first: 1, count: 3))
    try check((try? PhraseSelection3(desk).timing()) == nil, "do not silently extend a short loop")
    desk.setLoop(BarLoop3(first: 1, count: 4))
    desk.at = score.clock.beats[4] // The four-bar loop takes precedence over this late cursor.
    let depth = desk.undo.count
    let selection = PhraseSelection3(desk)
    let timing = try selection.timing()
    let backing = try PhrasePlayer3.render(score, timing: timing, countIn: true)
    let playback = try PhrasePlayer3.render(score, timing: timing, countIn: false)
    let count = timing.countFrames
    try check(count == sampleFrame(3.5 * 60 / 148) &&
      Int(backing.frameLength) == count + timing.frames.count &&
      Int(playback.frameLength) == timing.frames.count, "one count-in bar before four backing bars")
    let pcm = backing.floatChannelData![0]
    for n in 0..<7 {
      let position = sampleFrame(Double(n) * 30 / 148)
      try check(abs(pcm[position + 8]) > 0.05 && pcm[position + sampleFrame(0.062)] == 0,
        "subdivisions follow the count-in meter")
    }
    let reference = playback.floatChannelData![0]
    try check((0..<timing.frames.count).allSatisfy { pcm[count + $0] == reference[$0] }
      && (0..<4096).contains { abs(reference[$0]) > 1e-6 },
      "backing starts on the exact sample with audio from the previous bar")
    var errors = [Double]()
    var latest: PhraseTake3?
    let midi = Keyboard3()
    for run in 0..<20 {
      let start = mach_absolute_time() + AVAudioTime.hostTime(forSeconds: Double(10 * run))
      let pass = try PhraseRecording3(selection: selection, instrument: 0, playbackStart: start)
      midi.onTimedPerformance = pass.midi
      pass.touch(1, pitch: 72, at: pass.origin - 1)
      midi.event(pass.origin - 1, 9, 1, 72, 71)
      pass.touch(1, pitch: 60, at: pass.origin)
      pass.touch(1, pitch: 60, at: pass.origin + 1)
      pass.touch(1, pitch: nil, at: pass.origin + AVAudioTime.hostTime(forSeconds: 0.04))
      let target = timing.start + (timing.end - timing.start) * Double(run + 1) / 22
      let at = timing.clock.seconds(target) - timing.clock.times[timing.first]
      let stamp = pass.origin + AVAudioTime.hostTime(forSeconds: at)
      midi.event(stamp, 9, 0, 61, 88)
      midi.event(stamp, 11, 0, 64, 127)
      midi.event(stamp, 9, 0, 61, 0)
      midi.event(stamp + AVAudioTime.hostTime(forSeconds: 0.05), 11, 0, 64, 0)
      pass.touch(2, pitch: 62, at: stamp + AVAudioTime.hostTime(forSeconds: 0.06))
      midi.event(pass.end, 9, 0, 66, 110)
      let take = try pass.finish(at: pass.end + AVAudioTime.hostTime(forSeconds: 1))
      latest = take
      let notes = take.part.notes
      try check(notes.map(\.pitch) == [60, 61, 62] && notes[0].start == timing.start &&
        notes[1].velocity == 88 && notes[2].start + notes[2].duration == timing.end &&
        take.part.solo && pass.pressed.isEmpty, "bounded take preserves velocity and clamps held notes")
      let on = timing.clock.seconds(notes[1].start)
      let off = timing.clock.seconds(notes[1].start + notes[1].duration)
      try check(abs((off - on) - 0.05) < 1e-6, "MIDI sustain records pedal length")
      errors.append(abs(on - timing.clock.seconds(target)) * 1000)
    }
    let p95 = errors.sorted()[18]
    try check(p95 < 0.001, "synthetic host-time conversion error")
    print(String(format: "REC-01 synthetic conversions, 20 passes, p95 %.7f ms (hardware unmeasured)", p95))
    guard let take = latest else { throw Failure.invalid }
    // Exercise the actual review/stop controls with a deterministic output.
    // A late callback for a stopped player must never approve the next take.
    final class Output: PhraseTransport3 {
      var firstClick: Float = 0
      var finish: (() -> Void)?
      var voices = Set<UUID>()
      func monitor(_ event: PhraseRecording3.Monitor) {
        switch event {
        case .down(let note): voices.insert(note.id)
        case .up(let id): voices.remove(id)
        }
      }
      func play(_ buffer: AVAudioPCMBuffer, device: String, live: Bool,
        ready: @escaping (Result<UInt64, Error>) -> Void, finished: @escaping () -> Void) {
        firstClick = buffer.floatChannelData![0][8]
        finish = finished
        ready(.success(mach_absolute_time() - AVAudioTime.hostTime(forSeconds: 10)))
      }
      func stop() { voices.removeAll() }
    }
    let output = Output()
    let session = PhraseSession3(makePlayer: { output })
    func play(_ preview: Bool, _ click: StudioClick3? = nil) throws {
      session.start(selection, desk: desk, instrument: 0, preview: preview, click: click)
      let deadline = Date().addingTimeInterval(12)
      while session.active && !session.reviewing && session.recording == nil && Date() < deadline {
        RunLoop.current.run(until: Date().addingTimeInterval(0.01))
      }
      try check(session.active && (preview ? session.reviewing : session.recording != nil),
        "scheduled phrase transport starts")
      if let pass = session.recording {
        session.midi(pass.origin, 9, 1, 64, 98)
        try check(output.voices.count == 1, "live note reaches exactly one monitor")
      }
    }
    try play(false)
    try check(abs(output.firstClick) > 0.05, "recording lead-in starts with a click")
    output.finish?()
    let beforeRetry = session.take?.id
    try play(true)
    let late = output.finish
    session.stop()
    late?()
    try check(session.auditioned == nil && !session.insert(into: desk) && output.voices.isEmpty,
      "a stopped review cannot authorize insertion")
    try play(true)
    output.finish?()
    try check(beforeRetry != nil && session.auditioned == beforeRetry, "full review authorizes this take")
    var muted = StudioClick3(7, 8)
    muted.volume = 0
    try play(false, muted)
    try check(output.firstClick == 0, "changing Tempo on retry invalidates the cached count-in")
    output.finish?()
    try check(session.take?.id != beforeRetry && session.auditioned == nil, "retry requires a fresh listen")
    session.discard()
    try check(session.take == nil && !session.active && desk.revision == revision &&
      desk.undo.count == depth, "discard does not edit or save")

    let rejected: Void? = try? desk.insertPhrase(take, auditioned: UUID())
    desk.setLoop(nil)
    let moved: Void? = try? desk.insertPhrase(take, auditioned: take.id)
    desk.history(false)
    try check(rejected == nil && moved == nil && desk.loop == selection.loop && desk.undo.count == depth &&
      desk.revision == revision && desk.score == score, "retry, stale range and wrong audition are inert")
    try desk.insertPhrase(take, auditioned: take.id)
    try check(desk.score == take.score && desk.focus == take.part.id &&
      desk.undo.count == depth + 1 && desk.score.parts.dropLast() == score.parts[...],
      "insert exactly the reviewed take once, preserving the original tracks")
    desk.history(false)
    try check(desk.loop == selection.loop && desk.at == selection.at && desk.focus == selection.focus,
      "Undo restores the recording selection without a separate loop command")
    let stale: Void? = try? desk.insertPhrase(take, auditioned: take.id)
    try check(stale == nil && desk.score == score && desk.undo.count == depth,
      "one undo restores the full project and invalidates the take even after restoring selection")
  }

  @MainActor private static func checkWAVTail(_ check: (Bool, String) throws -> Void) throws {
    let desk = Desk3(vault: nil)
    var score = Opus()
    score.bars = [Bar3(n: 1, bpm: 120, endBPM: 120)]
    score.parts[0].notes = [Tone3(pitch: 60, start: 0, duration: 1)]
    desk.install(score)
    let revision = desk.revision
    let depth = desk.undo.count
    try check(desk.wavTail == 0, "WAV decay defaults to off")
    desk.wavTail = 1
    for format in ["wav", "stem"] {
      desk.saving = false
      desk.bounce(format)
      let deadline = Date().addingTimeInterval(15)
      while desk.progress != nil && Date() < deadline {
        RunLoop.current.run(until: Date().addingTimeInterval(0.01))
      }
      let frames = Int(1.5 * Double(desk.rate))
      try check(desk.error.isEmpty && desk.saving &&
        desk.output.data.count == 44 + frames * 2 * (desk.bits / 8), "WAV tail in " + format)
    }
    try check(desk.score == score && desk.undo.count == depth && desk.revision == revision,
      "WAV tail leaves the editing session unchanged")
  }

  private static func checkPianoHints(_ check: (Bool, String) throws -> Void) throws {
    let piano = PerformanceKeys(track: 0)
    let middle = piano.pianoHints(octave: 5)
    try check(
      middle[60] == "A" && middle[61] == "C" && middle[72] == "K/Q"
        && middle[73] == "2" && middle[84] == "I" && middle.count == 25,
      "white and black piano hints, including K/Q")
    var reached = Set<Int>()
    for octave in piano.lower...piano.upper {
      let hints = piano.pianoHints(octave: octave)
      reached.formUnion(hints.keys)
      for (index, key) in PerformanceKeys.letters.enumerated() {
        let matches = hints.filter { $0.value.split(separator: "/").contains(Substring(key.uppercased())) }
        let target = piano.note(index: index, shift: false, octave: octave)
        guard matches.count == (target == nil ? 0 : 1), matches.keys.first == target else {
          throw OpusError("Incorrect piano hint for \(key) at octave \(octave)")
        }
      }
    }
    try check(reached == Set(21...108), "octave changes reach all 88 notes and omit silent keys")
    try check((1..<cn.count).allSatisfy { PerformanceKeys(track: $0).pianoHints(octave: 5).isEmpty },
      "hints are piano-only")
  }

  @MainActor private static func checkTempoBridge(_ check: (Bool, String) throws -> Void) throws {
    let desk = Desk3(vault: nil)
    var source = Opus()
    source.bars = [Bar3(n: 3, label: "A"), Bar3(n: 5, label: "B")]
    desk.install(source)
    let revision = desk.revision
    let depth = desk.undo.count
    let edit: [String: Any] = [
      "op": "tempoRamp", "bar": 0, "count": 2, "bpm": 120, "endBPM": 80,
    ]
    var message: [String: Any] = [
      "action": "studioPreview", "revision": revision.uuidString, "edits": [edit],
    ]
    _ = try desk.remote(message)
    try check(desk.revision == revision && desk.score == source && desk.undo.count == depth,
      "tempo preview preserves the session")
    message["action"] = "studioApply"
    var invalid = edit
    invalid["count"] = 3
    message["edits"] = [edit, invalid]
    let rejected = (try? desk.remote(message)) == nil
    try check(rejected && desk.revision == revision && desk.score == source && desk.undo.count == depth,
      "invalid tempo range rejects the entire patch")
    message["edits"] = [edit]
    _ = try desk.remote(message)
    let scripted = try source.scripted("studio.tempoRamp(0,2,120,80)")
    try check(desk.score == scripted && desk.score.bars[1].bpm == 105 && desk.undo.count == depth + 1,
      "script and bridge agree on one mixed-meter ramp")
    _ = try desk.remote(["action": "studioUndo", "revision": desk.revision.uuidString])
    try check(desk.score == source && desk.undo.count == depth, "undo the entire tempo ramp in one step")
  }

  @MainActor private static func checkStageMIDI(_ check: (Bool, String) throws -> Void) throws {
    // Drive the performance callback and pull samples from the stage mixer
    // directly. No port scan, device connection or audio engine start.
    let stage = Studio(restore: false)
    stage.producing = false
    stage.select(0, 0)
    let input = Keyboard3()
    stage.bindPerformanceMIDI(input)
    func send(_ kind: Int, _ channel: Int, _ a: Int, _ b: Int = 0) {
      input.event(mach_absolute_time(), kind, channel, a, b)
    }
    let count = stage.song.events.count
    stage.velocity = 33
    send(9, 0, 60, 111)
    try check(!input.monitor && stage.held.count == 1 && stage.held.values.first?.v == 111
      && stage.velocity == 33, "stage uses one MIDI voice and preserves hardware velocity")
    var samples = [Float](repeating: 0, count: 4096)
    samples.withUnsafeMutableBufferPointer { stage.audio.mix.fill($0) }
    try check(samples.allSatisfy(\.isFinite) && samples.contains { abs($0) > 0.0001 },
      "stage piano MIDI produces audio without a hardware output")
    send(9, 0, 60, 74)
    try check(stage.held.count == 1 && stage.held.values.first?.v == 74,
      "ordinary performance still retriggers consecutive MIDI Note Ons")
    send(11, 0, 64, 127)
    send(9, 0, 60, 0)
    send(9, 1, 60, 84)
    try check(stage.held.count == 2, "pedal sustain and overlapping notes on separate channels")
    send(11, 0, 64, 0)
    try check(stage.held.count == 1 && stage.held.values.first?.v == 84, "pedal release is scoped")
    send(11, 1, 64, 90)
    send(8, 1, 60)
    send(9, 1, 60, 92)
    send(11, 1, 121)
    try check(stage.held.count == 1 && stage.held.values.first?.v == 92 && stage.midiPedals.isEmpty,
      "controller reset releases sustained notes but keeps a retriggered key")
    send(11, 1, 123)
    send(9, 15, 108, 127)
    send(11, 15, 120)
    send(9, 0, 109, 99)
    send(9, 0, 20, 99)
    try check(stage.held.isEmpty, "stage all notes off, all sound off and piano range")
    stage.held[-1] = Note(t: 0, n: 60, s: -1, d: 1)
    send(9, 0, 60, 112)
    send(11, 0, 64, 127)
    input.onDisconnect?()
    try check(stage.held.count == 1 && stage.held[-1] != nil && stage.midiPedals.isEmpty,
      "MIDI disconnect preserves computer keys")
    stage.releaseAll()
    stage.sheet = "tone"
    send(9, 0, 61, 78)
    stage.sheet = ""
    try check(stage.held.isEmpty && !stage.dirty && stage.song.events.count == count,
      "monitoring never writes to the score or plays over a modal editor")
    send(9, 0, 21, 70)
    send(11, 0, 64, 127)
    stage.select(3, 0)
    try check(stage.held.isEmpty && stage.midiPedals.isEmpty, "track changes clear pedal and voices")
    send(9, 9, 38, 72)
    try check(stage.held.values.first?.n == 1, "stage drum kit translates MIDI key numbers")
    stage.select(0, 0)
    stage.rec = true
    stage.limit = 16
    stage.origin = stage.audio.mix.now
    send(9, 0, 60, 72)
    send(11, 0, 64, 127)
    send(8, 0, 60)
    stage.audio.mix.advance(to: stage.origin + sampleFrame(2 * stage.song.step))
    send(11, 0, 64, 0)
    stage.rec = false
    try check(stage.song.events.count == count + 1 && stage.song.events.last?.v == 72
      && stage.song.events.last?.d == 2, "explicit stage recording captures pedal length and velocity")
  }

  @MainActor private static func checkBarEdits(_ check: (Bool, String) throws -> Void) throws {
    var score = Opus()
    score.bars = [Bar3(n: 7, d: 8), Bar3(n: 3), Bar3(n: 3), Bar3(n: 3)]
    score.parts.append(Part3(name: "Strings", instrument: 9))
    for i in score.parts.indices {
      score.parts[i].notes = [Tone3(pitch: 62+i, start: 3.62, duration: 0.5, velocity: 66, lag: 0.03)]
    }
    let desk = Desk3(vault: nil)
    desk.install(score)
    let depth = desk.undo.count
    var quantized = score
    try quantized.editBars(tracks: [0, 1], firstBar: 1, count: 1, edit: .quantize(grid: 3))
    let script = try score.scripted("studio.quantizeBars([0,1],1,1,3)")
    try check(script == quantized, "bar quantization agrees across the editor and scripts")
    desk.install(quantized)
    try check(desk.undo.count == depth + 1, "multi-track quantize creates one edit")
    desk.history(false)
    try check(desk.score == score, "undo restores original timing and IDs")
    var repeated = score
    try repeated.editBars(tracks: [0, 1], firstBar: 1, count: 1,
      edit: .repeatBars(destination: 2, copies: 2))
    desk.install(repeated)
    desk.history(false)
    try check(desk.score == score && desk.undo.count == depth, "undo multi-track repeat in one step")
    let generated = try score.scripted("""
      studio.keySignature(0,-4,"minor")
      studio.bar(0,120,120,7,8)
      studio.repeatBars([0,1],1,1,2,2)
      """)
    try check(generated.parts.map { $0.notes.map(\.start) } == repeated.parts.map { $0.notes.map(\.start) }
      && generated.bars[0].keySignature == KeySignature3(fifths: -4, mode: "minor"),
      "script repeats and key changes retain the phrase timing and key declaration")
    var occupied = score
    occupied.parts[1].notes.append(Tone3(pitch: 63, start: 9.6, duration: 1))
    let rejected = try occupied.scripted("try {studio.repeatBars([0,1],1,1,2,2)} catch(e) {}")
    try check(rejected == occupied, "caught script collision leaves every track unchanged")
    let cleared = try generated.scripted("studio.keySignature(0,null)")
    try check(cleared.bars[0].keySignature == nil && cleared.parts == generated.parts,
      "clearing a key declaration preserves pitches and events")
  }

  // Stage piano, macOS and iOS. Compare adjacent onsets without a device or a UI timer.
  @MainActor private static func checkIntervals(_ check: (Bool, String) throws -> Void) throws {
    func stamp(_ ms: Int) -> UInt64 { AVAudioTime.hostTime(forSeconds: Double(ms) / 1000) }
    var lesson = Practice3()
    lesson.play(66, at: 0)
    lesson.play(64, at: stamp(920))
    try check(!lesson.timingEnabled && lesson.timing == nil && lesson.matched == 2,
      "free practice gives no timing feedback by default")
    lesson.timingEnabled = true
    lesson.reset()
    lesson.play(66, at: 0)
    try check(lesson.timing == .reference, "first correct note only sets a reference")
    lesson.play(64, at: stamp(920))
    try check(lesson.timing == .long(170), "920 ms is 170 ms longer than a beat at 80 BPM")
    lesson.play(62, at: stamp(1670))
    try check(lesson.timing == .steady, "a steady interval after a slow one has no accumulated error")
    lesson.play(61, at: stamp(2300))
    try check(lesson.timing == .short(120) && lesson.matched == 4, "short interval still earns the pitch")
    for target in [750, 1000] {
      lesson.slow = target == 1000
      let tolerance = target / 10
      for sign in [-1, 1] {
        lesson.reset()
        lesson.play(66, at: 0)
        lesson.play(64, at: stamp(target + sign * tolerance))
        try check(lesson.timing == .steady, "inclusive timing tolerance at \(lesson.bpm) BPM")
        lesson.play(62, at: stamp(2 * target + sign * (2 * tolerance + 1)))
        try check(lesson.timing == (sign < 0 ? .short(tolerance + 1) : .long(tolerance + 1)),
          "one millisecond beyond the timing tolerance")
      }
    }
    lesson.reset(length: 5)
    lesson.play(66, at: 0)
    lesson.play(65, at: stamp(500))
    try check(lesson.timing == nil && lesson.matched == 1 && lesson.difference == -1,
      "a wrong pitch breaks timing and keeps pitch hints")
    lesson.play(64, at: stamp(1000))
    try check(lesson.timing == .reference, "the correction starts a new pair")
    lesson.slow = false
    lesson.play(62, at: stamp(1750))
    try check(lesson.timing == .reference, "tempo change starts a new pair")
    lesson.play(61, input: .surface, at: stamp(2500))
    try check(lesson.timing == .reference, "switching from computer to screen keys starts a new pair")
    lesson.play(59, input: .surface, at: stamp(4001))
    try check(lesson.timing == .reference && lesson.matched == 5, "pause over two beats starts a new pair")
    for outOfOrder in [900, 1000] {
      lesson.reset()
      try check(lesson.timing == nil && lesson.timingEnabled, "retry preserves preference only")
      lesson.play(66, at: stamp(1000))
      lesson.play(64, at: stamp(outOfOrder))
      try check(lesson.timing == nil && lesson.matched == 2, "invalid order preserves pitch progress")
      lesson.play(62, at: stamp(1750))
      try check(lesson.timing == .reference, "invalid timestamp cannot anchor the next pair")
    }
    lesson.timingEnabled = false
    lesson.play(61, at: stamp(2500))
    try check(lesson.timing == nil && lesson.matched == 4, "disabling timing preserves pitch progress")

    let stage = Studio(restore: false)
    stage.producing = false
    stage.select(0, 0)
    let midi = Keyboard3()
    stage.bindPerformanceMIDI(midi)
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    let original = try encoder.encode(stage.song)
    stage.openPractice()
    stage.practice?.timingEnabled = true
    stage.auditionKey(66, answer: true, at: 0)
    stage.auditionKey(64, answer: false, at: stamp(200))
    stage.auditionKey(64, answer: true, at: stamp(750))
    try check(stage.practice?.timing == .steady && stage.practice?.matched == 2,
      "only explicit accessibility answers contribute onsets")
    stage.queuePhrase(.original)
    let duringDemo = mach_absolute_time()
    midi.event(duringDemo, 9, 0, 62, 100)
    stage.pausePractice()
    midi.event(duringDemo, 9, 0, 62, 100)
    try check(stage.practice?.matched == 2 && stage.practice?.timing == nil && stage.held.isEmpty,
      "stop clears timing and rejects delayed demonstration packets")
    let start = mach_absolute_time()
    midi.event(start, 11, 0, 64, 127)
    midi.event(start, 9, 0, 62, 88)
    let voice = stage.held.values.first?.id
    midi.event(start, 9, 0, 62, 116)
    midi.event(start + stamp(90), 9, 0, 62, 114)
    try check(stage.practice?.matched == 3 && stage.practice?.difference == nil
      && stage.practice?.timing == .reference && voice != nil && stage.held.values.first?.id == voice,
      "duplicate Note Ons while held leave the practice answer, voice and timing reference intact")
    midi.event(start + stamp(140), 9, 0, 62, 0)
    try check(stage.practice?.timing == .reference, "first note after playback sets a fresh reference")
    midi.event(start + stamp(920), 9, 0, 61, 88)
    try check(stage.practice?.timing == .long(170) && stage.practice?.matched == 4,
      "MIDI uses packet times despite queued delivery and pedal sustain")
    midi.onDisconnect?()
    try check(stage.practice?.timing == nil && stage.held.isEmpty, "disconnect clears timing and voices")
    stage.practice?.reset()
    let restart = mach_absolute_time()
    midi.event(restart, 11, 0, 64, 127)
    midi.event(restart, 9, 0, 66, 88)
    midi.event(restart + stamp(110), 8, 0, 66, 0)
    midi.event(restart + stamp(250), 9, 0, 66, 107)
    try check(stage.held.count == 1 && stage.held.values.first?.v == 107 && stage.practice?.matched == 1
      && stage.practice?.difference == -2 && stage.practice?.timing == nil,
      "a real restrike under sustain answers again and breaks timing on a wrong pitch")
    midi.event(restart + stamp(350), 9, 0, 66, 0)
    midi.event(restart + stamp(450), 11, 0, 64, 0)
    try check(stage.held.isEmpty && stage.midiPedals.isEmpty, "releasing the pedal ends the new voice")
    stage.practice?.rewrite(rest: true)
    stage.queuePhrase(.answer)
    stage.pausePractice(exit: true)
    stage.openPractice()
    let after = try encoder.encode(stage.song)
    try check(stage.practice?.timingEnabled == false && !stage.rec && !stage.running && !stage.dirty
      && stage.undoStack.isEmpty && original == after, "timing is session-local and never edits the song")
    stage.pausePractice(exit: true)
  }

  @MainActor private static func checkPractice(_ check: (Bool, String) throws -> Void) throws {
    let original = try Song.jade()
    for high in [false, true] {
      let excerpt = original.events.filter { $0.t == (high ? 8 : 9) }
        .sorted { $0.s < $1.s }.prefix(5).map(\.n)
      for length in 3...5 {
        var drill = Practice3()
        drill.reset(length: length, high: high)
        let keys = PerformanceKeys(track: 0).pianoHints(octave: drill.register)
        try check(drill.pitches == Array(excerpt.prefix(length))
          && drill.pitches.allSatisfy { keys[$0] != nil },
          "Jade Steps \(length)-note phrase · \(high ? "erhu" : "violin") in keyboard range")
      }
    }
    var drill = Practice3()
    drill.play(65)
    try check(drill.matched == 0 && drill.difference == 1 && drill.hint == nil,
      "hints remain opt-in after a wrong note")
    drill.adaptive = true
    drill.requestHint("unrecognized")
    try check(drill.hint == .direction && drill.illuminated == nil, "local fallback reveals direction only")
    drill.play(67)
    try check(drill.difference == -1 && drill.illuminated == 66, "second miss can reveal one note")
    drill.hideHint()
    try check(drill.illuminated == nil && drill.difference == nil, "hide removes the hint")
    drill.play(66)
    drill.requestHint()
    drill.play(64)
    try check(drill.matched == 2 && drill.hint == nil, "hints fade at the next note")
    drill.reset(high: true)
    try check(drill.matched == 0 && drill.next == 78, "octave challenge starts independently")
    let stage = Studio(restore: false)
    stage.producing = false
    stage.select(0, 0)
    let midi = Keyboard3()
    stage.bindPerformanceMIDI(midi)
    func send(_ n: Int, _ down: Bool) {
      midi.event(mach_absolute_time(), down ? 9 : 8, 0, n, down ? 80 : 0)
    }
    let notes = stage.song.events.map(\.id)
    stage.rec = true
    stage.openPractice()
    try check(stage.practice == nil, "cannot enter practice during recording")
    stage.rec = false
    stage.openPractice()
    stage.start(true)
    stage.queuePhrase(.original)
    stage.hit(-1, 66)
    stage.hit(1, 66)
    send(66, true)
    var samples = [Float](repeating: 0, count: 4096)
    samples.withUnsafeMutableBufferPointer { stage.audio.mix.fill($0) }
    try check(!stage.running && !stage.rec && stage.practice?.matched == 0
      && stage.held.isEmpty && samples.contains { abs($0) > 0.0001 },
      "demo audible but ignores touch, computer keys and MIDI")
    stage.audio.mix.advance(to: sampleFrame(4))
    RunLoop.current.run(until: Date().addingTimeInterval(0.10))
    try check(stage.practiceTimer == nil && stage.practice?.playback == nil, "demo ends on mixer time")
    stage.auditionKey(66, answer: false)
    try check(stage.practice?.matched == 0 && stage.held.isEmpty
      && AccessiblePiano3.label(72, key: "K/Q", english: true).contains("K or Q")
      && AccessiblePiano3.label(66, key: "B", english: false).contains("升Fa"),
      "VoiceOver pitch, solfege and aliases with unscored preview")
    stage.auditionKey(66, answer: true)
    send(64, true)
    send(62, true)
    try check(stage.practice?.matched == 2, "explicit accessible answer, MIDI and overlapping press")
    send(64, false)
    for n in [62, 61] { send(n, true); send(n, false) }
    try check(stage.practice?.matched == 4, "complete the phrase with independent key presses")
    stage.practice?.rewrite()
    send(70, true)
    send(70, false)
    guard let reply = stage.practice else { throw Failure.invalid }
    let exported = try Exchange3.readMIDI(reply.midi())
    try check(reply.matched == 4 && exported.parts.flatMap(\.notes).map(\.pitch) == [66, 64, 62, 70],
      "ungraded custom ending exports a separate MIDI phrase")
    stage.practice?.rewrite(rest: true)
    guard let rest = stage.practice else { throw Failure.invalid }
    let quiet = try Exchange3.readMIDI(rest.midi())
    try check(quiet.noteCount == 3 && rest.answer?.count == 4, "last-beat rest remains silent")
    stage.queuePhrase(.answer)
    stage.pausePractice()
    stage.practice?.reset()
    send(66, true)
    stage.pausePractice(exit: true)
    try check(stage.practice == nil && stage.held.isEmpty && stage.practiceTimer == nil
      && stage.song.events.map(\.id) == notes && !stage.dirty && stage.undoStack.isEmpty,
      "practice exit releases notes, clears the lesson and leaves the project untouched")
  }

  private static func checkCompactLayout(_ check: (Bool, String) throws -> Void) throws {
    try check(
      Ruler3.bar(" 49 ", count: 57) == 48 && Ruler3.bar("512", count: 512) == 511 &&
      ["0", "-1", "58", "2.1", "", String(repeating: "9", count: 32)].allSatisfy {
        Ruler3.bar($0, count: 57) == nil
      }, "bar navigation accepts one-based numbers within the song")
    try check(
      Ruler3.labelFits(x: 35, previous: 0, width: 65) &&
      !Ruler3.labelFits(x: 34, previous: 0, width: 65) &&
      !Ruler3.labelFits(x: 36, previous: 0, width: 65), "ruler labels avoid neighbors and edges")
    let rig = GuitarRig(pedals: (0..<12).map { _ in Pedal(kind: .delay) })
    for english in [true, false] {
      let labels = BlueprintLabels3(rig: rig, english: english)
      let names = rig.edges.map(labels.cable)
      try check(names.count == 13 && Set(names).count == 13
        && names.first?.contains(english ? "Input to 1 · " : "输入 到 1 · ") == true
        && names.last?.hasSuffix(english ? " to Output" : " 到 输出") == true
        && names.allSatisfy { $0.count < 80 },
        "All 13 cables between 12 identical pedals have unique localized names")
    }
    let size = CGSize(width: 366, height: 536)
    let points = BlueprintViewport3.layout(rig, in: size)
    let boxes = points.map { BlueprintViewport3.box($0.key, at: $0.value, rig: rig) }
    let overview = BlueprintViewport3.fit(boxes, in: size)
    guard let point = points[rig.pedals[5].id.uuidString] else { throw Failure.invalid }
    let detail = BlueprintViewport3.focused(on: point, in: size, pedal: rig.pedals[5].kind.hardware.pedalSize)
    let wide = CGSize(width: 700, height: 310)
    try check(overview.overview && !detail.overview && BlueprintViewport3.jackSize >= 44,
      "a dense blueprint uses overview before revealing full-size patch targets")
    for kind in EffectKind.allCases {
      let board = GuitarRig(pedals: (0..<12).map { _ in Pedal(kind: kind) })
      let layout = BlueprintViewport3.layout(board, in: size)
      guard let center = layout[board.pedals[5].id.uuidString] else { throw Failure.invalid }
      let focus = BlueprintViewport3.focused(on: center, in: size, pedal: kind.hardware.pedalSize)
      let rotated = focus.resized(from: size, to: wide)
      let restored = rotated.resized(from: wide, to: size)
      // A fractional zoom can lose a few ULPs when pan cancels a large world offset.
      func centered(_ view: BlueprintViewport3, in frame: CGSize) -> Bool {
        let p = view.screen(center)
        let span = max(abs(center.x * view.zoom), abs(center.y * view.zoom), frame.width, frame.height)
        return abs(p.x - frame.width / 2) <= 4 * span.ulp &&
          abs(p.y - frame.height / 2) <= 4 * span.ulp && view.zoom == focus.zoom
      }
      try check(centered(focus, in: size) && centered(rotated, in: wide) && centered(restored, in: size),
        "blueprint keeps the focused pedal centered through rotation · \(kind)")
    }
  }

  @MainActor private static func checkWideLayouts(_ check: (Bool, String) throws -> Void) throws {
    let domain = "studio.sizes." + UUID().uuidString
    guard let prefs = UserDefaults(suiteName: domain) else { throw Failure.invalid }
    defer { prefs.removePersistentDomain(forName: domain) }
    let s = Studio(restore: false)
    let d = Desk3(vault: nil)
    s.desk = d
    s.enMode = true
    d.tab = 0
    d.seek(93)
    let score = d.score, revision = d.revision, focus = d.focus, cursor = d.at
    let rig = GuitarRig(pedals: (0..<12).map { _ in Pedal(kind: .delay) })
    func render<V: View>(_ content: V, _ name: String, _ size: CGSize) throws {
      try autoreleasepool {
        let view = NSHostingView(rootView: content.frame(width: size.width, height: size.height)
          .defaultAppStorage(prefs).preferredColorScheme(.dark))
        let window = NSWindow(contentRect: CGRect(origin: .zero, size: size),
          styleMask: .borderless, backing: .buffered, defer: false)
        window.contentView = view
        view.layoutSubtreeIfNeeded()
        RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        view.layoutSubtreeIfNeeded()
        guard let image = view.bitmapImageRepForCachingDisplay(in: view.bounds)
        else { throw Failure.invalid }
        view.cacheDisplay(in: view.bounds, to: image)
        guard let png = image.representation(using: .png, properties: [:]) else { throw Failure.invalid }
        try check(view.bounds.size == size && png.count > 8192, name + " renders at requested size")
        try png.write(to: URL(filePath: name + ".png"))
      }
    }
    try render(StudioClickControls3(click: .constant(StudioClick3(7, 8))), "Tempo-7-8",
      CGSize(width: 300, height: 448))
    let sizes: [(String, CGSize)] = [
      ("Tall", CGSize(width: 390, height: 844)), ("Side", CGSize(width: 667, height: 375)),
      ("Landscape", CGSize(width: 844, height: 390)), ("Cinema", CGSize(width: 2520, height: 1080)),
      ("Ultra", CGSize(width: 3200, height: 900))]
    for (name, size) in sizes {
      let layout = StudioLayout3(size: size)
      let wide = name == "Cinema" || name == "Ultra"
      let short = name == "Side" || name == "Landscape"
      let stage = StageLayout3(width: size.width, height: size.height)
      try check(layout.panoramic == wide && layout.landscape == short &&
        stage.floatingPedals == short && (!short || stage.compactBar) &&
        BlueprintViewport3.shortToolbar(in: size) == short, name + " layout breakpoints")
      if wide {
        let left = layout.editorWidth(tracks: 13)
        let strips = CGFloat(name == "Cinema" ? 9 : 13)
        let required = strips * Mixer3.stripWidth + (strips - 1) * Mixer3.spacing
        try check(left >= 740 && size.width - 60 - left >= required, name + " editor and mixer")
      }
      let canvas = CGSize(width: size.width - (short ? 12 : 24),
        height: size.height - (short ? 98 : size.width < 550 ? 220 : 146))
      for graph in [GuitarRig.crunch, .parallel, rig] {
        let points = BlueprintViewport3.layout(graph, in: canvas)
        let boxes = points.map { BlueprintViewport3.box($0.key, at: $0.value, rig: graph) }
        let camera = BlueprintViewport3.fit(boxes, in: canvas)
        let visible = boxes.allSatisfy { box in
          let a = camera.screen(box.origin)
          let b = camera.screen(CGPoint(x: box.maxX, y: box.maxY))
          let p = CGPoint(x: box.midX, y: box.midY)
          let detail = BlueprintViewport3.focused(on: p, in: canvas, pedal: box.size)
          return a.x >= 23.99 && a.y >= 23.99 && b.x <= canvas.width - 23.99 &&
            b.y <= canvas.height - 23.99 && !detail.overview &&
            abs(detail.screen(p).x - canvas.width / 2) < 0.001 &&
            abs(detail.screen(p).y - canvas.height / 2) < 0.001
        }
        try check(!boxes.isEmpty && visible, name + " fit and focus " + String(graph.pedals.count))
      }
      try render(StudioView3(s: s, d: d), name + "-Studio", size)
      if short { try render(StudioView3(s: s, d: d, editing: true), name + "-Editor", size) }
    }
    try check(d.score == score && d.revision == revision && d.focus == focus && d.at == cursor,
      "studio sizes preserve score, revision, selection and cursor")
    let keys = PianoWindow3.notes(octave: 4, window: 0, large: false, width: 1716)
    try check(keys == Array(21...108) &&
      PianoWindow3.notes(octave: 4, window: 0, large: true, width: 2400).count == 25 &&
      Instrument.fretCount(width: 1600, start: 0) == 24 &&
      Instrument.fretCount(width: 1600, start: 8) == 16, "wide piano, large keys and fret limits")
    let pads = Instrument.padZones(width: 320, height: 300)
    try check(pads.map { $0.n }.sorted() == Array(0...10) && pads.allSatisfy { pad in
      pad.rect.width >= 44 && pad.rect.height >= 44 &&
        !pads.contains { $0.n != pad.n && $0.rect.intersects(pad.rect) }
    }, "eleven distinct drum targets at least 44 points across")
    s.full = true
    s.select(0, 0)
    try render(Rack(s: s), "Side-Keys", sizes[1].1)
    try render(Rack(s: s), "Ultra-Keys", sizes[4].1)
    for english in [false, true] {
      s.enMode = english
      s.openPractice()
      s.practice?.timingEnabled = true
      s.practice?.reset(length: 5)
      s.practice?.play(66, at: 0)
      s.practice?.play(64, at: AVAudioTime.hostTime(forSeconds: 0.92))
      try render(Rack(s: s), english ? "Tall-Timing-EN" : "Tall-Timing-ZH", sizes[0].1)
      s.pausePractice(exit: true)
    }
    s.select(1, 0)
    try render(Rack(s: s), "Landscape-Guitar", sizes[2].1)
    for (track, name) in [(6, "Harp"), (7, "Guzheng"), (guqinIndex3, "Guqin"), (2, "Bass")] {
      s.select(track, 0)
      try render(Rack(s: s), "Strings-" + name, CGSize(width: 960, height: 540))
      if track == 6 { try render(Rack(s: s), "Tall-Harp", sizes[0].1) }
    }
    s.select(9, 0)
    try render(Rack(s: s), "Tall-Strings", sizes[0].1)
    s.select(1, 0)
    s.song.rig = rig
    try render(Blueprint(s: s), "Side-Blueprint", sizes[1].1)
    try render(Blueprint(s: s), "Ultra-Blueprint", sizes[4].1)
    try check(s.song.rig == rig && s.held.isEmpty && !s.dirty, "screen sizes preserve pedal wiring")
  }

  @MainActor static func main() throws {
    func check(_ value: Bool, _ name: String) throws {
      if !value { throw OpusError("FAILED " + name) }
      print("PASS", name)
      fflush(stdout)
    }
    try checkStudioClick(check)
    if CommandLine.arguments.contains("--tempo-click") {
      try checkPhraseRecording(check)
      return
    }
    _ = NSApplication.shared
    if CommandLine.arguments.contains("--strings") {
      try StringCheck3.run(check)
      try StringCheck3.window(check)
      try checkWideLayouts(check)
      return
    }
    if CommandLine.arguments.contains("--sizes") {
      try checkWideLayouts(check)
      return
    }
    let root = URL(filePath: FileManager.default.currentDirectoryPath)
    let folder = root.appending(path: "test-" + UUID().uuidString)
    let store = Vault3(folder)
    defer { try? FileManager.default.removeItem(at: folder) }
    let s = Studio(restore: false)
    let d = Desk3(vault: nil)
    s.desk = d
    if CommandLine.arguments.contains("--serve") {
      guard let socketDir = ProcessInfo.processInfo.environment["BANDROOM_SOCKET_DIR"] else {
        throw Failure.invalid
      }
      try LiveControl.shared.start(s)
      defer { LiveControl.shared.stop() }
      let deadline = Date().addingTimeInterval(30)
      while Date() < deadline && !FileManager.default.fileExists(atPath: socketDir + "/stop") {
        RunLoop.current.run(until: Date().addingTimeInterval(0.05))
      }
      return
    }
    try checkCompactLayout(check)
    let boundary = folder.appending(path: "limits")
    let savedScore = Opus()
    let bytes = try savedScore.data3()
    let limited = Vault3(boundary, byteLimit: bytes.count)
    try limited.store(savedScore)
    var edited = savedScore
    edited.title += " + one edit"
    for version in [false, true] {
      var refused = false
      do { try limited.store(edited, version: version) } catch is OpusError { refused = true }
      let remaining = try Data(contentsOf: limited.current)
      try check(refused && remaining == bytes && limited.load()?.0 == savedScore
        && limited.versions().isEmpty && edited.title.hasSuffix("one edit"),
        "Reject oversized save before rotation or version creation (version=\(version))")
    }
    try checkPhraseRecording(check)
    try checkWAVTail(check)
    try checkPianoHints(check)
    try checkTempoBridge(check)
    try checkStageMIDI(check)
    try StringCheck3.run(check)
    try checkPractice(check)
    try checkIntervals(check)
    try checkBarEdits(check)
    try check(
      d.score.noteCount == 1249 && d.score.parts.count == 13 && d.score.parts[0].zones.count == 16
        && !d.score.impulses[1].isEmpty, "demo media")
    var project = Opus()
    project.bars = [
      Bar3(n: 3, d: 4, bpm: 20, endBPM: 320), Bar3(n: 6, d: 8, bpm: 320, endBPM: 20),
      Bar3(n: 7, d: 8, bpm: 101, endBPM: 101),
    ]
    let clock = project.clock
    for i in 0...10000 {
      let q = clock.length * Double(i) / 10000
      guard abs(clock.beat(clock.seconds(q)) - q) < 1e-8 else { throw Failure.invalid }
    }
    try check(
      clock.length == 9.5,
      "10001 beat/second round trips with accelerando, rallentando and 3 meters")
    let old = try Song.read(Data(contentsOf: root.appending(path: "Yanyu.json")))
    let converted = try Opus.from(old).checked()
    try check(converted.noteCount == 1249 && !converted.rooms.isEmpty, "legacy hall cues and notes")
    let cloned = try project.scripted(
      """
      const a=studio.add("吉他","Lead")
      studio.note(a,[60,64,67],0,1/3,87,"vibrato")
      const b=studio.clone(a,"Rhythm")
      studio.mix(a,{pan:-0.7});studio.mix(b,{pan:0.7})
      studio.rig(a,1);studio.rig(b,2)
      studio.curve(b,"expression",[[0,0.4],[2,1]],"smooth")
      """)
    try check(
      cloned.parts[1].rig != cloned.parts[2].rig && cloned.noteCount == 6
        && cloned.parts[1].id != cloned.parts[2].id, "JS guitar independence")
    try check(abs(cloned.parts[2].value("expression", at: 1) - 0.7) < 0.0001, "automation midpoint")
    try store.store(project)
    try store.store(cloned)
    try store.store(cloned, version: true)
    try check(
      store.load()?.0 == cloned && store.versions().count == 2, "atomic save + named version")
    try Data("bad".utf8).write(to: store.current)
    try check(store.load()?.0 == project, "corrupt session recovery")
    try store.store(cloned)
    let recoveredBackup = try Opus.read(Files3.read(store.backup))
    try check(recoveredBackup == project, "corruption never rotates over a valid backup")
    let queueStore = Vault3(folder.appending(path: "desk-switch"))
    let switching = Desk3(vault: queueStore)
    let gate = DispatchSemaphore(value: 0)
    queueStore.io.async { _ = gate.wait(timeout: .now() + 3) }
    switching.install(project)
    let begin = ProcessInfo.processInfo.systemUptime
    switching.save(leavingDesk: true)
    let elapsed = ProcessInfo.processInfo.systemUptime - begin
    gate.signal()
    queueStore.io.sync {}
    try check(elapsed < 1 && queueStore.load()?.0 == project, "switch desks without waiting for the disk")
    switching.install(cloned)
    switching.save(leavingDesk: true)
    switching.install(project)
    switching.save(now: true)
    try check(queueStore.load()?.0 == project, "background flush on Stage persists the latest revision")
    let status = try d.remote(["action": "studioStatus"])
    let edit: [String: Any] = ["op": "mix", "track": 0, "channel": "volume", "value": 0.35]
    var msg: [String: Any] = [
      "action": "studioPreview", "revision": status["revision"]!, "edits": [edit],
    ]
    let vol = d.part.volume
    _ = try d.remote(msg)
    try check(d.part.volume == vol, "preview leaves project unchanged")
    msg["action"] = "studioApply"
    _ = try d.remote(msg)
    try check(d.part.volume == 0.35, "commit patch")
    var rejected = false
    do { _ = try d.remote(msg) } catch { rejected = true }
    try check(rejected, "stale revision refused")
    d.history(false)
    try check(d.part.volume == vol, "batch undo")
    d.history(true)
    try check(d.part.volume == 0.35, "batch redo")
    d.history(false)
    var bad = cloned
    bad.parts[2].volume = 2.5
    d.install(bad)
    try check(!d.error.isEmpty && d.part.volume == vol, "invalid changes are atomic")
    d.error = ""
    if CommandLine.arguments.contains("--silent-probe") {
      var blank = Opus()
      blank.bars = [Bar3()]
      d.install(blank)
      let start = Date()
      d.bounce("play")
      var advanced = false
      while Date().timeIntervalSince(start) < 5 {
        RunLoop.current.run(until: Date().addingTimeInterval(0.05))
        if d.at > 0.25 {
          advanced = true
          break
        }
        if d.progress == nil && !d.playing { break }
      }
      print("SILENT DEVICE PROBE", advanced, d.at, d.hint, d.error)
      d.stop()
    }
    if CommandLine.arguments.contains("--themes") {
      try checkWideLayouts(check)
      try checkWorkspaceTitle(check)
      // Keep one hosting view alive through multiple changes. Use isolated preferences
      // so a desktop run never touches the user's chosen palette.
      let domain = "studio.test." + UUID().uuidString
      guard let prefs = UserDefaults(suiteName: domain) else { throw Failure.invalid }
      defer { prefs.removePersistentDomain(forName: domain) }
      try check(StudioSkin.initial == .candy && StudioSkin.initial.dockImageName == nil
        && StudioSkin.initial.alternateIconName == nil, "Candy Purple is the primary app icon")
      func luminance(_ color: Color) throws -> Double {
        guard let rgb = NSColor(color).usingColorSpace(.sRGB) else { throw Failure.invalid }
        func channel(_ c: CGFloat) -> Double {
          let v = Double(c)
          return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(rgb.redComponent) + 0.7152 * channel(rgb.greenComponent)
          + 0.0722 * channel(rgb.blueComponent)
      }
      try check(Set(StudioSkin.allCases.map(\.titleInk)).count == StudioSkin.allCases.count,
        "Distinct title colors across all themes")
      for skin in StudioSkin.allCases {
        let ink = try luminance(skin.titleInk)
        let ratios = try [skin.base, skin.panel, skin.surface].map { background in
          let value = try luminance(background)
          return (max(ink, value) + 0.05) / (min(ink, value) + 0.05)
        }
        try check(ratios.allSatisfy { $0 >= 4.5 }, "Title contrast " + skin.rawValue)
      }
      let others = StudioSkin.allCases.filter { $0 != .initial }
      try check(Set(others.compactMap(\.dockImageName)).count == others.count
        && Set(others.compactMap(\.alternateIconName)).count == others.count,
        "Every other skin has a distinct dock and mobile icon")
      let catalog = root.appending(path: "Icons.xcassets")
      var icons = Set<Data>()
      for file in ["Mobile.png", "icon_16x16.png", "icon_512x512.png"] {
        let url = catalog.appending(path: "AppIcon.appiconset").appending(path: file)
        let bytes = try Data(contentsOf: url)
        try check(NSImage(data: bytes) != nil && icons.insert(bytes).inserted, "Primary rabbit icon " + file)
      }
      for theme in others {
        for path in [theme.dockImageName! + ".imageset", theme.alternateIconName! + ".appiconset"] {
          let file = catalog.appending(path: path).appending(path: "Icon.png")
          let bytes = try Data(contentsOf: file)
          try check(NSImage(data: bytes) != nil && icons.insert(bytes).inserted, "Distinct readable icon " + path)
        }
      }
      d.tab = 2
      d.seek(93)
      let savedLanguage = s.enMode
      defer { s.enMode = savedLanguage }
      s.enMode = false
      try check(tr("钢琴") == "钢琴" && s.name(0) == "钢琴", "Simplified Chinese on both desks")
      s.enMode = true
      try check(tr("钢琴") == "Piano" && s.name(0) == "Piano" && tr(d.score.title) == "Jiangyue",
        "English on both desks")
      try check(tr("我的乐曲 1") == "我的乐曲 1", "custom titles preserved")
      let score = d.score, revision = d.revision, focus = d.focus, cursor = d.at
      let undo = d.undo, redo = d.redo
      func exercise<V: View>(_ scene: V, _ label: String, _ width: Double, _ height: Double) throws {
        let view = NSHostingView(rootView: scene.frame(width: width, height: height)
          .defaultAppStorage(prefs).preferredColorScheme(.dark))
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height),
          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Bunla Studio"
        window.contentView = view
        // Prime native controls, fonts and SwiftUI's first layout. The first and
        // last reference frames must both follow a light-to-dark transition.
        func settle(_ skin: StudioSkin) {
          prefs.set(skin.rawValue, forKey: StudioSkin.key)
          window.appearance = NSAppearance(named: skin.isLight ? .aqua : .darkAqua)
          for _ in 0..<4 {
            RunLoop.current.run(until: Date().addingTimeInterval(0.20))
            view.layoutSubtreeIfNeeded()
          }
        }
        prefs.removeObject(forKey: StudioSkin.key)
        RunLoop.current.run(until: Date().addingTimeInterval(0.35))
        view.layoutSubtreeIfNeeded()
        try check(window.backgroundColor.usingColorSpace(.sRGB) == NSColor(StudioSkin.candy.base)
          .usingColorSpace(.sRGB), label + " starts purple without a saved preference")
        settle(.mint)
        var images: [[Int]] = []
        let palettes = StudioSkin.allCases
        for skin in palettes + [.classic] {
          settle(skin)
          guard prefs.string(forKey: StudioSkin.key) == skin.rawValue else { throw Failure.invalid }
          try check(window.titlebarAppearsTransparent && window.titlebarSeparatorStyle == .none
            && window.backgroundColor.usingColorSpace(.sRGB) == NSColor(skin.base).usingColorSpace(.sRGB)
            && window.standardWindowButton(.closeButton) != nil,
            label + " native window and title bar " + skin.rawValue)
          let titles = window.titlebarAccessoryViewControllers.compactMap { $0 as? StudioTitle3 }
          try check(titles.count == 1 && window.titleVisibility == .hidden && window.title == "Bunla Studio"
            && titles[0].label.stringValue == window.title && titles[0].layoutAttribute == .left
            && titles[0].label.textColor?.usingColorSpace(.sRGB) == NSColor(skin.titleInk).usingColorSpace(.sRGB)
            && titles[0].view.bounds.contains(titles[0].label.frame),
            label + " one legible title with native window identity " + skin.rawValue)
          guard let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds) else {
            throw Failure.invalid
          }
          view.cacheDisplay(in: view.bounds, to: bitmap)
          do {
            let name = label + "-" + (images.count == palettes.count ? "restored" : skin.rawValue) + ".png"
            try bitmap.representation(using: .png, properties: [:])?.write(
              to: root.appending(path: name))
          }
          var samples: [Int] = []
          // Narrow keyboards have large intentionally monochrome key faces.
          // Sample the surrounding rails and controls at a finer resolution.
          let small = width < 500
          for y in stride(from: 5, to: bitmap.pixelsHigh, by: small ? 9 : 29) {
            for x in stride(from: 4, to: bitmap.pixelsWide, by: small ? 11 : 31) {
              guard let c = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else {
                throw Failure.invalid
              }
              samples += [c.redComponent, c.greenComponent, c.blueComponent].map { Int($0 * 255) }
            }
          }
          images.append(samples)
          try check(d.score == score && d.revision == revision && d.focus == focus && d.at == cursor
            && d.undo == undo && d.redo == redo && d.tab == 2, label + " preserved the session")
        }
        func changed(_ a: Int, _ b: Int) -> Double {
          let lhs = images[a], rhs = images[b]
          guard !lhs.isEmpty && lhs.count == rhs.count else { return 0 }
          // Count pixels, not channels. A hue change can preserve a channel.
          var delta = 0
          for offset in stride(from: 0, to: lhs.count, by: 3) {
            if (offset..<(offset + 3)).contains(where: { abs(lhs[$0] - rhs[$0]) > 12 }) { delta += 1 }
          }
          return Double(delta) / Double(lhs.count / 3)
        }
        for i in palettes.indices {
          for j in 0..<i {
            try check(changed(i, j) > 0.045, label + " distinct: " + palettes[i].rawValue
              + " / " + palettes[j].rawValue)
          }
        }
        // A native scroller or font rasterization can move individual pixels.
        // Compare the restored RGB distributions too, independently of position.
        func colorDistance(_ a: Int, _ b: Int) -> Double {
          func channels(_ i: Int) -> [Int] {
            (0..<3).flatMap { c in
              stride(from: c, to: images[i].count, by: 3).map { images[i][$0] }.sorted()
            }
          }
          let differences = zip(channels(a), channels(b)).map { abs($0 - $1) }
          return Double(differences.reduce(0, +)) / Double(max(1, differences.count))
        }
        let last = palettes.count
        let restored = colorDistance(0, last)
        let nearestOther = (1..<last).map { colorDistance($0, last) }.min() ?? 0
        print(label, "restore delta", restored, "nearest other", nearestOther, "pixel shift", changed(0, last))
        try check(images[0].count == images[last].count && restored < 4 && restored < nearestOther,
          label + " original palette restored")
      }
      try exercise(StudioView3(s: s, d: d), "Studio", 1410, 975)
      try exercise(StudioView3(s: s, d: d), "Compact", 390, 825)
      s.select(0, 0)
      prefs.set(true, forKey: Instrument.keyHintsPreference)
      try exercise(Rack(s: s), "Keys", 1380, 920)
      s.full = true
      s.enMode = false
      try exercise(Rack(s: s), "SplitKeys", 390, 424)
      s.enMode = true
      prefs.set(true, forKey: "bandroom.piano.focus")
      try exercise(Rack(s: s), "FocusedKeys", 390, 424)
      prefs.removeObject(forKey: "bandroom.piano.focus")
      s.full = false
      prefs.set(false, forKey: Instrument.keyHintsPreference)
      try check(s.track == 0 && s.held.isEmpty && !s.dirty, "piano hints preserved the session")
      if CommandLine.arguments.contains("--preview") {
        s.select(1, 0)
        try exercise(Rack(s: s), "Stage", 1380, 920)
      }
    }
    if CommandLine.arguments.contains("--preview") {
      s.enMode = true
      func capture(_ file: String, _ width: Double = 1410, _ height: Double = 975) throws {
        let size = NSSize(width: width, height: height)
        let view = NSHostingView(
          rootView: StudioView3(s: s, d: d).frame(width: width, height: height)
            .preferredColorScheme(.dark))
        let win = NSWindow(
          contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless],
          backing: .buffered, defer: false)
        win.contentView = view
        view.layoutSubtreeIfNeeded()
        RunLoop.current.run(until: Date().addingTimeInterval(0.48))
        let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
        view.cacheDisplay(in: view.bounds, to: bitmap)
        try bitmap.representation(using: .png, properties: [:])!.write(
          to: root.appending(path: file + ".png"))
      }
      d.seek(93)
      for (i, name) in [
        "Notes", "Automation", "Mixer", "Tempo", "Wave", "Tones", "Space", "Master",
      ].enumerated() {
        if i == 4 {
          var copy = d.score
          try copy.loadAudio(
            Data(contentsOf: root.appending(path: "Zheng57.wav")), "古筝", kind: "clip",
            index: 0, at: 93)
          d.install(copy)
        }
        if i == 1 {
          d.change { p in
            for (q, v) in [
              (0.0, 0.52), (30, 0.74), (65, 0.57), (92, 0.71), (148, 0.48), (191, 0.79),
              (225, 0.42),
            ] { p.point("volume", Knot3(beat: q, value: v, shape: "smooth")) }
          }
        }
        d.tab = i
        try capture(name)
        if i == 4 || i == 1 { d.history(false) }
      }
      d.tab = 0
      try capture("Compact", 390, 825)
      print("PASS snapshots")
    }
  }
}
