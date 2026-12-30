// SPDX-License-Identifier: Apache-2.0
import SwiftUI
import WebKit
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Each lazily mounted companion owns a single private web view for this Studio session.
/// No project, transport, native recording or file-writing commands cross the page bridge.
struct SuiteWebTool3: View {
  let slug: String
  let isActive: Bool
  let onRecordingChange: (Bool) -> Void
  @State private var failed = false

  var body: some View {
    if let file = SuitePage3.resource(slug), !failed {
      SuitePage3(file: file, active: isActive, report: onRecordingChange, failed: $failed)
    } else {
      ContentUnavailableView(
        "Bunla " + slug.capitalized, systemImage: "exclamationmark.triangle",
        description: Text(tr("工作区无法打开。请返回编曲并检查安装。", "Unable to open this workspace. Return to Studio and check the installation.")))
    }
  }
}

#if os(macOS)
private typealias SuitePlatformPage3 = NSViewRepresentable
#else
private typealias SuitePlatformPage3 = UIViewRepresentable
#endif

private struct SuitePage3: SuitePlatformPage3 {
  let file: URL
  let active: Bool
  let report: (Bool) -> Void
  @Binding var failed: Bool

  static func resource(_ slug: String) -> URL? {
    guard let tool = SuiteWorkspace3(rawValue: slug), tool.isWeb else { return nil }
    if tool == .tempo { return Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web") }
    return Bundle.main.url(forResource: "Studio" + tool.name, withExtension: "html")
  }

  func makeCoordinator() -> Coordinator { Coordinator(self) }
  private func makePage(_ context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    let training = file.lastPathComponent == "index.html"
    config.websiteDataStore = training ? .default() : .nonPersistent()
    if training {
      let language = tr("zh", "en")
      config.userContentController.addUserScript(WKUserScript(
        source: "window.bunlaStudioLanguage = '\(language)'", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    config.preferences.javaScriptCanOpenWindowsAutomatically = false
    config.userContentController.add(context.coordinator, name: "suiteBusy")
    #if os(macOS)
    config.userContentController.addUserScript(WKUserScript(
      source: "document.documentElement.classList.add('bunla-mac')",
      injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient))
    #endif
    let web = WKWebView(frame: .zero, configuration: config)
    #if os(macOS)
    web.underPageBackgroundColor = NSColor(StudioSkin.candy.base)
    #endif
    web.navigationDelegate = context.coordinator
    web.uiDelegate = context.coordinator
    web.loadFileURL(file, allowingReadAccessTo: training ? file.deletingLastPathComponent() : file)
    return web
  }

  private func refresh(_ web: WKWebView, _ context: Context) {
    let entering = !context.coordinator.page.active && active
    let leaving = context.coordinator.page.active && !active
    context.coordinator.page = self
    if entering && file.lastPathComponent == "index.html" {
      web.evaluateJavaScript("window.dispatchEvent(new Event('bunla-suite-resume'))", completionHandler: nil)
    }
    if leaving {
      #if os(macOS)
      if let input = web.window?.firstResponder as? NSView, input.isDescendant(of: web) {
        web.window?.makeFirstResponder(nil)
      }
      #else
      web.endEditing(true)
      #endif
      web.evaluateJavaScript("window.dispatchEvent(new Event('bunla-suite-pause'))", completionHandler: nil)
      web.pauseAllMediaPlayback {}
    }
  }
  private static func dispose(_ web: WKWebView) {
    web.configuration.userContentController.removeScriptMessageHandler(forName: "suiteBusy")
    web.stopLoading()
    web.uiDelegate = nil
    web.navigationDelegate = nil
  }
  #if os(macOS)
  func makeNSView(context: Context) -> WKWebView { makePage(context) }
  func updateNSView(_ web: WKWebView, context: Context) { refresh(web, context) }
  static func dismantleNSView(_ web: WKWebView, coordinator: Coordinator) { dispose(web) }
  #else
  func makeUIView(context: Context) -> WKWebView { makePage(context) }
  func updateUIView(_ web: WKWebView, context: Context) { refresh(web, context) }
  static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) { dispose(web) }
  #endif

  @MainActor final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate,
    WKUIDelegate, WKDownloadDelegate {
    var page: SuitePage3
    private var pending: [ObjectIdentifier: URL] = [:]
    #if os(iOS)
    private weak var presentingWindow: UIWindow?
    #endif
    init(_ page: SuitePage3) { self.page = page }

    private func trusted(_ url: URL?) -> Bool {
      guard let url, url.isFileURL, (url.host(percentEncoded: false) ?? "").isEmpty else { return false }
      return url.standardizedFileURL.path(percentEncoded: false)
        == page.file.standardizedFileURL.path(percentEncoded: false)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
      guard message.name == "suiteBusy", message.frameInfo.isMainFrame,
            trusted(message.webView?.url), let busy = message.body as? Bool else { return }
      page.report(busy)
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
      let url = action.request.url
      if action.shouldPerformDownload, action.sourceFrame.isMainFrame, page.active,
         trusted(webView.url), ["blob", "data"].contains(url?.scheme ?? "") {
        decisionHandler(.download)
      } else {
        decisionHandler(action.targetFrame?.isMainFrame == true && trusted(url) ? .allow : .cancel)
      }
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
      let capture = ["StudioSketch.html", "StudioRemote.html"].contains(page.file.lastPathComponent)
      decisionHandler(capture && frame.isMainFrame && trusted(webView.url) && page.active
                      && type == .microphone ? .prompt : .deny)
    }
    // Review asks before replacing unsaved notes. Without this delegate
    // WebKit would silently reject the replacement every time.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
      guard page.active, frame.isMainFrame, trusted(webView.url) else { completionHandler(false); return }
      let cancel = tr("取消", "Cancel")
      let replace = tr("替换", "Replace")
      #if os(macOS)
      guard let window = webView.window else { completionHandler(false); return }
      let alert = NSAlert()
      alert.messageText = message
      alert.addButton(withTitle: cancel)
      alert.addButton(withTitle: replace)
      alert.beginSheetModal(for: window) { completionHandler($0 == .alertSecondButtonReturn) }
      #else
      guard var presenter = webView.window?.rootViewController else { completionHandler(false); return }
      while let child = presenter.presentedViewController { presenter = child }
      let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
      alert.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in completionHandler(false) })
      alert.addAction(UIAlertAction(title: replace, style: .destructive) { _ in completionHandler(true) })
      presenter.present(alert, animated: true)
      #endif
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { fail() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
      if (error as NSError).code != NSURLErrorCancelled && webView.url == nil { fail() }
    }
    private func fail() { page.report(false); page.failed = true }

    #if os(macOS)
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
      guard page.active, frame.isMainFrame, trusted(webView.url), let window = webView.window
      else { completionHandler(nil); return }
      let panel = NSOpenPanel()
      panel.canChooseDirectories = false
      panel.allowsMultipleSelection = parameters.allowsMultipleSelection
      panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }
    #endif

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
      #if os(iOS)
      presentingWindow = webView.window
      #endif
      download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
      let name = (suggestedFilename as NSString).lastPathComponent
      guard page.active, !["", ".", "..", "/"].contains(name),
            ["blob", "data"].contains(response.url?.scheme ?? "") else { completionHandler(nil); return }
      let dir = FileManager.default.temporaryDirectory
        .appending(component: "Bunla-Export-" + UUID().uuidString, directoryHint: .isDirectory)
      do {
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: false)
        let url = dir.appending(component: name, directoryHint: .notDirectory)
        pending[ObjectIdentifier(download)] = url
        completionHandler(url)
      } catch { completionHandler(nil) }
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
      if let url = pending.removeValue(forKey: ObjectIdentifier(download)) {
        try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
      }
    }
    func downloadDidFinish(_ download: WKDownload) {
      guard let file = pending.removeValue(forKey: ObjectIdentifier(download)) else { return }
      let directory = file.deletingLastPathComponent()
      #if os(macOS)
      let panel = NSSavePanel()
      panel.nameFieldStringValue = file.lastPathComponent
      panel.begin { result in
        defer { try? FileManager.default.removeItem(at: directory) }
        guard result == .OK, let target = panel.url else { return }
        do {
          try Data(contentsOf: file, options: .mappedIfSafe).write(to: target, options: .atomic)
        } catch { NSApp.presentError(error) }
      }
      #else
      guard var presenter = presentingWindow?.rootViewController else {
        try? FileManager.default.removeItem(at: directory)
        return
      }
      while let child = presenter.presentedViewController { presenter = child }
      let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
      sheet.popoverPresentationController?.sourceView = presenter.view
      sheet.popoverPresentationController?.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 1, height: 1)
      sheet.completionWithItemsHandler = { _,_,_,_ in try? FileManager.default.removeItem(at: directory) }
      presenter.present(sheet, animated: true)
      #endif
    }
  }
}
