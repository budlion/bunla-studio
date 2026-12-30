// SPDX-License-Identifier: Apache-2.0
import AVFAudio
import SwiftUI
import WebKit

@main
struct BunlaSketch: App {
    var body: some Scene {
        WindowGroup {
            SketchEditor()
                .background(Color(red: 35 / 255, green: 32 / 255, blue: 68 / 255).ignoresSafeArea())
                .preferredColorScheme(.dark)
        }
    }
}

private struct SketchEditor: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> SketchController { SketchController() }
    func updateUIViewController(_ controller: SketchController, context: Context) {}
    static func dismantleUIViewController(_ controller: SketchController, coordinator: ()) {
        controller.shutdown()
    }
}

private final class SketchController: UIViewController, WKNavigationDelegate,
    WKScriptMessageHandlerWithReply, AVAudioRecorderDelegate, UIDocumentPickerDelegate {
    typealias Reply = @MainActor (Any?, String?) -> Void
    private let editor = Bundle.main.url(forResource: "sketch", withExtension: "html")!
    private let session = AVAudioSession.sharedInstance()
    private var web: WKWebView!
    // AVAudioSession belongs to the process even if iPad opens another scene.
    private static weak var recordingOwner: SketchController?
    private var request: (id: Int, token: UUID, reply: Reply)?
    private var permitted = false
    private var recorder: AVAudioRecorder?
    private var recordingURL: URL?
    private var transfer: (directory: URL, reply: Reply)?

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "bunlaSketch")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.isOpaque = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        view = web
        web.loadFileURL(editor, allowingReadAccessTo: editor.deletingLastPathComponent())
        let center = NotificationCenter.default
        for name in [UIScene.didActivateNotification, UIScene.willDeactivateNotification,
                     UIScene.didEnterBackgroundNotification] {
            center.addObserver(self, selector: #selector(sceneChanged), name: name, object: nil)
        }
        center.addObserver(self, selector: #selector(interruption),
                           name: AVAudioSession.interruptionNotification, object: session)
    }

    func shutdown() {
        finish("cancelled")
        finishTransfer("cancelled")
        NotificationCenter.default.removeObserver(self)
        web.configuration.userContentController.removeScriptMessageHandler(forName: "bunlaSketch", contentWorld: .page)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url == editor ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        finish("cancelled")
        // Audio is session-only. Never re-arm capture after a WebKit restart.
        webView.loadFileURL(editor, allowingReadAccessTo: editor.deletingLastPathComponent())
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping Reply) {
        guard message.frameInfo.isMainFrame, web.url == editor,
              let body = message.body as? [String: Any], let command = body["command"] as? String else {
            return reply(nil, "Invalid request")
        }
        let id = body["id"] as? Int
        switch command {
        case "record":
            guard let id, Self.recordingOwner == nil, transfer == nil, presentedViewController == nil,
                  view.window?.windowScene?.activationState == .foregroundActive else {
                return reply(nil, "Not ready")
            }
            let token = UUID()
            Self.recordingOwner = self
            request = (id, token, reply)
            Task { [weak self] in
                let allowed = await AVAudioApplication.requestRecordPermission()
                guard let self, request?.token == token else { return }
                guard allowed else { return finish("denied") }
                permitted = true
                beginIfReady()
            }
        case "cancel", "stop":
            if let id, request?.id == id { finish(command == "stop" ? "stopped" : "cancelled") }
            reply(nil, nil)
        case "share", "save":
            export(body, share: command == "share", reply: reply)
        default:
            reply(nil, "Unknown command")
        }
    }

    @objc private func sceneChanged(_ note: Notification) {
        guard let scene = note.object as? UIScene, scene === view.window?.windowScene else { return }
        switch note.name {
        case UIScene.didActivateNotification:
            beginIfReady()
        case UIScene.willDeactivateNotification where recorder != nil:
            finish("interrupted")
        case UIScene.didEnterBackgroundNotification:
            finish(recorder == nil ? "cancelled" : "interrupted")
        default:
            break
        }
    }

    private func beginIfReady() {
        // A permission dialog can return while the app is still inactive.
        guard let request, permitted, recorder == nil,
              view.window?.windowScene?.activationState == .foregroundActive else { return }
        do {
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try session.setActive(true)
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".wav")
            recordingURL = url
            let input = try AVAudioRecorder(url: url, settings: [
                AVFormatIDKey: kAudioFormatLinearPCM,
                AVSampleRateKey: 48000,
                AVNumberOfChannelsKey: 1,
                AVLinearPCMBitDepthKey: 16,
                AVLinearPCMIsFloatKey: false,
                AVLinearPCMIsBigEndianKey: false,
            ])
            recorder = input
            input.delegate = self
            guard input.record(forDuration: 120) else { return finish("failed") }
            web.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('bunlaRecording', {detail: id}))",
                                    arguments: ["id": request.id], in: nil, in: .page) { [weak self] result in
                if case .failure = result, self?.request?.token == request.token { self?.finish("failed") }
            }
        } catch {
            finish("failed")
        }
    }

    private func finish(_ status: String) {
        guard let pending = request else { return }
        request = nil
        Self.recordingOwner = nil
        recorder?.delegate = nil
        recorder?.stop()
        recorder = nil
        if permitted {
            permitted = false
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            try? session.setCategory(.playback)
        }
        var result = ["status": status]
        if let url = recordingURL {
            recordingURL = nil
            defer { try? FileManager.default.removeItem(at: url) }
            if status != "cancelled", status != "failed", let data = try? Data(contentsOf: url) {
                result["wav"] = data.base64EncodedString()
            }
        }
        pending.reply(result, nil)
    }

    @objc private func interruption(_ note: Notification) {
        if let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
           type == AVAudioSession.InterruptionType.began.rawValue {
            finish(recorder == nil ? "cancelled" : "interrupted")
        }
    }

    func audioRecorderDidFinishRecording(_ input: AVAudioRecorder, successfully flag: Bool) {
        if input === recorder { finish(flag ? "limit" : "interrupted") }
    }

    func audioRecorderEncodeErrorDidOccur(_ input: AVAudioRecorder, error: Error?) {
        if input === recorder { finish("failed") }
    }

    private func export(_ body: [String: Any], share: Bool, reply: @escaping Reply) {
        guard transfer == nil, request == nil, presentedViewController == nil,
              view.window?.windowScene?.activationState == .foregroundActive,
              let name = body["name"] as? String,
              name.wholeMatch(of: #/Bunla-Sketch-T[1-9][0-9]?-B[1-9][0-9]{0,2}\.wav/#) != nil,
              let base64 = body["wav"] as? String, base64.utf8.count <= 24_000_000,
              let data = Data(base64Encoded: base64), data.count > 44,
              data.starts(with: "RIFF".utf8), data[8..<16].elementsEqual("WAVEfmt ".utf8)
        else { return reply(nil, "Invalid export") }

        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let file = directory.appendingPathComponent(name)
        transfer = (directory, reply)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
            try data.write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            return finishTransfer("failed")
        }

        if share {
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY,
                                                                     width: 1, height: 1)
            sheet.completionWithItemsHandler = { [weak self] _, completed, _, error in
                self?.finishTransfer(error != nil ? "failed" : completed ? "completed" : "cancelled")
            }
            present(sheet, animated: true)
        } else {
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            picker.delegate = self
            present(picker, animated: true)
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finishTransfer("cancelled")
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finishTransfer(urls.isEmpty ? "cancelled" : "completed")
    }

    private func finishTransfer(_ outcome: String) {
        guard let pending = transfer else { return }
        transfer = nil
        try? FileManager.default.removeItem(at: pending.directory)
        pending.reply(outcome, nil)
    }
}
