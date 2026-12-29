import WebKit
#if os(macOS)
  import AppKit
  import UniformTypeIdentifiers
#endif

@MainActor
final class WebCoordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  private let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Bundle")
  private let dataStore: WKWebsiteDataStore
  private let failure: () -> Void
  private let languageChanged: (Bool) -> Void
  // The host only opens system panels. A message may never supply a file path.
  var takeRequest: ((String, @escaping (Bool) -> Void) -> Void)?
  var boardRequest: ((String?, @escaping (String?) -> Void) -> Void)?
  #if os(macOS)
    private let platform = "mac"
    private var scorePicker: NSOpenPanel?
    private var recognition: ScoreRecognition3?
  #else
    private let platform = UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "iphone"
  #endif
  private var automaticallyConnectsMIDI: Bool { platform == "mac" || platform == "ipad" }
  private weak var view: WKWebView?
  private var active = false
  private var pageReady = false
  private var requested = false
  private var selected = ""
  private var generation: UInt64 = 0
  private let makeMIDI: (@escaping PlayMIDI.Handler) -> MIDIService
  private lazy var midi = makeMIDI { [weak self] version, output in
    self?.receive(version, output)
  }

  init(dataStore: WKWebsiteDataStore? = nil,
       makeMIDI: @escaping (@escaping PlayMIDI.Handler) -> MIDIService = PlayMIDI.init,
       languageChanged: @escaping (Bool) -> Void = { _ in },
       failure: @escaping () -> Void) {
    self.dataStore = dataStore ?? .default()
    self.makeMIDI = makeMIDI
    self.languageChanged = languageChanged
    self.failure = failure
  }

  func makeView() -> WKWebView {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = dataStore
    configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
    // Hardware notes are user input, but do not carry a WebKit click gesture.
    if automaticallyConnectsMIDI { configuration.mediaTypesRequiringUserActionForPlayback = [] }
    configuration.userContentController.addUserScript(WKUserScript(
      source: "window.bunlaPlatform = '\(platform)'",
      injectionTime: .atDocumentStart, forMainFrameOnly: true))
    #if os(macOS)
      // The native Quit control follows the panel language without exposing a Quit command.
      configuration.userContentController.add(self, name: "playLanguage")
      configuration.userContentController.addUserScript(WKUserScript(source: """
        (() => {
          const root = document.documentElement
          const report = () => window.webkit.messageHandlers.playLanguage.postMessage(root.lang)
          new MutationObserver(report).observe(root, { attributeFilter: ['lang'] })
          report()
        })()
        """, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    #endif
    configuration.userContentController.add(self, name: "playMidi")
    configuration.userContentController.add(self, name: "playBoard")
    configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "playTake")
    let webView = WKWebView(frame: .zero, configuration: configuration)
    webView.navigationDelegate = self
    webView.allowsLinkPreview = false
    #if os(macOS)
      webView.uiDelegate = self
      recognition = ScoreRecognition3(webView) { [weak self] page in
        guard let self, self.view === page, self.pageReady else { return false }
        return PlayPage.accepts(page.url, mainFrame: true, page: self.page)
      }
    #endif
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
    pageReady = false
    #if os(macOS)
      recognition?.cancel()
      scorePicker?.cancel(nil)
    #endif
    disconnect()
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard webView === view, PlayPage.accepts(webView.url, mainFrame: true, page: page) else { return }
    pageReady = true
    activateMIDI()
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    failure()
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error) {
    failure()
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    pageReady = false
    #if os(macOS)
      recognition?.cancel()
      scorePicker?.cancel(nil)
    #endif
    disconnect()
    failure()
  }

  func userContentController(_ userContentController: WKUserContentController,
    didReceive message: WKScriptMessage) {
    guard message.webView === view,
      PlayPage.accepts(view?.url, mainFrame: message.frameInfo.isMainFrame, page: page) else { return }
    #if os(macOS)
      if message.name == "playLanguage", let language = message.body as? String {
        languageChanged(language.hasPrefix("zh"))
        return
      }
    #endif
    if message.name == "playBoard" {
      guard active, pageReady, let request = message.body as? [String: String],
        let token = request["token"], token.utf8.count <= 40,
        let action = request["action"], action == "import" || action == "export" else { return }
      let json = request["json"]
      guard action == "export" ? (json?.utf8.count ?? Int.max) <= 65_536 : json == nil else { return }
      boardRequest?(json) { [weak self] result in
        guard let self, let view = self.view, self.pageReady,
          PlayPage.accepts(view.url, mainFrame: true, page: self.page) else { return }
        let value: Any
        if let result { value = result } else { value = false }
        view.callAsyncJavaScript("window.BunlaBoardEditor?.receive(token, value)",
          arguments: ["token": token, "value": value], in: nil, in: .page) { _ in }
      }
      return
    }
    guard message.name == "playMidi", let request = MIDIRequest(message.body) else { return }
    // A tap may already have changed the page when the scene deactivates.
    // Preserve the request, but leave the port suspended until setActive(true).
    switch request {
    case .list:
      guard active || pageReady else { return }
      requested = true
    case .connect(let id):
      guard requested, id != selected else { return }
      selected = id
    case .disconnect:
      disconnect()
      return
    }
    if active { update(requestList: true) }
  }

  func setActive(_ value: Bool) {
    guard value != active else { return }
    active = value
    if !value { view?.evaluateJavaScript("document.getElementById('panic')?.click()") }
    if requested { update(requestList: value) }
    if value { activateMIDI() }
  }

  // Loading and scene activation can arrive in either order. The panel owns
  // the one-time startup decision, including a user's explicit disconnect.
  private func activateMIDI() {
    guard automaticallyConnectsMIDI, pageReady, active, let view,
      PlayPage.accepts(view.url, mainFrame: true, page: page) else { return }
    view.evaluateJavaScript("window.bunlaActivateMIDI?.()")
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
    pageReady = false
    disconnect()
    view?.configuration.userContentController.removeScriptMessageHandler(forName: "playTake", contentWorld: .page)
    view?.configuration.userContentController.removeScriptMessageHandler(forName: "playBoard")
    view?.configuration.userContentController.removeScriptMessageHandler(forName: "playMidi")
    #if os(macOS)
      recognition?.finish()
      recognition = nil
      scorePicker?.cancel(nil)
      view?.uiDelegate = nil
      view?.configuration.userContentController.removeScriptMessageHandler(forName: "playLanguage")
    #endif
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
    case .input(let id, let messages, let timestamps):
      guard id == selected else { return }
      // Keep the original interval between notes even if WebKit receives the
      // whole batch at once. Only transient input uses this time reference.
      let now = mach_absolute_time(), epoch = Date().timeIntervalSince1970 * 1000
      var base = mach_timebase_info_data_t()
      mach_timebase_info(&base)
      let scale = Double(base.numer) / Double(base.denom) / 1_000_000
      let stamps = timestamps.map { epoch - Double(now - min(now, $0)) * scale }
      view.callAsyncJavaScript("batch.forEach((bytes, i) => window.playMidiReceive(id, bytes, stamps[i]))",
                               arguments: ["id": id, "batch": messages, "stamps": stamps], in: nil, in: .page)
    case .error:
      disconnect()
      view.callAsyncJavaScript("window.playMidiError('MIDI input unavailable. Reconnect or use the screen.')",
                               in: nil, in: .page)
    }
  }
}

extension WebCoordinator: WKScriptMessageHandlerWithReply {
  func userContentController(_ userContentController: WKUserContentController,
    didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
    guard message.name == "playTake", message.webView === view, active, pageReady,
      PlayPage.accepts(view?.url, mainFrame: message.frameInfo.isMainFrame, page: page),
      let export = PlayTakeExport(message.body), let takeRequest else {
      replyHandler(false, nil)
      return
    }
    takeRequest(export.json) { success in replyHandler(success, nil) }
  }
}

#if os(macOS)
  // macOS WebKit cancels file inputs without this delegate. iOS presents its
  // own picker. Only a single user-selected file goes back to the local page.
  extension WebCoordinator: WKUIDelegate {
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
      initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
      guard webView === view, active, pageReady, scorePicker == nil,
        PlayPage.accepts(webView.url, mainFrame: frame.isMainFrame, page: page),
        !parameters.allowsMultipleSelection, !parameters.allowsDirectories,
        let window = webView.window, window.attachedSheet == nil else {
        completionHandler(nil)
        return
      }
      let extensions = ["mid", "midi", "musicxml", "mxl", "xml", "json", "pdf"]
      let picker = NSOpenPanel()
      picker.allowedContentTypes = extensions.compactMap { UTType(filenameExtension: $0) }
      picker.canChooseDirectories = false
      picker.allowsMultipleSelection = false
      scorePicker = picker
      picker.beginSheetModal(for: window) { [weak self, weak webView] result in
        self?.scorePicker = nil
        guard result == .OK, let self, let webView, self.view === webView, self.pageReady,
          PlayPage.accepts(webView.url, mainFrame: true, page: self.page),
          picker.urls.count == 1, let url = picker.url, url.isFileURL,
          extensions.contains(url.pathExtension.lowercased()) else {
          completionHandler(nil)
          return
        }
        completionHandler([url])
      }
    }
  }
#endif
