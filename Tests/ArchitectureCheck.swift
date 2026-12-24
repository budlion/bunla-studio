import SwiftUI
import Combine

@MainActor enum ArchitectureCheck {
  private static func entry(_ check: (Bool, String) throws -> Void) throws {
    let domain = "studio.test.language." + UUID().uuidString
    let prefs = UserDefaults(suiteName: domain)!
    defer { prefs.removePersistentDomain(forName: domain) }
    for tag in ["zh", "zh-Hans-CN", "zh-Hant-TW", "zh_HK"] {
      try check(!StudioLanguage.initialEnglish(in: prefs, language: tag), "Chinese device language " + tag)
    }
    try check(StudioLanguage.initialEnglish(in: prefs, language: "fr-FR")
      && StudioLanguage.initialEnglish(in: prefs, language: nil)
      && prefs.persistentDomain(forName: domain)?["english"] == nil,
      "Automatic English fallback does not write an explicit preference")
    for choice in [true, false] {
      prefs.set(choice, forKey: "english")
      try check(StudioLanguage.initialEnglish(in: prefs, language: choice ? "zh-CN" : "en-US") == choice,
        "Explicit language overrides the device")
    }
    for query in ["练一句", "钢琴 练习", "练耳", "ear practice", "Piano Echo", "listen", "Jade Steps"] {
      try check(ToolGroup3.play.matches(query, expanded: false).contains(.earPractice),
        "Ear practice search " + query)
    }
    let host = Studio(restore: false)
    let desk = Desk3(exercise: try Opus.demo())
    host.desk = desk
    let view = StudioView3(s: host, d: desk)
    desk.change { $0.mute.toggle() }
    desk.tab = 2
    desk.at = 2
    let source = desk.score, focus = desk.focus, control = desk.controlRevision
    host.select(1, 1)
    host.mode = 1
    host.rec = true
    host.limit = host.song.bars * 16
    host.held[17] = Note(t: 1, n: 60, s: 0, d: 1, v: 82)
    host.stop()
    let take = host.lastTake?.id, stage = host.stageRevision, undo = host.undoStack.count
    try check(take != nil && desk.part.instrument == 7, "Pending take and non-piano arrangement")
    view.openDirectory()
    let request = StudioRequest3.tool(.earPractice)
    desk.playing = true
    view.chooseTool(request)
    try check(desk.playing && desk.sheet == .tools && host.producing, "Playing arrangement keeps its transport")
    desk.playing = false
    desk.progress = 0
    view.chooseTool(request)
    desk.progress = 0.6
    try check(desk.rendering && desk.sheet == .tools && host.producing, "An active render is preserved")
    desk.progress = nil
    try check(!desk.rendering && view.menuTarget?.policy.allows(.earPractice) == true,
      "Ending a render enables ear practice again")
    host.rec = true
    view.chooseTool(request)
    try check(host.rec && host.practice == nil && desk.sheet == .tools, "A recording cannot be interrupted")
    host.rec = false
    host.running = true
    view.chooseTool(request)
    try check(host.running && desk.sheet == .tools, "A playing performance is preserved")
    host.running = false
    let permission = host.voicePermissionHandler()
    view.chooseTool(request)
    try check(desk.sheet == .tools && host.producing, "A pending microphone request blocks practice")
    permission(false)
    view.chooseTool(request)
    try check(!host.producing && host.track == 0 && host.full && host.mode == 0 && desk.sheet == nil
      && host.practice?.length == 4 && host.practice?.playback == nil && !host.running && !host.rec,
      "Directory opens piano practice directly and waits for Listen")
    host.practice?.rewrite(rest: true)
    host.closePractice()
    try check(!host.producing && host.practice?.hasUnexportedEnding == true
      && host.finishPerformance(leaving: false) && host.practice?.ending == .rest,
      "An unexported ending survives return and backgrounding")
    host.practice?.didExport()
    host.practice?.slow = true
    try check(host.practice?.hasUnexportedEnding == true, "A changed tempo requires a new MIDI export")
    host.practice?.didExport()
    host.closePractice()
    try check(host.producing && host.practice == nil && host.track == 1 && host.bar == 1
      && !host.full && host.mode == 1 && desk.sheet == nil, "Direct return restores the Stage controls")
    view.perform(.tool(.learn))
    let open = view.earPracticeFromLearning
    desk.sheet = .capture
    open?()
    try check(host.producing && desk.sheet == .capture, "A stale lesson cannot dismiss recording")
    desk.sheet = .learn
    view.earPracticeFromLearning?()
    try check(host.practice?.origin?.learning == true && desk.sheet == nil, "Learning opens ear practice")
    host.practice?.rewrite(rest: true)
    host.exportAnswer()
    host.closePractice(discardEnding: true)
    try check(host.exporting && host.practice?.hasUnexportedEnding == true && !host.producing,
      "A pending MIDI export preserves the answer and prevents exit")
    host.exporting = false
    host.closePractice(discardEnding: true)
    try check(host.producing && desk.sheet == .learn && host.practice == nil,
      "Explicit discard returns to Learning")
    try check(desk.focus == focus && desk.controlRevision == control && desk.score == source && desk.tab == 2
      && desk.at == 2 && host.lastTake?.id == take && host.stageRevision == stage && host.undoStack.count == undo,
      "Both paths preserve project selection, history and uninserted performance")
    desk.sheet = nil
    host.openInstruments(0)
    host.openPractice()
    host.closePractice()
    try check(!host.producing && host.practice == nil && host.track == 0, "Stage practice stays on the piano")
  }
  static func run() throws {
    func check(_ pass: Bool, _ label: String) throws {
      guard pass else { throw OpusError("Architecture failed · " + label) }
      print("PASS architecture", label)
    }
    try entry(check)
    let host = Studio(restore: false)
    let desk = Desk3(exercise: Opus())
    host.desk = desk
    let surface = StudioView3(s: host, d: desk)
    try check(surface.studioLabel(version: "9.4.2") == surface.studioLabel(version: nil) + "   9.4.2"
      && surface.studioLabel(version: "") == surface.studioLabel(version: nil),
      "Studio uses the bundle version and omits an absent version")
    func ink(_ range: Range<Int> = 0..<1, skin: StudioSkin = .candy, english: Bool = true,
      width: CGFloat = 936, track: UUID? = nil) -> LaneInk3 {
      LaneInk3(revision: desk.revision, track: track ?? desk.focus, page: range,
        size: CGSize(width: width, height: 39), skin: skin, english: english) { _, _ in }
    }
    let baseline = ink()
    let mix = Mixer3(desk: desk)
    desk.at = 0.25
    try check(ink() == baseline && Mixer3(desk: desk) == mix, "A playhead tick reuses static lanes and mixer")
    try check(Mixer3(narrow: true, desk: desk) != mix, "Mixer layout invalidates independently")
    try check(ink(1..<2) != baseline && ink(skin: .classic) != baseline && ink(english: false) != baseline
      && ink(width: 768) != baseline && ink(track: UUID()) != baseline,
      "Page, palette, language, size and track invalidate lane ink")
    desk.at = 0
    let draft = Desk3(exercise: desk.score)
    var broadcasts = 0
    let observer = draft.objectWillChange.sink { broadcasts += 1 }
    for _ in 0..<10 {
      draft.sheet = .tools
      draft.sheet = nil
      draft.tab = 2
      draft.tab = 0
    }
    observer.cancel()
    try check(broadcasts == 0, "Tools and tabs do not invalidate every desk observer")
    draft.history(false)
    draft.history(true)
    try check(draft.historyFeedback.undo == 0 && draft.historyFeedback.redo == 0,
      "Unavailable history commands do not signal success")
    let prior = Mixer3(desk: draft)
    draft.change { $0.mute.toggle() }
    try check(Mixer3(desk: draft) != prior && Mixer3(desk: draft) != mix,
      "Mixer equality retains neither stale edits nor another document")
    draft.history(false)
    draft.history(true)
    try check(draft.historyFeedback.undo == 1 && draft.historyFeedback.redo == 1,
      "A valid round trip signals each history direction once")
    let menus = StudioTool3.allCases.filter { $0.destination == .submenu }
    try check(Set(menus) == [.tracks, .export, .projects], "Submenus have no implicit operation")
    try check(StudioTool3.editors.enumerated().allSatisfy { $1.destination == .editor($0) },
      "Tab persistence and routing agree")
    for context in [StudioRouting3.Surface.arrangement, .directory, .performance, .blocked] {
      for instrument in [0, 1, 4] {
        for hasTake in [false, true] {
          let policy = StudioRouting3(surface: context, instrument: instrument, count: 1, index: 0, hasTake: hasTake)
          let menu = StudioMenuLayout3(english: true, policy: policy)
          let visible = menu.primary + menu.editors + menu.effects + menu.advanced
          let allowed = context != .blocked
          try check(Set(visible).count == visible.count && visible.allSatisfy(policy.allows)
            && menu.primary.contains(.instruments) == (allowed && context != .performance)
            && menu.primary.contains(.take) == (allowed && hasTake)
            && menu.effects.contains(.compare) == (allowed && [1, 4].contains(instrument))
            && menu.editors == (allowed ? StudioTool3.editors : [])
            && menu.advanced == (allowed ? [.strudel, .script, .arrange] : []),
            "Focused menu hides unavailable actions and keeps editor and advanced order")
          let chinese = StudioMenuLayout3(english: false, policy: policy)
          try check(chinese.title == "制作台" && menu.title == "Studio"
            && chinese.directory == "全部工具…" && menu.directory == "All tools…"
            && visible.allSatisfy { chinese.title($0) == $0.copy.zh && menu.title($0) == $0.copy.en },
            "Every app-owned menu item uses the chosen language")
          try check(StudioTool3.allCases.allSatisfy { tool in
            let blocked = context == .blocked || menus.contains(tool) ||
              (context == .performance && [.instruments, .earPractice, .save].contains(tool)) ||
              (tool == .take && !hasTake) || (tool == .compare && instrument == 0) || (tool == .board && instrument == 4)
            return policy.allows(tool) == !blocked
          }, "All tool states \(context) instrument \(instrument) take \(hasTake)")
        }
      }
    }

    surface.openDirectory()
    let stale = surface.menuTarget
    let initial = desk.revision
    for request in [StudioRequest3.tool(.take), .tool(.projects), .add(-1), .up, .down, .remove] {
      surface.chooseTool(request)
      try check(desk.sheet == .tools && desk.revision == initial && desk.tab == 0,
        "Rejected action preserves directory and project")
    }
    desk.sheet = .script
    stale?.open(.mixer)
    try check(desk.sheet == .script && desk.tab == 0, "Stale menu rechecks the sheet")
    desk.sheet = nil
    let full = StudioRouting3(surface: .directory, instrument: 0, count: Opus.trackLimit, index: 2, hasTake: true)
    try check(full.rejection(.add(0)) != nil && full.rejection(.duplicate) != nil &&
      full.rejection(.remove) == nil, "Bounded track actions")
    host.openInstruments(0)
    host.rec = true
    try check(!host.leaveStage(for: .directory, desk: desk) && host.rec && !host.producing,
      "Menu cannot stop a recording")
    host.rec = false
    try check(!host.leaveStage(for: .tool(.take), desk: desk) && !host.producing,
      "Unavailable tool cannot leave the performance desk")
    try check(host.leaveStage(for: .tool(.mixer), desk: desk) && host.producing && desk.revision == initial,
      "Successful handoff keeps the project")

    // Hold onto the old command just as a native menu can while a desk changes.
    desk.change { $0.mute.toggle() }
    let mixCommand = surface.scoreCommands
    let bars = BarLoop3(first: 1, count: 2)
    desk.setLoop(bars)
    mixCommand.step(false)
    try check(desk.loop == bars && desk.undo.count == 2,
      "Stale arrangement undo cannot remove a newer loop")
    let loopCommand = surface.scoreCommands
    desk.beginEdit()
    loopCommand.step(false)
    try check(!surface.scoreCommands.canUndo && desk.isGrouping && desk.loop == bars,
      "Menu undo cannot split an active drag")
    desk.endEdit()
    desk.sheet = .tools
    loopCommand.step(false)
    desk.sheet = nil
    host.producing = false
    loopCommand.step(false)
    try check(desk.loop == bars && !surface.scoreCommands.canUndo,
      "A sheet or a desk change blocks queued arrangement commands")
    host.producing = true
    loopCommand.step(false)
    loopCommand.step(false)
    try check(desk.loop == nil && desk.undo.count == 1 && surface.scoreCommands.canRedo,
      "A repeated menu event cannot consume the preceding edit")
    surface.scoreCommands.step(true)
    try check(desk.loop == bars && !desk.canRedo, "A refreshed menu can redo the loop")
    let exercise = Desk3(exercise: Opus())
    exercise.add(1)
    var covered = false, resets = 0
    let lessonCommand = EditTarget3.score(exercise, active: { !covered }, beforeStep: { resets += 1 })
    covered = true
    lessonCommand.step(false)
    try check(!exercise.canRedo && resets == 0, "A nested panel blocks underlying lesson history")
    covered = false
    lessonCommand.step(false)
    try check(exercise.canRedo && resets == 1 && desk.loop == bars && !desk.canRedo,
      "Lesson history stays separate from the arrangement")

    try host.install(Song())
    host.producing = false
    let bpm = host.song.bpm
    host.setStageTempo(bpm + 1)
    let firstTempo = EditTarget3.stage(host)
    host.setStageTempo(bpm + 2)
    firstTempo.step(false)
    let nextTempo = EditTarget3.stage(host)
    host.producing = true
    nextTempo.step(false)
    try check(host.song.bpm == bpm + 2 && !EditTarget3.stage(host).canUndo,
      "Stage commands reject a stale tempo or a switched desk")
    host.producing = false
    EditTarget3.stage(host).step(false)
    try check(host.song.bpm == bpm + 1 && desk.loop == bars,
      "Fresh Stage undo only changes the performance")

    var history = CommandHistory3<Int, String>(limit: 2, equivalent: ==)
    history.record(from: 1, to: 2, label: "First")
    _ = history.step(forward: false, current: 2) { _ in }
    history.begin()
    history.record(from: 1, to: 3, label: "Gesture")
    _ = try? history.step(forward: false, current: 3) { _ in throw Failure.invalid }
    history.record(from: 3, to: 1, label: "Gesture")
    history.end()
    try check(history.undoStates.isEmpty && history.redoStates == [2],
      "Failed validation during a gesture preserves the original redo branch")
    func permitted(_ action: String, rec: Bool = false, stage: Bool = false, studio: Bool = false,
                   start: Bool = true) -> Bool {
      TransportPolicy3.permits(action, recording: rec, stagePlaying: stage, studioPlaying: studio, startingRecord: start)
    }
    try check(!permitted("studioPlay", stage: true) && !permitted("play", studio: true) &&
      !permitted("hit", studio: true) && !permitted("record", studio: true) &&
      permitted("studioStop", stage: true), "Competing live starts fail, stop remains available")
    try check(!permitted("play", rec: true) && !permitted("undo", rec: true) &&
      !permitted("studioPlay", rec: true) && !permitted("record", rec: true) &&
      permitted("hit", rec: true) && permitted("record", rec: true, start: false) &&
      permitted("status", rec: true), "Recording accepts notes, status and explicit stop")
  }
}
