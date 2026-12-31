// SPDX-License-Identifier: Apache-2.0
import AppKit
import WebKit

/// One process and one sandbox per product. A page may open the system pickers,
/// but it never supplies a native path, a command, or a script to run.
@main @MainActor
final class Companion: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate,
                       WKUIDelegate, WKDownloadDelegate {
    let name = Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as! String
    let file = Bundle.main.url(forResource: "index", withExtension: "html")!
    let check = CommandLine.arguments.dropFirst().elementsEqual(["--bunla-self-check"]) ? LaunchCheck() : nil
    private var window: NSWindow!
    private var controllerWindow: NSWindow?
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var checkingExit = false
    private var zh: Bool { Locale.preferredLanguages.first?.hasPrefix("zh") == true }
    private func text(_ en: String, _ cn: String) -> String { zh ? cn : en }

    static func main() {
        let app = NSApplication.shared
        let delegate = Companion()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMenu()
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.userContentController.addUserScript(WKUserScript(
            source: "document.documentElement.classList.add('bunla-mac')",
            injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient))
        let web = WKWebView(frame: .zero, configuration: configuration)
        window = makeWindow(web, title: name)
        if check == nil { NSApp.activate() }
        check?.start()
        // File access is scoped to this one bundled document. Keep WebKit's
        // network process available in the sandbox, block external resources.
        let rules = """
        [
          {"trigger":{"url-filter":"^https?:"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^wss?:"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^ftp:"},"action":{"type":"block"}}
        ]
        """
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "BunlaCompanionLocal", encodedContentRuleList: rules
        ) { [weak self] list, error in
            guard let self else { return }
            guard let list else { self.failed(error); return }
            web.configuration.userContentController.add(list)
            web.loadFileURL(self.file, allowingReadAccessTo: self.file)
        }
    }

    private func makeWindow(_ web: WKWebView, title: String) -> NSWindow {
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsLinkPreview = false
        let panel = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1080, height: 720),
                             styleMask: [.titled, .closable, .miniaturizable, .resizable],
                             backing: .buffered, defer: false)
        panel.isReleasedWhenClosed = false
        panel.delegate = self
        panel.contentMinSize = NSSize(width: 420, height: 440)
        panel.title = title
        panel.appearance = NSAppearance(named: .darkAqua)
        // Preserve the system drag area and traffic lights, including on the controller window.
        panel.titlebarAppearsTransparent = true
        panel.titlebarSeparatorStyle = .none
        panel.backgroundColor = NSColor(srgbRed: 35/255, green: 32/255, blue: 68/255, alpha: 1)
        web.underPageBackgroundColor = panel.backgroundColor
        panel.contentView = web
        panel.center()
        panel.makeKeyAndOrderFront(nil)
        return panel
    }

    private func setupMenu() {
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let submenu = NSMenu(title: title)
            bar.addItem(withTitle: title, action: nil, keyEquivalent: "").submenu = submenu
            return submenu
        }
        let app = menu(name)
        app.addItem(withTitle: text("About ", "关于 ") + name, action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: text("Hide ", "隐藏 ") + name, action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: text("Quit ", "退出 ") + name, action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = menu(text("Edit", "编辑"))
        edit.addItem(withTitle: text("Undo","撤销"), action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: text("Redo","重做"), action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: text("Cut","剪切"), action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: text("Copy","复制"), action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: text("Paste","粘贴"), action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: text("Select All","全选"), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        let windows = menu(text("Window", "窗口"))
        windows.addItem(withTitle: text("Minimize", "最小化"), action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: text("Close", "关闭"), action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender !== window { return true }
        NSApp.terminate(nil)
        return false
    }

    func windowWillClose(_ notification: Notification) {
        if notification.object as? NSWindow === controllerWindow { controllerWindow = nil }
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let web = window?.contentView as? WKWebView, trusted(web.url), check == nil else { return .terminateNow }
        if checkingExit || !downloads.isEmpty || window.attachedSheet != nil { return .terminateCancel }
        checkingExit = true
        web.evaluateJavaScript("""
            window.BunlaSuiteActivity?.busy ||
              !dispatchEvent(new Event('beforeunload', {cancelable:true}))
            """) { [weak self] value, _ in
            guard let self else { sender.reply(toApplicationShouldTerminate: true); return }
            var quit = true
            if value as? Bool == true {
                quit = self.confirm(self.text("Quit and discard unfinished work?", "退出并放弃未完成的工作？"))
            }
            self.checkingExit = false
            sender.reply(toApplicationShouldTerminate: quit)
        }
        return .terminateLater
    }

    private func trusted(_ url: URL?) -> Bool {
        guard let url, url.isFileURL, (url.host ?? "").isEmpty, url.query == nil else { return false }
        return url.standardizedFileURL.path == file.standardizedFileURL.path
    }

    func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload, action.sourceFrame.isMainFrame, trusted(web.url),
           ["blob","data"].contains(action.request.url?.scheme ?? "") {
            decisionHandler(.download)
            return
        }
        let isPanel = action.targetFrame == nil && canPair(web, action)
        let allowed = isPanel || (action.targetFrame?.isMainFrame == true && trusted(action.request.url))
        decisionHandler(allowed ? .allow : .cancel)
    }

    // Remote offers a second local controller via BroadcastChannel. Only a
    // user gesture opening this exact page with a fresh pairing token is valid.
    private func canPair(_ web: WKWebView, _ action: WKNavigationAction) -> Bool {
        guard name == "Bunla Remote", web.window === window, trusted(web.url),
              action.sourceFrame.isMainFrame, trusted(action.request.url), controllerWindow == nil,
              let fragment = action.request.url?.fragment else { return false }
        return fragment.range(of: "^control-[0-9a-f]{32}$", options: .regularExpression) != nil
    }

    func webView(_ web: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard canPair(web, action) else { return nil }
        let child = WKWebView(frame: .zero, configuration: configuration)
        controllerWindow = makeWindow(child, title: name + text(" · Controller", " · 遥控"))
        return child
    }

    func webView(_ web: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let allowed = (name == "Bunla Sketch" || name == "Bunla Remote") && web.window === window
            && frame.isMainFrame && trusted(web.url) && type == .microphone && check == nil
        decisionHandler(allowed ? .prompt : .deny)
    }

    func webView(_ web: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard frame.isMainFrame, trusted(web.url), let owner = web.window else { completionHandler(nil); return }
        if let check { completionHandler(check.input()); return }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: owner) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    private func confirm(_ message: String) -> Bool {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: text("Cancel", "取消"))
        alert.addButton(withTitle: text("Continue", "继续"))
        return alert.runModal() == .alertSecondButtonReturn
    }

    func webView(_ web: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard frame.isMainFrame, trusted(web.url) else { completionHandler(false); return }
        completionHandler(check != nil ? false : confirm(message))
    }

    func webView(_ web: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        if frame.isMainFrame && trusted(web.url) && check == nil {
            let alert = NSAlert()
            alert.messageText = message
            alert.runModal()
        }
        completionHandler()
    }

    func webView(_ web: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let name = (suggestedFilename as NSString).lastPathComponent
        guard !["", ".", "..", "/"].contains(name), ["blob", "data"].contains(response.url?.scheme ?? "") else {
            completionHandler(nil)
            return
        }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: false)
            let url = dir.appendingPathComponent(name)
            downloads[ObjectIdentifier(download)] = url
            completionHandler(url)
        } catch {
            completionHandler(nil)
            failed(error)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let url = downloads.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        failed(error)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        do {
            let data = try Data(contentsOf: url, options: .mappedIfSafe)
            if let check { check.received(data); return }
            let panel = NSSavePanel()
            panel.nameFieldStringValue = url.lastPathComponent
            guard panel.runModal() == .OK, let target = panel.url else { return }
            try data.write(to: target, options: .atomic)
        } catch { failed(error) }
    }

    private func failed(_ error: Error?) {
        let message = error?.localizedDescription ?? text("Couldn’t open the offline panel.", "无法打开离线面板。")
        if let check { check.fail(message) }
        let alert = NSAlert()
        alert.messageText = name
        alert.informativeText = message
        alert.runModal()
    }

    func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { failed(error) }
    }
    func webView(_ web: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { failed(error) }
    }
    func webViewWebContentProcessDidTerminate(_ web: WKWebView) { failed(nil) }
    func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) {
        if web.window === window, trusted(web.url) { check?.run(web, product: name) }
    }
}
