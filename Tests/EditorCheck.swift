import SwiftUI

#if !BUNLA_DEBUG_SUITES
@main
#endif
@MainActor struct EditorCheck {
  static func check(_ pass: Bool, _ label: String) throws {
    guard pass else { throw OpusError("Failed " + label) }
    print("PASS", label)
    fflush(stdout)
  }
  static func guide(_ marked: String) -> StrudelGuide3 {
    let pieces = marked.components(separatedBy: "|")
    return StrudelGuide3.guide(pieces.joined(), NSRange(location: pieces[0].utf16.count, length: 0))
  }
  static func studyTracks() throws {
    try importedTracks()
    var baseline = Opus()
    baseline.bars = [Bar3(n: 3, d: 8, bpm: 90, endBPM: 105, label: "Original")]
    baseline.parts[0].notes = [Tone3(pitch: 62, start: 0, duration: 1)]
    let desk = Desk3(exercise: baseline)
    desk.sheet = .liveScore
    desk.at = 0.25
    let revision = desk.revision
    let wire = """
      {"id":"unit-test","title":"练习","voice":"guitar","startBar":2,"endBar":3,"notes":[
        {"pitch":48,"start":0.25,"duration":0.5,"velocity":87},
        {"pitch":50,"start":1.25,"duration":0.75,"velocity":100}]}
      """
    func draft(_ text: String) throws -> StudyDraft3 {
      try StudyDraft3(text, desk: desk, revision: revision, stageReady: true)
    }
    let proposal = try draft(wire)
    try check(desk.score == baseline && desk.at == 0.25 && !desk.canUndo && proposal.summary.contains("练习"),
      "Study preview and cancellation never change the original track or playhead")
    for (from, to) in [("unit-test", "../bad"), ("guitar", "drums"), ("Bar\":2", "Bar\":4"),
                       ("48", "30"), ("87", "0"), ("1.25", "0.5"), ("0.75", "0.0"), ("1.25", "4096")] {
      try check((try? draft(wire.replacingOccurrences(of: from, with: to))) == nil,
        "Reject malformed, overlapping or out-of-range study data: \(to)")
    }
    try check((try? draft(String(repeating: " ", count: 65537) + wire)) == nil,
      "Limit incoming tracks before decoding")
    func rejected(_ stageReady: Bool = true) -> Bool {
      (try? proposal.apply(to: desk, stageReady: stageReady)) == nil
    }
    try check(rejected(false), "Refuse study adoption while Stage is recording")
    desk.saving = true
    try check(rejected(), "Refuse study adoption during export")
    desk.saving = false
    desk.progress = 0.5
    try check(rejected(), "Refuse study adoption while rendering")
    desk.progress = nil
    desk.sheet = .capture
    try check(rejected() && desk.score == baseline && !desk.canUndo, "Reject a dismissed study sheet")
    desk.sheet = .liveScore
    try proposal.apply(to: desk, stageReady: true)
    let changed = desk.score
    try check(changed.parts.count == 2 && changed.parts.first == baseline.parts.first &&
      changed.bars == baseline.bars + [Bar3(n: 3, d: 8, bpm: 105, endBPM: 105)] &&
      desk.part.instrument == 1 && desk.part.notes.map(\.start) == [0.25, 1.25] &&
      desk.part.notes.map(\.velocity) == [87, 100] && desk.at == 0 && rejected(),
      "Append a study once, retaining pickup offsets, existing notes, meter and end tempo")
    desk.history(false)
    try check(desk.score == baseline && desk.at == 0.25 && !desk.canUndo && desk.canRedo && rejected(),
      "Single undo restores the study source project and invalidates the draft")
    desk.history(true)
    try check(desk.score == changed, "Redo recreates the confirmed study")
    try studyPlacement(baseline, wire)
    let resume = #"{"v":1,"id":"unit-test","inst":"piano","bar":0,"loop":1,"speed":0.75,"private":"blocked"}"#
    try check(StudyResume3.sanitized(resume)?.contains("blocked") == false &&
      StudyResume3.sanitized(resume.replacingOccurrences(of: "0.75", with: "9")) == nil &&
      StudyResume3.sanitized(resume.replacingOccurrences(of: "unit-test", with: "../bad")) == nil &&
      StudyResume3.sanitized(String(repeating: " ", count: 513) + resume) == nil,
      "Local practice preferences retain only bounded repertoire settings")
    func recalled(_ bar: Int, _ loop: Int) -> StudyResume3? {
      let value = #"{"v":1,"id":"twinkle","inst":"guitar","bar":\#(bar),"loop":\#(loop),"speed":0.75}"#
      guard let clean = StudyResume3.sanitized(value) else { return nil }
      return try? JSONDecoder().decode(StudyResume3.self, from: Data(clean.utf8))
    }
    let phrase = recalled(2, 6)
    try check(phrase?.bar == 2 && phrase?.loop == 6 && phrase?.speed == 0.75 && phrase?.inst == "guitar" &&
      recalled(0, 512)?.loop == 512 && recalled(511, 1)?.loop == 1 && recalled(511, 0)?.loop == 0,
      "A–B bookmarks retain the first bar and count, including the final host bar")
    try check(recalled(1, 512) == nil && recalled(511, 2) == nil && recalled(512, 0) == nil &&
      recalled(0, -1) == nil && recalled(Int.min, 1) == nil && recalled(1, Int.max) == nil,
      "Reject invalid practice bounds without overflow or clamping")
    func bookmarks(_ count: Int) -> String {
      let rows = (1...count).map { resume.replacingOccurrences(of: "unit-test", with: "piece-\($0)") }
      return #"{"v":2,"items":[\#(rows.joined(separator: ","))]}"#
    }
    let stored = StudyResume3.sanitized(bookmarks(200))
    try check(stored?.contains("piece-200") == true && stored?.contains("blocked") == false &&
      StudyResume3.sanitized(bookmarks(2).replacingOccurrences(of: #""loop":1"#, with: #""loop":6"#)) != nil &&
      StudyResume3.sanitized(bookmarks(201)) == nil &&
      StudyResume3.sanitized(bookmarks(2).replacingOccurrences(of: "piece-2", with: "piece-1")) == nil &&
      StudyResume3.sanitized(bookmarks(2).replacingOccurrences(of: "piece-2", with: "../bad")) == nil,
      "Studio keeps one validated position per work for the entire offline catalog")
  }

  private static func studyPlacement(_ original: Opus, _ wire: String) throws {
    var mixed = original
    mixed.bars.append(Bar3(n: 5, d: 8, bpm: 105, endBPM: 113, label: "Ramp"))
    func preview(_ desk: Desk3) throws -> StudyDraft3 {
      desk.sheet = .liveScore
      return try StudyDraft3(wire, desk: desk, revision: desk.revision, stageReady: true)
    }
    let desk = Desk3(exercise: mixed)
    desk.at = 0.25
    let draft = try preview(desk)
    let inside = try draft.placement(atBar: 2)
    let appended = try draft.placement(atBar: 3)
    try check(draft.targets == 1...3 && inside.beat == 1.5 && inside.extra == 0 &&
      appended.beat == 4 && appended.extra == 1 && desk.score == mixed && !desk.canUndo && desk.at == 0.25,
      "Previewing mixed meters and cancelling never extends the arrangement")
    for bar in [Int.min, 0, 4, Int.max] {
      try check((try? draft.apply(to: desk, stageReady: true, atBar: bar)) == nil &&
        desk.score == mixed && desk.at == 0.25 && !desk.canUndo,
        "Never clamp an invalid destination to a real bar: \(bar)")
    }
    desk.playing = true
    try check((try? draft.apply(to: desk, stageReady: true, atBar: 2)) == nil && desk.playing &&
      !desk.canUndo, "Playback starting during confirmation prevents insertion")
    desk.playing = false
    try draft.apply(to: desk, stageReady: true, atBar: 2)
    try check(desk.score.bars == mixed.bars && desk.score.parts.first == mixed.parts.first &&
      desk.part.notes.map(\.start) == [1.75, 2.75] && desk.at == 1.5 && desk.focus == desk.score.parts.last?.id,
      "An in-project study starts after the actual 3/8 bar and keeps the pickup")
    desk.history(false)
    let fresh = try preview(desk)
    try fresh.apply(to: desk, stageReady: true, atBar: 3)
    let inserted = desk.score
    try check(inserted.bars == mixed.bars + [Bar3(n: 5, d: 8, bpm: 113, endBPM: 113)] &&
      desk.part.notes.map(\.start) == [4.25, 5.25] && desk.at == 4 && desk.focus == inserted.parts.last?.id &&
      (try? fresh.apply(to: desk, stageReady: true, atBar: 3)) == nil,
      "Append once, continuing the last meter and its final tempo without copying the label")
    desk.history(false)
    try check(desk.score == mixed && desk.focus == mixed.parts[0].id && desk.at == 0.25 &&
      !desk.canUndo && desk.canRedo, "One undo restores the original tracks, bars, focus and playhead")
    desk.history(true)
    try check(desk.score == inserted && desk.focus == inserted.parts.last?.id && desk.at == 4,
      "Redo restores the appended study and its destination")
    let stale = try preview(desk)
    try desk.commit(.loop(BarLoop3(first: 1, count: 1)))
    try check((try? stale.apply(to: desk, stageReady: true, atBar: 2)) == nil && desk.score == inserted,
      "A transport edit invalidates the destination even if the score is unchanged")

    var full = original
    full.bars = Array(repeating: Bar3(n: 3, d: 8, bpm: 120, endBPM: 120), count: 512)
    let capped = Desk3(exercise: full)
    let limit = try preview(capped)
    try check(limit.targets.upperBound == 512 && (try? limit.placement(atBar: 511))?.extra == 0 &&
      (try? limit.placement(atBar: 512)) == nil && (try? limit.placement(atBar: 513)) == nil &&
      (try? limit.apply(to: capped, stageReady: true, atBar: 512)) == nil &&
      capped.score == full && !capped.canUndo, "A full timeline permits only placements that fit in 512 bars")
    full.bars = Array(repeating: Bar3(n: 4, d: 4, bpm: 60, endBPM: 60), count: 225)
    let timed = Desk3(exercise: full)
    let duration = try preview(timed)
    try check((try? duration.placement(atBar: 225))?.extra == 0 &&
      (try? duration.placement(atBar: 226)) == nil && !timed.canUndo,
      "Reject a 15-minute overflow before confirming")
  }

  private static func importedTracks() throws {
    var original = Opus()
    original.bars = [
      Bar3(n: 3, d: 8, bpm: 90, endBPM: 105),
      Bar3(n: 5, d: 8, bpm: 105, endBPM: 113, label: "Ramp"),
    ]
    original.parts[0].solo = true
    original.parts[0].notes = [Tone3(pitch: 62, start: 0, duration: 1)]
    let desk = Desk3(exercise: original)
    desk.sheet = .liveScore
    desk.at = 0.25
    let revision = desk.revision
    func preview(_ text: String, ready: Bool = true) throws -> StudyDraft3 {
      try StudyDraft3(imported: text, desk: desk, revision: desk.revision, stageReady: ready)
    }
    let amp = FXGraph3.Node(id: 1, kind: .amp, a: 0, values: [0.35, 0.5, 0.6])
    let board = FXPreset3(name: "Test amp", graph: .init(nodes: [amp], output: 1), bypass: false)
    let boardJSON = String(decoding: try board.encoded(), as: UTF8.self)
    let take = """
      {"kind":"bunla.play.take","version":1,"voice":"piano","bpm":120,"notes":[
        {"pitch":60,"start":0.125,"duration":0.5,"velocity":32},
        {"pitch":64,"start":0.125,"duration":0.75,"velocity":112},
        {"pitch":60,"start":1.125,"duration":0.25,"velocity":82}],
       "sustain":[{"beat":0,"value":0,"shape":"hold"},{"beat":0.25,"value":1,"shape":"hold"},
                  {"beat":3.75,"value":0,"shape":"hold"}],"board":\(boardJSON)}
      """
    let draft = try preview(take)
    let target = try draft.placement(atBar: 2)
    try check(target.beat == 1.5 && target.extra == 1 && desk.score == original && !desk.canUndo &&
      draft.summary.contains(board.name) &&
      (draft.summary.contains("独奏") || draft.summary.lowercased().contains("solo")),
      "Play preview warns about solo and counts the pedal tail without changing the project")
    for (from, to) in [
      ("bunla.play.take", "unknown"), ("piano", "unknown"), (#""version":1"#, #""version":2"#),
      (#""bpm":120"#, #""bpm":221"#), (#""bpm":120"#, #""bpm":120,"path":"private""#),
      (#""pitch":64"#, #""pitch":109"#), (#""velocity":32"#, #""velocity":0"#),
      (#""velocity":32"#, #""velocity":32,"clip":"audio""#), (#""duration":0.5"#, #""duration":0"#),
      (#""start":1.125"#, #""start":0.1"#), (#""start":1.125"#, #""start":256"#),
      (#""beat":0.25"#, #""beat":0"#), (#""beat":3.75,"value":0"#, #""beat":3.75,"value":1"#),
      (#""beat":3.75"#, #""beat":257"#), (#""beat":0.25"#, #""beat":0.25,"cc":64"#),
      (#""value":1"#, #""value":0.5"#), ("hold", "linear"), (#""output":1"#, #""output":99"#),
    ] {
      let bad = take.replacingOccurrences(of: from, with: to)
      try check(bad != take && (try? preview(bad)) == nil, "Reject invalid Play input \(to)")
    }
    try check((try? preview(String(repeating: " ", count: 1_048_577) + take)) == nil &&
      (try? preview(take, ready: false)) == nil &&
      (try? draft.apply(to: desk, stageReady: false, atBar: 2)) == nil &&
      (try? draft.apply(to: desk, stageReady: true, atBar: 0)) == nil &&
      desk.score == original && desk.at == 0.25 && desk.revision == revision && !desk.canUndo,
      "Rejected input, recording and invalid placement preserve the open project and history")

    try draft.apply(to: desk, stageReady: true, atBar: 2)
    let placed = desk.score, part = desk.part
    try check(placed.parts.count == 2 && placed.parts.first == original.parts.first && !part.solo &&
      placed.bars == original.bars + [Bar3(n: 5, d: 8, bpm: 113, endBPM: 113)] &&
      part.instrument == 0 && part.board == board && placed.version == 4 && desk.at == 1.5,
      "Import one board track without changing existing solo, meter or tempo ramps")
    try check(part.notes.map(\.pitch) == [60, 64, 60] && part.notes.map(\.start) == [1.625, 1.625, 2.625] &&
      part.notes.map(\.velocity) == [32, 112, 82] && part.notes.map(\.duration) == [0.5, 0.75, 0.25],
      "Keep the leading rest, simultaneous chord, re-strike, velocities and physical key lengths")
    let pedal = [Knot3(beat: 1.5, value: 0, shape: "hold"), Knot3(beat: 1.75, value: 1, shape: "hold"),
      Knot3(beat: 5.25, value: 0, shape: "hold")]
    try check(part.curves["sustain"] == pedal && (try? Opus.read(placed.data3())) == placed &&
      (try? draft.apply(to: desk, stageReady: true)) == nil,
      "Shift CC64 with the notes, persist its release and reject a duplicate confirmation")
    desk.history(false)
    try check(desk.score == original && desk.at == 0.25 && desk.focus == original.parts[0].id &&
      !desk.canUndo && desk.canRedo, "One undo removes the take, effect board and pedal extension")
    desk.history(true)
    try check(desk.score == placed && desk.focus == part.id && desk.at == 1.5,
      "Redo restores the exact imported notes, board and destination")
    desk.history(false)

    let selected = """
      {"kind":"bunla.score.part","version":1,"voice":"piano","name":"Layer","notes":[
        {"pitch":60,"start":0,"duration":1,"velocity":90},
        {"pitch":64,"start":0,"duration":0.5,"velocity":75}]}
      """
    let selection = try preview(selected)
    let extraField = selected.replacingOccurrences(of: #""name":"Layer""#, with: #""name":"Layer","bpm":120"#)
    try check((try? preview(selected.replacingOccurrences(of: "Layer", with: ""))) == nil &&
      (try? preview(extraField)) == nil &&
      desk.score == original && desk.canRedo, "Invalid selected parts cannot discard the redo branch")
    try selection.apply(to: desk, stageReady: true, atBar: 2)
    try check(desk.part.name.contains("Layer") && desk.part.instrument == 0 &&
      desk.part.notes.map(\.start) == [1.5, 1.5] && desk.part.notes.map(\.velocity) == [90, 75] &&
      desk.part.board == nil && desk.part.curves.isEmpty && desk.score.version == 3 && !desk.canRedo,
      "A selected polyphonic part needs no Play metadata and retains its name and dynamics")
    desk.history(false)
    let kit = """
      {"kind":"bunla.play.take","version":1,"voice":"drums","bpm":96,"sustain":[],"notes":[
        {"pitch":36,"start":0,"duration":0.25,"velocity":90},
        {"pitch":42,"start":0,"duration":0.25,"velocity":64}]}
      """
    try check((try? preview(kit.replacingOccurrences(of: "36", with: "0"))) == nil,
      "Reject an internal drum index on the MIDI wire")
    let pads = kit.replacingOccurrences(of: #""pitch":36"#, with: #""pitch":45"#)
      .replacingOccurrences(of: #""pitch":42"#, with: #""pitch":48"#)
    let drumsDraft = try preview(pads)
    try check(drumsDraft.summary.contains("鼓位") || drumsDraft.summary.contains("pads"),
      "Warn when Play drum pads map to the nearest available native sounds")
    try drumsDraft.apply(to: desk, stageReady: true)
    try check(desk.part.notes.map(\.pitch) == [7, 3], "Play low and high tom pads enter native Studio")
    desk.history(false)
    try preview(kit).apply(to: desk, stageReady: true)
    try check(desk.part.instrument == 3 && desk.part.notes.map(\.pitch) == [0, 2] &&
      desk.part.board == nil && desk.score.version == 3, "Translate drum MIDI pitches exactly once")
    desk.history(false)
    let stale = try preview(take)
    try desk.commit(.loop(BarLoop3(first: 1, count: 1)))
    try check((try? stale.apply(to: desk, stageReady: true, atBar: 2)) == nil && desk.score == original,
      "A changed transport invalidates an imported take before adoption")

    // A valid standalone board must still fit alongside all existing tracks.
    let delays = (1...16).map {
      FXGraph3.Node(id: $0, kind: .delay, a: $0 - 1, values: [0.3, 0.4, 0.2])
    }
    let chain = FXPreset3(name: "Echo", graph: .init(nodes: delays, output: 16), bypass: true)
    var full = original
    full.parts = (1...4).map { Part3(name: "Echo \($0)", instrument: 0, board: chain) }
    let capped = Desk3(exercise: full)
    capped.sheet = .liveScore
    let extra = take.replacingOccurrences(of: boardJSON, with: String(decoding: try chain.encoded(), as: UTF8.self))
    try check((try? StudyDraft3(imported: take, desk: capped, revision: capped.revision, stageReady: true)) != nil &&
      (try? StudyDraft3(imported: extra, desk: capped, revision: capped.revision, stageReady: true)) == nil &&
      capped.score == full && !capped.canUndo, "Enforce the project delay budget before confirming a Play take")
  }

  static func compareRigs() throws {
    let desk = Desk3(vault: nil)
    var score = Opus()
    score.bars = Array(repeating: Bar3(n: 2, bpm: 240, endBPM: 240), count: 6)
    score.bars[2].endBPM = 180
    let guitar = Part3(name: "Guitar", instrument: 1,
      notes: [Tone3(pitch: 57, start: 2, duration: 3), Tone3(pitch: 61, start: 6, duration: 2)])
    let samples = (0..<22050).map { Float(sin(Double($0) * 0.035) * 0.15) }
    let dry = try Bounce3(left: samples, right: samples, lufs: -20, peakDB: -14)
      .wav(rate: 44100, bits: 24)
    var audio = Part3(name: "Dry recording", instrument: 4)
    audio.clips = [Clip3(name: "Fixture", audio: dry, start: 2, duration: 0.5)]
    score.parts = [guitar, audio]
    let previous = RigCue3(beat: 0, rig: GuitarRig(source: .nylon))
    score.parts[0].rigCues = [previous]
    desk.install(score)
    desk.seek(2)
    let rev = desk.revision
    func request(track: UUID = guitar.id, first: Int = 1, a: Int = 2, b: Int = 4) -> RigRequest3 {
      RigRequest3(revision: rev, track: track, cursor: 2, first: first, a: a, b: b)
    }
    let scope = request()
    var rendered = try scope.render(score)
    let seconds = score.clock.times[5] - score.clock.times[1]
    try check(rendered.clips.count == 3 &&
      rendered.clips.allSatisfy { abs($0.seconds - seconds) < 1.0 / 44100 &&
        $0.wav.starts(with: Data("RIFF".utf8)) && $0.gain > 0 && $0.gain <= 1 } &&
      rendered.clips[1].wav != rendered.clips[2].wav &&
      desk.revision == rev && desk.score == score,
      "AUD-01 four bars follow a tempo ramp in three complete, uncommitted mixes")
    let version = rendered.projects[1]
    let cues = version.parts[0].rigCues
    try check(cues.map(\.beat) == [0, 2, 10] && cues[1].rig.source == .nylon &&
      cues[2].rig == previous.rig && version.parts[0].notes == guitar.notes &&
      version.parts[1] == audio && version.master == score.master,
      "Rig scenes preserve instrument source, accompaniment and original material")
    let levels = rendered.clips.map { $0.lufs + 20 * log10(Double($0.gain)) }
    try check(levels.allSatisfy { abs($0 - levels[0]) <= 0.5 },
      "Audition gains bring all three mixes within 0.5 LU")
    let direct = GuitarRig.presets.count - 1
    let audioRequest = request(track: audio.id, a: direct)
    var recorded = try audioRequest.render(score)
    recorded.finished(1, successfully: true)
    try check(recorded.clips[1].blocked != nil && !recorded.canKeep(1, for: audioRequest) &&
      recorded.clips[2].blocked == nil && recorded.projects.allSatisfy {
        $0.parts[1].clips == audio.clips && $0.parts[0] == score.parts[0]
      }, "Recorded bytes survive both alternatives and unchanged audio cannot be kept")
    let finalPhrase = try request(first: 3).projects(score)
    try check(finalPhrase[1].parts[0].rigCues.map(\.beat) == [0, 6],
      "A phrase ending with the song adds no out-of-range restore cue")
    var boundary = score
    let following = RigCue3(beat: 10, rig: .crunch)
    boundary.parts[0].rigCues.append(following)
    let retained = try scope.projects(boundary)
    try check(retained[1].parts[0].rigCues.last == following &&
      retained[1].parts[0].rigCues.count == 3,
      "An existing scene immediately after the phrase wins")
    for beat in [2.0, 8.5] {
      var conflict = score
      conflict.parts[0].rigCues.append(RigCue3(beat: beat, rig: .crunch))
      try check((try? scope.projects(conflict)) == nil, "Never overwrite a scene at beat \(beat)")
    }
    var silent = score
    silent.parts[1].solo = true
    try check((try? scope.projects(silent)) == nil &&
      (try? request(first: 5).projects(score)) == nil && (try? request(a: 4).projects(score)) == nil,
      "Solo exclusions, empty bars and duplicate presets are rejected")
    silent = score
    silent.parts[0].au = "Untrusted"
    try check((try? scope.render(silent)) == nil, "Reject Audio Units before opening them")
    rendered.finished(1, successfully: false)
    try check((try? rendered.apply(1, for: scope, to: desk)) == nil,
      "Interrupted playback cannot commit")
    rendered.finished(1, successfully: true)
    desk.focus = audio.id
    try check((try? rendered.apply(1, for: scope, to: desk)) == nil,
      "A change of track invalidates adoption")
    desk.focus = guitar.id
    desk.seek(3)
    try check((try? rendered.apply(1, for: scope, to: desk)) == nil,
      "Moving the cursor prevents adoption of the old selection")
    desk.seek(2)
    try check((try? rendered.apply(1, for: request(a: 3), to: desk)) == nil &&
      (try? rendered.apply(2, for: scope, to: desk)) == nil &&
      (try? rendered.apply(1, for: request(first: 0), to: desk)) == nil && desk.score == score,
      "Only the exact preset and phrase heard in full can be adopted")
    try rendered.apply(1, for: scope, to: desk)
    try check(desk.score == version && desk.revision != rev,
      "Apply only the selected version without preview gain")
    desk.history(false)
    try check(desk.score == score && (try? rendered.apply(1, for: scope, to: desk)) == nil,
      "One undo restores the score and rejects the stale comparison")
  }
  static func scaleGuide() throws -> Desk3 {
    let dMajor = KeySignature3(fifths: 2, mode: "major")
    let bFlatMinor = KeySignature3(fifths: -5, mode: "minor")
    var score = Opus()
    score.bars = [
      Bar3(n: 2, label: "C"), Bar3(n: 2, keySignature: dMajor), Bar3(n: 3, d: 8),
      Bar3(keySignature: bFlatMinor), Bar3(keySignature: bFlatMinor), Bar3()
    ]
    score.parts[0].notes = [
      Tone3(pitch: 66, start: 0, duration: 0.75), Tone3(pitch: 62, start: 2, duration: 0.5),
      Tone3(pitch: 64, start: 3, duration: 0.5)
    ]
    let desk = Desk3(exercise: try score.checked())
    let clock = desk.score.clock
    func read(_ guide: ScaleGuide3, _ range: Range<Double>) -> [ScaleGuide3.Span] {
      ScaleGuide3.Request(guide: guide, revision: desk.revision, page: range).spans(in: clock)
    }
    let editor = NoteEdit3(part: desk.part, clock: clock, at: 0, apply: desk.apply)
    try check(editor.scaleGuide == .off && read(.off, 0..<4).isEmpty &&
      !ScaleGuide3.available(3) && !ScaleGuide3.available(4) && ScaleGuide3.available(7),
      "Scale reference starts off, available for guzheng but not drums or recorded audio")
    let opening = read(.follow, 0..<4)
    try check(opening.map(\.beats) == [0..<2, 2..<4] && opening[0].scale == nil &&
      opening[1].scale?.name == "D" && opening[1].scale?.tonic == 2,
      "A chord label cannot supply a missing key before the first declaration")
    let across = read(.follow, 4.25..<10)
    try check(across.map(\.beats) == [4.25..<5.5, 5.5..<10] && across[0].scale == opening[1].scale &&
      across[1].scale?.name == "B♭" && across[1].scale?.pattern == .minor &&
      across[1].scale?.tonic == 10 && read(.follow, 4..<5.5).count == 1 &&
      read(.follow, 5.5..<7).first?.scale == across[1].scale,
      "Pinned pages inherit across 3/8, split exactly at a modulation and merge repeated declarations")
    let pinned = ScaleGuide3.Request(guide: .follow, revision: desk.revision, page: 5.5..<9.5)
    let selected = pinned.resolve(in: clock, onset: 2)
    try check(selected.spans.first?.scale?.name == "B♭" && selected.offscreen?.bar == 1 &&
      selected.inspector(at: 2)?.hasSuffix(opening[1].title) == true &&
      selected.inspector(at: 5.5) == across[1].title && selected.inspector(at: 0) == nil &&
      pinned.resolve(in: clock, onset: 0).inspector(at: 0)?.hasSuffix(opening[0].title) == true,
      "An offscreen selection keeps the key at its onset, including an undeclared key")
    for fifths in -7...7 {
      let major = ScaleGuide3.Scale(KeySignature3(fifths: fifths, mode: "major"))
      let minor = ScaleGuide3.Scale(KeySignature3(fifths: fifths, mode: "minor"))
      try check((60..<72).filter(major.contains) == (60..<72).filter(minor.contains) &&
        minor.tonic == (major.tonic + 9) % 12, "Relative keys share pitches at fifths \(fifths)")
    }
    func classes(_ pattern: ScaleGuide3.Pattern, _ tonic: Int) -> [Int] {
      let spans = read(.manual(tonic, pattern), 0..<10)
      guard spans.count == 1, let key = spans.first?.scale else { return [] }
      return (60..<72).filter(key.contains)
    }
    try check(classes(.major, 2) == [61,62,64,66,67,69,71] &&
      classes(.minor, 9) == [60,62,64,65,67,69,71] &&
      classes(.majorFive, 2) == [62,64,66,69,71] && classes(.minorFive, 9) == [60,62,64,67,69],
      "Manual major, natural minor and both pentatonic guides ignore project key changes")
    let grid = PitchGrid3(height: 164, rows: 9)
    let pitch = grid.pitch(y: grid.ruler + 7.5 * grid.row, top: 70)
    desk.change { $0.notes.append(Tone3(pitch: pitch, start: 1, duration: 0.25)) }
    try check(desk.part.notes.last?.pitch == 63 && !classes(.minorFive, 9).contains(pitch),
      "An E flat outside A minor pentatonic keeps its half-step row and enters the score")
    desk.history(false)
    try check(desk.score == score && desk.canRedo && !desk.canUndo, "One undo removes only the blue note")
    return desk
  }
  /// Pure geometry and parameter checks, also runnable without a window server.
  static func blueprintPedals() throws {
    typealias Viewport = BlueprintViewport3
    try check(Viewport(zoom: 0.99).overview && !Viewport(zoom: 1).overview,
      "Blueprint switches from overview to editable pedals at actual size")
    let kinds = EffectKind.allCases
    try check(kinds.count == 13, "Blueprint covers all 13 Studio pedal kinds")
    let values = [0.13, 0.57, 0.91]
    let pedals = kinds.map { Pedal(kind: $0, values) }
    let center = CGPoint(x: -83, y: 47)
    let canvas = CGSize(width: 320, height: 300)
    for pedal in pedals {
      guard let kind = FXGraph3.Kind(rawValue: pedal.kind.rawValue) else {
        throw OpusError("Missing pedal case for " + pedal.kind.rawValue)
      }
      let rig = GuitarRig(pedals: [pedal])
      let box = Viewport.box(pedal.id.uuidString, at: center, rig: rig)
      let face = FXPedalFace3(pedal: pedal, number: 1, english: true)
      try check(box.size == kind.pedalSize && box.midX == center.x && box.midY == center.y &&
        face.kind == kind && face.values == values,
        "Blueprint \(kind.rawValue) uses its own centered case and preserves three Studio settings")
      let focus = Viewport.focused(on: center, in: canvas, pedal: box.size)
      let start = focus.screen(box.origin)
      let end = focus.screen(CGPoint(x: box.maxX, y: box.maxY))
      try check(!focus.overview && start.x >= Viewport.jackSize / 2 && start.y >= 0 &&
        end.x <= canvas.width - Viewport.jackSize / 2 && end.y <= canvas.height,
        "Blueprint focus keeps \(kind.rawValue) and both jacks on the compact canvas")
    }
    let node = FXGraph3.Node(id: 1, kind: .compressor, a: 0, values: [-24, 4, 12, 165])
    let audio = FXPedalFace3(node: node)
    try check(audio.kind == .compressor && audio.values == node.values,
      "Audio compressor still exposes its four native controls")
    let rowBoxes = [
      CGRect(x: 0, y: 0, width: 264, height: 230),
      CGRect(x: 330, y: 25, width: 220, height: 180),
      CGRect(x: 0, y: 296, width: 108, height: 92)
    ]
    try check(Viewport.returnY(115, 342, boxes: rowBoxes) == 263 &&
      Viewport.returnY(342, 115, boxes: rowBoxes) == 263,
      "Blueprint return cables clear the tallest case on either side of a row break")

    // A valid Studio rig holds at most 12 pedals. Exercise all 13 cases across
    // two chains, including the widest and tallest cases in both layouts.
    let chains = [Array(pedals.prefix(12)), Array(pedals.suffix(12).reversed())]
    for (index, chain) in chains.enumerated() {
      let rig = GuitarRig(pedals: chain)
      for size in [CGSize(width: 320, height: 540), CGSize(width: 1280, height: 690)] {
        let nodes = Viewport.layout(rig, in: size)
        let frames = Dictionary(uniqueKeysWithValues: nodes.map {
          ($0.key, Viewport.box($0.key, at: $0.value, rig: rig))
        })
        let matches = chain.allSatisfy { pedal in
          guard let kind = FXGraph3.Kind(rawValue: pedal.kind.rawValue) else { return false }
          return frames[pedal.id.uuidString]?.size == kind.pedalSize
        }
        let boxes = Array(frames.values)
        let separate = boxes.indices.allSatisfy { i in
          boxes.prefix(i).allSatisfy { !boxes[i].intersects($0) }
        }
        try check(rig.valid && nodes["in"] != nil && nodes["out"] != nil && matches &&
          boxes.count == chain.count + 2 && separate && rig.positions.isEmpty,
          "Blueprint chain \(index + 1) fits mixed cases and ports without collisions at \(Int(size.width)) pt")
      }
    }
    let size = CGSize(width: 655, height: 210)
    for count in [1, 5, 12] {
      let rig = GuitarRig(pedals: (0..<count).map { _ in Pedal(kind: .delay) })
      let nodes = Viewport.layout(rig, in: size)
      let boxes = nodes.map { Viewport.box($0.key, at: $0.value, rig: rig) }
      let camera = Viewport.fit(boxes, in: size)
      try check(boxes.count == count + 2 && boxes.allSatisfy { box in
        let a = camera.screen(box.origin)
        let b = camera.screen(CGPoint(x: box.maxX, y: box.maxY))
        return a.x >= 23.99 && a.y >= 23.99 && b.x <= size.width - 23.99 &&
          b.y <= size.height - 23.99
      }, "RIG-01 \(count) pedals and ports fit the short landscape canvas")
    }
    let amp = Pedal(kind: .amp)
    var saved = GuitarRig(pedals: [Pedal(kind: .gate), amp])
    let id = amp.id.uuidString
    saved.positions[id] = NodePoint(x: -83, y: 47)
    let placed = Viewport.layout(saved, in: size)
    try check(placed[id] == center && saved.positions.count == 1,
      "Blueprint respects a manually placed amp without filling missing project coordinates")
    let frames = placed.map { Viewport.box($0.key, at: $0.value, rig: saved) }
    try check(frames.indices.allSatisfy { i in
      frames.prefix(i).allSatisfy { !frames[i].intersects($0) }
    }, "Missing coordinates in old projects clear the saved amp and both terminals")
  }
  static func rigLayouts() throws {
    let previous = StudioLanguage.shared.english
    defer { StudioLanguage.shared.english = previous }
    let desk = Desk3(vault: nil)
    desk.add(0)
    let rev = desk.revision, score = desk.score
    func render<V: View>(_ content: V, _ label: String, _ size: CGSize, skin: StudioSkin = .candy) throws {
      try autoreleasepool {
        let host = NSHostingView(rootView: content.frame(width: size.width, height: size.height)
          .background(skin.panel).environment(\.studioSkin, skin)
          .environment(\.colorScheme, skin.scheme))
        let window = NSWindow(contentRect: CGRect(origin: .zero, size: size),
          styleMask: .borderless, backing: .buffered, defer: false)
        window.contentView = host
        host.layoutSubtreeIfNeeded()
        RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        host.layoutSubtreeIfNeeded()
        guard let image = host.bitmapImageRepForCachingDisplay(in: host.bounds) else {
          throw Failure.invalid
        }
        host.cacheDisplay(in: host.bounds, to: image)
        if label.hasPrefix("EditorAudioRouting-") || label.hasPrefix("EditorAudioStop-") {
          let center = image.colorAt(x: image.pixelsWide / 2, y: image.pixelsHigh / 2)
          try check(center?.alphaComponent == 1, label + " includes the canvas behind the transport")
        }
        guard let png = image.representation(using: .png, properties: [:]) else {
          throw Failure.invalid
        }
        try check(host.bounds.size == size && png.count > 4096, label + " renders at requested size")
        try png.write(to: URL(filePath: label + ".png"))
      }
    }
    let routing = LoopSession3(testPresetURL: URL(filePath: "Routing-fixture.json"))
    let port = AudioPort3(id: "test-headphones", name: "Studio headphones", channels: 2)
    routing.previewDevices([port])
    routing.add([.application("test.lesson", 0), .application("test.lesson", 1)], to: routing.graph.buses[0].id)
    let oldCommand = routing.focusedTarget
    routing.pane = .playback
    oldCommand.step(false)
    try check(routing.graph.cables.count == 2, "A stale canvas shortcut leaves playback untouched")
    routing.playback.populate([("test.lesson", "Guitar lesson"), ("test.music", "Backing track")])
    guard let rack = routing.playback.selected else { throw Failure.invalid }
    rack.edit { value in
      value.outputUID = port.id
      value.inserts = [.eq, .compressor]
      value.gain = 0.68
      value.eq.lowDB = 2
    }
    let originalProfile = rack.profile
    try render(PlaybackPathSheet3(session: routing, rack: rack), "EditorAudioPath", CGSize(width: 456, height: 362))
    try check(rack.profile == originalProfile && routing.playback.states.isEmpty && routing.playback.selected === rack,
      "Inspecting an idle player cannot start routing, change settings or move focus")
    let appUndo = routing.focusedTarget
    routing.playback.select("test.music")
    appUndo.step(false)
    try check(rack.profile.gain == 0.68, "Changing app invalidates the previous app command")
    routing.playback.select("test.lesson")
    rack.edit { $0.muted = true }
    routing.focusedTarget.step(false)
    try check(!rack.profile.muted && !routing.busy && routing.graph.cables.count == 2,
      "Undo app mute without reconnecting or touching the canvas")
    routing.focusedTarget.step(true)
    try check(rack.profile.muted && !routing.busy, "Redo changes data only")
    rack.edit { $0.muted = false }
    try check((try? PlaybackDesk3.check(id: rack.bundleID, output: port.id,
      outputs: [port], capturing: routing.edits.patch)) == nil, "A captured app cannot be redirected a second time")
    try check((try? PlaybackDesk3.check(id: rack.bundleID, output: "missing",
      outputs: [port], capturing: nil)) == nil, "An absent playback output cannot fall back to speakers")
    let voices = [("test.lesson", "Guitar lesson"), ("test.music", "Backing track"),
      ("test.piano", "Piano practice"), ("test.drums", "Metronome")]
    let m4 = AudioPort3(id: "m4", name: "MOTU M4", channels: 4, labels: ["Mic", "Guitar"])
    let other = AudioPort3(id: "usb", name: "USB", channels: 1)
    let fixture = LoopSession3(testPresetURL: URL(filePath: "Routing-fixture.json"))
    let mix = fixture.graph.buses[0].id
    fixture.previewDevices([port], inputs: [m4, other], apps: voices)
    fixture.playback.populate(voices)
    try check(voices.allSatisfy { fixture.playback.rack($0.0) != nil } && fixture.playback.effectsID == nil,
      "Mixer exposes all rows without opening any effects")
    fixture.playback.toggleEffects(voices[0].0)
    fixture.playback.toggleEffects(voices[1].0)
    try check(fixture.playback.effectsID == voices[1].0 && fixture.playback.selected === fixture.playback.rack(voices[1].0),
      "One effects disclosure follows the selected command target")
    fixture.playback.populate([voices[0]])
    try check(fixture.playback.effectsID == nil, "Removing a player dismisses its effects")
    fixture.playback.populate(voices)
    for (i, app) in voices.enumerated() {
      fixture.playback.rack(app.0)?.edit { profile in
        profile.outputUID = port.id
        profile.gain = [0.68, 0.49, 0.85, 0.32][i]
        profile.muted = i == 3
      }
    }
    for english in [false, true] {
      StudioLanguage.shared.english = english
      try check(LoopWorkspace3.routingTitle == (english ? "Audio routing" : "音频路由"),
        "The recording entry and routing workspace share the localized title")
    }
    let idleSize = CGSize(width: 880, height: 480)
    StudioLanguage.shared.english = true
    try render(LoopWorkspace3(session: LoopSession3(testPresetURL: URL(filePath: "Welcome.json")), done: {}), "EditorWelcome", idleSize)
    try render(AudioSources3(session: fixture, destination: .constant(nil)), "EditorAddSource", CGSize(width: 390, height: 385))
    try render(AudioQuickMenu3(session: fixture), "EditorAudioMenuIdle", CGSize(width: 388, height: 104))
    fixture.addInput(device: "m4", channel: 1, to: mix)
    fixture.addInput(device: "usb", channel: 0, to: mix)
    try check(fixture.graph.inputDevices == ["m4", "usb"] && fixture.graph.cables.map(\.source) ==
              [.input(1), .interface("usb", 0)], "A second device leaves the first interface wired")
    let both = fixture.edits.patch
    fixture.history(false)
    try check(fixture.graph.device == "m4" && fixture.graph.cables.map(\.source) == [.input(1)],
      "Adding an interface and its channel is a single reversible command")
    fixture.history(true)
    try check(fixture.edits.patch == both, "Redo restores both device identities")
    let cue = LoopBus3(name: "Cue")
    fixture.edit { $0.graph.buses.append(cue) }
    let beforeChannels = fixture.edits.patch
    try fixture.configureInputs("m4", [mix: [0: -1, 1: 1], cue.id: [1: 0, 3: 0]])
    let mapped = fixture.edits.patch
    try check(fixture.inputMap("m4") == [mix: [0: -1, 1: 1], cue.id: [1: 0, 3: 0]]
      && fixture.inputMap("usb") == [mix: [0: 0]] && mapped.graph.cables[0].id == both.graph.cables[0].id,
      "Per-bus channel map keeps other cards and existing cable identities")
    try render(AudioInputs3(session: fixture, port: m4, bus: mix) {}, "EditorChannels", CGSize(width: 414, height: 350))
    // Dismantling a window releases that session. Keep the history fixture alive.
    let display = LoopSession3(testPresetURL: URL(filePath: "TwoInterfaces.json"))
    display.previewDevices([port], inputs: [m4, other])
    display.edit { $0 = mapped }
    try render(LoopWorkspace3(session: display, done: {}), "EditorDualInterface", CGSize(width: 990, height: 640))
    let restoredRouting = try JSONDecoder().decode(LoopPatch3.self, from: JSONEncoder().encode(mapped))
    try restoredRouting.validate()
    try check(restoredRouting == mapped, "Multi-interface sends and stereo pairs round-trip")
    try check((try? fixture.configureInputs("m4", [mix: [4: 1]])) == nil && fixture.edits.patch == mapped,
      "Reject the whole card when a channel is missing")
    fixture.history(false)
    try check(fixture.edits.patch == beforeChannels, "One undo restores all bus selections on a card")
    fixture.history(true)
    try check(fixture.edits.patch == mapped, "One redo restores all sends")
    fixture.history(false)
    fixture.history(false)
    fixture.history(false)
    fixture.add([.application("test.music", 0), .application("test.music", 1)], to: mix)
    fixture.addInput(device: "m4", channel: 0, to: mix)
    fixture.editSource(.application("test.music", 0)) { $0.gainDB = -12 }
    fixture.editSource(.input(0)) { $0.gainDB = -6 }
    fixture.edit { $0.graph.output = port.id; $0.graph.buses[0].monitor = true }
    fixture.selected = nil
    try check(fixture.audioSummary == "3 sources · 1 bus",
      "The routing title counts one stereo card and two hardware inputs")
    fixture.pane = .playback
    try check(fixture.audioSummary == "4 apps", "The mixer title counts current players instead of cables")
    StudioLanguage.shared.english = false
    try check(fixture.audioSummary == "4 个应用", "The mixer subtitle follows the active language")
    fixture.pane = .canvas
    try check(fixture.audioSummary == "3 个音源 · 1 条总线", "The title switches panes without dropping inputs")
    StudioLanguage.shared.english = true
    let layout = LoopLayout3(idleSize, fixture.edits.patch.sources, fixture.graph)
    let left = LoopPin3.source(.application("test.music", 0)), right = LoopPin3.source(.application("test.music", 1))
    guard let lp = layout.sockets[left], let rp = layout.sockets[right] else { throw Failure.invalid }
    try check(layout.groups.count == 3 && layout.left.count == 4 && lp.y < rp.y &&
      layout.target(from: .bus(mix), at: lp) == left && layout.target(from: .bus(mix), at: rp) == right,
      "One card per source preserves the independent L and R drop targets")
    let tall = LoopLayout3(CGSize(width: 880, height: 960), fixture.edits.patch.sources, fixture.graph)
    let first = LoopPin3.source(.input(1))
    try check(tall.sockets == layout.sockets && tall.sockets[first]?.y == LoopLayout3.sourceHeight / 2 + 16,
      "Extra window height stays below the patch without moving its cables or drop targets")
    let short = LoopLayout3(CGSize(width: 720, height: 332), fixture.edits.patch.sources, fixture.graph)
    let last = LoopPin3.source(.input(0))
    try check(short.size.height == 332 && (short.sockets[last]?.y ?? 332) + LoopLayout3.sourceHeight / 2 <= 332,
      "Three full source cards fit the minimum sheet above the transport")
    let sparse = LoopLayout3(idleSize, [.input(1)], LoopGraph3())
    try check(sparse.sockets[.source(.input(1))]?.y == LoopLayout3.busHeight / 2 + 17,
      "A single source follows the first bus near the top of the canvas")
    // NSHostingView tears down the session when a fixture leaves its window.
    // Mount a fresh host for each size, just as opening the sheet again would.
    func windowSession(_ pane: LoopSession3.Pane, cable: Bool = false, effects: Bool = false) -> LoopSession3 {
      let view = LoopSession3(testPresetURL: URL(filePath: "Routing-fixture.json"))
      view.previewDevices([port], inputs: [m4, other], apps: voices)
      view.playback.populate(voices)
      view.edit { $0 = fixture.edits.patch }
      view.pane = pane
      if effects { view.playback.toggleEffects(voices[0].0) }
      if cable { view.selected = view.graph.cables[1].id }
      return view
    }
    for locked in [false, true] {
      let button = NSHostingView(rootView: AudioTransport3(locked: locked) {})
      try check(button.fittingSize == CGSize(width: 44, height: 44),
        "Start and Stop reserve the same circular target (locked: \(locked))")
    }
    for width in [720, 764, 880, 1050] {
      StudioLanguage.shared.english = width == 880 || width == 1050
      let size = CGSize(width: width, height: width == 720 ? 428 : width == 1050 ? 630 : 480)
      for pane in [LoopSession3.Pane.playback, .canvas] {
        let title = pane == .playback ? "AppMixer" : "Routing"
        try render(LoopWorkspace3(session: windowSession(pane), done: {}), "Editor\(title)-\(width)", size)
        if width == 720 || width == 880 {
          try render(LoopWorkspace3(session: windowSession(pane), windowToolbar: true), "EditorAudio\(title)-\(width)", size)
          if pane == .canvas {
            let live = windowSession(.canvas)
            live.previewMeters([0.62])
            try render(LoopWorkspace3(session: live, windowToolbar: true),
              "EditorAudioStop-\(width)", size, skin: width == 720 ? .candy : .sky)
          }
        }
        if width == 764 {
          try render(LoopWorkspace3(session: windowSession(pane), done: {}), "Editor\(title)Light", size, skin: .sky)
        }
        if (width == 720 || width == 880) && pane == .canvas {
          let live = windowSession(.canvas)
          live.previewMeters([0.42], inputs: [.input(1): .peak(-9), .input(0): .stalled],
            elapsed: 516, sharing: live.graph.buses[0].id)
          try render(LoopWorkspace3(session: live, windowToolbar: true), "EditorAudioCountdown-\(width)", size)
          try render(VirtualSendPanel3(session: windowSession(.canvas), desk: nil),
            "EditorAudioSendLimit-\(width)", CGSize(width: 390, height: 340))
        }
      }
    }
    try render(LoopWorkspace3(session: windowSession(.playback, effects: true), done: {}), "EditorEffects", idleSize)
    try render(LoopWorkspace3(session: windowSession(.canvas, cable: true), done: {}), "EditorCable", idleSize)
    for english in [true, false] {
      StudioLanguage.shared.english = english
      let insert = windowSession(.canvas, cable: true)
      insert.edit { patch in
        patch.graph.setFX(SendFX3(order: [.eq, .compressor]), for: patch.graph.cables[1])
      }
      try render(LoopWorkspace3(session: insert, done: {}), "EditorInsert-" + (english ? "en" : "zh"),
        CGSize(width: 720, height: 450))
      let suffix = english ? "-en" : "-zh"
      // This exact file is produced by Play/Tests/board.cjs, including fractional coordinates.
      let preset = try FXPreset3.decode(Data(contentsOf: URL(filePath: "Practice-room.bunla.json")))
      let copy = try FXPreset3.decode(preset.encoded())
      try check(copy == preset && preset.graph.nodes.count == 5 && preset.graph.output == 4
        && preset.graph.nodes[3].values == [0.35], "Play preset retains the parallel return" + suffix)
      let performance = Studio(restore: false)
      performance.producing = false
      performance.full = true
      performance.track = 0
      performance.song.boards[0] = preset
      performance.editingBoard = true
      try render(Rack(s: performance), "StageBoard" + suffix, CGSize(width: 1194, height: 834))
      let target = Desk3(vault: nil)
      target.add(0)
      target.change { $0.board = preset }
      let beforeBoard = target.revision
      try render(TrackBoard3(desk: target), "TrackBoard" + suffix, CGSize(width: 880, height: 600))
      try check(target.revision == beforeBoard && target.part.board == preset
        && performance.song.boards[0] == preset, "Opening either board leaves both destinations unchanged" + suffix)
      var pedals = FXGraph3()
      for kind in [FXGraph3.Kind.overdrive, .chorus, .delay, .reverb] {
        try pedals.insert(kind, at: .init(target: 0))
      }
      func editor(_ graph: FXGraph3) -> some View {
        FXGraphEditor3(title: tr("吉他 → 耳机", "Guitar → Headphones"),
          scope: tr("监听", "Monitoring"), draftKey: "test-pedals", graph: graph, bypassed: false,
          canApplyTopology: true, apply: { _, _, _ in false })
      }
      for (name, kinds) in [("Rig", [FXGraph3.Kind.wah, .fuzz, .overdrive, .amp]),
                            ("Dynamics", [.gate, .compressor, .eq, .distortion]),
                            ("Space", [.tremolo, .flanger, .delay, .reverb])] {
        var chain = FXGraph3()
        for kind in kinds { try chain.insert(kind, at: .init(target: 0)) }
        try render(editor(chain), "Editor" + name + suffix, CGSize(width: 1380, height: 614))
      }
      try render(editor(pedals), "EditorPedals" + suffix, CGSize(width: 1320, height: 576))
      let blend = try pedals.insert(.blend, at: .init(target: 4))
      try pedals.replace(blend - 1, with: .flanger)
      pedals.nodes[pedals.nodes.count - 1].values = [0.35]
      try render(editor(pedals), "EditorParallel" + suffix, CGSize(width: 1100, height: 670))
      let recipeSize = CGSize(width: 536, height: 455)
      let recipe = LoopSession3(testPresetURL: URL(filePath: "Recipe.json"))
      recipe.previewDevices([port], inputs: [m4, other], apps: voices)
      let previous = recipe.edits.patch
      try render(StudioRecipeSheet3(session: recipe, previous: previous),
        "EditorRecipeEmpty" + suffix, recipeSize)
      let practiceDraft = StudioRecipe3(first: .channel(m4.id, 1), second: .app(voices[1].0), output: port.id)
      try render(StudioRecipeSheet3(session: recipe, previous: previous, draft: practiceDraft),
        "EditorRecipePractice" + suffix, recipeSize)
      let teaching = StudioRecipe3(kind: .teaching, first: .channel(m4.id, 0), second: .channel(other.id, 0))
      try render(StudioRecipeSheet3(session: recipe, previous: previous, draft: teaching),
        "EditorRecipeTeaching" + suffix, recipeSize, skin: .sky)
      let pair = try recipe.previewRecipe(teaching, replacing: previous)
      let pending = pair.graph.buses.map { LoopTake3(name: $0.name, wav: Data(), duration: 12.5) }
      let review = LoopSession3(testPresetURL: URL(filePath: "Recipe-review.json"),
        takes: pending, selection: PhraseSelection3(desk))
      try render(StudioTakeReview3(session: review, desk: desk, reviewed: pending.map(\.id)) {},
        "EditorRecipeReview" + suffix, CGSize(width: 480, height: 390))
      try check(recipe.edits.patch == previous && !recipe.busy && review.takes.map(\.id) == pending.map(\.id),
        "R54 · rendering Studio setup and review keeps routing, transport and takes unchanged")
    }
    StudioLanguage.shared.english = true
    let two = windowSession(.canvas)
    let second = LoopBus3(name: "Mix 2")
    two.edit { $0.graph.buses.append(second) }
    two.add([.application("test.music", 0), .application("test.music", 1)], to: second.id)
    two.selected = nil
    try check(two.audioSummary == "3 sources · 2 buses", "Parallel sends count a source only once")
    let duplex = LoopSession3(testPresetURL: URL(filePath: "Duplex.json"))
    duplex.previewDevices([m4, other, port], inputs: [m4])
    let main = duplex.graph.buses[0].id
    duplex.add([.application("test.music", 0)], to: main)
    try check(duplex.monitorOutputs.map(\.id) == [m4.id, port.id], "App playback can monitor on a duplex output")
    duplex.addInput(device: m4.id, channel: 0, to: main)
    duplex.setMonitor(main, output: m4.id)
    try check(duplex.graph.output.isEmpty && duplex.monitorOutputs.map(\.id) == [port.id],
      "An interface in use for input and a mono output are excluded before starting")
    let original = two.edits.patch
    two.setMonitor(second.id, output: "missing")
    try check(two.edits.patch == original, "Only available stereo outputs can start monitoring")
    two.setMonitor(second.id, output: port.id)
    try check(two.graph.buses.allSatisfy(\.monitor) && two.graph.output == port.id, "Two buses share one output")
    two.setMonitor(second.id, output: nil)
    try check(two.edits.patch == original, "Disabling one monitor keeps the other bus connected")
    two.setMonitor(two.graph.buses[0].id, output: nil)
    try check(two.graph.output.isEmpty && !two.edits.patch.monitored, "The last monitor releases the output")
    two.history(false)
    try check(two.edits.patch == original, "Restoring a monitor and its device takes one undo")
    two.edit { $0.removeBus($0.graph.buses[0].id) }
    try check(two.graph.output.isEmpty, "Removing the only monitored bus clears its destination")
    two.history(false)
    try render(LoopWorkspace3(session: two, done: {}), "EditorTwoBuses", idleSize)
    try render(AudioQuickMenu3(session: fixture), "EditorAudioMenu", CGSize(width: 388, height: 322))
    let practice = try scaleGuide()
    let prior = practice.score, revision = practice.revision
    let layouts: [(Int, ScaleGuide3)] = [(390, .manual(2, .majorFive)), (680, .follow), (1024, .manual(9, .minorFive))]
    for (width, guide) in layouts {
      StudioLanguage.shared.english = width != 390
      try render(NoteEdit3(part: practice.part, clock: prior.clock, at: 0, apply: practice.apply,
        scaleGuide: guide).environmentObject(practice), "EditorScale-\(width)", CGSize(width: width, height: 248))
    }
    try check(practice.score == prior && practice.revision == revision && practice.canRedo && !practice.canUndo,
      "Displaying scale references preserves the score, revision and existing redo branch")
    practice.history(true)
    try check(practice.part.notes.contains { $0.pitch == 63 }, "Redo restores the unmodified E flat")
    let dir = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: dir) }
    StudioLanguage.shared.english = false
    let files = StrudelDrafts3(directory: dir)
    files.load(desk.score, bar: 0)
    for (w,h) in [(1380,900),(1024,768),(834,1194),(390,700),(667,320)] {
      let size = CGSize(width: w, height: h)
      let layout = StrudelLayout3(size: size)
      StudioLanguage.shared.english = w == 1024 || w == 390
      try check(layout.projectRail == (w == 1380) && layout.inspector == (w >= 1024)
        && layout.short == (h == 320), "IDE rails adapt to window and software keyboard")
      try render(StrudelPanel3(d: desk, code: Binding(get: { files.text }, set: { files.text = $0 }),
        workspace: files, leave: {}), "EditorIDE-\(w)", size)
    }
    for english in [true, false] {
      StudioLanguage.shared.english = english
      files.rename(english ? "Piano and drums" : "钢琴与鼓")
      let melody = """
        // D major · 4 bars
        stack(
          note("<[d4 f#4 a4 f#4] [a3 c#4 e4 c#4] [b3 d4 f#4 d4] [f#3 a3 c#4 a3]>")
            .s("piano").velocity(0.62),

          note("<d3 a2 b2 f#2>")
            .s("gm_cello").velocity(0.54),

          note("<[f#5 ~ e5] [e5 d5] [d5 ~ c#5] [c#5 b4]>")
            .s("pipa").velocity(0.72)
        )
        """
      let test = try Strudel3.read(Data(melody.utf8), cycles: 4)
      try check(test.parts.count == 3, "Three-part workspace fixture compiles")
      files.add(melody, name: english ? "Canon · Pipa" : "卡农 · 琵琶", cycles: 4)
      try render(StrudelPanel3(d: desk, code: Binding(get: { files.text }, set: { files.text = $0 }),
        workspace: files, leave: {}), english ? "EditorIDE-English" : "EditorIDE-Chinese",
        CGSize(width: 1440, height: 840))
      files.remove()
    }
    let (target, imported) = try PartImportCheck.run(check)
    for english in [false, true] {
      StudioLanguage.shared.english = english
      try render(PartImportPanel3(d: target, draft: imported),
        english ? "EditorPartImport-English" : "EditorPartImport-Chinese", CGSize(width: 450, height: 410))
      try check(StudioTool3.projects.matches(ProjectAction3.insertPart.title), "Find the part importer by its title")
    }
    let listed = ToolGroup3.allCases.flatMap(\.items)
    try check(listed.count == StudioTool3.allCases.count && Set(listed) == Set(StudioTool3.allCases),
      "Every Studio directory command appears in exactly one group")
    try check(StudioTool3.editors == [.notes, .automation, .mixer, .meter, .audio, .tone, .space, .master],
      "Editor order matches all eight production panels")
    try check(ToolGroup3.advanced.matches("", expanded: false).isEmpty &&
      ToolGroup3.advanced.matches("", expanded: true) == [.strudel, .script, .arrange],
      "Advanced actions are collapsed until requested")
    for english in [false, true] {
      StudioLanguage.shared.english = english
      try check(StudioTool3.editors.allSatisfy { !$0.tip.isEmpty } &&
        listed.allSatisfy { !$0.title.isEmpty && !$0.icon.isEmpty && $0.matches($0.title) },
        "Localized titles, editor tips and search round trip")
      for (query, tool) in [("StruDEL", StudioTool3.strudel), ("混响", .space), ("AI", .arrange),
                             ("MIDI", .record), ("voice", .tone), ("声卡", .master), ("导出", .export)] {
        try check(ToolGroup3.allCases.flatMap { $0.matches(query, expanded: false) }.contains(tool),
          "Bilingual discovery including collapsed items " + query)
      }
    }
    try check(StudioTool3.take.unavailable(instrument: 1, hasTake: false) != nil &&
      StudioTool3.take.unavailable(instrument: 1, hasTake: true) == nil &&
      StudioTool3.compare.unavailable(instrument: 0, hasTake: false) != nil &&
      [1, 4].allSatisfy { StudioTool3.compare.unavailable(instrument: $0, hasTake: false) == nil },
      "Unavailable tools stay visible with an explanation")
    let state = Studio(restore: false)
    state.desk = desk
    let surface = StudioView3(s: state, d: desk)
    let index = desk.tab
    surface.openDirectory()
    try check(desk.sheet == .tools && surface.menuTarget != nil, "Directory remains reachable from native commands")
    surface.perform(.duplicate)
    try check(desk.score == score, "A background menu cannot edit behind a modal")
    surface.menuTarget?.open(.mixer)
    try check(desk.sheet == nil && desk.tab == 2, "Native command closes directory and enters mixer")
    surface.openDirectory()
    surface.menuTarget?.open(.script)
    try check(desk.sheet == .script && surface.menuTarget == nil, "Advanced commands open only one editor")
    desk.sheet = nil
    for (i, tool) in StudioTool3.editors.enumerated() {
      surface.perform(.tool(tool))
      try check(desk.tab == i, "Directory selects panel " + tool.rawValue)
    }
    desk.tab = index
    for (tool, sheet) in [(StudioTool3.arrange, Sheet3.assistant), (.script, .script), (.learn, .learn)] {
      surface.perform(.tool(tool))
      try check(desk.sheet == sheet, "Open explicitly requested " + tool.rawValue)
      desk.sheet = nil
    }
    try check(desk.score == score && desk.revision == rev, "Navigation leaves score and revision untouched")
    for (width, height) in [(365, 660), (640, 750), (720, 520)] {
      state.enMode = width != 640
      try render(ToolDirectory3(d: desk, hasTake: false) { _ in },
        "EditorDirectory-\(width)", CGSize(width: width, height: height))
    }
    state.enMode = false
    for advanced in [false, true] {
      try render(ToolDirectory3(d: desk, hasTake: false, select: { _ in }, advanced: advanced),
        advanced ? "EditorDirectory-Advanced" : "EditorDirectory-920", CGSize(width: 920, height: 760))
    }
    try check(ToolGroup3.allCases.flatMap { $0.matches("进阶", expanded: false) } == [.strudel,.script,.arrange],
      "Advanced is reachable from the pinned header and bilingual search")
    state.enMode = true
    try render(StudioPreferences3(s: state), "EditorPreferences", CGSize(width: 464, height: 520))
    let updateSuite = "Bunla.MockUpdates." + UUID().uuidString
    let updateDefaults = UserDefaults(suiteName: updateSuite)!
    defer { updateDefaults.removePersistentDomain(forName: updateSuite) }
    updateDefaults.set("preview", forKey: "studio.updates.channel")
    updateDefaults.set(true, forKey: "studio.updates.check")
    let updates = MacUpdates3(defaults: updateDefaults, product: .studio, query: { channel in
      guard channel == .preview else { return nil }
      // Exercise a response slower than the old pair of screenshot layout passes.
      try await Task.sleep(for: .milliseconds(650))
      let name = "Bunla-Studio-3.2.0-preview.3-macOS-arm64-unsigned.zip"
      let asset = MacRelease3.Asset(name: name, sha256: String(repeating: "a", count: 64),
        url: "https://download.bunla-studio.app/v3.2.0-preview.3/" + name, bytes: 98_214_370)
      return (MacRelease3(version: "v3.2.0-preview.3", channel: .preview, signed: false, notarized: false,
        downloads: [asset]), asset)
    })
    updateDefaults.set("preview", forKey: "audio.updates.channel")
    updateDefaults.set(true, forKey: "audio.updates.check")
    let audioUpdates = MacUpdates3(defaults: updateDefaults, product: .audio, query: { channel in
      guard channel == .preview else { return nil }
      let name = "Bunla-Audio-3.2.4-dev.1-macOS-arm64.zip"
      let asset = MacRelease3.Asset(name: name, sha256: String(repeating: "b", count: 64),
        url: "https://download.bunla-studio.app/audio-v3.2.4-dev.1/" + name, bytes: 11_024_381)
      return (MacRelease3(version: "audio-v3.2.4-dev.1", channel: .preview, signed: true, notarized: true,
        downloads: [asset]), asset)
    })
    updates.check()
    audioUpdates.check()
    // The query and detached cache verification run asynchronously. Wait for
    // their result before capturing either language, independent of UI timing.
    let deadline = ProcessInfo.processInfo.systemUptime + 10
    while (updates.phase.busy || audioUpdates.phase.busy) && ProcessInfo.processInfo.systemUptime < deadline {
      RunLoop.current.run(until: Date().addingTimeInterval(0.02))
    }
    try check(updates.phase == .available && updates.betaEnabled && audioUpdates.phase == .available
      && audioUpdates.betaEnabled && audioUpdates.offered?.release.version == "audio-v3.2.4-dev.1",
      "Studio and Audio beta offers finish loading before rendering")
    for english in [false, true] {
      StudioLanguage.shared.english = english
      let size = CGSize(width: english ? 490 : 430, height: 540)
      try render(MacUpdatePanel3(updates: updates), english ? "EditorUpdates-en" : "EditorUpdates-zh", size)
      try render(MacUpdatePanel3(updates: audioUpdates), english ? "EditorAudioUpdates-en" : "EditorAudioUpdates-zh", size)
    }
    try check(updates.phase == .available && !updates.canSchedule, "Unsigned offer requires a manual download")

    for (width, expected) in [(320, ToneLayout3.single), (599, .single), (600, .split),
      (867, .split), (868, .expanded)] {
      let layout = ToneLayout3(width: CGFloat(width))
      try check(layout == expected && (layout.tabs.isEmpty ||
        ToneLayout3.Page.allCases.allSatisfy { layout.tabs.contains(layout.visibleTab($0)) }),
        "Tone panel at \(width) pt always has a visible tab or all columns")
      StudioLanguage.shared.english = width.isMultiple(of: 2)
      try render(TonePanel3(d: desk) {}, "EditorTone-\(width)",
        CGSize(width: width, height: width == 867 ? 144 : 224))
    }
    try check(desk.revision == rev && desk.score == score, "Tone reflow preserves the project")
    try blueprintPedals()
    typealias Viewport = BlueprintViewport3
    let studio = Studio(restore: false)
    let size = CGSize(width: 655, height: 210)
    var chain = GuitarRig.parallel
    chain.positions["in"] = NodePoint(x: 16, y: 220)
    let saved = BlueprintBookmark3(pedals: chain.pedals.map(\.id), placed: chain.positions,
      layout: Viewport.layout(chain, in: size), size: size, camera: Viewport(zoom: 1.35, pan: CGPoint(x: 40, y: -95)),
      selected: chain.pedals[0].id.uuidString, focused: nil)
    let restored = try JSONDecoder().decode(BlueprintBookmark3.self, from: JSONEncoder().encode(saved))
    let before = chain
    let larger = CGSize(width: 1240, height: 570)
    let moved = restored.camera.resized(from: size, to: larger)
    let center = restored.camera.world(CGPoint(x: size.width / 2, y: size.height / 2))
    try check(restored.matches(chain) && restored.selected == saved.selected &&
      abs(moved.screen(center).x - larger.width / 2) < 0.001 &&
      abs(moved.screen(center).y - larger.height / 2) < 0.001 &&
      Viewport.layout(chain, in: size) == Viewport.layout(chain, in: larger),
      "RIG-01 reopens and resizes a manually placed parallel chain without moving its center")
    chain.positions["in"]?.x += 50
    try check(!restored.matches(chain) && !restored.matches(.crunch),
      "A different layout or chain cannot inherit an unrelated camera")
    studio.song.rig = before
    for (width, height) in [(320, 540), (667, 318), (1280, 690)] {
      studio.enMode = width != 667
      try render(Blueprint(s: studio), "EditorRig-\(width)", CGSize(width: width, height: height))
    }
    try check(studio.song.rig == before, "Blueprint layout leaves graph and positions unchanged")
    desk.add(1)
    for (width, height) in [(320, 540), (550, 440)] {
      StudioLanguage.shared.english = width == 320
      try render(RigCompare3(d: desk), "EditorCompare-\(width)", CGSize(width: width, height: height))
    }
  }
  static func panelLayouts() throws {
    let previous = StudioLanguage.shared.english
    defer { StudioLanguage.shared.english = previous }
    let desk = Desk3(vault: nil)
    let rev = desk.revision
    let song = desk.score
    let root = URL(filePath: FileManager.default.currentDirectoryPath)
    var text = Strudel3.example
    let binding = Binding(get: { text }, set: { text = $0 })
    for (width, height, lang, skin) in [
      (390.0, 580.0, true, StudioSkin.candy), (390.0, 580.0, false, .candy),
      (718.0, 500.0, true, .candyBlue),
      (667.0, 302.0, true, .candy), (844.0, 315.0, false, .candyGreen),
      (1536.0, 580.0, true, .candyPink), (393.0, 770.0, true, .candy),
    ] {
      StudioLanguage.shared.english = lang
      try check(
        StrudelPanel3.cycleLabel(1) == (lang ? "1 cycle" : "1 周期")
          && StrudelPanel3.cycleLabel(64) == (lang ? "64 cycles" : "64 周期"),
        "cycle labels in the active language")
      let host = NSHostingView(
        rootView: StrudelPanel3(d: desk, code: binding)
          .padding(16).frame(width: width, height: height).background(skin.panel)
          .environment(\.studioSkin, skin).environment(\.colorScheme, skin.scheme).fontDesign(
            .rounded))
      let window = NSWindow(
        contentRect: NSRect(x: 0, y: 0, width: width, height: height),
        styleMask: [.titled, .resizable], backing: .buffered, defer: false)
      window.contentView = host
      window.appearance = NSAppearance(named: skin.isLight ? .aqua : .darkAqua)
      RunLoop.current.run(until: Date().addingTimeInterval(0.6))
      host.layoutSubtreeIfNeeded()
      func find(_ view: NSView) -> NSTextView? {
        if let e = view as? NSTextView, e.string == text { return e }
        for child in view.subviews { if let e = find(child) { return e } }
        return nil
      }
      guard let editor = find(host) else { throw Failure.invalid }
      window.makeFirstResponder(editor)
      let token = (text as NSString).range(of: "piano")
      editor.setSelectedRange(NSRange(location: token.location, length: 0))
      RunLoop.current.run(until: Date().addingTimeInterval(0.3))
      host.layoutSubtreeIfNeeded()
      guard text == Strudel3.example, rev == desk.revision, song == desk.score,
        let image = host.bitmapImageRepForCachingDisplay(in: host.bounds)
      else { throw Failure.invalid }
      host.cacheDisplay(in: host.bounds, to: image)
      let id = "EditorPanel-\(Int(width))-\(lang ? "en":"zh")"
      try image.representation(using: .png, properties: [:])?.write(
        to: root.appending(path: id + ".png"))
      let frame = editor.convert(editor.visibleRect, to: host)
      let size = CGSize(width: width - 32, height: height - 32)
      let rail = StrudelPanel3.sidebar(size)
      let expected = width >= 1000 || (height < 400 && width >= 600)
      try check((rail != nil) == expected, id + " appropriate inspector placement")
      let usable = size.width - (rail ?? 0)
      if let rail {
        try check(
          frame.maxX < width - rail && frame.height > height * 0.45, id + " separate code and tools"
        )
      }
      try check(
        host.bounds.contains(frame) && frame.width > usable * 0.75 && frame.height >= 90
          && editor.selectedRange().location == token.location,
        id + " editor and selection remain visible")
    }
  }
  static func main() throws {
    if CommandLine.arguments.dropFirst().elementsEqual(["--blueprint-pedals"]) {
      return try blueprintPedals()
    }
    let app = NSApplication.shared
    try LoopRoutingCheck3.run(check)
    try FXGraphCheck3.run(check)
    try runInstrumentBoardChecks3(check)
    try FXGraphDSPCheck3.run(check)
    try FXPlaybackCheck3.run()
    try PlaybackRackCheck.run()
    try PlayerTransportCheck3.run(check)
    try AppOutputsCheck3.run(check)
    try AppPlaybackCheck3.run(check)
    try PlaybackBusIntegration3.run(check)
    try SystemVolumeCheck3.run(check)
    try AppAudioCheck3.run(check)
    try LoopMixerCheck3.run(check)
    try SendFXCheck3.run(check)
    try LoopHardwareCheck3.run(check)
    try UnifiedAudioCheck3.run(check)
    try OutputDevicesCheck3.run(check)
    try M4RoutingCheck.run()
    try TranscriptionCheck3.run(check)
    try AudioScoreCheck3.run(check)
    try TransportCheck.run()
    try ArchitectureCheck.run()
    try CommandHistoryCheck.run()
    try StageHistoryCheck.run()
    try NativeCodeCheck.run()
    try LinkedPatternCheck.run()
    try StrudelDraftCheck.run()
    try rigLayouts()
    try studyTracks()
    try compareRigs()
    func suggestions(_ marked: String) -> [String] { guide(marked).choices.map(\.label) }
    try check(suggestions("no|").first == "note", "call completion")
    try check(suggestions("stack(\n  note(60), s(\"h|\"))") == ["hh", "ht"], "drum context")
    try check(suggestions("note(\"c4\").s(\"gm_v|\")") == ["gm_violin", "gm_viola"], "voice names")
    try check(suggestions("note(\"c4\").ve|") == ["velocity"], "modifier completion")
    try check(
      suggestions("s(\"hh\").slow(2).|") == ["velocity", "late", "clip"],
      "exclude incompatible modifiers")
    try check(
      suggestions("note(60).late(0.1).|") == ["s", "sound", "velocity", "clip"],
      "speed must precede late")
    try check(suggestions("// note(\"c4\")|").isEmpty, "ignore comments")
    try check(
      suggestions("setcpm(24);\n|").contains("note")
        && !suggestions("setcpm(24);\n|").contains("setcpm"), "single tempo declaration")
    let existing = guide("// 乐句 🎵\nno|te(\"d4\")")
    try check(
      existing.range == NSRange(location: "// 乐句 🎵\n".utf16.count, length: 4)
        && existing.choices.first?.insert == "note", "preserve suffix and parentheses in UTF-16")
    try check(
      StrudelGuide3.guide("stack()", NSRange(location: 0, length: 5)).range.length == 5,
      "replace selection")
    try check(
      Set(StrudelGuide3.voices).count == 31 && Set(StrudelGuide3.kits).count == 11,
      "bounded voice and drum vocabulary")
    try check(
      suggestions(#"note("d4 |")"#).contains("{d4 e4 f4, a4 b4}%4")
        && suggestions(#"note("d4").s("gu|")"#).contains("guqin")
        && suggestions(#"note("{d4 e4 f4, a4 b4}%|")"#).contains("4")
        && suggestions(#"s("bd!|")"#).contains("3")
        && suggestions("stack(note(60).slow(2)).fa|") == ["fast"]
        && suggestions("stack(note(60)).fast(2).|").isEmpty, "polymeter, new voices and stack speed")
    for voice in StrudelGuide3.voices {
      let pitch = voice == "gm_timpani" || voice == "gm_tuba" ? 48 : 62
      let input = "note(\(pitch)).s(\"\(voice)\")"
      let project = try Strudel3.read(Data(input.utf8), cycles: 1)
      try check(project.parts.first?.notes.first?.pitch == pitch, "import completion " + voice)
    }
    var source = """
      // Jade Steps · four beats per cycle
      stack(
        note("d4 [f#4 a4] ~ <b4 a4>").s("piano"),
        s("bd [hh hh] sd hh*2").velocity(0.8)
      )
      """
    let binding = Binding(get: { source }, set: { source = $0 })
    func root(_ skin: StudioSkin) -> some View {
      StrudelEditor3(text: binding).environment(\.studioSkin, skin)
        .frame(width: 390, height: 230)
    }
    let host = NSHostingView(rootView: root(.candy))
    let window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 390, height: 230),
      styleMask: [.titled, .resizable], backing: .buffered, defer: false)
    window.contentView = host
    func settle() {
      RunLoop.current.run(until: Date().addingTimeInterval(0.24))
      host.layoutSubtreeIfNeeded()
    }
    func find(_ view: NSView) -> NSTextView? {
      if let text = view as? NSTextView { return text }
      for sub in view.subviews { if let text = find(sub) { return text } }
      return nil
    }
    settle()
    guard let editor = find(host), let storage = editor.textStorage else { throw Failure.invalid }
    window.makeFirstResponder(editor)
    try check(
      editor.allowsUndo && !editor.isRichText && !editor.isAutomaticQuoteSubstitutionEnabled
        && !editor.isAutomaticDashSubstitutionEnabled && editor.string == source,
      "native plain text and undo")
    let ns = source as NSString
    let cursor = NSRange(location: NSMaxRange(ns.range(of: "bd ")), length: 0)
    editor.setSelectedRange(cursor)
    settle()
    let accent =
      storage.attribute(.foregroundColor, at: ns.range(of: "stack").location, effectiveRange: nil)
      as? NSColor
    let notes =
      storage.attribute(.foregroundColor, at: ns.range(of: "d4").location, effectiveRange: nil)
      as? NSColor
    try check(
      accent != nil && notes != nil && accent != notes,
      "calls and mini-notation use distinct colors")
    func capture(_ name: String) throws {
      guard let bitmap = host.bitmapImageRepForCachingDisplay(in: host.bounds) else {
        throw Failure.invalid
      }
      host.cacheDisplay(in: host.bounds, to: bitmap)
      try bitmap.representation(using: .png, properties: [:])?.write(to: URL(filePath: name))
    }
    try capture("Editor.png")
    host.rootView = root(.sky)
    settle()
    try check(
      editor.selectedRange() == cursor && editor.string == source, "palette switch preserves caret")
    try capture("EditorLight.png")
    let before = source
    editor.insertText("sd ", replacementRange: cursor)
    settle()
    try check(
      source.contains("bd sd [hh") && editor.selectedRange().location == cursor.location + 3,
      "typing retains native cursor and updates binding")
    editor.breakUndoCoalescing()
    try check(editor.undoManager?.canUndo == true, "typing registered with native undo manager")
    editor.undoManager?.undo()
    settle()
    try check(source == before, "native undo restores the source")
    editor.undoManager?.redo()
    settle()
    try check(source.contains("bd sd [hh"), "native redo updates the binding")
    editor.undoManager?.undo()
    settle()
    editor.setMarkedText(
      "pin", selectedRange: NSRange(location: 3, length: 0), replacementRange: cursor)
    settle()
    try check(editor.hasMarkedText() && source == before, "marked text remains under IME control")
    editor.insertText("拼", replacementRange: editor.markedRange())
    settle()
    try check(!editor.hasMarkedText() && source.contains("拼"), "IME commit updates binding")
    let desk = Desk3(vault: nil)
    var base = Opus()
    base.bars = Array(repeating: Bar3(n: 3, d: 4, bpm: 120, endBPM: 120), count: 3)
    desk.install(base)
    let revision = desk.revision
    let take = try StrudelTake3.build(
      Strudel3.example, in: base, revision: revision, bar: 1, cycles: 1)
    try check(
      desk.score == base && desk.revision == revision && take.start == 3 && take.duration == 2
        && take.audio.starts(with: Data("RIFF".utf8))
        && take.project.parts.count == base.parts.count + 2, "non-destructive cross-bar 3/4 preview"
    )
    desk.install(take.project)
    try check(
      desk.revision != take.revision && desk.score.strudelOriginal != nil, "stale take invalidation"
    )
    desk.history(false)
    try check(
      desk.score == base && desk.score.strudelOriginal == nil,
      "single undo restores previous score and source")
    let fresh = try StrudelTake3.build(Strudel3.example, in: base, revision: desk.revision, bar: 1, cycles: 1)
    try fresh.install(on: desk, text: Strudel3.example, bar: 1, cycles: 1)
    let linked = desk.score
    let edit = Strudel3.example.replacingOccurrences(of: "d4", with: "e4")
    let update = try StrudelTake3.build(edit, in: linked, revision: desk.revision, bar: 1, cycles: 1, replacing: true)
    try check(update.isUpdate && update.affected.count == 2 && update.audio.starts(with: Data("RIFF".utf8)),
      "update previews an isolated pattern without adding tracks")
    do {
      try update.install(on: desk, text: Strudel3.example, bar: 1, cycles: 1)
      throw Failure.invalid
    } catch is OpusError {}
    try check(desk.score == linked, "stale source cannot apply")
    try update.install(on: desk, text: edit, bar: 1, cycles: 1)
    try check(desk.score != linked && desk.score.parts.map(\.id) == linked.parts.map(\.id),
      "apply updates in place")
    desk.history(false)
    try check(desk.score == linked, "one undo restores the linked pattern, notes and source")
    do {
      try update.install(on: desk, text: edit, bar: 1, cycles: 1)
      throw Failure.invalid
    } catch is OpusError {}
    try check(desk.score == linked, "stale project revision cannot apply after undo")
    try panelLayouts()
    _ = app
  }
}
