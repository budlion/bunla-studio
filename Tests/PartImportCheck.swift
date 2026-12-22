import Foundation

@MainActor enum PartImportCheck {
  /// The fixture was exported by website/studio/score.js toNative, including
  /// a half-beat rest, a legato attack and a small performance delay.
  static func run(_ check: (Bool, String) throws -> Void) throws -> (Desk3, ImportedPart3) {
    let url = URL(filePath: "web-answer.json")
    let original = try Opus.read(Files3.read(url))
    let incoming = original.parts[0]
    var project = Opus()
    project.title = "Vocal session"
    project.bars = [Bar3(n: 3), Bar3(n: 4, bpm: 120, endBPM: 156)]
    project.parts[0].notes = [Tone3(pitch: 60, start: 0, duration: 0.5)]
    // Reuse the file's IDs in the destination to prove that import rekeys both.
    project.parts[0].id = incoming.id
    project.parts[0].notes[0].id = incoming.notes[0].id
    let samples = Array(repeating: Float(0.02), count: 22050)
    let wav = try Bounce3(left: samples, right: samples, lufs: -30, peakDB: -25)
      .wav(rate: 44100, bits: 16)
    let clip = Clip3(name: "Voice", audio: wav, start: 0, duration: 0.5)
    project.parts.append(Part3(name: "Voice", instrument: 4, clips: [clip]))
    let d = Desk3(exercise: try project.checked())
    d.seek(3.25)
    let host = Studio(restore: false)
    host.desk = d
    let surface = StudioView3(s: host, d: d)
    func pick() throws -> ImportedPart3 {
      surface.perform(.project(.insertPart))
      try check(d.importing && d.kind == "part", "Part selection has its own importer")
      d.importing = false
      d.load(url)
      guard let draft = d.incomingPart else { throw OpusError("Part picker: " + d.error) }
      return draft
    }
    let canceled = try pick()
    let revision = d.controlRevision
    d.sheet = nil
    try check(d.incomingPart == nil && d.score == project && d.controlRevision == revision &&
      !d.canUndo && !canceled.isCurrent(on: d), "PART-01 Cancel preserves the original session")
    let draft = try pick()
    try check(draft.isCurrent(on: d) && !canceled.isCurrent(on: d) &&
      (try? canceled.insert(on: d, bar: 1)) == nil, "Discarded part cannot overwrite a new choice")
    let solo = try draft.audition(in: project, bar: 1)
    let sound = try Render3.render(solo)
    let onset = sampleFrame(solo.clock.seconds(0.5) + 0.015)
    try check(solo.parts.count == 1 && solo.bars == [project.bars[1]] &&
      solo.parts[0].notes[0].start == 0.5 && solo.parts[0].notes[0].lag == 0.015 &&
      sound.left.prefix(onset - 1).allSatisfy { abs($0) < 0.000001 } &&
      sound.left.dropFirst(onset).contains { abs($0) > 0.0001 } &&
      !d.canUndo && d.score == project, "PART-02 Audition keeps the leading rest at the destination ramp")
    try draft.insert(on: d, bar: 1)
    let after = d.score
    let added = d.part
    try check(after.parts.count == 3 && after.parts.last == added &&
      Array(after.parts.dropLast()) == project.parts && after.bars == project.bars && after.id == project.id &&
      added.id != incoming.id && Set(added.notes.map(\.id)).isDisjoint(with: incoming.notes.map(\.id)) &&
      added.notes.map(\.start) == [3.5, 4.25] && added.notes.map(\.pitch) == [78, 76] &&
      added.notes.first?.style == "legato" && added.notes.first?.lag == 0.015 &&
      d.at == 3 && d.undo.count == 1, "PART-03 Fresh IDs, unchanged vocal WAV and backing, one new track")
    try check((try? draft.insert(on: d, bar: 1)) == nil, "Part confirmation is single use")
    d.sheet = nil
    d.history(false)
    try check(d.score == project && d.at == 3.25 && !d.canUndo && d.canRedo,
      "PART-04 One undo restores the entire destination")
    d.history(true)
    try check(d.score == after && d.at == 3 && d.focus == added.id, "Part redo restores the approved copy")
    let stale = try pick()
    d.setLoop(BarLoop3(first: 0, count: 1))
    let token = d.controlRevision
    try check((try? stale.insert(on: d, bar: 1)) == nil && d.controlRevision == token &&
      d.score == after, "PART-05 A changed destination refuses a stale insert")
    d.sheet = nil
    d.request("part")
    d.importing = false
    d.history(false)
    d.load(url)
    try check(!d.error.isEmpty && d.sheet == nil && d.canRedo && d.score == after,
      "A change while choosing the part preserves redo")
    d.error = ""
    let rejected = URL(filePath: "invalid-part.json")
    var withAudio = original
    withAudio.parts[0].clips = [clip]
    var withUnit = original
    withUnit.parts[0].au = "Untrusted"
    for example in [project, Opus(), withAudio, withUnit] {
      try example.data3().write(to: rejected)
      try check((try? ImportedPart3.read(rejected, revision: token)) == nil, "Reject a non-note or multi-track file")
    }
    try Data(repeating: 0x20, count: 8 * 1024 * 1024 + 1).write(to: rejected)
    try check((try? ImportedPart3.read(rejected, revision: token)) == nil, "Reject import beyond 8 MiB")
    let full = StudioRouting3(surface: .arrangement, instrument: 0, count: Opus.trackLimit, index: 2, hasTake: false)
    try check(full.rejection(.project(.insertPart)) != nil, "Track limit blocks the part picker")
    var short = project
    short.bars[1].n = 1
    let extended = try draft.adding(to: short, bar: 1)
    try check(extended.bars.count == 3 && extended.bars.last?.bpm == 156 &&
      Array(extended.bars.prefix(2)) == short.bars, "Extra bars continue at the end of the ramp")
    return (d, try pick())
  }
}
