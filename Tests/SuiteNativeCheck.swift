import SwiftUI

/// Run with compile_app_test from Tests/support.sh. Does not open devices or a project vault.
@main @MainActor struct SuiteNativeCheck {
  static func expect(_ passed: Bool, _ name: String) throws {
    guard passed else { throw OpusError("FAILED " + name) }
    print("PASS", name)
  }

  static func main() throws {
    let stage = Studio(restore: false)
    let desk = Desk3(exercise: try Opus.demo())
    stage.desk = desk
    let view = StudioView3(s: stage, d: desk)
    desk.change { $0.mute.toggle() }
    desk.at = 2
    desk.tab = 2
    let original = desk.score, focus = desk.focus, revision = desk.controlRevision
    let edits = view.scoreCommands
    func select(_ destination: SuiteWorkspace3, audioProtected: Bool = false) -> Bool {
      stage.switchWorkspace(destination, desk: desk, audioProtected: audioProtected) == nil
    }

    try expect(stage.activeWorkspace == .studio && stage.suite.opened.isEmpty, "Studio opens without web tools")
    try expect(SuiteWorkspace3.allCases.map(\.rawValue) ==
      ["studio", "play", "audio", "sketch", "set", "sessions", "reel", "remote", "review", "tempo"], "Original grid and independent training")
    desk.sheet = .capture
    try expect(!select(.review) && desk.sheet == .capture, "Recording sheet cannot be displaced")
    desk.sheet = nil
    desk.progress = 0.5
    try expect(!select(.play) && desk.rendering, "Rendering stays in Studio")
    desk.progress = nil
    let permission = stage.voicePermissionHandler()
    try expect(!select(.play), "Pending microphone permission blocks switching")
    permission(false)
    try expect(select(.play) && !stage.producing, "Native instruments open")
    stage.rec = true
    try expect(!select(.studio) && !select(.sketch) && stage.rec && !stage.producing, "No implicit recording stop")
    stage.rec = false
    let playing = stage.track
    try expect(select(.sketch) && stage.producing && view.menuTarget == nil, "Hidden arrangement menu is inactive")
    edits.step(false)
    try expect(desk.controlRevision == revision, "Stale undo cannot edit a hidden arrangement")
    stage.suite.setBusy(true, for: .sketch)
    try expect(!select(.review) && stage.activeWorkspace == .sketch, "Web capture and render guard")
    stage.suite.setBusy(false, for: .sketch)
    try expect(select(.review) && select(.sketch) && stage.suite.opened == [.sketch, .review], "Stable retained web tools")
    try expect(select(.tempo) && stage.activeWorkspace == .tempo, "Open independent training")
    try expect(select(.audio) && !select(.studio, audioProtected: true), "Active Audio work stays visible")
    try expect(select(.play) && stage.track == playing && select(.studio), "Return to the same instrument")
    try expect(desk.score == original && desk.focus == focus && desk.controlRevision == revision &&
      desk.tab == 2 && desk.at == 2 && desk.canUndo, "Project, history, editor and playhead survive")
  }
}
