import SwiftUI
import WebKit

@main
struct TempoApp: App {
    var body: some Scene {
        #if os(macOS)
        Window("Bunla Tempo", id: "tempo") {
            TempoWindow()
                .frame(minWidth: 360, minHeight: 560)
        }
        .defaultSize(width: 1080, height: 790)
        .windowResizability(.contentMinSize)
        #else
        WindowGroup { TempoWindow() }
        #endif
    }
}

private struct TempoWindow: View {
    @StateObject private var host = LocalHost()
    @Environment(\.scenePhase) private var phase

    var body: some View {
        ZStack {
            Color(red: 35/255, green: 32/255, blue: 68/255).ignoresSafeArea()
            Panel(host: host)
            if host.failed {
                VStack(spacing: 16) {
                    Image(systemName: "metronome")
                        .font(.largeTitle)
                    Text(localText("未能打开本地节拍器", "Couldn’t open the metronome"))
                    Button(localText("重新打开", "Open Again")) { host.open() }
                        .buttonStyle(.borderedProminent)
                }
                .padding(28)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24))
            }
        }
        .preferredColorScheme(.dark)
        .onChange(of: phase, initial: true) { _, next in host.transition(to: next) }
        .onAppear { host.reopenIfNeeded() }
        .onDisappear { host.close() }
    }
}

#if os(macOS)
// Leave the content layout and hit testing below the standard window controls.
private final class TempoWebView: WKWebView {
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        window?.titlebarAppearsTransparent = true
        window?.titlebarSeparatorStyle = .none
        window?.backgroundColor = underPageBackgroundColor
    }
}

private struct Panel: NSViewRepresentable {
    let host: LocalHost
    func makeNSView(context: Context) -> WKWebView { host.makeView() }
    func updateNSView(_ view: WKWebView, context: Context) {}
}
#else
private struct Panel: UIViewRepresentable {
    let host: LocalHost
    func makeUIView(context: Context) -> WKWebView { host.makeView() }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
#endif

@MainActor
private final class LocalHost: NSObject, ObservableObject, WKNavigationDelegate, WKScriptMessageHandler {
    @Published var failed = false
    private let transport = AudioTransport()
    private let pedals = PedalInput()
    private weak var view: WKWebView?
    private let entry = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web")
    private var phase = HostPhase.active
    private var deferred = DeferredEvents()
    private var ready = false

    func makeView() -> WKWebView {
        let config = WKWebViewConfiguration()
        #if os(macOS)
        config.userContentController.addUserScript(WKUserScript(
            source: "document.documentElement.classList.add('bunla-mac')",
            injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient))
        let web = TempoWebView(frame: .zero, configuration: config)
        web.underPageBackgroundColor = NSColor(srgbRed: 35/255, green: 32/255, blue: 68/255, alpha: 1)
        #else
        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        #endif
        web.allowsBackForwardNavigationGestures = false
        view = web
        transport.send = { [weak self] event in self?.emit(event) }
        transport.backup.warning = { [weak self] message in
            self?.emit(["type": "warning", "message": message])
        }
        pedals.send = { [weak self] event in self?.receivePedal(event) }
        open()
        return web
    }

    func reopenIfNeeded() {
        if let view, view.navigationDelegate == nil { open() }
    }

    func open() {
        guard let web = view else { return }
        reset()
        failed = false
        web.navigationDelegate = self
        let controller = web.configuration.userContentController
        controller.removeScriptMessageHandler(forName: "tempo")
        controller.add(self, name: "tempo")
        // WKNavigationDelegate covers document navigation. The content rule
        // covers subresources, including any accidental remote URLs in CSS.
        let block = #"[{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},{"trigger":{"url-filter":"^wss?://"},"action":{"type":"block"}}]"#
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "TempoLocalOnly",
                                                              encodedContentRuleList: block) { [weak self, weak web] rule, _ in
            guard let self, let web, web === self.view, web.navigationDelegate === self else { return }
            guard let rule, let file = self.entry else { self.failed = true; return }
            let content = web.configuration.userContentController
            content.removeAllContentRuleLists()
            content.add(rule)
            web.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
        }
    }

    private func allowed(_ url: URL?) -> Bool {
        guard let url, let entry, url.isFileURL else { return false }
        return url.standardizedFileURL.path == entry.standardizedFileURL.path
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let permitted = action.targetFrame?.isMainFrame == true && allowed(action.request.url)
        decisionHandler(permitted ? .allow : .cancel)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let view, message.webView === view, view.navigationDelegate === self,
              message.frameInfo.isMainFrame, allowed(message.frameInfo.request.url),
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        guard ready || action == "ready" else { return }
        switch action {
        case "ready":
            if ready { reset() }
            ready = true
            var event: [String: Any] = ["type": "ready"]
            if let recovery = transport.backup.recovery() { event["recovery"] = recovery }
            emit(event)
        case "settled":
            if let id = body["id"] as? String { transport.backup.settle(id) }
        case "skin":
            if let skin = body["skin"] as? Int { transport.backup.changeSkin(skin) }
        case "start", "adjust", "update":
            // A foreground tap may reach this process just after suspension.
            // Always answer it, otherwise WebKit remains stuck in "playing".
            if action == "start", phase == .background {
                if !transport.playing {
                    emit(["type": "stopped", "reason": "interrupted", "seconds": 0])
                }
                return
            }
            transport.command(action, payload: body["config"], practice: body["practice"])
        case "stop":
            transport.stop("user")
        case "midi":
            pedals.setEnabled(body["enabled"] as? Bool == true)
        default: break
        }
    }

    private func receivePedal(_ event: [String: Any]) {
        guard ready else { return }
        if let command = event["command"] as? String {
            // A physical stop must work even with the web process suspended.
            switch phase.route(command, playing: transport.playing) {
            case .stop:
                transport.stop("user")
                return
            case .ignore: return
            case .forward: break
            }
        }
        emit(event)
    }

    private func emit(_ event: [String: Any]) {
        if event["type"] as? String == "stopped" { pedals.discardQueuedPresses() }
        guard ready else { return }
        if phase != .active {
            deferred.enqueue(event)
            return
        }
        view?.callAsyncJavaScript("window.tempoNative(event)", arguments: ["event": event],
                                  in: nil, in: .page, completionHandler: nil)
    }

    func transition(to next: ScenePhase) {
        #if os(iOS)
        switch next {
        case .inactive:
            // A call or a lock may interrupt audio before the background
            // notification. Keep the stop event until WebKit can receive it.
            if phase == .active { phase = .inactive }
        case .background:
            phase = .background
            transport.setBackground(true)
        case .active:
            // Sample the clock before releasing buffered events so a stopped
            // engine cannot leave the foreground UI in a playing state.
            transport.setBackground(false)
            pedals.discardQueuedPresses()
            phase = .active
            let events = deferred.drain()
            if !events.isEmpty {
                view?.callAsyncJavaScript("events.forEach(e => window.tempoNative(e))",
                                          arguments: ["events": events],
                                          in: nil, in: .page, completionHandler: nil)
            }
        @unknown default: break
        }
        #endif
    }

    private func reset() {
        ready = false
        deferred = DeferredEvents()
        transport.stop("interrupted")
        pedals.close()
    }

    func close() {
        reset()
        view?.configuration.userContentController.removeScriptMessageHandler(forName: "tempo")
        view?.navigationDelegate = nil
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard webView === view else { return }
        reset()
        failed = true
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        if webView === view && (error as NSError).code != NSURLErrorCancelled {
            reset()
            failed = true
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        guard webView === view, (error as NSError).code != NSURLErrorCancelled else { return }
        reset()
        failed = true
    }
}
