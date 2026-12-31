import SwiftUI
import WebKit
import UniformTypeIdentifiers

#if os(macOS) && !arch(arm64)
  #error("Bunla Play for Mac requires Apple silicon.")
#endif

@main
struct PlayApp: App {
  var body: some Scene {
    #if os(macOS)
      Window("Bunla Play", id: "play") {
        PlayView().frame(minWidth: 680, minHeight: 480)
      }
      .windowStyle(.hiddenTitleBar)
      .defaultSize(width: 1180, height: 800)
    #else
      WindowGroup { PlayView() }
    #endif
  }
}

private struct PlayFile: FileDocument {
  static let readableContentTypes: [UTType] = [.json]
  let data: Data
  init(_ json: String) { data = Data(json.utf8) }
  init(configuration: ReadConfiguration) throws {
    guard let bytes = configuration.file.regularFileContents, bytes.count <= 65_536 else {
      throw CocoaError(.fileReadCorruptFile)
    }
    data = bytes
  }
  func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
    FileWrapper(regularFileWithContents: data)
  }
}

private struct PlayView: View {
  @State private var importing = false
  @State private var exporting = false
  @State private var document: PlayFile?
  @State private var takeReply: ((Bool) -> Void)?
  @State private var reply: ((String?) -> Void)?
  @Environment(\.scenePhase) private var phase
  @State private var failed = false
  @State private var chinese = Locale.preferredLanguages.first?.hasPrefix("zh") == true
  var body: some View {
    Group {
      if failed {
        ContentUnavailableView {
          Label("Bunla Play", systemImage: "exclamationmark.triangle")
        } description: {
          Text(chinese ? "无法打开离线乐器面板。" : "Couldn’t open the offline instrument panel.")
        } actions: {
          Button(chinese ? "重试" : "Try again") { failed = false }
        }
      } else {
        PlayWebView(active: phase == .active, failed: $failed, chinese: $chinese) { text, finish in
          guard !importing && !exporting else { return }
          reply = finish
          if let text {
            document = PlayFile(text)
            exporting = true
          } else { importing = true }
        } takeRequest: { text, finish in
          guard !importing && !exporting && takeReply == nil else { finish(false); return }
          takeReply = finish
          document = PlayFile(text)
          exporting = true
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
      defer { reply = nil }
      do {
        let url = try result.get()
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        guard try url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true
        else { throw CocoaError(.fileReadCorruptFile) }
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        guard let data = try file.read(upToCount: 65_537), data.count <= 65_536,
              let text = String(data: data, encoding: .utf8)
        else { throw CocoaError(.fileReadCorruptFile) }
        reply?(text)
      } catch { reply?(nil) }
    }
    .fileExporter(isPresented: $exporting, document: document, contentTypes: [.json],
      defaultFilename: takeReply == nil ? "Bunla Board" : "Bunla Play.bunla-take.json",
      onCompletion: { result in
        switch result {
        case .success: finishExport(true)
        case .failure: finishExport(false)
        }
      }, onCancellation: { finishExport(false) })
    #if os(macOS)
      // The panel reserves the leading 86 and trailing 60 points of its first row.
      .overlay(alignment: .topLeading) {
        WindowDragArea().frame(width: 86, height: 28).padding(.top, 32)
          .accessibilityHidden(true)
      }
      .overlay(alignment: .topTrailing) {
        QuitButton(chinese: chinese).padding(12)
      }
      .ignoresSafeArea(.container, edges: .top)
    #endif
    .preferredColorScheme(.dark)
    .background(Color(red: 0.12, green: 0.11, blue: 0.21).ignoresSafeArea())
  }

  private func finishExport(_ success: Bool) {
    takeReply?(success)
    if !success { reply?(nil) }
    takeReply = nil
    reply = nil
    document = nil
  }
}

#if os(macOS)
  private typealias HostView = NSViewRepresentable

  // Keep dragging local to the space below the traffic lights. Dragging a
  // keyboard, string or fader must never move the window.
  private struct WindowDragArea: NSViewRepresentable {
    final class DragView: NSView {
      override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        window?.titlebarAppearsTransparent = true
        window?.titlebarSeparatorStyle = .none
      }

      override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 { window?.performZoom(nil) }
        else { window?.performDrag(with: event) }
      }
    }

    func makeNSView(context: Context) -> DragView { DragView() }
    func updateNSView(_ view: DragView, context: Context) {}
  }

  private struct QuitButton: View {
    let chinese: Bool
    @Environment(\.accessibilityReduceTransparency) private var solid
    @State private var hovering = false

    var body: some View {
      let title = chinese ? "退出 Bunla Play" : "Quit Bunla Play"
      Button { NSApp.terminate(nil) } label: {
        Image(systemName: "power")
          .font(.system(size: 16, weight: .semibold))
          .foregroundStyle(hovering ? Color(red: 1, green: 0.7, blue: 0.67) : .white)
          .frame(width: 36, height: 36)
          .background {
            if solid {
              Circle().fill(Color(red: 0.31, green: 0.29, blue: 0.44))
            } else if #available(macOS 26, *) {
              Circle().fill(.white.opacity(0.05)).glassEffect(.regular.interactive(), in: Circle())
            } else {
              Circle().fill(.thinMaterial).overlay { Circle().stroke(.white.opacity(0.2)) }
            }
          }
          .contentShape(Circle())
      }
      .buttonStyle(.plain)
      .onHover { hovering = $0 }
      .help("\(title)  ⌘Q")
      .accessibilityLabel(title)
      .accessibilityHint(chinese ? "停止演奏并退出应用" : "Stop playing and quit the app")
    }
  }
#else
  private typealias HostView = UIViewRepresentable
#endif

private struct PlayWebView: HostView {
  let active: Bool
  @Binding var failed: Bool
  @Binding var chinese: Bool
  let boardRequest: (String?, @escaping (String?) -> Void) -> Void

  let takeRequest: (String, @escaping (Bool) -> Void) -> Void

  func makeCoordinator() -> WebCoordinator {
    let coordinator = WebCoordinator(languageChanged: { chinese = $0 }) { failed = true }
    coordinator.boardRequest = boardRequest
    coordinator.takeRequest = takeRequest
    return coordinator
  }
  #if os(macOS)
    func makeNSView(context: Context) -> WKWebView { context.coordinator.makeView() }
    func updateNSView(_ view: WKWebView, context: Context) { context.coordinator.setActive(active) }
    static func dismantleNSView(_ view: WKWebView, coordinator: WebCoordinator) { coordinator.stop() }
  #else
    func makeUIView(context: Context) -> WKWebView { context.coordinator.makeView() }
    func updateUIView(_ view: WKWebView, context: Context) { context.coordinator.setActive(active) }
    static func dismantleUIView(_ view: WKWebView, coordinator: WebCoordinator) { coordinator.stop() }
  #endif
}
