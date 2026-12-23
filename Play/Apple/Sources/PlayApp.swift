import SwiftUI
import WebKit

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
      .defaultSize(width: 1180, height: 800)
    #else
      WindowGroup { PlayView() }
    #endif
  }
}

private struct PlayView: View {
  @Environment(\.scenePhase) private var phase
  @State private var failed = false
  var body: some View {
    Group {
      if failed {
        ContentUnavailableView {
          Label("Bunla Play", systemImage: "exclamationmark.triangle")
        } description: {
          Text("Couldn’t open the offline instrument panel.")
        } actions: {
          Button("Try again") { failed = false }
        }
      } else {
        PlayWebView(active: phase == .active, failed: $failed)
      }
    }
    .preferredColorScheme(.dark)
    .background(Color(red: 0.12, green: 0.11, blue: 0.21).ignoresSafeArea())
  }
}

#if os(macOS)
  private typealias HostView = NSViewRepresentable
#else
  private typealias HostView = UIViewRepresentable
#endif

private struct PlayWebView: HostView {
  let active: Bool
  @Binding var failed: Bool

  func makeCoordinator() -> WebCoordinator { WebCoordinator { failed = true } }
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
