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
  @StateObject private var session = LoopSession3()
  @NSApplicationDelegateAdaptor(AudioTermination3.self) private var termination
  @AppStorage(StudioSkin.key) private var skin: StudioSkin = .initial

  var body: some Scene {
    Window("Bunla Audio", id: "bandroom.audio") {
      LoopWorkspace3(session: session)
        .environment(\.studioSkin, skin)
        .background { LoopCloseGuard3(blocked: session.protectsTake) }
        .onAppear { termination.attach(session, embedded: false) }
    }
    .defaultSize(width: 1050, height: 760)
    .commands {
      EditCommands3()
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
    MenuBarExtra("Bunla Audio", systemImage: session.busy ? "waveform.circle.fill" : "waveform.circle") {
      AudioQuickMenu3(session: session).environment(\.studioSkin, skin)
    }.menuBarExtraStyle(.window)
  }
}

/// The host owns its delegate. The embedded sheet owns its recording session.
/// A request from the Dock or the Quit command follows the same decision.
@MainActor final class AudioTermination3: NSObject, NSApplicationDelegate {
  private weak var session: LoopSession3?
  private var embedded = false

  func attach(_ session: LoopSession3, embedded: Bool) {
    guard self.session?.protectsTake != true || self.session === session else { return }
    self.session = session
    self.embedded = embedded
  }

  func requestQuit() -> NSApplication.TerminateReply {
    guard let session, session.protectsTake else { return .terminateNow }
    if session.busy {
      session.message = tr("请先停止音频路由，再处理录音后退出。", "Stop audio routing and review any takes before quitting.")
    } else if embedded {
      session.message = tr("请先将录音写入工程，或逐个导出 WAV 后点「清除」，再退出。",
        "Before quitting, add the takes to the project or export each WAV and choose Clear.")
    } else {
      session.message = tr("请先逐个导出 WAV，再点「清除」后退出。",
        "Before quitting, export each WAV and choose Clear.")
    }
    return .terminateCancel
  }

  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    let reply = requestQuit()
    if reply == .terminateCancel { sender.activate() }
    return reply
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

private struct LoopCloseGuard3: NSViewRepresentable {
  let blocked: Bool
  func makeNSView(context: Context) -> NSView { NSView() }
  func updateNSView(_ view: NSView, context: Context) {
    DispatchQueue.main.async { [weak view] in
      view?.window?.standardWindowButton(.closeButton)?.isEnabled = !blocked
    }
  }
}

struct AudioQuickMenu3: View {
  @ObservedObject var session: LoopSession3
  @Environment(\.studioSkin) private var skin
  @Environment(\.openWindow) private var open
  @State private var login = SMAppService.Status.notRegistered
  @State private var warning = ""
  private var standalone: Bool {
    Bundle.main.bundleIdentifier == "studio.rebuilt.bandroom3.audio"
      && Bundle.main.object(forInfoDictionaryKey: "BunlaAudioOnly") as? Bool == true
  }
  private var studio: URL? {
    NSWorkspace.shared.urlForApplication(withBundleIdentifier: "studio.rebuilt.bandroom3")
  }
  private func show(_ pane: LoopSession3.Pane) {
    session.pane = pane
    open(id: "bandroom.audio")
    NSApp.activate()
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
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Text("Bunla Audio").font(.headline)
        Spacer()
        if session.busy { pad(tr("全部停止", "Stop all"), "stop.fill", true) { session.stopAll() } }
        Button { NSApp.terminate(nil) } label: { Image(systemName: "power") }
          .accessibilityLabel(tr("退出 Bunla Audio", "Quit Bunla Audio"))
      }
      if session.playback.active {
        Label(tr("应用播放", "App playback"), systemImage: "speaker.wave.2.fill").font(.headline)
        ScrollView {
          VStack(spacing: 8) {
            ForEach(session.playback.states.keys.sorted(), id: \.self) { id in
              if let rack = session.playback.rack(id) {
                let name = session.playback.name(id)
                HStack {
                  Button(name) { session.playback.select(id); show(.playback) }.lineLimit(1)
                  Spacer()
                  PlaybackHistoryButtons3(rack: rack, name: name)
                  Button(tr("还原", "Restore")) { session.playback.stop(id) }
                }
                PlaybackFader3(rack: rack, title: name).disabled(rack.transitioning)
              }
            }
          }
        }.frame(height: min(168, CGFloat(session.playback.states.count) * 80))
      }
      HStack {
        Label(tr("快速混音", "Quick mix"), systemImage: "slider.horizontal.3").font(.headline)
        Spacer()
        Button { session.history(false) } label: { Image(systemName: "arrow.uturn.backward") }
          .disabled(!session.target.canUndo).accessibilityLabel(session.target.undoTitle)
        Button { session.history(true) } label: { Image(systemName: "arrow.uturn.forward") }
          .disabled(!session.target.canRedo).accessibilityLabel(session.target.redoTitle)
        Menu(tr("预设", "Presets")) {
          ForEach(session.presetNames, id: \.self) { title in
            Button(title) { session.loadPreset(title); show(.canvas) }
          }
        }.fixedSize().disabled(!session.readyToEdit || session.presetNames.isEmpty)
      }
      Text(tr("音源影响所有已接总线。只调整 Bunla 的混音，不改变其他应用播放音量。",
        "Source levels affect all connected buses in Bunla only. App playback stays the same."))
        .font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
      let sources = session.graph.connectedSources
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 10) {
          if !sources.isEmpty {
            Text(tr("音源", "Sources")).font(.headline)
            ForEach(sources, id: \.self) { source in
              LoopSourceStrip3(session: session, source: source, compact: true)
            }
            Divider()
          }
          Text(tr("总线", "Buses")).font(.headline)
          ForEach(Array(session.graph.buses.enumerated()), id: \.element.id) { index, bus in
            HStack {
              Text(bus.name).lineLimit(1).frame(width: 72, alignment: .leading).help(bus.name)
              Slider(value: Binding(get: { bus.gainDB }, set: { value in
                session.edit { next in
                  if let i = next.graph.buses.firstIndex(where: { $0.id == bus.id }) { next.graph.buses[i].gainDB = value }
                }
              }), in: -60...12, onEditingChanged: session.drag)
                .accessibilityLabel(bus.name + " · " + tr("总线增益", "Bus gain"))
              Text(String(format: "%.1f", bus.gainDB)).monospacedDigit().frame(width: 38)
              Button {
                session.edit { next in
                  if let i = next.graph.buses.firstIndex(where: { $0.id == bus.id }) { next.graph.buses[i].muted.toggle() }
                }
              } label: { Image(systemName: bus.muted ? "speaker.slash.fill" : "speaker.wave.2") }
                .accessibilityLabel(bus.name + " · " + (bus.muted ? tr("取消静音", "Unmute") : tr("静音", "Mute")))
            }.disabled(!session.canMix)
            if session.levels.indices.contains(index) { ProgressView(value: session.levels[index]).tint(skin.accent) }
          }
        }.padding(.trailing, 5)
      }.frame(height: min(session.playback.active ? 150 : 270, 74 + CGFloat(sources.count + session.graph.buses.count) * 51))
      HStack {
        Button(tr("音频路由", "Audio routing")) { show(.canvas) }
        Button(tr("应用混音器", "App mixer")) { show(.playback) }
        Spacer()
        if standalone, let studio {
          Button(tr("打开 Studio", "Open Studio")) { NSWorkspace.shared.open(studio) }
        }
      }
      if standalone {
        Toggle(tr("登录时打开 Bunla Audio", "Open Bunla Audio at login"), isOn: Binding(
          get: { login == .enabled || login == .requiresApproval }, set: loginChanged))
          .onAppear { login = SMAppService.mainApp.status }
        if login == .requiresApproval {
          Button(tr("在登录项中允许", "Allow in Login Items")) { SMAppService.openSystemSettingsLoginItems() }
        }
        if !warning.isEmpty { Text(warning).font(.caption).fixedSize(horizontal: false, vertical: true) }
      }
    }.padding(16).frame(width: 388).background(skin.panel).preferredColorScheme(skin.scheme)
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
