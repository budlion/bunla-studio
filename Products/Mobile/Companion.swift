// SPDX-License-Identifier: Apache-2.0
import UIKit
import WebKit

@main @MainActor
final class Companion: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: "Main", sessionRole: session.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }
}

@MainActor
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let main = UIWindow(windowScene: scene)
        main.overrideUserInterfaceStyle = .dark
        main.rootViewController = LocalPanel()
        window = main
        main.makeKeyAndVisible()
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        (window?.rootViewController as? LocalPanel)?.pause()
    }
}

@MainActor
private final class LocalPanel: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private let product = Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String ?? ""
    private let file = Bundle.main.url(forResource: "index", withExtension: "html")
    private let background = UIColor(red: 35/255, green: 32/255, blue: 68/255, alpha: 1)
    private let main = WKWebViewConfiguration()
    private let canvas = UIView()
    private let retry = UIButton(configuration: .borderedProminent())
    private let tabs = UISegmentedControl()
    private let toolbar = UIStackView()
    private var page: WKWebView!
    private var controller: WKWebView?
    private var exports = [ObjectIdentifier: URL]()
    private func text(_ zh: String, _ en: String) -> String {
        Locale.preferredLanguages.first?.hasPrefix("zh") == true ? zh : en
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = background
        let stack = UIStackView(arrangedSubviews: [toolbar, canvas])
        stack.axis = .vertical
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            stack.topAnchor.constraint(equalTo: safe.topAnchor),
            stack.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
        ])
        toolbar.isHidden = true
        main.websiteDataStore = .nonPersistent()
        main.allowsInlineMediaPlayback = true
        main.preferences.javaScriptCanOpenWindowsAutomatically = false
        page = makePage(main)
        retry.setTitle(text("重新打开离线面板", "Reopen offline panel"), for: .normal)
        retry.addTarget(self, action: #selector(load), for: .touchUpInside)
        retry.translatesAutoresizingMaskIntoConstraints = false
        retry.tintColor = UIColor(red: 138/255, green: 241/255, blue: 213/255, alpha: 1)
        retry.configuration?.baseForegroundColor = background
        view.addSubview(retry)
        NSLayoutConstraint.activate([
            retry.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            retry.centerYAnchor.constraint(equalTo: safe.centerYAnchor),
            retry.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
        load()
    }

    private func makePage(_ configuration: WKWebViewConfiguration) -> WKWebView {
        let web = WKWebView(frame: canvas.bounds, configuration: configuration)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsLinkPreview = false
        web.isOpaque = false
        web.backgroundColor = background
        web.scrollView.contentInsetAdjustmentBehavior = .never
        canvas.addSubview(web)
        return web
    }

    @objc private func load() {
        retry.isHidden = true
        page.isHidden = false
        let rules = #"[{"trigger":{"url-filter":"^https?:"},"action":{"type":"block"}},{"trigger":{"url-filter":"^wss?:"},"action":{"type":"block"}},{"trigger":{"url-filter":"^ftp:"},"action":{"type":"block"}}]"#
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "BunlaCompanionLocal", encodedContentRuleList: rules
        ) { [weak self] list, _ in
            guard let self else { return }
            guard let list, let file = self.file else { self.unavailable(); return }
            let content = self.page.configuration.userContentController
            content.removeAllContentRuleLists()
            content.add(list)
            self.page.loadFileURL(file, allowingReadAccessTo: file)
        }
    }

    private func trusted(_ url: URL?) -> Bool {
        guard let url, let file, url.isFileURL, (url.host ?? "").isEmpty, url.query == nil else { return false }
        return url.standardizedFileURL.path == file.standardizedFileURL.path
    }

    func pause() {
        guard trusted(page?.url) else { return }
        page.evaluateJavaScript("dispatchEvent(new Event('bunla-suite-pause')); void 0")
        if product == "Bunla Remote" {
            // Release a prepared microphone and end the local peer session when leaving the app.
            page.evaluateJavaScript("dispatchEvent(new Event('pagehide')); void 0")
            controller?.evaluateJavaScript("dispatchEvent(new Event('pagehide')); void 0")
        }
        if product == "Bunla Remote" || product == "Bunla Sketch" {
            page.setMicrophoneCaptureState(.none, completionHandler: nil)
        }
    }

    func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload, action.sourceFrame.isMainFrame, trusted(web.url),
           ["blob", "data"].contains(action.request.url?.scheme ?? "") {
            decisionHandler(.download)
            return
        }
        let allowed = action.targetFrame == nil ? canPair(web, action) :
            (action.targetFrame?.isMainFrame == true && trusted(action.request.url))
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webView(_ web: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void) {
        let allowed = (product == "Bunla Sketch" || product == "Bunla Remote") && web === page
            && frame.isMainFrame && trusted(web.url) && type == .microphone
            && web.window?.windowScene?.activationState == .foregroundActive
        decisionHandler(allowed ? .prompt : .deny)
    }

    // The controller needs to talk to a live host. Keep both pages mounted and allow
    // switching back to approve pairing without navigating away from a recording.
    private func canPair(_ web: WKWebView, _ action: WKNavigationAction) -> Bool {
        guard product == "Bunla Remote", web === page, controller == nil, trusted(web.url),
              action.sourceFrame.isMainFrame, trusted(action.request.url),
              let token = action.request.url?.fragment else { return false }
        return token.range(of: "^control-[0-9a-f]{32}$", options: .regularExpression) != nil
    }

    func webView(_ web: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard canPair(web, action) else { return nil }
        if toolbar.arrangedSubviews.isEmpty {
            tabs.insertSegment(withTitle: text("主机", "Host"), at: 0, animated: false)
            tabs.insertSegment(withTitle: text("遥控", "Controller"), at: 1, animated: false)
            tabs.addTarget(self, action: #selector(selectPage), for: .valueChanged)
            let close = UIButton(type: .close)
            close.accessibilityLabel = text("关闭遥控窗口", "Close controller")
            close.addTarget(self, action: #selector(closeController), for: .touchUpInside)
            toolbar.isLayoutMarginsRelativeArrangement = true
            toolbar.directionalLayoutMargins = .init(top: 2, leading: 12, bottom: 2, trailing: 8)
            toolbar.spacing = 8
            toolbar.alignment = .center
            toolbar.addArrangedSubview(tabs)
            toolbar.addArrangedSubview(close)
            close.widthAnchor.constraint(equalToConstant: 44).isActive = true
            close.heightAnchor.constraint(equalToConstant: 44).isActive = true
        }
        controller = makePage(configuration)
        toolbar.isHidden = false
        tabs.selectedSegmentIndex = 1
        selectPage()
        return controller
    }

    @objc private func selectPage() {
        let useController = tabs.selectedSegmentIndex == 1
        page.accessibilityElementsHidden = useController
        controller?.accessibilityElementsHidden = !useController
        canvas.bringSubviewToFront(useController ? (controller ?? page) : page)
    }

    @objc private func closeController() {
        controller?.removeFromSuperview()
        controller = nil
        tabs.selectedSegmentIndex = 0
        toolbar.isHidden = true
        selectPage()
    }

    func webViewDidClose(_ web: WKWebView) {
        if web === controller { closeController() }
    }

    private func message(_ body: String, action: String, confirm: Bool, reply: @escaping (Bool) -> Void) {
        guard presentedViewController == nil else { reply(false); return }
        let alert = UIAlertController(title: product, message: body, preferredStyle: .alert)
        if confirm {
            alert.addAction(UIAlertAction(title: text("取消", "Cancel"), style: .cancel) { _ in reply(false) })
        }
        alert.addAction(UIAlertAction(title: action, style: .default) { _ in reply(true) })
        present(alert, animated: true)
    }

    func webView(_ web: WKWebView, runJavaScriptConfirmPanelWithMessage body: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        guard frame.isMainFrame, trusted(web.url) else { completionHandler(false); return }
        message(body, action: text("确定", "OK"), confirm: true, reply: completionHandler)
    }

    func webView(_ web: WKWebView, runJavaScriptAlertPanelWithMessage body: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
        guard frame.isMainFrame, trusted(web.url) else { completionHandler(); return }
        message(body, action: text("好", "OK"), confirm: false) { _ in completionHandler() }
    }

    func webView(_ web: WKWebView, navigationAction action: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    // WKWebView handles file inputs with its system picker. Downloaded blobs go
    // into one disposable directory per share, never a page-supplied path.
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping @MainActor @Sendable (URL?) -> Void) {
        let name = (suggestedFilename as NSString).lastPathComponent
        guard !["", ".", "..", "/"].contains(name), ["blob", "data"].contains(response.url?.scheme ?? "")
        else { completionHandler(nil); return }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: false)
            let url = dir.appendingPathComponent(name)
            exports[ObjectIdentifier(download)] = url
            completionHandler(url)
        } catch { completionHandler(nil); shareError() }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let url = exports.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        shareError()
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = exports.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let cleanup = { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        guard presentedViewController == nil else { _ = cleanup(); return }
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        share.completionWithItemsHandler = { [weak self] _, _, _, error in
            _ = cleanup()
            if error != nil { self?.shareError() }
        }
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(share, animated: true)
    }

    private func shareError() {
        message(text("导出失败，请重试。", "Could not export. Try again."), action: text("好", "OK"), confirm: false) { _ in }
    }

    private func unavailable() {
        closeController()
        page.isHidden = true
        retry.isHidden = false
        UIAccessibility.post(notification: .screenChanged, argument: retry)
    }

    func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { web === controller ? closeController() : unavailable() }
    }
    func webView(_ web: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { web === controller ? closeController() : unavailable() }
    }
    func webViewWebContentProcessDidTerminate(_ web: WKWebView) {
        web === controller ? closeController() : unavailable()
    }
}
