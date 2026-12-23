import WebKit

@MainActor
final class WebCoordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  private let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Bundle")
  private let dataStore: WKWebsiteDataStore
  private let failure: () -> Void
  private weak var view: WKWebView?
  private var active = false
  private var requested = false
  private var selected = ""
  private var generation: UInt64 = 0
  private let makeMIDI: (@escaping PlayMIDI.Handler) -> MIDIService
  private lazy var midi = makeMIDI { [weak self] version, output in
    self?.receive(version, output)
  }

  init(dataStore: WKWebsiteDataStore? = nil,
       makeMIDI: @escaping (@escaping PlayMIDI.Handler) -> MIDIService = PlayMIDI.init,
       failure: @escaping () -> Void) {
    self.dataStore = dataStore ?? .default()
    self.makeMIDI = makeMIDI
    self.failure = failure
  }

  func makeView() -> WKWebView {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = dataStore
    configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
    configuration.userContentController.add(self, name: "playMidi")
    let webView = WKWebView(frame: .zero, configuration: configuration)
    webView.navigationDelegate = self
    webView.allowsLinkPreview = false
    #if os(iOS)
      webView.isOpaque = false
      webView.scrollView.backgroundColor = .clear
    #endif
    view = webView
    // Network requests are blocked for subresources as well as top-level navigation.
    let rules = """
      [
        {"trigger":{"url-filter":"^https?:"},"action":{"type":"block"}},
        {"trigger":{"url-filter":"^wss?:"},"action":{"type":"block"}},
        {"trigger":{"url-filter":"^ftp:"},"action":{"type":"block"}}
      ]
      """
    WKContentRuleListStore.default().compileContentRuleList(
      forIdentifier: "BunlaPlayLocal", encodedContentRuleList: rules
    ) { [weak self] rule, _ in
      guard let self, let view = self.view else { return }
      guard let page = self.page, let rule else { self.failure(); return }
      view.configuration.userContentController.add(rule)
      view.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    }
    return webView
  }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    let allowed = PlayPage.accepts(action.request.url, mainFrame: action.targetFrame?.isMainFrame == true,
                                   page: page)
    decisionHandler(allowed ? .allow : .cancel)
  }

  func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
    disconnect()
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    failure()
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error) {
    failure()
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    disconnect()
    failure()
  }

  func userContentController(_ userContentController: WKUserContentController,
    didReceive message: WKScriptMessage) {
    guard message.name == "playMidi", message.webView === view,
      PlayPage.accepts(view?.url, mainFrame: message.frameInfo.isMainFrame, page: page),
      let request = MIDIRequest(message.body), active || request == .disconnect else { return }
    switch request {
    case .list:
      requested = true
      update(requestList: true)
    case .connect(let id):
      guard requested, id != selected else { return }
      selected = id
      update(requestList: true)
    case .disconnect:
      disconnect()
    }
  }

  func setActive(_ value: Bool) {
    guard value != active else { return }
    active = value
    if !value { view?.evaluateJavaScript("document.getElementById('panic')?.click()") }
    if requested { update(requestList: value) }
  }

  private func update(requestList: Bool = false) {
    generation &+= 1
    midi.update(enabled: active && requested, selected: selected, generation: generation,
                requestList: requestList)
  }

  private func disconnect() {
    guard requested else { return }
    requested = false
    selected = ""
    update()
  }

  func stop() {
    disconnect()
    view?.configuration.userContentController.removeScriptMessageHandler(forName: "playMidi")
    view?.navigationDelegate = nil
    view = nil
  }

  private func receive(_ version: UInt64, _ output: PlayMIDI.Output) {
    guard active, requested, version == generation, let view,
      PlayPage.accepts(view.url, mainFrame: true, page: page) else { return }
    switch output {
    case .devices(let devices):
      let rows = devices.map { ["id": $0.id, "name": $0.name] }
      view.callAsyncJavaScript("window.playMidiDevices(rows)", arguments: ["rows": rows], in: nil, in: .page)
    case .input(let id, let messages):
      guard id == selected else { return }
      view.callAsyncJavaScript("for (const bytes of batch) window.playMidiReceive(id, bytes)",
                               arguments: ["id": id, "batch": messages], in: nil, in: .page)
    case .error:
      disconnect()
      view.callAsyncJavaScript("window.playMidiError('MIDI input unavailable. Reconnect or use the screen.')",
                               in: nil, in: .page)
    }
  }
}
