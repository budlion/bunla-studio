#if os(macOS)
import Foundation
import Security
import WebKit

// Fresh per-request scratch space. Neither input paths nor command-line options
// come from the page. The original File remains available for comparison.
enum ScoreRecognitionFiles3 {
  enum Failure: String, Error { case failed, multiple, timeout, cancelled, unavailable }
  private static let pdfLimit = 32 * 1024 * 1024
  private static let resultLimit = 8 * 1024 * 1024

  static func pdf(_ base64: String) throws -> Data {
    guard base64.utf8.count <= ((pdfLimit + 2) / 3) * 4,
      let data = Data(base64Encoded: base64), data.count <= pdfLimit,
      data.starts(with: "%PDF-".utf8) else { throw Failure.failed }
    return data
  }

  static func result(in directory: URL) throws -> [String: String] {
    let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]
    var unreadable = false
    guard let files = FileManager.default.enumerator(at: directory,
      includingPropertiesForKeys: Array(keys), errorHandler: { _, _ in unreadable = true; return false })
    else { throw Failure.failed }
    var score: URL?
    var count = 0
    for case let file as URL in files {
      try Task.checkCancellation()
      count += 1
      guard count <= 2048, files.level <= 5 else { throw Failure.failed }
      let ext = file.pathExtension.lowercased()
      guard ["mxl", "musicxml", "xml"].contains(ext) else { continue }
      let values = try file.resourceValues(forKeys: keys)
      guard values.isRegularFile == true, values.isSymbolicLink == false,
        let bytes = values.fileSize, (1...resultLimit).contains(bytes) else { throw Failure.failed }
      // A multi-movement export must never silently drop all but its first file.
      guard score == nil else { throw Failure.multiple }
      score = file
    }
    guard !unreadable, let score else { throw Failure.failed }
    let handle = try FileHandle(forReadingFrom: score)
    defer { try? handle.close() }
    guard let bytes = try handle.read(upToCount: resultLimit + 1), bytes.count <= resultLimit
    else { throw Failure.failed }
    let ext = score.pathExtension.lowercased()
    if ext == "mxl" {
      guard bytes.starts(with: [0x50, 0x4b, 3, 4]) else { throw Failure.failed }
    } else {
      guard bytes.range(of: Data("<score-partwise".utf8)) != nil
        || bytes.range(of: Data("<score-timewise".utf8)) != nil else { throw Failure.failed }
    }
    return ["name": "score." + ext, "base64": bytes.base64EncodedString()]
  }

  static func run(_ base64: String, executable: URL, process: Process) throws -> [String: String] {
    let manager = FileManager.default
    let folder = manager.temporaryDirectory.appending(path: "BunlaOMR-" + UUID().uuidString)
    try manager.createDirectory(at: folder, withIntermediateDirectories: false,
      attributes: [.posixPermissions: 0o700])
    defer { try? manager.removeItem(at: folder) }
    let source = folder.appending(path: "source.pdf")
    try Task.checkCancellation()
    try pdf(base64).write(to: source, options: .withoutOverwriting)
    process.executableURL = executable
    process.currentDirectoryURL = folder
    process.arguments = ["-batch", "-export", "-output", folder.path(percentEncoded: false), "--", source.path(percentEncoded: false)]
    process.environment = ["PATH": "/usr/bin:/bin", "HOME": NSHomeDirectory(),
      "TMPDIR": folder.path(percentEncoded: false) + "/", "LANG": "en_US.UTF-8"]
    process.standardInput = FileHandle.nullDevice
    process.standardOutput = FileHandle.nullDevice
    process.standardError = FileHandle.nullDevice
    try Task.checkCancellation()
    try process.run()
    if Task.isCancelled { stop(process) }
    process.waitUntilExit()
    try Task.checkCancellation()
    guard process.terminationReason == .exit, process.terminationStatus == 0 else { throw Failure.failed }
    return try result(in: folder)
  }

  static func stop(_ process: Process) {
    guard process.isRunning else { return }
    process.terminate()
    DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 2) {
      if process.isRunning { kill(process.processIdentifier, SIGKILL) }
    }
  }
}

/// Available only to a host's validated main frame, on explicit recognition.
/// Sandboxed builds keep the ordinary PDF and MusicXML pickers and never spawn
/// an external process. Installing Audiveris is separate from installing Bunla.
@MainActor final class ScoreRecognition3: NSObject, WKScriptMessageHandlerWithReply {
  private typealias Failure = ScoreRecognitionFiles3.Failure
  private typealias Reply = @MainActor (Any?, String?) -> Void
  private static let channel = "bunlaScoreOMR"
  private weak var view: WKWebView?
  private let trusted: (WKWebView) -> Bool
  private var worker: Task<[String: String], Error>?
  private var timer: Task<Void, Never>?
  private var process: Process?
  private var reply: Reply?

  private static func executable() -> URL? {
    guard ProcessInfo.processInfo.environment["APP_SANDBOX_CONTAINER_ID"] == nil,
      let task = SecTaskCreateFromSelf(nil) else { return nil }
    var error: Unmanaged<CFError>?
    let sandbox = SecTaskCopyValueForEntitlement(task, "com.apple.security.app-sandbox" as CFString, &error)
    if let error { error.release(); return nil }
    guard (sandbox as? Bool) != true else { return nil }

    let manager = FileManager.default
    for base in [URL(filePath: "/"), manager.homeDirectoryForCurrentUser] {
      let bundle = base.appending(path: "Applications/Audiveris.app")
      guard let app = Bundle(url: bundle), app.bundleIdentifier == "org.audiveris.app",
        let binary = app.executableURL,
        binary.lastPathComponent.lowercased() == "audiveris",
        binary.resolvingSymlinksInPath().deletingLastPathComponent().path(percentEncoded: false)
          == bundle.appending(path: "Contents/MacOS", directoryHint: .isDirectory).path(percentEncoded: false),
        manager.isExecutableFile(atPath: binary.path(percentEncoded: false)) else { continue }
      return binary
    }
    return nil
  }

  init?(_ view: WKWebView, trusted: @escaping (WKWebView) -> Bool) {
    guard Self.executable() != nil else { return nil }
    self.view = view
    self.trusted = trusted
    super.init()
    let controller = view.configuration.userContentController
    controller.addScriptMessageHandler(self, contentWorld: .page, name: Self.channel)
    controller.addUserScript(WKUserScript(source: Self.script, injectionTime: .atDocumentStart,
      forMainFrameOnly: true))
  }

  func finish() {
    cancel()
    view?.configuration.userContentController.removeScriptMessageHandler(forName: Self.channel, contentWorld: .page)
    view = nil
  }

  deinit {
    timer?.cancel()
    worker?.cancel()
    if let process { ScoreRecognitionFiles3.stop(process) }
  }

  func cancel() { abort(.cancelled) }

  private func abort(_ reason: Failure) {
    worker?.cancel()
    if let process { ScoreRecognitionFiles3.stop(process) }
    complete(["error": reason.rawValue])
  }

  private func complete(_ response: [String: String]) {
    timer?.cancel()
    timer = nil
    worker = nil
    process = nil
    let callback = reply
    reply = nil
    callback?(response, nil)
  }

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
    guard message.name == Self.channel, let view, message.webView === view,
      message.frameInfo.isMainFrame, trusted(view), let request = message.body as? [String: String]
    else { replyHandler(nil, "Unavailable"); return }
    if request["action"] == "cancel" {
      cancel()
      replyHandler(true, nil)
      return
    }
    guard request["action"] == "recognize", let data = request["base64"],
      let executable = Self.executable() else {
      replyHandler(["error": Failure.unavailable.rawValue], nil)
      return
    }
    cancel()
    let process = Process()
    self.process = process
    reply = replyHandler
    let worker = Task.detached(priority: .utility) {
      try ScoreRecognitionFiles3.run(data, executable: executable, process: process)
    }
    self.worker = worker
    timer = Task { [weak self] in
      try? await Task.sleep(for: .seconds(300))
      guard !Task.isCancelled, self?.process === process else { return }
      self?.abort(.timeout)
    }
    Task { [weak self] in
      let result = await worker.result
      guard let self, self.process === process else { return }
      guard let page = self.view, self.trusted(page) else { self.cancel(); return }
      switch result {
      case .success(let response): self.complete(response)
      case .failure(let error): self.complete(["error": ((error as? Failure) ?? .failed).rawValue])
      }
    }
  }

  private static let script = #"""
    (() => {
      const bridge = window.webkit.messageHandlers.bunlaScoreOMR;
      let current = null;
      const failure = code => {
        const descriptions = {
          multiple: ['识别出多个乐章，请在 Audiveris 中逐个导出再导入。', 'Multiple movements found. Export and import each movement separately in Audiveris.'],
          timeout: ['识别超时，请分段导入。', 'Recognition timed out. Try a shorter PDF.'],
          cancelled: ['已取消识别。', 'Recognition cancelled.'],
          unavailable: ['无法打开本机 Audiveris。', 'Audiveris is unavailable on this Mac.'],
          failed: ['识别失败，请检查原谱或导入 MusicXML。', 'Recognition failed. Check the PDF or import MusicXML.']
        };
        const zh = (document.documentElement.lang || navigator.language).startsWith('zh');
        const error = new Error((descriptions[code] || descriptions.failed)[zh ? 0 : 1]);
        error.code = code;
        if (code === 'cancelled') error.name = 'AbortError';
        return error;
      };
      const cancel = () => {
        const reader = current;
        current = null;
        if (!reader) return;
        reader.abort();
        bridge.postMessage({action:'cancel'}).catch(() => {});
      };
      const recognize = async file => {
        cancel();
        if (!(file instanceof File) || !file.size || file.size > 32 * 1024 * 1024) throw failure('failed');
        const reader = current = new FileReader();
        try {
          const base64 = await new Promise((resolve, reject) => {
            reader.onload = () => resolve(reader.result.slice(reader.result.lastIndexOf(',') + 1));
            reader.onerror = () => reject(failure('failed'));
            reader.onabort = () => reject(failure('cancelled'));
            reader.readAsDataURL(file);
          });
          if (current !== reader) throw failure('cancelled');
          const result = await bridge.postMessage({action:'recognize', base64});
          if (current !== reader) throw failure('cancelled');
          if (result.error) throw failure(result.error);
          const raw = atob(result.base64);
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          const type = result.name.endsWith('.mxl') ? 'application/vnd.recordare.musicxml' : 'application/vnd.recordare.musicxml+xml';
          return new File([bytes], result.name, {type});
        } catch (error) {
          if (current !== reader) throw failure('cancelled');
          throw error?.code ? error : failure('failed');
        } finally {
          if (current === reader) current = null;
        }
      };
      window.BunlaScoreOMR = Object.freeze({recognize, cancel});
    })();
    """#
}
#endif
