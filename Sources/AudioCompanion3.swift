#if os(macOS)
import SwiftUI

/// Standalone startup allocates no arranger, project store or Stage engine.
struct AudioCompanion3: App {
  @StateObject private var session = LoopSession3()
  @AppStorage(StudioSkin.key) private var skin: StudioSkin = .initial

  var body: some Scene {
    Window("Bandroom Audio", id: "bandroom.audio") {
      LoopWorkspace3(session: session)
        .environment(\.studioSkin, skin)
        .background { LoopCloseGuard3(blocked: session.locked || !session.takes.isEmpty) }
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
        Button(tr("退出 Bandroom Audio", "Quit Bandroom Audio")) { NSApp.terminate(nil) }
          .keyboardShortcut("q").disabled(session.locked || !session.takes.isEmpty)
      }
    }
    MenuBarExtra("Bandroom Audio", systemImage: session.live ? "waveform.circle.fill" : "waveform.circle") {
      AudioQuickMenu3(session: session).environment(\.studioSkin, skin)
    }.menuBarExtraStyle(.window)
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
        Text("Bandroom Audio").font(.headline)
        Spacer()
        if session.locked { pad(tr("停止", "Stop"), "stop.fill", true) { session.stop() } }
      }
      Text(tr("仅调整 Bandroom 内的混音", "Adjust the Bandroom mix")).font(.caption).foregroundStyle(.secondary)
      ForEach(Array(session.graph.buses.enumerated()), id: \.element.id) { index, bus in
        HStack {
          Text(bus.name).frame(width: 53, alignment: .leading)
          Slider(value: Binding(get: { bus.gainDB }, set: { value in
            session.edit { next in
              if let i = next.graph.buses.firstIndex(where: { $0.id == bus.id }) { next.graph.buses[i].gainDB = value }
            }
          }), in: -60...12, onEditingChanged: session.drag)
          Text(String(format: "%.1f", bus.gainDB)).monospacedDigit().frame(width: 38)
          Button {
            session.edit { next in
              if let i = next.graph.buses.firstIndex(where: { $0.id == bus.id }) { next.graph.buses[i].muted.toggle() }
            }
          } label: { Image(systemName: bus.muted ? "speaker.slash.fill" : "speaker.wave.2") }
        }.disabled(!session.canMix)
        if session.levels.indices.contains(index) { ProgressView(value: session.levels[index]).tint(skin.accent) }
      }
      Button(tr("打开音频路由", "Open audio routing")) {
        open(id: "bandroom.audio")
        NSApp.activate()
      }
    }.padding(16).frame(width: 336).background(skin.panel).preferredColorScheme(skin.scheme)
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
