import SwiftUI

/// The focused scene owns menu dispatch, including the transition from performance.
/// The directory and menu share a destination. File pickers and editing dialogs block both.
struct StudioMenuTarget3 {
  let policy: StudioRouting3
  let directory: () -> Void
  let open: (StudioTool3) -> Void
}

private struct StudioMenuKey3: FocusedValueKey { typealias Value = StudioMenuTarget3 }
private struct ArrangementKey3: FocusedValueKey { typealias Value = () -> Void }
extension FocusedValues {
  var returnToArrangement3: (() -> Void)? {
    get { self[ArrangementKey3.self] }
    set { self[ArrangementKey3.self] = newValue }
  }
  var studioMenu3: StudioMenuTarget3? {
    get { self[StudioMenuKey3.self] }
    set { self[StudioMenuKey3.self] = newValue }
  }
}

/// Keep routine actions near the top. The searchable directory owns the
/// complete catalog, including occasional tasks such as restoring versions.
struct StudioMenuLayout3 {
  let english: Bool
  let policy: StudioRouting3?

  var title: String { english ? "Studio" : "制作台" }
  var directory: String { english ? "All tools…" : "全部工具…" }
  var primary: [StudioTool3] { available([.learn, .liveScore, .instruments, .record, .take]) }
  var editors: [StudioTool3] { available(StudioTool3.editors) }
  var effects: [StudioTool3] { available([.board, .blueprint, .compare, .units]) }
  var advanced: [StudioTool3] { available(ToolGroup3.advanced.items) }

  func title(_ tool: StudioTool3) -> String { english ? tool.copy.en : tool.copy.zh }
  private func available(_ tools: [StudioTool3]) -> [StudioTool3] {
    guard let policy else { return [] }
    return tools.filter(policy.allows)
  }
}

struct StudioMenus3: SwiftUI.Commands {
  @FocusedValue(\.studioMenu3) private var target
  @FocusedValue(\.returnToArrangement3) private var back
  // Scene commands live outside the document view. Observe the same preference
  // as StudioLanguage so switching languages also refreshes the menu heading.
  @AppStorage("english") private var english = StudioLanguage.shared.english

  var body: some SwiftUI.Commands {
    let menu = StudioMenuLayout3(english: english, policy: target?.policy)
    CommandMenu(menu.title) {
      Button(menu.directory) { target?.directory() }
        .keyboardShortcut("k", modifiers: .command).disabled(target == nil)
      if let back {
        Button(english ? "Return to arrangement" : "返回编曲", action: back)
          .keyboardShortcut("j", modifiers: [.command, .shift])
      } else if target != nil {
        Divider()
        ForEach(menu.primary, id: \.self) { entry($0, menu) }
        Divider()
        Menu(english ? "Editors" : "编辑器") {
          ForEach(menu.editors, id: \.self) { entry($0, menu) }
        }
        Menu(english ? "Effects" : "效果器") {
          ForEach(menu.effects, id: \.self) { entry($0, menu) }
        }
        Menu(english ? "Advanced" : "进阶工具") {
          ForEach(menu.advanced, id: \.self) { tool in
            if tool == .strudel {
              entry(tool, menu).keyboardShortcut("j", modifiers: [.command, .shift])
            } else { entry(tool, menu) }
          }
        }
      }
    }
  }

  private func entry(_ tool: StudioTool3, _ menu: StudioMenuLayout3) -> some View {
    Button(menu.title(tool)) { target?.open(tool) }
  }
}

extension StudioView3 {
  private var routing: StudioRouting3 {
    d.routing(canNavigate ? .arrangement : (navigationReady && d.sheet == .tools ? .directory : .blocked),
      hasTake: s.lastTake != nil, stageReady: s.readyForPractice)
  }
  /// The learning index can hand off only while it is still the presented
  /// sheet. A queued tap must never dismiss a newer workflow.
  var earPracticeFromLearning: (() -> Void)? {
    guard navigationReady, d.sheet == .learn, routing.practiceReady else { return nil }
    return {
      guard navigationReady, d.sheet == .learn, routing.practiceReady else { return }
      d.sheet = nil
      s.openPianoPractice(fromLearning: true)
    }
  }
  var menuTarget: StudioMenuTarget3? {
    guard routing.canBrowse else { return nil }
    return StudioMenuTarget3(policy: routing, directory: openDirectory, open: { chooseTool(.tool($0)) })
  }
  func openDirectory() {
    if routing.surface == .directory { d.sheet = nil } else if canNavigate { d.sheet = .tools }
  }
  func chooseTool(_ request: StudioRequest3) {
    let policy = routing
    guard policy.canBrowse else { return }
    if let reason = policy.rejection(request) { d.hint = reason; return }
    if policy.surface == .directory { d.sheet = nil }
    perform(request)
  }
  func directoryButton(compact: Bool) -> some View {
    let name = s.l("全部工具", "All tools")
    return HStack(spacing: 4) {
      if patternProject == d.score.id || d.score.strudelOriginal != nil {
        pad(compact ? "" : "Strudel", "chevron.left.forwardslash.chevron.right", false, 33) {
          perform(.tool(.strudel))
        }.accessibilityIdentifier("studio.strudel").accessibilityLabel(StudioTool3.strudel.title)
          .help(s.l("切换到 Strudel 工作区 ⇧⌘J", "Switch to Strudel ⇧⌘J"))
      }
      Button(action: openDirectory) {
        face(compact || patternProject == d.score.id || d.score.strudelOriginal != nil ? "" : name,
          "square.grid.2x2", false, 33)
          .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
      }.buttonStyle(StudioPress3())
        .accessibilityLabel(name).accessibilityIdentifier("studio.tools")
        #if os(macOS)
          .task { await DirectoryGlyphs3.prepare() }
        #endif
        .help(s.l("搜索全部工具 ⌘K", "Search all tools ⌘K"))
    }
  }
  func perform(_ request: StudioRequest3) {
    guard canNavigate else { return }
    if let reason = routing.rejection(request) { d.hint = reason; return }
    switch request {
    case .project(let action):
      if action == .rename { editName(1); return }
      d.attempt {
        let next: Opus
        switch action {
        case .blank: next = Opus()
        case .copyStage: next = Opus.from(s.song)
        case .jiangyue: next = try Opus.demo()
        case .canon: next = Opus.from(.canon())
        case .jade: next = Opus.from(try .jade())
        case .insertPart: d.request("part"); return
        case .rename: return
        }
        d.replaceProject(next)
      }
    case .add(let instrument):
      let before = d.score.parts.count
      d.add(instrument)
      guard d.score.parts.count > before else { return }
      selectEditor(instrument == 4 ? 4 : 0)
    case .rename: editName(2)
    case .duplicate: d.append(d.part.duplicate())
    case .remove: if d.score.parts.count > 1 { pendingDelete = true }
    case .up: if d.index > 0 { d.update { $0.parts.swapAt(d.index, d.index - 1) } }
    case .down: if d.index + 1 < d.score.parts.count { d.update { $0.parts.swapAt(d.index, d.index + 1) } }
    case .export(let code): d.bounce(code)
    case .tool(let tool):
      switch tool.destination {
      case .panel(let sheet): show(sheet)
      case .instruments: s.openInstruments(d.part.instrument)
      case .earPractice: s.openPianoPractice(fromLearning: false)
      case .editor(let tab): selectEditor(tab)
      case .audioImport: selectEditor(4); d.request("clip")
      case .open: d.request("project")
      case .save: d.save(version: true)
      case .strudel:
        patterns.load(d.score, bar: d.bar)
        patternProject = d.score.id
        show(.strudel)
      case .settings:
        #if os(macOS)
          openSettings()
        #else
          d.sheet = .preferences
        #endif
      case .submenu: return // rejected by the routing policy
      }
    }
  }
}
