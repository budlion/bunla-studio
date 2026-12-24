import Foundation

/// Offline numerical probes only. No device, permissions or persistent user session.
@MainActor func runInstrumentBoardChecks3(_ check: (Bool, String) throws -> Void) throws {
  let mute = FXGraph3.Node(id: 1, kind: .amp, a: 0, values: [0, 0.5, 0])
  let blend = FXGraph3.Node(id: 2, kind: .blend, a: 0, b: 1, values: [0.5])
  let half = FXPreset3(name: "Half", graph: .init(nodes: [mute, blend], output: 2), bypass: false)
  let silence = FXPreset3(name: "Mute", graph: .init(nodes: [mute], output: 1), bypass: false)
  var bypass = half
  bypass.bypass = true
  var invalid = half
  invalid.graph.nodes[0].a = 2
  func refused(_ action: () throws -> Void) -> Bool {
    do { try action(); return false } catch { return true }
  }

  var project = Opus()
  project.bars = [Bar3(n: 1, bpm: 240, endBPM: 240)]
  project.parts[0].notes = [Tone3(pitch: 60, start: 0, duration: 0.25)]
  project.parts[0].volume = 0.3
  project.parts[0].sendA = 0
  project.parts[0].sendB = 0
  project.master.ratio = 1
  let dry = try Render3.render(project)
  project.parts[0].board = half
  let restored = try Opus.read(project.data3())
  try check(restored == project && restored.version == 4, "instrument board and format round-trip")
  let wet = try Render3.render(restored)
  let peak = dry.left.map { abs($0) }.max() ?? 0
  let delta = zip(wet.left, dry.left).map { abs($0 - 0.5 * $1) }.max() ?? 1
  try check(peak > 0 && delta < peak * 0.001, "render applies parallel insert once")
  project.parts[0].board = bypass
  let skipped = try Render3.render(project)
  try check(dry.left == skipped.left && dry.right == skipped.right, "global board bypass restores dry stem")
  project.parts[0].board = invalid
  try check(refused { _ = try project.checked() }, "project rejects cyclic board")
  project.parts[0].board = half
  project.version = 3
  try check(refused { _ = try Opus.read(JSONEncoder().encode(project)) }, "reject board with legacy version")
  project.parts[0].board = nil
  let legacy = try Opus.read(project.data3())
  try check(legacy.version == 3 && legacy.parts[0].board == nil, "last insert removal restores v3 compatibility")

  let delays = (1...16).map {
    FXGraph3.Node(id: $0, kind: .delay, a: $0 - 1, values: [0.3, 0.4, 0.2])
  }
  let chain = FXPreset3(name: "16 delays", graph: .init(nodes: delays, output: 16), bypass: true)
  var large = Opus()
  large.parts = (0..<4).map { Part3(name: "Budget \($0)", instrument: 0, board: chain) }
  _ = try large.checked()
  large.parts.append(Part3(name: "Overflow", instrument: 0, board: chain))
  try check(refused { _ = try large.checked() }, "time-effect budget counts bypassed boards")
  var separate = legacy
  var second = separate.parts[0]
  second.id = UUID()
  second.board = silence
  separate.parts.append(second)
  let isolated = try Render3.render(separate)
  try check(isolated.left == dry.left && isolated.right == dry.right, "another track's insert cannot affect this stem")

  let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
  defer { try? FileManager.default.removeItem(at: folder) }
  let vault = Vault3(folder)
  try vault.store(legacy)
  let blocked = Desk3(vault: Vault3(folder, byteLimit: 1))
  let before = blocked.revision
  try check(refused { try blocked.applyBoard(half, id: blocked.part.id, revision: before) }
    && blocked.revision == before && blocked.score == legacy && !blocked.canUndo && vault.load()?.0 == legacy,
    "failed board save preserves disk, revision and undo")
  let writable = Desk3(vault: vault)
  try writable.applyBoard(half, id: writable.part.id, revision: writable.revision)
  let backup = try Opus.read(Files3.read(vault.backup))
  try check(backup == legacy && vault.load()?.0 == restored, "vault recovers v4 and keeps the previous project")

  let desk = Desk3(exercise: legacy)
  let id = desk.part.id
  let old = desk.revision
  try desk.applyBoard(half, id: id, revision: old)
  try check(desk.score == restored && refused { try desk.applyBoard(nil, id: id, revision: old) },
    "board edit commits once and stale editor cannot overwrite")
  desk.history(false)
  try check(desk.score == legacy, "board edit undo restores legacy track")
  desk.history(true)
  try check(desk.score == restored, "board edit redo restores graph and version")

  var stage = Song()
  let event = Note(t: 0, n: 60, s: 0, d: 1)
  stage.events = [event]
  let studio = Studio(restore: false)
  try studio.install(stage)
  studio.desk = desk
  studio.openInstruments(0)
  try check(studio.song.boards[0] == half && studio.finishPerformance() && studio.song.boards.isEmpty,
    "opening a track in Performance only borrows its board")
  studio.desk = nil
  studio.openInstruments(0)
  let revision = studio.stageRevision
  try studio.previewBoard(half, track: 0, revision: revision)
  studio.stopBoardPreview()
  try check(studio.song.boards.isEmpty && studio.stageRevision == revision, "live preview is transient")
  try studio.applyBoard(half, track: 0, revision: revision)
  try check(studio.song.boards == [0: half] && refused {
    try studio.applyBoard(nil, track: 0, revision: revision)
  }, "performance owns independent board and rejects stale writes")
  studio.undo()
  try check(studio.song.boards.isEmpty, "undo performance board in one step")
  studio.redo()
  stage = try Song.read(JSONEncoder().encode(studio.song))
  let take = PerformanceTake3(stage, events: stage.events, first: 0, micFrames: 0)
  try check(stage.boards == [0: half] && take?.parts.first?.board == half
    && take?.parts.first?.notes.count == 1, "stage recovery and editable take keep insert")
  stage.boards[4] = half
  try check(!stage.validBoards, "stage never assigns instrument boards to microphone")
  stage.boards[4] = nil

  stage.boards[1] = bypass
  let converted = Opus.from(stage)
  try check(converted.parts.last?.board == bypass && converted.parts.last?.notes.isEmpty == true,
    "Stage conversion preserves configured silent tracks")
  stage.boards[1] = nil

  func livePeak(_ value: FXPreset3, frames: Int = 1024) -> Float {
    var song = stage
    song.boards[0] = value
    let mix = Mixer()
    mix.sequence(song, origin: 0, first: 0)
    mix.add(event, 0, 4096, song, [])
    var samples = [Float](repeating: 0, count: frames)
    samples.withUnsafeMutableBufferPointer { mix.fill($0) }
    return samples.map { abs($0) }.max() ?? 0
  }
  try check(livePeak(bypass) > 0 && livePeak(silence) == 0, "live mixer insert controls only its instrument")
  let echo = FXPreset3(name: "Late", graph: .init(nodes: [
    .init(id: 1, kind: .delay, a: 0, values: [1, 0, 1])
  ], output: 1), bypass: false)
  try check(livePeak(echo, frames: 39_000) == 0 && livePeak(echo, frames: 41_000) > 0,
    "fully wet delay survives a silent gap after the last voice releases")
}
