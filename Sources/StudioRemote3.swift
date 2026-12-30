// SPDX-License-Identifier: Apache-2.0
#if os(macOS)
import SwiftUI
import WebKit
import AVFoundation

// One local arm authorizes exactly one take on one connection. WebKit cannot arm it.
struct StudioTakePermit3 {
  private(set) var paired = false
  private(set) var token = ""
  private(set) var started = false
  private var expiry = 0.0
  mutating func link(_ active: Bool) {
    self = StudioTakePermit3()
    paired = active
  }
  mutating func arm(at now: Double) -> String? {
    guard paired, token.isEmpty else { return nil }
    token = UUID().uuidString
    expiry = now + 60
    return token
  }
  mutating func consume(_ id: String, at now: Double) -> Bool {
    guard !id.isEmpty, id == token, !started, paired, now < expiry else { return false }
    started = true
    return true
  }
  func owns(_ id: String) -> Bool {
    started && paired && !token.isEmpty && token == id
  }
}

@MainActor
private final class StudioRemoteBridge3: NSObject, ObservableObject, WKScriptMessageHandler, WKNavigationDelegate {
  @Published var gate = StudioTakePermit3()
  @Published var markers: [Double] = []
  @Published var problem = ""
  weak var web: WKWebView?
  weak var recorder: Recorder3?
  var startRecording: (() -> Void)?
  private var expiry: Task<Void, Never>?
  private var now: Double { ProcessInfo.processInfo.systemUptime }

  func arm() {
    guard let recorder, !recorder.busy, startRecording != nil, gate.paired else { return }
    // Microphone consent belongs to a direct click on this Mac.
    if AVCaptureDevice.authorizationStatus(for: .audio) != .authorized {
      AVCaptureDevice.requestAccess(for: .audio) { [weak self] ok in
        Task { @MainActor in
          self?.problem = ok ? tr("已允许输入，请再点一次授权。", "Input allowed. Arm again.") :
            tr("麦克风未授权。", "Microphone access is off.")
        }
      }
      return
    }
    guard let id = gate.arm(at: now) else { return }
    problem = ""
    send("ready")
    expiry?.cancel()
    expiry = Task { @MainActor [weak self] in
      try? await Task.sleep(for: .seconds(60))
      guard !Task.isCancelled, let self, self.gate.token == id, !self.gate.started else { return }
      self.clear()
    }
  }

  private func send(_ state: String) {
    web?.callAsyncJavaScript("window.setStudioState(state,id,elapsed)",
      arguments: ["state": state, "id": gate.token, "elapsed": recorder?.elapsed ?? 0],
      in: nil, in: .page, completionHandler: nil)
  }
  func clear() {
    expiry?.cancel()
    gate.link(gate.paired)
    send("idle")
  }
  func drop() {
    // A pending input open must not turn into a new recording after disconnection.
    if gate.started, let recorder, recorder.busy, !recorder.recording { recorder.stop() }
    expiry?.cancel()
    gate.link(false)
    if recorder?.busy != true { send("idle") }
  }
  func changed() {
    guard let recorder else { return }
    if !gate.started {
      if !recorder.busy && !gate.paired { send("idle") }
      return
    }
    if recorder.recording { send("rec") }
    else if !recorder.busy { clear() }
  }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.webView === web, message.frameInfo.isMainFrame,
      let body = message.body as? [String:String], body.count == 2,
      let op = body["op"], let id = body["permit"], let recorder else { return }
    switch op {
    case "paired": if !gate.paired { gate.link(true) }
    case "drop": drop()
    case "cancel": if !gate.started && gate.token == id { clear() }
    case "start":
      guard id == gate.token, !gate.started else { return }
      guard !recorder.busy, let startRecording,
        AVCaptureDevice.authorizationStatus(for: .audio) == .authorized,
        gate.consume(id, at: now) else { clear(); return }
      expiry?.cancel()
      startRecording()
      if !recorder.busy { clear() }
    case "stop": if gate.owns(id), recorder.recording { recorder.stop() }
    case "flag":
      if gate.owns(id), recorder.recording, markers.count < 999 { markers.append(recorder.elapsed) }
    case "undo":
      if gate.owns(id), recorder.recording, !markers.isEmpty { markers.removeLast() }
    default: break
    }
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    drop()
    problem = tr("遥控已断开，请在本机检查录音。", "Remote disconnected. Check the take locally.")
  }
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
               decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    // Only the initially loaded, bundled document may use this message handler.
    let allowed = action.targetFrame?.isMainFrame == true && action.navigationType == .other
      && ["about:blank","https://studio.bunla.invalid/"].contains(action.request.url?.absoluteString ?? "")
    decisionHandler(allowed ? .allow : .cancel)
  }
}

private struct StudioPeerPage3: NSViewRepresentable {
  let bridge: StudioRemoteBridge3
  let recorder: Recorder3
  let start: (() -> Void)?
  func makeNSView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.userContentController.add(bridge, name: "studioCapture")
    let view = WKWebView(frame: .zero, configuration: config)
    view.navigationDelegate = bridge
    bridge.web = view
    if let url = Bundle.main.url(forResource: "StudioRemote", withExtension: "html"),
       let html = try? String(contentsOf: url, encoding: .utf8) {
      view.loadHTMLString(html, baseURL: URL(string:"https://studio.bunla.invalid/"))
    } else {
      view.loadHTMLString("<p>Remote unavailable · 当前安装包不含遥控页面。</p>", baseURL: nil)
    }
    return view
  }
  func updateNSView(_ view: WKWebView, context: Context) {
    bridge.recorder = recorder
    bridge.startRecording = start
  }
  static func dismantleNSView(_ view: WKWebView, coordinator: ()) {
    view.configuration.userContentController.removeScriptMessageHandler(forName:"studioCapture")
    view.stopLoading()
  }
}

struct StudioRemotePanel3: View {
  @Environment(\.dismiss) private var dismiss
  @StateObject private var bridge = StudioRemoteBridge3()
  @ObservedObject var recorder: Recorder3
  let available: Bool
  let restriction: String?
  let start: () -> Void
  var body: some View {
    VStack(spacing:10) {
      HStack {
        Label("Bunla Remote",systemImage:"iphone.radiowaves.left.and.right").font(.headline)
        Spacer()
        if recorder.busy {
          Text(String(format:"%.1f s", recorder.elapsed)).monospacedDigit()
          Button(tr("本机停止","Stop locally")) { recorder.stop() }.keyboardShortcut(.cancelAction)
        } else if bridge.gate.token.isEmpty {
          Button(tr("授权一次录音","Arm one take")) { bridge.arm() }
            .disabled(!available || !bridge.gate.paired)
        } else {
          Button(tr("撤销授权","Disarm")) { bridge.clear() }
        }
        Button(tr("关闭","Close")) { dismiss() }.disabled(recorder.busy)
      }
      if !available && !recorder.busy {
        Text(restriction ?? tr("请选择可用的输入通道。", "Choose a valid input channel."))
          .font(.caption).foregroundStyle(.orange)
      } else {
        Text(displayStatus(recorder.status)).font(.caption).foregroundStyle(.secondary)
      }
      if !bridge.problem.isEmpty { Text(bridge.problem).font(.caption).foregroundStyle(.orange) }
      if !bridge.markers.isEmpty {
        Text(bridge.markers.map { String(format:"%.2f s", $0) }.joined(separator:"  ·  "))
          .font(.caption.monospacedDigit()).lineLimit(2).textSelection(.enabled)
        ShareLink(item: bridge.markers.map { String(format:"%.2f", $0) }.joined(separator:"\n")) {
          Label(tr("分享本遍标记（秒）","Share take markers (s)"), systemImage:"square.and.arrow.up")
        }
      }
      StudioPeerPage3(bridge:bridge, recorder:recorder, start:available ? start : nil)
    }
    .frame(minWidth:660, idealWidth:850,minHeight:490,idealHeight:600)
    .padding().interactiveDismissDisabled(recorder.busy)
    .onChange(of:recorder.recording) { _, on in
      if on { bridge.markers = [] }
      bridge.changed()
    }
    .onChange(of:recorder.busy) { _, _ in bridge.changed() }
    .onDisappear { bridge.drop(); bridge.startRecording = nil }
  }
}
#endif
