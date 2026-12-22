#if os(macOS)
import AppKit
import CoreAudio

/// One explicit route. The owning session serializes start and stop on its routing queue.
/// The factory runs once there, before the first I/O callback. Only Process runs on HAL.
final class AppPlayback3: @unchecked Sendable {
  typealias Process = @Sendable (
    UnsafeMutableBufferPointer<Float>, UnsafeMutableBufferPointer<Float>, Double
  ) -> Void
  typealias Failure = @Sendable (String) -> Void
  private var active: AppPlaybackDriver3?
  static let prefix = "app.bunla-studio.playback."

  static var supported: Bool {
    if #available(macOS 14.2, *) { return true }
    return false
  }

  static func allowsOutput(_ uid: String) -> Bool {
    !uid.isEmpty && !uid.hasPrefix(prefix) && uid != "app.bunla-studio.virtualbus.v1"
  }

  static func eligibleApp(_ id: String) -> Bool {
    PlaybackProfile3.validID(id) && id != Bundle.main.bundleIdentifier &&
      id != "studio.rebuilt.bandroom3" && id != "studio.rebuilt.bandroom3.audio"
  }

  static func eligible(_ id: String, pid: pid_t) -> Bool {
    pid > 1 && pid != getpid() && eligibleApp(id)
  }

  @available(macOS 14.2, *)
  static func tapDescription(_ processIDs: [AudioObjectID]) throws -> CATapDescription {
    guard !processIDs.isEmpty, !processIDs.contains(kAudioObjectUnknown) else {
      throw PlaybackError3.source
    }
    let description = CATapDescription(stereoMixdownOfProcesses: processIDs)
    description.name = "Bunla Audio"
    description.isPrivate = true
    description.muteBehavior = .mutedWhenTapped
    #if compiler(>=6.2)
      if #available(macOS 26, *) { description.isProcessRestoreEnabled = false }
    #endif
    return description
  }

  /// Enumerate playing apps only. No permission or tap is requested here.
  static func apps() -> [(id: String, name: String)] {
    guard #available(macOS 14.2, *) else { return [] }
    return PlaybackHAL3.playingApps()
  }

  func start(bundleID: String, outputUID: String, makeProcess: (Double) -> Process,
             failed: @escaping Failure) throws {
    guard #available(macOS 14.2, *) else { throw PlaybackError3.unsupported }
    try connect(PlaybackHAL3(), bundleID: bundleID, outputUID: outputUID,
                makeProcess: makeProcess, failed: failed)
  }

  func connect(_ driver: AppPlaybackDriver3, bundleID: String, outputUID: String,
               makeProcess: (Double) -> Process, failed: @escaping Failure) throws {
    guard active == nil else { throw PlaybackError3.busy }
    guard Self.allowsOutput(outputUID) else { throw PlaybackError3.output }
    active = driver
    do {
      try driver.createTap(bundleID)
      try driver.createAggregate(outputUID)
      try driver.install(makeProcess, failed)
      try driver.begin()
    } catch {
      stop()
      throw error
    }
  }

  func stop() {
    guard let driver = active else { return }
    active = nil
    // Always unwind partial starts, including a permission denial during AudioDeviceStart.
    driver.end()
    driver.removeIO()
    driver.destroyAggregate()
    driver.destroyTap()
  }

  deinit { stop() }
}

protocol AppPlaybackDriver3: AnyObject {
  func createTap(_ bundleID: String) throws
  func createAggregate(_ outputUID: String) throws
  func install(_ makeProcess: (Double) -> AppPlayback3.Process, _ failed: @escaping AppPlayback3.Failure) throws
  func begin() throws
  func end()
  func removeIO()
  func destroyAggregate()
  func destroyTap()
}

private enum PlaybackError3: LocalizedError {
  case unsupported, busy, source, output, sync, permission, interrupted
  var errorDescription: String? {
    switch self {
    case .unsupported: return tr("应用混音器需要 macOS 14.2 或更高版本。", "App mixer requires macOS 14.2 or later.")
    case .busy: return tr("请先停止当前路由。", "Stop the current playback route first.")
    case .source: return tr("请让所选应用播放声音，然后刷新。", "Start audio in the selected app, then refresh.")
    case .output: return tr("请选择可用的立体声设备，输出使用声道 1–2。",
      "Select an available stereo device. Playback uses outputs 1–2.")
    case .sync: return tr("应用音频未能与输出设备同步。请刷新后重试。",
      "App audio could not sync with this output. Refresh and try again.")
    case .permission: return tr("无法启动应用音频。请检查隐私与安全性中的系统录音权限，然后重试。",
      "Could not start app audio. Check System Audio Recording in Privacy & Security, then retry.")
    case .interrupted: return tr("音频路由已中断。原应用可能恢复外放，请检查耳机并重新连接。",
      "Routing stopped. The app may resume on speakers. Check headphones before reconnecting.")
    }
  }
}

/// One stereo tap and one output pair. Other inputs must be disabled on this IOProc.
/// The HAL supplies zeroed output buffers. Only the requested pair is written.
final class PlaybackRender3: @unchecked Sendable {
  private static let capacity = 8192
  private let samples: UnsafeMutablePointer<Float>
  private let process: AppPlayback3.Process
  private let rate: Double
  private let tap: Int
  private let second: Int
  private let inputCount: Int
  private let widths: [Int]
  private let outputWidth: Int

  /// Only streams added by attaching the tap may enter the processor. If HAL rebuilt
  /// unrelated stream IDs, fail closed rather than guessing the microphone's position.
  static func tapIndices(before: [UInt32], after: [UInt32]) -> [Int]? {
    let original = Set(before), current = Set(after)
    guard original.count == before.count, current.count == after.count,
      original.isSubset(of: current), !current.contains(kAudioObjectUnknown) else { return nil }
    let indices = after.indices.filter { !original.contains(after[$0]) }
    return (1...2).contains(indices.count) ? indices : nil
  }

  init(taps: [Int], inputCount: Int, widths: [Int] = [], outputWidth: Int, rate: Double,
       process: @escaping AppPlayback3.Process) throws {
    guard (1...2).contains(taps.count), let first = taps.first, let last = taps.last,
      widths.isEmpty || widths.count == inputCount,
      first >= 0, last < inputCount, taps.count == 1 || first < last, (1...128).contains(outputWidth),
      (32_000...192_000).contains(rate) else { throw PlaybackError3.output }
    samples = .allocate(capacity: Self.capacity * 2)
    self.tap = first
    self.second = last
    self.inputCount = inputCount
    self.widths = widths
    self.outputWidth = outputWidth
    self.rate = rate
    self.process = process
  }

  deinit { samples.deallocate() }

  func render(_ input: UnsafePointer<AudioBufferList>, _ output: UnsafeMutablePointer<AudioBufferList>) -> Bool {
    let source = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
    let dest = UnsafeMutableAudioBufferListPointer(output)
    guard source.count == inputCount, dest.count >= (outputWidth == 1 ? 2 : 1) else { return false }
    let stride = tap == second ? 2 : 1
    // A duplex HAL may supply a buffer for a disabled stream. Only tolerate
    // the exact, independently identifiable hardware layout. Never read it.
    for i in 0..<inputCount where i != tap && i != second && source[i].mData != nil {
      guard !widths.isEmpty, widths[i] > 2, source[i].mNumberChannels == widths[i]
      else { return false }
    }
    let frames = Int(source[tap].mDataByteSize) / (stride * 4)
    guard frames > 0, frames <= Self.capacity else { return false }
    func plane(_ buffer: AudioBuffer, _ width: Int) -> UnsafeMutablePointer<Float>? {
      guard buffer.mNumberChannels == width, buffer.mDataByteSize == frames * width * 4
      else { return nil }
      return buffer.mData?.assumingMemoryBound(to: Float.self)
    }
    guard let a = plane(source[tap], stride), let b = plane(source[second], stride),
      let x = plane(dest[0], outputWidth),
      let y = plane(dest[outputWidth == 1 ? 1 : 0], outputWidth)
    else { return false }
    let l = UnsafeMutableBufferPointer(start: samples, count: frames)
    let r = UnsafeMutableBufferPointer(start: samples + Self.capacity, count: frames)
    for i in 0..<frames {
      let left = a[i * stride], right = b[i * stride + stride - 1]
      l[i] = left.isFinite ? left : 0
      r[i] = right.isFinite ? right : 0
    }
    process(l, r, rate)
    let offset = outputWidth == 1 ? 0 : 1
    for i in 0..<frames {
      x[i * outputWidth] = l[i].isFinite ? min(1, max(-1, l[i])) : 0
      y[i * outputWidth + offset] = r[i].isFinite ? min(1, max(-1, r[i])) : 0
    }
    return true
  }
}

/// Set drift correction on the private aggregate itself. Some HALs publish a
/// sub-tap ID that cannot be used for individual property reads or writes.
@available(macOS 14.2, *)
enum PlaybackComposition3 {
  static func attaching(_ tap: String, to device: [String: Any]) -> [String: Any] {
    var config = device
    config[kAudioAggregateDeviceTapListKey] = [
      [kAudioSubTapUIDKey: tap, kAudioSubTapDriftCompensationKey: true] as [String: Any]
    ]
    return config
  }

  static func confirms(_ tap: String, in config: [String: Any]) -> Bool {
    guard !tap.isEmpty, let entries = config[kAudioAggregateDeviceTapListKey] as? [[String: Any]],
      entries.count == 1, let entry = entries.first,
      entry[kAudioSubTapUIDKey] as? String == tap,
      let enabled = entry[kAudioSubTapDriftCompensationKey] as? NSNumber
    else { return false }
    return enabled == 1
  }
}

@available(macOS 14.2, *)
private final class PlaybackHAL3: AppPlaybackDriver3 {
  private static let system = AudioObjectID(kAudioObjectSystemObject)
  private static let input = kAudioDevicePropertyScopeInput
  private static let output = kAudioDevicePropertyScopeOutput
  private var clients = [AudioObjectID: pid_t]()
  private var app = ""
  private var tap = AudioObjectID(kAudioObjectUnknown)
  private var device = AudioDeviceID(kAudioObjectUnknown)
  private var uid = ""
  private var rate: Double = 0
  private var aggregate = AudioDeviceID(kAudioObjectUnknown)
  private var originalInputs = [AudioObjectID]()
  private var routedInputs = [AudioObjectID]()
  private var routedOutputs = [AudioObjectID]()
  private var inputUsage = [Bool]()
  private var callback: AudioDeviceIOProcID?
  private var signal: DispatchSourceUserDataAdd?
  private var watchdog: DispatchSourceTimer?
  private var observers = [NSObjectProtocol]()

  private static func address(_ selector: AudioObjectPropertySelector,
    _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
  ) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
  }

  private static func read<T>(_ id: AudioObjectID, _ key: AudioObjectPropertySelector, _ initial: T) -> T? {
    var a = address(key)
    var value = initial
    var size = UInt32(MemoryLayout<T>.size)
    let status = withUnsafeMutableBytes(of: &value) {
      AudioObjectGetPropertyData(id, &a, 0, nil, &size, $0.baseAddress!)
    }
    return status == noErr && size == MemoryLayout<T>.size ? value : nil
  }

  private static func text(_ id: AudioObjectID, _ key: AudioObjectPropertySelector) -> String? {
    let empty: Unmanaged<CFString>? = nil
    return (read(id, key, empty) ?? nil)?.takeRetainedValue() as String?
  }

  private static func ids(_ id: AudioObjectID, _ key: AudioObjectPropertySelector,
    _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
  ) -> [AudioObjectID]? {
    var a = address(key, scope)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(id, &a, 0, nil, &size) == noErr,
      size % 4 == 0, size <= 65536 else { return nil }
    if size == 0 { return [] }
    var result = [AudioObjectID](repeating: 0, count: Int(size / 4))
    guard AudioObjectGetPropertyData(id, &a, 0, nil, &size, &result) == noErr,
      size == result.count * 4 else { return nil }
    return result
  }

  // Require exact bundle identity. Shared helpers with no corresponding normal app
  // must never be guessed from a prefix or replaced by a system-wide tap.
  private static func clients(_ bundle: String? = nil) -> [String: [AudioObjectID: pid_t]] {
    var list = [String: [AudioObjectID: pid_t]]()
    for id in ids(system, kAudioHardwarePropertyProcessObjectList) ?? [] {
      guard let name = text(id, kAudioProcessPropertyBundleID), bundle == nil || bundle == name,
        let pid = read(id, kAudioProcessPropertyPID, pid_t(0)), AppPlayback3.eligible(name, pid: pid),
        read(id, kAudioProcessPropertyIsRunningOutput, UInt32(0)) == 1
      else { continue }
      list[name, default: [:]][id] = pid
    }
    return list
  }

  private static func application(_ bundle: String) -> NSRunningApplication? {
    NSRunningApplication.runningApplications(withBundleIdentifier: bundle)
      .first { !$0.isTerminated && $0.activationPolicy == .regular }
  }

  static func playingApps() -> [(id: String, name: String)] {
    clients().keys.compactMap { id -> (id: String, name: String)? in
      guard let app = application(id) else { return nil }
      return (id, app.localizedName ?? id)
    }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
  }

  func createTap(_ bundleID: String) throws {
    guard let selected = Self.clients(bundleID)[bundleID], !selected.isEmpty,
      Self.application(bundleID) != nil else { throw PlaybackError3.source }
    clients = selected
    app = bundleID
    let description = try AppPlayback3.tapDescription(selected.keys.sorted())
    guard AudioHardwareCreateProcessTap(description, &tap) == noErr, tap != kAudioObjectUnknown
    else { throw PlaybackError3.permission }
  }

  // The aggregate publishes its streams asynchronously on some interfaces. Only wait on
  // the control queue. An unstable layout is refused before reading a single audio frame.
  private func resolve<T>(_ failure: PlaybackError3 = .output, _ query: () -> T?) throws -> T {
    for _ in 0..<20 {
      if let result = query() { return result }
      Thread.sleep(forTimeInterval: 0.01)
    }
    throw failure
  }

  func createAggregate(_ outputUID: String) throws {
    guard let target = Self.ids(Self.system, kAudioHardwarePropertyDevices)?.first(where: {
      Self.text($0, kAudioDevicePropertyDeviceUID) == outputUID
    }), Self.read(target, kAudioDevicePropertyDeviceIsAlive, UInt32(0)) == 1,
      let nativeRate = Self.read(target, kAudioDevicePropertyNominalSampleRate, Double(0)),
      (32000...192000).contains(nativeRate),
      let physical = Self.ids(target, kAudioDevicePropertyStreams, Self.input),
      let tapUID = Self.text(tap, kAudioTapPropertyUID)
    else { throw PlaybackError3.output }
    device = target
    uid = outputUID
    rate = nativeRate
    let properties: [String: Any] = [
      kAudioAggregateDeviceUIDKey: AppPlayback3.prefix + UUID().uuidString,
      kAudioAggregateDeviceNameKey: "Bunla Audio",
      kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceMainSubDeviceKey: uid,
      kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: uid]],
    ]
    guard AudioHardwareCreateAggregateDevice(properties as CFDictionary, &aggregate) == noErr,
      aggregate != kAudioObjectUnknown else { throw PlaybackError3.output }

    // Resolve the existing interface streams before adding the tap. An interface can
    // own a stereo microphone that happens to have the same format as the app.
    originalInputs = try resolve {
      guard let before = Self.ids(aggregate, kAudioDevicePropertyStreams, Self.input),
        before.count == physical.count,
        Self.text(aggregate, kAudioAggregateDevicePropertyMainSubDevice) == uid,
        Self.read(aggregate, kAudioDevicePropertyNominalSampleRate, Double(0)) == rate,
        Self.ids(aggregate, kAudioDevicePropertyStreams, Self.output)?.isEmpty == false
      else { return nil }
      return before
    }
    // Attach only after snapshotting the physical inputs. Reuse the same private
    // aggregate and main clock, then verify the exact tap and its clock policy.
    var key = Self.address(kAudioAggregateDevicePropertyComposition)
    var config = PlaybackComposition3.attaching(tapUID, to: properties) as CFDictionary
    let status = withUnsafePointer(to: &config) {
      AudioObjectSetPropertyData(aggregate, &key, 0, nil, UInt32(MemoryLayout<CFDictionary>.size), $0)
    }
    guard status == noErr else { throw PlaybackError3.sync }
    try resolve(.sync) { () -> Void? in
      let empty: Unmanaged<CFDictionary>? = nil
      guard let reported = (Self.read(aggregate, key.mSelector, empty) ?? nil)?.takeRetainedValue()
        as? [String: Any], PlaybackComposition3.confirms(tapUID, in: reported)
      else { return nil }
      return ()
    }
  }

  private static func floatWidth(_ stream: AudioObjectID, rate: Double) -> Int? {
    guard let format = read(stream, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription()),
      format.mSampleRate == rate, format.mFormatID == kAudioFormatLinearPCM,
      format.mFormatFlags & kAudioFormatFlagIsFloat != 0,
      format.mFormatFlags & kAudioFormatFlagIsBigEndian == 0,
      (1...128).contains(format.mChannelsPerFrame), format.mBitsPerChannel == 32,
      format.mBytesPerFrame == format.mChannelsPerFrame * 4 else { return nil }
    return Int(format.mChannelsPerFrame)
  }

  private func layout(_ makeProcess: (Double) -> AppPlayback3.Process)
    throws -> (render: PlaybackRender3, used: [Bool]) {
    let (inputs, taps) = try resolve { () -> ([AudioObjectID], [Int])? in
      guard let subtaps = Self.ids(aggregate, kAudioAggregateDevicePropertySubTapList), subtaps.count == 1,
        let inputs = Self.ids(aggregate, kAudioDevicePropertyStreams, Self.input),
        let taps = PlaybackRender3.tapIndices(before: originalInputs, after: inputs),
        taps.allSatisfy({ Self.floatWidth(inputs[$0], rate: rate) == 2 / taps.count })
      else { return nil }
      return (inputs, taps)
    }
    guard let outputs = Self.ids(aggregate, kAudioDevicePropertyStreams, Self.output),
      let first = outputs.first, let width = Self.floatWidth(first, rate: rate),
      width >= 2 || (outputs.count > 1 && Self.floatWidth(outputs[1], rate: rate) == 1)
    else { throw PlaybackError3.output }
    let widths = inputs.map { Self.floatWidth($0, rate: rate) ?? 0 }
    let render = try PlaybackRender3(taps: taps, inputCount: inputs.count, widths: widths,
      outputWidth: width, rate: rate, process: makeProcess(rate))
    routedInputs = inputs
    routedOutputs = outputs
    return (render, inputs.indices.map(taps.contains))
  }

  /// Verify the per-callback stream mask on the control queue, including after start.
  private static func isolate(_ aggregate: AudioDeviceID, _ used: [Bool], _ proc: AudioDeviceIOProcID,
                              configure: Bool) throws {
    guard used.contains(false) else { return }
    typealias Usage = AudioHardwareIOProcStreamUsage
    guard let offset = MemoryLayout<Usage>.offset(of: \.mStreamIsOn) else { throw PlaybackError3.output }
    let bytes = offset + used.count * MemoryLayout<UInt32>.stride
    let raw = UnsafeMutableRawPointer.allocate(byteCount: bytes, alignment: MemoryLayout<Usage>.alignment)
    defer { raw.deallocate() }
    raw.storeBytes(of: Usage(mIOProc: unsafeBitCast(proc, to: UnsafeMutableRawPointer.self),
      mNumberStreams: UInt32(used.count), mStreamIsOn: 0), as: Usage.self)
    for i in used.indices {
      raw.storeBytes(of: used[i] ? 1 : 0, toByteOffset: offset + i * 4, as: UInt32.self)
    }
    var key = Self.address(kAudioDevicePropertyIOProcStreamUsage, Self.input)
    var size = UInt32(bytes)
    if configure && AudioObjectSetPropertyData(aggregate, &key, 0, nil, size, raw) != noErr {
      throw PlaybackError3.output
    }
    // Require a fresh read, never the mask just sent to HAL.
    for i in used.indices {
      raw.storeBytes(of: UInt32.max, toByteOffset: offset + i * 4, as: UInt32.self)
    }
    guard AudioObjectGetPropertyData(aggregate, &key, 0, nil, &size, raw) == noErr,
      size == bytes, raw.load(as: Usage.self).mNumberStreams == used.count,
      used.indices.allSatisfy({ raw.load(fromByteOffset: offset + $0 * 4, as: UInt32.self) == (used[$0] ? 1 : 0) })
    else { throw PlaybackError3.output }
  }

  func install(_ makeProcess: (Double) -> AppPlayback3.Process,
               _ failed: @escaping AppPlayback3.Failure) throws {
    let (render, used) = try layout(makeProcess)
    let fault = DispatchSource.makeUserDataAddSource(queue: .global(qos: .userInitiated))
    let message = PlaybackError3.interrupted.localizedDescription
    fault.setEventHandler {
      guard !fault.isCancelled else { return }
      fault.cancel()
      failed(message)
    }
    fault.activate()
    signal = fault
    guard AudioDeviceCreateIOProcIDWithBlock(&callback, aggregate, nil, { _, input, _, output, _ in
      if !fault.isCancelled, !render.render(input, output) { fault.add(data: 1) }
    }) == noErr, let callback else { throw PlaybackError3.output }
    try Self.isolate(aggregate, used, callback, configure: true)
    inputUsage = used
  }

  func begin() throws {
    guard let callback, let signal else { throw PlaybackError3.output }
    let check = { [clients, app, device, uid, aggregate, rate, routedInputs, routedOutputs] in
      guard Self.read(device, kAudioDevicePropertyDeviceIsAlive, UInt32(0)) == 1,
        Self.text(device, kAudioDevicePropertyDeviceUID) == uid,
        Self.text(aggregate, kAudioAggregateDevicePropertyMainSubDevice) == uid,
        Self.ids(aggregate, kAudioDevicePropertyStreams, Self.input) == routedInputs,
        Self.ids(aggregate, kAudioDevicePropertyStreams, Self.output) == routedOutputs,
        Self.read(device, kAudioDevicePropertyNominalSampleRate, Double(0)) == rate,
        Self.read(aggregate, kAudioDevicePropertyNominalSampleRate, Double(0)) == rate
      else { return false }
      for (id, pid) in clients {
        if Self.read(id, kAudioProcessPropertyPID, pid_t(0)) != pid ||
          Self.text(id, kAudioProcessPropertyBundleID) != app { return false }
      }
      return true
    }
    let center = NSWorkspace.shared.notificationCenter
    observers.append(center.addObserver(
      forName: NSWorkspace.willSleepNotification, object: nil, queue: nil
    ) { _ in signal.add(data: 1) })
    observers.append(center.addObserver(
      forName: NSWorkspace.didTerminateApplicationNotification, object: nil, queue: nil
    ) { [app] event in
      guard let source = event.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
        source.bundleIdentifier == app else { return }
      signal.add(data: 1)
    })
    guard check(), !signal.isCancelled else { throw PlaybackError3.interrupted }
    guard AudioDeviceStart(aggregate, callback) == noErr else { throw PlaybackError3.permission }
    guard check(), !signal.isCancelled else { throw PlaybackError3.interrupted }
    try Self.isolate(aggregate, inputUsage, callback, configure: false)
    // No I/O callback can be assumed after unplug or source exit. Poll only while active.
    let timer = DispatchSource.makeTimerSource(queue: .global(qos: .utility))
    timer.setEventHandler { [aggregate] in
      if !check() || Self.read(aggregate, kAudioDevicePropertyDeviceIsRunning, UInt32(0)) != 1 {
        signal.add(data: 1)
      }
    }
    timer.schedule(deadline: .now() + .milliseconds(500), repeating: .milliseconds(500))
    timer.activate()
    watchdog = timer
  }

  func end() {
    watchdog?.cancel()
    signal?.cancel()
    for observer in observers { NSWorkspace.shared.notificationCenter.removeObserver(observer) }
    observers.removeAll()
    if let callback { AudioDeviceStop(aggregate, callback) }
  }

  func removeIO() {
    if let callback { AudioDeviceDestroyIOProcID(aggregate, callback) }
  }

  func destroyAggregate() {
    if aggregate != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(aggregate) }
  }

  func destroyTap() {
    if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
  }
}
#endif
