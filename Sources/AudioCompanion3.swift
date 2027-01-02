#if os(macOS)
import SwiftUI
import ServiceManagement

/// Every active row has its own history, even when another app is selected in the window.
private struct PlaybackHistoryButtons3: View {
  @ObservedObject var rack: PlaybackRack3
  let name: String
  var body: some View {
    Button { rack.history(false) } label: { Image(systemName: "arrow.uturn.backward") }
      .disabled(!rack.canUndo).accessibilityLabel(name + " · " + tr("撤销", "Undo"))
    Button { rack.history(true) } label: { Image(systemName: "arrow.uturn.forward") }
      .disabled(!rack.canRedo).accessibilityLabel(name + " · " + tr("重做", "Redo"))
  }
}

/// Standalone startup allocates no arranger, project store or Stage engine.
struct AudioCompanion3: App {
  #if BANDROOM_TESTING
    static weak var testSession: LoopSession3?
    static var testReopen: (() -> Void)?
    static var testTogglePanel: (() -> Void)?
    static weak var testPanel: NSWindow?
    static var testUpdates: MacUpdates3?
    @StateObject private var updates = AudioCompanion3.testUpdates ?? MacUpdates3()
  #else
    @StateObject private var updates = MacUpdates3()
  #endif
  @NSApplicationDelegateAdaptor(AudioTermination3.self) private var termination

  var body: some Scene {
    AudioScenes3(termination: termination, updates: updates)
    MacUpdateWindow3(updates: updates)
  }
}

/// Running Studio with --audio must not restore Studio's update window or touch its pending install.
struct AudioShortcut3: App {
  @NSApplicationDelegateAdaptor(AudioTermination3.self) private var termination

  var body: some Scene { AudioScenes3(termination: termination, updates: nil) }
}

private struct AudioScenes3: Scene {
  let termination: AudioTermination3
  let updates: MacUpdates3?
  @StateObject private var session = LoopSession3(initialPane: AppPlayback3.supported ? .playback : .canvas)
  @StateObject private var windows = AudioWindows3()
  @Environment(\.openWindow) private var open
  @AppStorage(StudioSkin.key) private var skin: StudioSkin = .initial

  private func workspace(_ host: AudioWindows3.Host) -> some View {
    AudioWindowWorkspace3(session: session, windows: windows, host: host, updates: updates)
      .toolbarBackground(Color.clear, for: .windowToolbar)
      .environment(\.studioSkin, skin)
  }

  private var panel: some Scene {
    Window(tr("Bunla Audio · 菜单栏", "Bunla Audio · Menu Bar"), id: AudioWindows3.panelID) {
      workspace(.panel)
    }
    .windowToolbarStyle(.unifiedCompact(showsTitle: false))
    .defaultSize(width: 960, height: 580)
  }

  var body: some Scene {
    Window("Bunla Audio", id: "bandroom.audio") {
      workspace(.main)
    }
    .windowToolbarStyle(.unifiedCompact(showsTitle: false))
    .defaultSize(width: 1100, height: 680)
    .onChange(of: session.busy, initial: true) { [windows] _, busy in
      windows.install(session, open: open, busy: busy)
      termination.attach(session, embedded: false)
      termination.reopen = { [weak windows] in windows?.showMain() }
      if let updates { termination.observeUpdates(updates) }
      #if BANDROOM_TESTING
        AudioCompanion3.testSession = session
        AudioCompanion3.testReopen = termination.reopen
        AudioCompanion3.testTogglePanel = { [weak windows] in windows?.testClick() }
      #endif
    }
    .commands {
      EditCommands3()
      if let updates { MacUpdateCommands3(updates: updates) }
      CommandGroup(replacing: .appSettings) {
        Button(tr("输出设置…", "Output settings…")) { session.showOutputDesk = true }
          .keyboardShortcut(",")
          .disabled(!session.canAdjustPlayback || windows.presenter == nil || windows.sheet != nil
            || session.showOutputDesk || session.pathInspection != nil || session.sendEditor != nil)
      }
      CommandGroup(after: .toolbar) {
        Button(tr("音频路由", "Audio routing")) { session.pane = .canvas }
          .keyboardShortcut("1", modifiers: .command).disabled(!session.ownsWorkspace)
        Button(tr("应用混音", "App mixer")) { session.pane = .playback }
          .keyboardShortcut("2", modifiers: .command).disabled(!session.ownsWorkspace)
        if AppPlayback3.supported {
          Button(tr("音频总览", "Audio overview")) { session.pane = .overview }
            .keyboardShortcut("3", modifiers: .command).disabled(!session.ownsWorkspace)
        }
      }
      CommandMenu(tr("外观", "Appearance")) {
        Button(tr("改用英文", "Switch to Chinese")) { StudioLanguage.shared.english.toggle() }
        Divider()
        ForEach(StudioSkin.allCases, id: \.self) { style in
          Button {
            skin = style
          } label: {
            Label(style.title(StudioLanguage.shared.english), systemImage: style == skin ? "checkmark" : "circle")
          }
        }
      }
      CommandGroup(replacing: .appTermination) {
        Button(tr("退出 Bunla Audio", "Quit Bunla Audio")) { NSApp.terminate(nil) }
          .keyboardShortcut("q")
      }
    }
    // As with Software Update, only the first Window launches automatically.
    // Disable restoration on the NSWindow itself, including on macOS 14.
    panel
  }
}

/// The host owns its delegate. The embedded sheet owns its recording session.
/// A request from the Dock or the Quit command follows the same decision.
@MainActor final class AudioTermination3: NSObject, NSApplicationDelegate {
  private weak var session: LoopSession3?
  private var embedded = false
  private var quitting = false
  var reopen: (() -> Void)?

  // A closed or reopened workspace must neither stop nor duplicate the daily check.
  private var updateObserver: Task<Void, Never>?
  func observeUpdates(_ updates: MacUpdates3) {
    guard updateObserver == nil else { return }
    updateObserver = Task { await updates.observe() }
  }

  func applicationWillTerminate(_ notification: Notification) {
    updateObserver?.cancel()
  }

  func attach(_ session: LoopSession3, embedded: Bool) {
    guard !quitting, self.session?.protectsTake != true || self.session === session else { return }
    self.session = session
    self.embedded = embedded
  }

  func requestQuit() -> NSApplication.TerminateReply {
    guard let session, session.protectsTake else { return .terminateNow }
    if session.locked {
      session.message = tr("请先停止音频路由，再处理录音后退出。", "Stop audio routing and review any takes before quitting.")
    } else if session.playback.active {
      session.message = tr("请先到「应用混音」还原已接管的应用，再退出。",
        "Restore active apps in App mixer before quitting.")
    } else if embedded {
      session.message = tr("请先将录音写入工程，或逐个导出 WAV 后点「清除」，再退出。",
        "Before quitting, add the takes to the project or export each WAV and choose Clear.")
    } else {
      session.message = session.allTakesSaved
        ? tr("请检查导出的录音，点「完成」后再退出。", "Check the exported files and choose Done before quitting.")
        : tr("请先逐个导出 WAV，再点「完成」。要放弃录音，请点「清除」。",
          "Export each WAV and choose Done. Choose Clear only to discard takes.")
    }
    return .terminateCancel
  }

  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    beginQuit(review: {
      sender.activate()
      return Self.reviewTakes()
    }, reply: { sender.reply(toApplicationShouldTerminate: $0) })
  }

  /// Standalone Quit owns the whole session. Closing the window alone still
  /// keeps menu-bar playback alive. Studio retains its document safeguards.
  func beginQuit(timeout: Duration = .seconds(15), review: @escaping () -> NSApplication.ModalResponse,
                 reply: @escaping (Bool) -> Void) -> NSApplication.TerminateReply {
    guard !quitting else { return .terminateLater }
    guard let session, !embedded else { return requestQuit() }
    quitting = true
    session.devices.quitting = true
    session.devices.cancelChange()
    session.stopAll()
    guard session.protectsTake || session.checkingExports else {
      session.close()
      quitting = false
      return .terminateNow
    }
    // Wait for the last route, tap, bus and recording worker. Never wait on
    // the main thread or infer that a timed-out device has released its lease.
    Task {
      let confirmed = await finishQuit(session, timeout: timeout, review: review)
      let allow = confirmed && !session.protectsTake && !session.checkingExports
      if allow { session.close() }
      else {
        session.devices.quitting = false
        session.applyOutputOrder()
      }
      quitting = false
      reply(allow)
    }
    return .terminateLater
  }

  private func finishQuit(_ session: LoopSession3, timeout: Duration,
                          review: () -> NSApplication.ModalResponse) async -> Bool {
    let deadline = ContinuousClock.now.advanced(by: timeout)
    // Reuse Done's byte comparison. A saved URL alone cannot justify dismissal.
    session.finishSavedTakes()
    while session.busy || session.checkingExports {
      guard ContinuousClock.now < deadline else {
        session.message = tr("音频或文件仍在处理中。请稍后再退出。",
          "Audio or files are still being finalized. Try quitting again shortly.")
        session.pane = .canvas
        reopen?()
        return false
      }
      try? await Task.sleep(for: .milliseconds(25))
    }
    guard !session.takes.isEmpty else { return true }
    let pending = session.takes.map(\.id)
    switch review() {
    case .alertFirstButtonReturn:
      session.pane = .canvas
      reopen?()
    case .alertThirdButtonReturn:
      guard !session.busy, !session.checkingExports, pending == session.takes.map(\.id) else { return false }
      session.discard()
      return true
    default: break
    }
    return false
  }

  private static func reviewTakes() -> NSApplication.ModalResponse {
    // A closed window may still own unexported takes. Never infer discard from Quit.
    let alert = NSAlert()
    alert.messageText = tr("退出前要保留录音吗？", "Keep your recordings before quitting?")
    alert.informativeText = tr("音频路由已停止。查看录音可导出 WAV。放弃只删除临时录音，已导出的文件不受影响。",
      "Routing has stopped. Review takes to export WAV files. Discard removes temporary takes only. Exported files are kept.")
    alert.addButton(withTitle: tr("查看录音", "Review takes"))
    alert.addButton(withTitle: tr("取消", "Cancel")).keyEquivalent = "\u{1b}"
    alert.addButton(withTitle: tr("放弃录音并退出", "Discard takes and quit")).hasDestructiveAction = true
    return alert.runModal()
  }
}

private struct AudioTerminationKey3: EnvironmentKey {
  static let defaultValue: AudioTermination3? = nil
}

extension EnvironmentValues {
  var audioTermination3: AudioTermination3? {
    get { self[AudioTerminationKey3.self] }
    set { self[AudioTerminationKey3.self] = newValue }
  }
}

/// Both native windows retain SwiftUI's toolbar, sheet and command environment.
/// The key workspace owns shared presentations. Only one visible workspace
/// discovers players, even when the two windows are on different displays.
@MainActor private final class AudioWindows3: NSObject, ObservableObject {
  enum Host { case main, panel }
  static let panelID = "bandroom.audio.panel"
  @Published private(set) var presenter: Host?
  @Published private(set) var scanner: Host?
  @Published private(set) var sheet: Host?
  private weak var main: NSWindow?
  private weak var panel: NSWindow?
  private weak var session: LoopSession3?
  private var status: NSStatusItem?
  private var open: OpenWindowAction?
  private var promoting = false

  func install(_ session: LoopSession3, open: OpenWindowAction, busy: Bool) {
    self.session = session
    self.open = open
    if status == nil {
      status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
      status?.button?.target = self
      status?.button?.action = #selector(toggle)
    }
    let title = busy ? tr("Bunla Audio · 音频使用中", "Bunla Audio · Audio active") : "Bunla Audio"
    let image = NSImage(systemSymbolName: busy ? "waveform.circle.fill" : "waveform.circle",
      accessibilityDescription: title)
    image?.isTemplate = true
    status?.button?.image = image
    status?.button?.toolTip = title
    status?.button?.setAccessibilityLabel(title)
  }

  private func window(_ host: Host) -> NSWindow? { host == .panel ? panel : main }
  private func host(_ window: NSWindow) -> Host? {
    if window === panel { return .panel }
    if window === main { return .main }
    return nil
  }

  // Do not transfer a pending presentation while SwiftUI is handing it
  // off from a transient popover to the window's sheet.
  private var editing: NSWindow? {
    if let sheet { return window(sheet) }
    if let presenter, let session,
      session.sendEditor != nil || session.pathInspection != nil || session.showOutputDesk {
      return window(presenter)
    }
    return nil
  }

  #if BANDROOM_TESTING
    func testClick() {
      guard let button = status?.button, let action = button.action,
        button.sendAction(action, to: button.target) else { print("FAIL status button action"); return }
    }
  #endif

  @objc func toggle() {
    NSApp.activate()
    if let editing { editing.makeKeyAndOrderFront(nil); return }
    if let panel, panel.isVisible && !panel.isMiniaturized {
      dismissPanel()
    } else if let panel {
      panel.deminiaturize(nil)
      position(panel)
      panel.makeKeyAndOrderFront(nil)
    } else if let open { open(id: Self.panelID) }
  }

  func dismissPanel() {
    guard let panel, panel.attachedSheet == nil, editing == nil else { return }
    panel.performClose(nil)
  }

  func showMain() {
    NSApp.activate()
    if let editing { editing.makeKeyAndOrderFront(nil); return }
    promoting = panel != nil
    if let main {
      if main.isMiniaturized { main.deminiaturize(nil) }
      main.makeKeyAndOrderFront(nil)
      finishPromotion()
    } else if let open { open(id: "bandroom.audio") }
  }

  private func finishPromotion() {
    guard promoting, main?.isVisible == true else { return }
    promoting = false
    dismissPanel()
  }

  private func position(_ window: NSWindow) {
    let button = status?.button
    let anchor = button.flatMap { $0.window?.convertToScreen($0.convert($0.bounds, to: nil)) }
    let pointer = NSEvent.mouseLocation
    guard let screen = NSScreen.screens.first(where: { $0.frame.contains(pointer) })
      ?? button?.window?.screen ?? NSScreen.main else { return }
    let bounds = screen.visibleFrame
    let x = anchor.flatMap { screen.frame.intersects($0) ? $0.midX : nil } ?? pointer.x
    var frame = window.frame
    frame.size.width = min(frame.width, bounds.width)
    frame.size.height = min(frame.height, bounds.height)
    frame.origin.x = max(bounds.minX, min(x - frame.width / 2, bounds.maxX - frame.width))
    frame.origin.y = max(bounds.minY, bounds.maxY - frame.height - 5)
    window.setFrame(frame, display: true)
  }

  func attach(_ window: NSWindow, as host: Host) {
    guard self.window(host) !== window else { return }
    if host == .panel {
      panel = window
      window.isRestorable = false
      window.level = .floating
      window.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
      window.tabbingMode = .disallowed
      #if BANDROOM_TESTING
        AudioCompanion3.testPanel = window
      #endif
    } else { main = window }
    for name in [NSWindow.willCloseNotification, NSWindow.didBecomeKeyNotification,
                 NSWindow.didChangeOcclusionStateNotification, NSWindow.willBeginSheetNotification,
                 NSWindow.didEndSheetNotification] {
      NotificationCenter.default.addObserver(self, selector: #selector(changed(_:)), name: name, object: window)
    }
    // SwiftUI sets the initial size while mounting the toolbar.
    DispatchQueue.main.async { [weak self, weak window] in
      guard let self, let window, self.window(host) === window else { return }
      if host == .panel { self.position(window) }
      if self.presenter == nil || window.isKeyWindow { self.focus(host) }
      self.updateScanner()
    }
  }

  private func focus(_ host: Host) {
    if let editing, editing !== window(host) { editing.makeKeyAndOrderFront(nil); return }
    if presenter != host { presenter = host }
    if host == .main { finishPromotion() }
  }

  private func updateScanner() {
    let next: Host? = main?.occlusionState.contains(.visible) == true ? .main :
      (panel?.occlusionState.contains(.visible) == true ? .panel : nil)
    if scanner != next { scanner = next }
  }

  @objc private func changed(_ note: Notification) {
    guard let window = note.object as? NSWindow, let host = host(window) else { return }
    switch note.name {
    case NSWindow.didBecomeKeyNotification: focus(host)
    case NSWindow.willBeginSheetNotification: sheet = host
    case NSWindow.didEndSheetNotification: if sheet == host { sheet = nil }
    case NSWindow.willCloseNotification:
      NotificationCenter.default.removeObserver(self, name: nil, object: window)
      if host == .panel { panel = nil; promoting = false } else { main = nil }
      if sheet == host { sheet = nil }
      if presenter == host { presenter = main != nil ? .main : (panel != nil ? .panel : nil) }
      if main == nil && panel == nil {
        session?.pathInspection = nil
        session?.closeWindow()
      }
    default: break
    }
    updateScanner()
  }
}

private struct AudioWindowProbe3: NSViewRepresentable {
  let windows: AudioWindows3
  let host: AudioWindows3.Host
  final class Probe: NSView {
    var attach: ((NSWindow) -> Void)?
    override func viewDidMoveToWindow() {
      super.viewDidMoveToWindow()
      let center = NotificationCenter.default
      center.removeObserver(self, name: NSWindow.didBecomeKeyNotification, object: nil)
      guard let window else { return }
      // A single-instance SwiftUI Window can reopen with its old content view.
      // Reattach its coordinator after willClose even if the view never moved.
      center.addObserver(self, selector: #selector(keyAgain), name: NSWindow.didBecomeKeyNotification, object: window)
      attach?(window)
    }
    @objc private func keyAgain() {
      if let window { attach?(window) }
    }
  }
  func makeNSView(context: Context) -> Probe {
    let probe = Probe()
    probe.attach = { [weak windows] in windows?.attach($0, as: host) }
    return probe
  }
  func updateNSView(_ probe: Probe, context: Context) {}
}

private struct AudioWindowWorkspace3: View {
  let session: LoopSession3
  @ObservedObject var windows: AudioWindows3
  let host: AudioWindows3.Host
  let updates: MacUpdates3?
  @State private var quick = false

  private func escape() {
    if quick { quick = false } else { windows.dismissPanel() }
  }

  private var controls: some View {
    HStack(spacing: 7) {
      Button { quick = true } label: { AudioCircle3(symbol: "slider.horizontal.3") }
        .accessibilityIdentifier("audio.panel.quick")
        .accessibilityLabel(tr("快捷控制", "Quick controls")).help(tr("快捷控制", "Quick controls"))
        .popover(isPresented: $quick) { AudioQuickMenu3(session: session, updates: updates) }
      Button(action: windows.showMain) { AudioCircle3(symbol: "macwindow") }
        .accessibilityIdentifier("audio.panel.main")
        .accessibilityLabel(tr("打开主窗口", "Open main window")).help(tr("打开主窗口", "Open main window"))
    }.buttonStyle(.plain)
  }

  var body: some View {
    let context = LoopWorkspace3.WindowHost(discover: windows.scanner == host,
      presents: { [weak windows] in windows?.presenter == host })
    LoopWorkspace3(session: session, windowToolbar: true, windowHost: context)
      .background { AudioWindowProbe3(windows: windows, host: host).frame(width: 0, height: 0) }
      .disabled(windows.sheet != nil && windows.sheet != host)
      .onExitCommand(perform: host == .panel ? escape : nil)
      .toolbar {
        if host == .panel {
          if #available(macOS 26, *) {
            ToolbarItem(placement: .primaryAction) { controls }
              .sharedBackgroundVisibility(.hidden)
          } else { ToolbarItem(placement: .primaryAction) { controls } }
        }
      }
  }
}

struct AudioQuickMenu3: View {
  @ObservedObject var session: LoopSession3
  var updates: MacUpdates3? = nil
  @Environment(\.studioSkin) private var skin
  @Environment(\.dismiss) private var dismiss
  @State private var login = SMAppService.Status.notRegistered
  @State private var warning = ""
  private var standalone: Bool { MacUpdateProduct3.current == .audio }
  private var studio: URL? {
    NSWorkspace.shared.urlForApplication(withBundleIdentifier: "studio.rebuilt.bandroom3")
  }
  private func show(_ pane: LoopSession3.Pane) {
    session.pane = pane
    dismiss()
  }
  private func loginChanged(_ enabled: Bool) {
    guard standalone else { return }
    warning = ""
    do {
      if enabled { try SMAppService.mainApp.register() }
      else { try SMAppService.mainApp.unregister() }
    } catch { warning = error.localizedDescription }
    login = SMAppService.mainApp.status
  }
  private var sources: [LoopSource3] { session.graph.connectedSources }

  private var actions: some View {
    HStack(spacing: 10) {
      if session.takes.isEmpty {
        menuLink(.canvas, tr("音频路由", "Routing"), "point.3.connected.trianglepath.dotted")
      } else {
        menuLink(.canvas, tr("查看录音", "Review takes"), "waveform")
      }
      menuLink(.playback, tr("应用混音", "App mixer"), "slider.horizontal.3")
      if AppPlayback3.supported {
        menuLink(.overview, tr("总览", "Overview"), "waveform")
      }
    }
  }

  private func menuLink(_ pane: LoopSession3.Pane, _ title: String, _ symbol: String) -> some View {
    Button { show(pane) } label: {
      Label(title, systemImage: symbol).font(.system(size: 13, weight: .semibold, design: .rounded))
        .foregroundStyle(skin.audioTint).frame(maxWidth: .infinity).frame(height: 34)
        .background(skin.audioTint.opacity(0.11), in: RoundedRectangle(cornerRadius: 10))
    }.buttonStyle(.plain)
  }

  private var preferences: some View {
    Menu {
      if let updates, updates.product == .audio {
        MacUpdateButton3(updates: updates)
        Divider()
      }
      if standalone {
        if let studio { Button(tr("打开 Studio", "Open Studio")) { NSWorkspace.shared.open(studio) } }
        Toggle(tr("登录时打开 Bunla Audio", "Open Bunla Audio at login"), isOn: Binding(
          get: { login == .enabled || login == .requiresApproval }, set: loginChanged))
        if login == .requiresApproval {
          Button(tr("在登录项中允许", "Allow in Login Items")) { SMAppService.openSystemSettingsLoginItems() }
        }
        Divider()
      }
      Button(tr("退出 Bunla Audio", "Quit Bunla Audio")) { NSApp.terminate(nil) }
    } label: {
      Image(systemName: "ellipsis").font(.system(size: 16, weight: .medium))
        .frame(width: 34, height: 34).contentShape(Rectangle())
    }
    .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
    .accessibilityIdentifier("audio.menu.options")
    .accessibilityLabel(tr("更多选项", "More options")).help(tr("更多选项", "More options"))
    .onAppear { if standalone { login = SMAppService.mainApp.status } }
  }

  private var header: some View {
    HStack(spacing: 9) {
      Image(systemName: "waveform").font(.system(size: 18, weight: .medium)).foregroundStyle(skin.audioTint)
      AudioHeading3(title: "Bunla Audio", detail: session.busy ? tr("音频使用中", "Audio active") : session.audioSummary)
      Spacer(minLength: 0)
      HStack(spacing: 0) {
        if session.busy {
          Button(tr("全部停止", "Stop all")) { session.stopAll() }
            .buttonStyle(.plain).foregroundStyle(skin.track(1)).padding(.leading, 12)
        }
        if !session.presetNames.isEmpty {
          Menu {
            ForEach(session.presetNames, id: \.self) { title in
              Button(title) { session.loadPreset(title); show(.canvas) }
            }
          } label: {
            Image(systemName: "folder").frame(width: 34, height: 34).contentShape(Rectangle())
          }
          .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
          .disabled(!session.readyToEdit).accessibilityLabel(tr("预设", "Presets")).help(tr("预设", "Presets"))
        }
        preferences
      }.audioGlass3()
    }.frame(height: 34)
  }

  private var captured: some View {
    VStack(spacing: 4) {
      HStack(spacing: 2) {
        Text(tr("录音与监听", "Recording & monitoring")).font(.callout.bold()).foregroundStyle(skin.audioHint)
        Spacer()
        AudioTool3(icon: "arrow.uturn.backward", title: session.target.undoTitle) { session.history(false) }
          .disabled(!session.target.canUndo)
        AudioTool3(icon: "arrow.uturn.forward", title: session.target.redoTitle) { session.history(true) }
          .disabled(!session.target.canRedo)
      }
      ScrollView {
        LazyVStack(spacing: 0) {
          ForEach(sources, id: \.self) { source in
            LoopSourceStrip3(session: session, source: source).frame(height: 42)
          }
          Divider().frame(height: 10)
          ForEach(session.graph.buses) { bus in
            HStack(spacing: 8) {
              Label(bus.displayName, systemImage: "waveform").font(.callout.bold())
                .lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
              let db = String(format: "%+.1f dB", bus.gainDB)
              AudioFader3(value: bus.gainDB, range: -60...12, tint: skin.audioTint,
                title: bus.name, readout: db, change: { value in
                  session.edit { patch in
                    if let i = patch.graph.buses.firstIndex(where: { $0.id == bus.id }) { patch.graph.buses[i].gainDB = value }
                  }
                }, drag: session.drag).frame(width: 100)
              Text(db).font(.callout.monospacedDigit()).frame(width: 69)
              AudioTool3(icon: bus.muted ? "speaker.slash.fill" : "speaker.wave.2.fill",
                title: bus.name + " · " + (bus.muted ? tr("取消静音", "Unmute") : tr("静音", "Mute")), highlighted: bus.muted) {
                  session.edit { patch in
                    if let i = patch.graph.buses.firstIndex(where: { $0.id == bus.id }) { patch.graph.buses[i].muted.toggle() }
                  }
                }
            }.frame(height: 38).disabled(!session.canMix)
          }
        }.padding(.trailing, 4)
      }.frame(height: min(242, CGFloat(sources.count * 42 + 10 + session.graph.buses.count * 38)))
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      header
      if session.playback.active {
        let desk = session.playback
        if desk.masterMuted || desk.masterGain < 1 || !desk.soloIDs.isEmpty {
          HStack {
            Button { desk.selectMaster(); show(.playback) } label: {
              Label(tr("主控", "Master") + " · " + ConsoleScale3.db(desk.masterGain),
                systemImage: desk.masterMuted ? "speaker.slash.fill" : "waveform")
            }
            Spacer()
            if !desk.soloIDs.isEmpty {
              Button(tr("取消独听", "Clear solos"), action: desk.clearSolos).foregroundStyle(skin.accent)
            }
          }.buttonStyle(.plain)
        }
        ScrollView {
          VStack(spacing: 0) {
            ForEach(session.playback.states.keys.sorted(), id: \.self) { id in
              if let rack = session.playback.rack(id) {
                let name = session.playback.name(id)
                VStack(spacing: 2) {
                  HStack {
                    Button(name) { session.playback.select(id); show(.playback) }.lineLimit(1)
                    Spacer()
                    PlaybackHistoryButtons3(rack: rack, name: name)
                    Button(session.restoreHint(id) == nil ? tr("还原", "Restore") : tr("停止并还原", "Stop & restore")) { session.playback.stop(id) }
                      .foregroundStyle(skin.audioTint)
                  }.buttonStyle(.plain)
                  PlaybackFader3(rack: rack, title: name).disabled(rack.transitioning)
                }.frame(height: 68)
              }
            }
          }
        }.frame(height: min(136, CGFloat(session.playback.states.count) * 68))
      }
      if !sources.isEmpty { captured }
      actions
      if !warning.isEmpty { Text(warning).font(.caption).fixedSize(horizontal: false, vertical: true) }
    }.padding(.horizontal, 16).padding(.vertical, 13).frame(width: 388).foregroundStyle(skin.text)
      .background(skin.audioSurface).tint(skin.audioTint).preferredColorScheme(skin.scheme)
      .onDisappear { session.drag(false) }
  }
}

struct EmbeddedAudio3: View {
  let desk: Desk3
  let accept: () -> Void
  @StateObject private var session = LoopSession3()
  @Environment(\.dismiss) private var dismiss
  @Environment(\.audioTermination3) private var termination
  var body: some View {
    LoopWorkspace3(session: session, desk: desk, done: { dismiss() }, accepted: {
      dismiss()
      DispatchQueue.main.async { accept() }
    }).onAppear { termination?.attach(session, embedded: true) }
  }
}
#endif
