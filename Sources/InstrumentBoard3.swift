import SwiftUI

/// Capture the original destination when the board opens. A later focus change
/// or an unrelated edit must never redirect the audition or the final Apply.
struct FXInstrumentOwner3 {
  let title: String
  let key: String
  let initial: FXPreset3?
  let performance: Bool
  let preview: (FXPreset3?, @escaping () -> Void) throws -> Void
  let stop: () -> Void
  let commit: (FXPreset3?) throws -> Void
  let close: () -> Void

  @MainActor static func stage(_ studio: Studio, close: @escaping () -> Void) -> Self {
    let track = studio.track
    let revision = studio.stageRevision
    return Self(title: studio.name(track), key: "stage.\(track).\(revision)",
      initial: studio.song.boards[track], performance: true,
      preview: { preset, _ in try studio.previewBoard(preset, track: track, revision: revision) },
      stop: { studio.stopBoardPreview() },
      commit: { try studio.applyBoard($0, track: track, revision: revision) },
      close: close)
  }

  @MainActor static func track(_ desk: Desk3) -> Self {
    let id = desk.part.id
    let revision = desk.revision
    return Self(title: desk.part.name, key: "part.\(id).\(revision)",
      initial: desk.part.board, performance: false,
      preview: { try desk.previewBoard($0, id: id, revision: revision, ended: $1) },
      stop: { desk.stopBoardPreview() },
      commit: { try desk.applyBoard($0, id: id, revision: revision) },
      close: { if desk.sheet == .board { desk.sheet = nil } })
  }
}

struct TrackBoard3: View {
  @State private var owner: FXInstrumentOwner3
  init(desk: Desk3) {
    _owner = State(initialValue: .track(desk))
  }
  var body: some View { FXGraphEditor3(instrument: owner) }
}

struct StageBoard3: View {
  @State private var owner: FXInstrumentOwner3
  init(studio: Studio) {
    _owner = State(initialValue: .stage(studio) { studio.editingBoard = false })
  }
  var body: some View { FXGraphEditor3(instrument: owner) }
}
