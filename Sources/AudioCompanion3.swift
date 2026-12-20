#if os(macOS)
import SwiftUI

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
        .onAppear { termination.session = session }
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
          .keyboardShortcut("q").disabled(session.protectsTake)
      }
    }
    MenuBarExtra("Bunla Audio", systemImage: session.live ? "waveform.circle.fill" : "waveform.circle") {
      AudioQuickMenu3(session: session).environment(\.studioSkin, skin)
    }.menuBarExtraStyle(.window)
  }
}

/// Dock and system quit requests do not pass through the custom menu item.
@MainActor private final class AudioTermination3: NSObject, NSApplicationDelegate {
  weak var session: LoopSession3?
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    guard let session, session.protectsTake else { return .terminateNow }
    sender.activate()
    session.message = tr("请先停止录制，导出或清除待处理录音。", "Stop and export or clear pending takes before quitting.")
    return .terminateCancel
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

private struct AudioQuickMenu3: View {
  @ObservedObject var session: LoopSession3
  @Environment(\.studioSkin) private var skin
  @Environment(\.openWindow) private var open
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Text("Bunla Audio").font(.headline)
        Spacer()
        Button { session.history(false) } label: { Image(systemName: "arrow.uturn.backward") }
          .disabled(!session.target.canUndo).accessibilityLabel(session.target.undoTitle)
        Button { session.history(true) } label: { Image(systemName: "arrow.uturn.forward") }
          .disabled(!session.target.canRedo).accessibilityLabel(session.target.redoTitle)
        if session.locked { pad(tr("停止", "Stop"), "stop.fill", true) { session.stop() } }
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
      }.frame(height: min(390, 74 + CGFloat(sources.count + session.graph.buses.count) * 51))
      Button(tr("打开音频路由", "Open audio routing")) {
        open(id: "bandroom.audio")
        NSApp.activate()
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
  var body: some View {
    LoopWorkspace3(session: session, desk: desk, done: { dismiss() }, accepted: {
      dismiss()
      DispatchQueue.main.async { accept() }
    })
  }
}
#endif
