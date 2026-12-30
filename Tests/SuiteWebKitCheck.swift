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
    // Tempo uses its own file tree and a session lifecycle, without suiteBusy.
    let cases = ["Tempo": "#transport [data-act=toggle]", "Sketch": "#audioFiles", "Set": "#roles [data-role]", "Sessions": "#sesFaster",
                 "Remote": "#remTransport", "Review": "#file0", "Reel": "#reelCheck"]
    var loaded: [String: WKWebView] = [:]
    for (name, selector) in cases.sorted(by: { $0.key < $1.key }) {
      let probe = Probe()
      let training = name == "Tempo"
      let file = resources.appendingPathComponent(training ? "Web/index.html" : "Studio" + name + ".html")
      precondition(FileManager.default.isReadableFile(atPath: file.path))
      let cfg = WKWebViewConfiguration()
      cfg.websiteDataStore = .nonPersistent()
      cfg.userContentController.add(probe, name: "suiteBusy")
      if training {
        cfg.userContentController.addUserScript(WKUserScript(source: "window.bunlaStudioLanguage = 'en'",
          injectionTime: .atDocumentStart, forMainFrameOnly: true))
      }
      cfg.userContentController.addUserScript(WKUserScript(source: """
        window.failures = []
        addEventListener('error', event => failures.push(event.message))
        addEventListener('unhandledrejection', event => failures.push(String(event.reason)))
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
      let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 1024, height: 768), configuration: cfg)
      web.uiDelegate = probe
      web.loadFileURL(file, allowingReadAccessTo: training ? file.deletingLastPathComponent() : file)
      loaded[name] = web
      for _ in 0..<200 {
        try await Task.sleep(nanoseconds: 50_000_000)
        if !web.isLoading && web.url?.isFileURL == true { break }
      }
      if training {
        // Exercise the real transport controls and room events with a silent
        // clock spy. Neither a hardware device nor a user profile is needed.
        let result = try await web.evaluateJavaScript("""
          (() => {
            const power = document.querySelector('\(selector)')
            if (!power || !window.TempoClock || document.documentElement.lang !== 'en')
              return 'Missing Tempo entry or language injection: ' + failures.join(' / ')
            let starts = 0, stops = 0
            TempoClock.start = () => { starts++ }
            TempoClock.interrupt = () => {
              stops++
              window.tempoNative({type: 'stopped', reason: 'interrupted', seconds: 0})
            }
            power.click()
            if (starts !== 1) return 'Start did not reach the clock'
            window.dispatchEvent(new Event('bunla-suite-pause'))
            power.click()
            if (starts !== 1 || stops !== 1) return 'Hidden training accepted playback'
            window.dispatchEvent(new Event('bunla-suite-resume'))
            if (starts !== 1) return 'Returning started practice automatically'
            power.click()
            if (starts !== 2) return 'Returned training cannot start'
            window.dispatchEvent(new Event('bunla-suite-pause'))
            return failures.join(' / ') || 'ready'
          })()
          """)
        guard result as? String == "ready", probe.events.isEmpty, !probe.permissionAsked else {
          print("FAIL", name, String(describing: result), probe.events, probe.permissionAsked)
          exit(1)
        }
        print("PASS Tempo language, pause, hidden-start guard and explicit restart")
        continue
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
