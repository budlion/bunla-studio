#if os(macOS)
  import AppKit
  import CoreMedia
  import ScreenCaptureKit

  /// A new output object identifies each take, including starts waiting for permission.
  /// Lifecycle changes run on the main actor. Audio arrives on a private serial queue.
  @MainActor
  final class AppAudioCapture3: @unchecked Sendable {
    typealias Receive = @Sendable (UInt64, [Float], [Float]) -> Void
    private var output: Output?
    private var stream: SCStream?
    private var observation: NSObjectProtocol?

    nonisolated init() {}

    // Only the explicit app picker calls this. No screen access or window titles.
    static func apps() -> [(id: String, name: String)] {
      var names = [String: String]()
      for app in NSWorkspace.shared.runningApplications {
        guard app.activationPolicy == .regular, !app.isTerminated,
          let id = app.bundleIdentifier, eligible(id, app.processIdentifier)
        else { continue }
        names[id] = app.localizedName ?? id
      }
      return names.map { (id: $0.key, name: $0.value) }.sorted {
        let order = $0.name.localizedStandardCompare($1.name)
        return order == .orderedSame ? $0.id < $1.id : order == .orderedAscending
      }
    }

    nonisolated static func eligible(_ id: String, _ pid: pid_t) -> Bool {
      !id.isEmpty && id != Bundle.main.bundleIdentifier && pid > 0 && pid != getpid()
    }

    nonisolated static func discoveryFailure(_ error: Error, app: Bool) -> String {
      let detail = error as NSError
      let code = " (\(detail.code))"
      if detail.domain == SCStreamErrorDomain, detail.code == SCStreamError.Code.userDeclined.rawValue {
        return tr("macOS 拒绝了屏幕采集请求。请核对当前应用的屏幕与系统录音授权。",
          "macOS declined screen capture. Check Screen & System Audio Recording for this app.") + code
      }
      return (app
        ? tr("无法获取应用列表。请让所选应用播放声音后重试。",
          "Could not list apps. Start playback in the selected app and retry.")
        : tr("无法获取系统音频源。请刷新后重试。",
          "Could not find system audio sources. Refresh and try again.")) + code
    }

    func start(
      bundleID: String?, receive: @escaping Receive,
      failed: @escaping @Sendable (String) -> Void
    ) async throws {
      try Task.checkCancellation()
      guard output == nil else {
        throw OpusError(tr("此音频源已在录制", "This audio source is already recording."))
      }
      let unavailable = OpusError(
        tr("所选应用不可用，请打开后重新选择", "Open the selected app and select it again."))
      if let bundleID, bundleID.isEmpty || bundleID == Bundle.main.bundleIdentifier {
        throw unavailable
      }
      let sink = Output(self, receive, failed)
      output = sink
      do {
        // This is the first operation that can present a macOS permission prompt.
        let content: SCShareableContent
        do {
          content = try await SCShareableContent.excludingDesktopWindows(
            true, onScreenWindowsOnly: false)
        } catch {
          throw OpusError(Self.discoveryFailure(error, app: bundleID != nil))
        }
        try Task.checkCancellation()
        guard output === sink else { throw CancellationError() }
        guard let display = content.displays.first else {
          throw OpusError(tr("未找到可用显示器", "No display is available for audio capture."))
        }
        let filter: SCContentFilter
        if let bundleID {
          let apps = content.applications.filter {
            $0.bundleIdentifier == bundleID && Self.eligible(bundleID, $0.processID)
          }
          guard !apps.isEmpty else { throw unavailable }
          let pids = Set(apps.map(\.processID))
          observation = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didTerminateApplicationNotification, object: nil, queue: .main
          ) { [weak sink] note in
            guard let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
              pids.contains(app.processIdentifier)
            else { return }
            sink?.interrupt()
          }
          // Cover a quit during enumeration, before the observer was attached.
          guard pids.allSatisfy({ pid in
            guard let app = NSRunningApplication(processIdentifier: pid) else { return false }
            return !app.isTerminated && app.bundleIdentifier == bundleID
          }) else { throw unavailable }
          filter = SCContentFilter(display: display, including: apps, exceptingWindows: [])
        } else {
          let own = content.applications.filter {
            $0.processID == getpid() || $0.bundleIdentifier == Bundle.main.bundleIdentifier
          }
          filter = SCContentFilter(display: display, excludingApplications: own, exceptingWindows: [])
        }
        let config = SCStreamConfiguration()
        config.capturesAudio = true
        config.excludesCurrentProcessAudio = true
        config.sampleRate = 48_000
        config.channelCount = 2
        // ScreenCaptureKit still requires display geometry. Only subscribe to audio.
        config.width = 2
        config.height = 2
        config.minimumFrameInterval = CMTime(value: 1, timescale: 1)
        let capture = SCStream(filter: filter, configuration: config, delegate: sink)
        try capture.addStreamOutput(sink, type: .audio, sampleHandlerQueue: sink.queue)
        stream = capture
        try await capture.startCapture()
        guard output === sink else {
          // A concurrent stop can race a pending startCapture().
          try? await capture.stopCapture()
          throw CancellationError()
        }
        try Task.checkCancellation()
      } catch {
        guard output === sink else { throw CancellationError() }
        await stop()
        throw error
      }
    }

    func stop() async {
      guard let sink = output else { return }
      sink.close()
      output = nil
      if let observation { NSWorkspace.shared.notificationCenter.removeObserver(observation) }
      observation = nil
      let old = stream
      stream = nil
      if let old {
        try? old.removeStreamOutput(sink, type: .audio)
        try? await old.stopCapture()
      }
      // A callback already copying its buffer must finish before the writer closes.
      await withCheckedContinuation { done in sink.queue.async { done.resume() } }
    }

    deinit {
      output?.close()
      if let observation { NSWorkspace.shared.notificationCenter.removeObserver(observation) }
      stream?.stopCapture(completionHandler: nil)
    }

    private final class Output: NSObject, SCStreamDelegate, SCStreamOutput, @unchecked Sendable {
      let queue = DispatchQueue(label: "studio.bandroom.app-audio", qos: .userInitiated)
      private weak var owner: AppAudioCapture3?
      private let lock = NSLock()
      private var receive: Receive?
      private let failed: @Sendable (String) -> Void

      init(_ owner: AppAudioCapture3, _ receive: @escaping Receive,
        _ failed: @escaping @Sendable (String) -> Void
      ) {
        self.owner = owner
        self.receive = receive
        self.failed = failed
      }

      func close() { lock.withLock { receive = nil } }

      func interrupt() {
        let first = lock.withLock {
          guard receive != nil else { return false }
          receive = nil
          return true
        }
        guard first else { return }
        Task { @MainActor [weak self] in
          guard let self, let owner, owner.output === self else { return }
          failed(tr("音频采集中断，请检查音源和录音权限",
            "Audio capture stopped. Check the source and recording permission."))
          await owner.stop()
        }
      }

      func stream(_ stream: SCStream, didStopWithError error: Error) { interrupt() }

      func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer,
        of type: SCStreamOutputType
      ) {
        guard type == .audio, sample.numSamples > 0 else { return }
        guard let (stamp, left, right) = AppAudioCapture3.decode(sample) else {
          interrupt()
          return
        }
        let handler = lock.withLock { receive }
        handler?(stamp, left, right)
      }
    }

    /// Presentation time is the start of the packet on the host clock. Delivery
    /// time includes scheduler latency and cannot be used to align input devices.
    nonisolated static func decode(_ sample: CMSampleBuffer) -> (UInt64, [Float], [Float])? {
      let pts = sample.presentationTimeStamp
      let count = sample.numSamples
      guard sample.isValid, sample.dataReadiness == .ready, pts.isNumeric, pts >= .zero,
        (1...48_000).contains(count), let f = sample.formatDescription?.audioStreamBasicDescription,
        f.mFormatID == kAudioFormatLinearPCM, f.mSampleRate == 48_000, f.mChannelsPerFrame == 2,
        f.mBitsPerChannel == 32, f.mFormatFlags & kAudioFormatFlagIsFloat != 0,
        f.mFormatFlags & kAudioFormatFlagIsBigEndian == 0
      else { return nil }
      let planar = f.mFormatFlags & kAudioFormatFlagIsNonInterleaved != 0
      let stride = planar ? 1 : 2
      guard f.mBytesPerFrame == stride * MemoryLayout<Float>.size else { return nil }
      return try? sample.withAudioBufferList { buffers, _ in
        guard buffers.count == (planar ? 2 : 1),
          buffers.allSatisfy({
            $0.mNumberChannels == stride && $0.mData != nil
              && Int($0.mDataByteSize) >= count * Int(f.mBytesPerFrame)
          }),
          let a = buffers[0].mData?.assumingMemoryBound(to: Float.self),
          let b = buffers[planar ? 1 : 0].mData?.assumingMemoryBound(to: Float.self)
        else { return nil }
        var left = [Float](repeating: 0, count: count)
        var right = left
        for i in 0..<count {
          let l = a[i * stride], r = b[i * stride + stride - 1]
          left[i] = l.isFinite ? l : 0
          right[i] = r.isFinite ? r : 0
        }
        return (CMClock.convertHostTimeToSystemUnits(pts), left, right)
      }
    }
  }
#endif
