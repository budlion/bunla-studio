// SPDX-License-Identifier: Apache-2.0
// swiftc -parse-as-library Tests/SuiteWebKitCheck.swift -o /tmp/SuiteWebKitCheck
// Pass a built Studio Resources directory. No audio or input devices are used.
import AppKit
import WebKit

@MainActor
final class Probe: NSObject, WKScriptMessageHandler, WKUIDelegate {
  var events: [Bool] = []
  var permissionAsked = false
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.frameInfo.isMainFrame, let value = message.body as? Bool else { fatalError("Invalid activity") }
    events.append(value)
  }
  func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
               initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
               decisionHandler: @escaping (WKPermissionDecision) -> Void) {
    permissionAsked = true
    decisionHandler(.deny)
  }
}

@main @MainActor struct SuiteWebKitCheck {
  static func main() async throws {
    let app = NSApplication.shared
    app.setActivationPolicy(.prohibited)
    let resources = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
    let cases = ["Sketch": "#audioFiles", "Set": "#roles [data-role]", "Sessions": "#sesFaster",
                 "Remote": "#remTransport", "Review": "#file0", "Reel": "#reelCheck"]
    var loaded: [String: WKWebView] = [:]
    for (name, selector) in cases.sorted(by: { $0.key < $1.key }) {
      let probe = Probe()
      let file = resources.appendingPathComponent("Studio" + name + ".html")
      precondition(FileManager.default.isReadableFile(atPath: file.path))
      let cfg = WKWebViewConfiguration()
      cfg.websiteDataStore = .nonPersistent()
      cfg.userContentController.add(probe, name: "suiteBusy")
      cfg.userContentController.addUserScript(WKUserScript(source: """
        window.failures = []
        addEventListener('error', event => failures.push(event.message))
        addEventListener('unhandledrejection', event => failures.push(String(event.reason)))
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
      let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 1024, height: 768), configuration: cfg)
      web.uiDelegate = probe
      web.loadFileURL(file, allowingReadAccessTo: file)
      loaded[name] = web
      for _ in 0..<200 {
        try await Task.sleep(nanoseconds: 50_000_000)
        if !web.isLoading && web.url?.isFileURL == true { break }
      }
      let result = try await web.evaluateJavaScript("""
        (() => {
          if (!window.BunlaSuiteActivity || !document.querySelector('\(selector)')) return document.title + failures
          if (document.querySelector('#roles')) document.querySelector('#roles [data-role="1"]').click()
          BunlaSuiteActivity.set('request', true)
          BunlaSuiteActivity.set('encoding', true)
          BunlaSuiteActivity.set('request', false)
          if (!BunlaSuiteActivity.busy) return 'busy guard lost'
          BunlaSuiteActivity.set('encoding', false)
          window.dispatchEvent(new Event('bunla-suite-pause'))
          return failures.join(' / ') || 'ready'
        })()
        """)
      try await Task.sleep(nanoseconds: 100_000_000)
      guard result as? String == "ready", probe.events == [true, false], !probe.permissionAsked else {
        print("FAIL", name, String(describing: result), probe.events, probe.permissionAsked)
        exit(1)
      }
      print("PASS", name, "local load, activity transitions and no automatic capture")
    }
    let selection = try await loaded["Set"]!.evaluateJavaScript("document.querySelector('#bar').textContent")
    guard selection as? String == "17" else { print("FAIL Set handout selection"); exit(1) }
    print("PASS Set handout selection retained")
  }
}
