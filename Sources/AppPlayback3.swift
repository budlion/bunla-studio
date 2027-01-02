#if os(macOS)
import AppKit
import AVFAudio
import CoreAudio

/// One explicit route. The owning session serializes start and stop on its routing queue.
/// The factory runs once there, before the first I/O callback. Only Process runs on HAL.
final class AppPlayback3: @unchecked Sendable {
  typealias Process = @Sendable (
    UnsafeMutableBufferPointer<Float>, UnsafeMutableBufferPointer<Float>, Double, AudioTimeStamp
  ) -> Void
  typealias Failure = @Sendable (String) -> Void
  private var active: AppPlaybackDriver3?
  #if BANDROOM_TESTING
    var fixtureDriver: AppPlaybackDriver3?
  #endif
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
  static func tapDescription(_ processIDs: [AudioObjectID], recording: Bool = false,
                             nativeUID: String? = nil) throws -> CATapDescription {
    guard !processIDs.isEmpty, !processIDs.contains(kAudioObjectUnknown) else {
      throw PlaybackError3.source
    }
    let description: CATapDescription
    if let nativeUID, !recording {
      description = CATapDescription(processes: processIDs, deviceUID: nativeUID, stream: 0)
    } else {
      description = CATapDescription(stereoMixdownOfProcesses: processIDs)
    }
    description.name = "Bunla Audio"
    description.isPrivate = true
    description.muteBehavior = recording ? .unmuted : .mutedWhenTapped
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

  /// Read on the playback control queue. Never infer ownership from a bundle name.
  var activeClients: [UInt32: pid_t]? {
    guard #available(macOS 14.2, *) else { return nil }
    return (active as? PlaybackHAL3)?.clients
  }

  struct OutputInfo: Sendable {
    let device: UInt32
    let sampleRate: Double
    let sameClock: Bool
    // Negotiated tap format, not the original media file's sample rate.
    var tapRate: Double? = nil
  }

  var outputInfo: OutputInfo? {
    guard #available(macOS 14.2, *) else { return nil }
    return (active as? PlaybackHAL3)?.outputInfo
  }

  func start(bundleID: String, outputUID: String, pair: Int = 0,
             expectedClients: [UInt32: pid_t]? = nil, bus: PlaybackBusRoute3? = nil,
             makeProcess: (Double) -> Process,
             failed: @escaping Failure) throws {
    guard #available(macOS 14.2, *) else { throw PlaybackError3.unsupported }
    guard (0..<48).contains(pair) else { throw PlaybackError3.streams }
    #if BANDROOM_TESTING
      if let fixtureDriver {
        return try connect(fixtureDriver, bundleID: bundleID, outputUID: outputUID,
          makeProcess: makeProcess, failed: failed)
      }
    #endif
    let driver = PlaybackHAL3()
    driver.pair = pair
    driver.bus = bus
    driver.requestedOutput = outputUID
    driver.expectedClients = expectedClients
    try connect(driver, bundleID: bundleID, outputUID: outputUID,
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

  private var held = false

  /// Drop the output aggregate but retain just this process tap until Restore.
  /// A removed device cannot keep a .mutedWhenTapped read active.
  func holdOutput() -> Bool {
    guard let driver = active, !held else { return false }
    held = true
    let silenced = driver.holdMute()
    driver.end()
    driver.removeIO()
    driver.destroyAggregate()
    return silenced
  }

  func stop() {
    guard let driver = active else { return }
    active = nil
    // Always unwind partial starts, including a permission denial during AudioDeviceStart.
    if !held {
      driver.end()
      driver.removeIO()
      driver.destroyAggregate()
    }
    held = false
    driver.destroyTap()
  }

  deinit { stop() }
}

protocol AppPlaybackDriver3: AnyObject {
  func createTap(_ bundleID: String) throws
  func createAggregate(_ outputUID: String) throws
  func install(_ makeProcess: (Double) -> AppPlayback3.Process, _ failed: @escaping AppPlayback3.Failure) throws
  func begin() throws
  func holdMute() -> Bool
  func end()
  func removeIO()
  func destroyAggregate()
  func destroyTap()
}

extension AppPlaybackDriver3 {
  func holdMute() -> Bool { false }
}

enum PlaybackError3: LocalizedError {
  case clock, streams, tapFormat, isolation, sampleRate(Double)
  case aggregate(OSStatus), callback(OSStatus), start(OSStatus)
  case unsupported, busy, source, output, sync, permission, interrupted
  var errorDescription: String? {
    switch self {
    case .unsupported: return tr("应用混音器需要 macOS 14.2 或更高版本。", "App mixer requires macOS 14.2 or later.")
    case .busy: return tr("请先停止当前路由。", "Stop the current playback route first.")
    case .source: return tr("请让所选应用播放声音，然后刷新。", "Start audio in the selected app, then refresh.")
    case .output: return tr("所选输出已离线。请刷新设备后重试。", "Output unavailable. Refresh devices and retry.")
    case .clock: return tr("输出时钟尚未同步。请检查「音频 MIDI 设置」中的采样率。",
      "Output clock not ready. Check the rate in Audio MIDI Setup.")
    case .sampleRate(let rate): return tr("输出采样率 \(rate) Hz 不受支持。请选择 32–192 kHz。",
      "Unsupported output rate of \(rate) Hz. Choose 32–192 kHz.")
    case .streams: return tr("所选输出声道尚未就绪。请检查声道和立体声格式后重试。",
      "Selected outputs are not ready. Check the channels and stereo format, then retry.")
    case .tapFormat: return tr("应用音频流未与输出同步。请暂停播放后重试。",
      "The app stream did not match the output. Pause and retry.")
    case .isolation: return tr("无法隔离硬件输入，已停止接管。", "Could not isolate hardware inputs. Routing stopped.")
    case .aggregate(let code): return tr("无法连接所选输出（Core Audio \(code)）。",
      "Could not connect the selected output (Core Audio \(code)).")
    case .callback(let code): return tr("无法建立音频回调（Core Audio \(code)）。",
      "Could not install the audio callback (Core Audio \(code)).")
    case .start(0x10004003): return tr("Core Audio 启动超时。请确认系统授权提示后重试。",
      "Core Audio timed out. Check for a system permission prompt and retry.")
    case .start(let code): return tr("无法启动输出（Core Audio \(code)）。请检查设备和系统录音权限。",
      "Output failed to start (Core Audio \(code)). Check the device and system recording permission.")
    case .sync: return tr("应用音频未能与输出设备同步。请刷新后重试。",
      "App audio could not sync with this output. Refresh and try again.")
    case .permission: return tr("无法启动应用音频。请检查隐私与安全性中的系统录音权限，然后重试。",
      "Could not start app audio. Check System Audio Recording in Privacy & Security, then retry.")
    case .interrupted: return tr("音频路由已中断。原应用可能恢复外放，请检查耳机并重新连接。",
      "Routing stopped. The app may resume on speakers. Check headphones before reconnecting.")
    }
  }
}

/// Control queue only. Retry a partially published layout, never a failed start.
enum PlaybackStartup3 {
  static func resolve<T>(attempts: Int = 60, pause: () -> Void = { Thread.sleep(forTimeInterval: 0.01) },
                         _ query: () throws -> T) throws -> T {
    for _ in 1..<max(1, attempts) {
      do { return try query() }
      catch let error as PlaybackError3 {
        switch error {
        case .clock, .streams, .tapFormat, .sync: pause()
        default: throw error
        }
      }
    }
    return try query()
  }
}

/// Check the virtual stream used by the callback, independently of the DAC's physical format.
enum PlaybackPCM3: Equatable {
  case float32, signed32

  init?(_ format: AudioStreamBasicDescription, rate: Double) {
    let flags = format.mFormatFlags
    guard format.mSampleRate == rate, format.mFormatID == kAudioFormatLinearPCM,
      flags & kAudioFormatFlagIsBigEndian == 0, (1...128).contains(format.mChannelsPerFrame),
      format.mBitsPerChannel == 32, format.mBytesPerFrame == format.mChannelsPerFrame * 4,
      format.mFramesPerPacket == 1, format.mBytesPerPacket == format.mBytesPerFrame,
      format.mChannelsPerFrame == 1 || flags & kAudioFormatFlagIsNonInterleaved == 0 else { return nil }
    let layout = flags & ~(kAudioFormatFlagIsNonInterleaved | kAudioFormatFlagIsNonMixable)
    if layout == kAudioFormatFlagIsFloat || layout == (kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked) {
      self = .float32
    } else {
      guard layout == (kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked) else { return nil }
      self = .signed32
    }
  }
}

/// Resolve channel numbers once, before HAL starts. A pair may straddle
/// two streams with different strides. Prefix widths fix the channel offsets.
struct PlaybackOutput3 {
  struct Lane {
    let stream, width, offset: Int
  }
  let left, right: Lane
  let widths: [Int]

  init?(pair: Int, widths: [Int]) {
    guard (0..<48).contains(pair), widths.allSatisfy({ (1...128).contains($0) }) else { return nil }
    func lane(_ channel: Int) -> Lane? {
      var offset = channel
      for (i, width) in widths.enumerated() {
        if offset < width { return Lane(stream: i, width: width, offset: offset) }
        offset -= width
      }
      return nil
    }
    guard let left = lane(pair * 2), let right = lane(pair * 2 + 1) else { return nil }
    self.left = left
    self.right = right
    self.widths = widths
  }
}

/// Shared by the direct and duplex tap callbacks. The recording bridge
/// requires monotonic host time even if the HAL omits it for a block.
struct PlaybackInputClock3 {
  private var nextHost: UInt64 = 0

  mutating func resolve(_ stamp: AudioTimeStamp, frames: Int, rate: Double) -> AudioTimeStamp {
    var inputTime = stamp
    let span = AVAudioTime.hostTime(forSeconds: Double(frames) / rate)
    if !stamp.mFlags.contains(.hostTimeValid) || stamp.mHostTime == 0 {
      // Use the frame clock across jittery callbacks. Re-anchor after a stall.
      let now = mach_absolute_time()
      let missed = now > nextHost && now - nextHost > max(span * 3, AVAudioTime.hostTime(forSeconds: 0.05))
      inputTime.mHostTime = nextHost == 0 || missed ? now &- span : nextHost
      inputTime.mFlags.insert(.hostTimeValid)
    }
    nextHost = inputTime.mHostTime &+ span
    return inputTime
  }
}

/// One stereo tap and one output pair. Other inputs must be disabled on this IOProc.
/// The HAL supplies zeroed output buffers. Only the requested pair is written.
final class PlaybackRender3: @unchecked Sendable {
  private static let capacity = 8192
  private let samples: UnsafeMutablePointer<Float>
  private let process: AppPlayback3.Process
  private var inputClock = PlaybackInputClock3()
  private let rate: Double
  private let tap: Int
  private let second: Int
  private let inputCount: Int
  private let widths: [Int]
  private let route: PlaybackOutput3
  private let fadeFrames: Int
  private var fadePosition = 0
  private var recoveryHold = 0
  private var nextOutputFrame: Double?
  private var lastOutputFrame: Double?
  private let encoding: PlaybackPCM3
  private let inputEncoding: PlaybackPCM3

  /// Only streams added by attaching the tap may enter the processor. If HAL rebuilt
  /// unrelated stream IDs, fail closed rather than guessing the microphone's position.
  static func tapIndices(before: [UInt32], after: [UInt32]) -> [Int]? {
    let original = Set(before), current = Set(after)
    guard original.count == before.count, current.count == after.count,
      original.isSubset(of: current), !current.contains(kAudioObjectUnknown) else { return nil }
    let indices = after.indices.filter { !original.contains(after[$0]) }
    return (1...2).contains(indices.count) ? indices : nil
  }

  convenience init(taps: [Int], inputCount: Int, widths: [Int] = [], outputWidth: Int, rate: Double,
       encoding: PlaybackPCM3 = .float32, inputEncoding: PlaybackPCM3 = .float32,
       process: @escaping AppPlayback3.Process) throws {
    guard let output = PlaybackOutput3(pair: 0, widths: outputWidth == 1 ? [1, 1] : [outputWidth])
    else { throw PlaybackError3.output }
    try self.init(taps: taps, inputCount: inputCount, widths: widths, output: output, rate: rate,
      encoding: encoding, inputEncoding: inputEncoding, process: process)
  }

  init(taps: [Int], inputCount: Int, widths: [Int] = [], output: PlaybackOutput3, rate: Double,
       encoding: PlaybackPCM3 = .float32, inputEncoding: PlaybackPCM3 = .float32,
       process: @escaping AppPlayback3.Process) throws {
    guard (1...2).contains(taps.count), let first = taps.first, let last = taps.last,
      widths.isEmpty || widths.count == inputCount,
      first >= 0, last < inputCount, taps.count == 1 || first < last,
      (32_000...192_000).contains(rate) else { throw PlaybackError3.output }
    samples = .allocate(capacity: Self.capacity * 2)
    self.tap = first
    self.second = last
    self.inputCount = inputCount
    self.widths = widths
    self.route = output
    self.fadeFrames = Int((rate * 0.005).rounded())
    self.encoding = encoding
    self.inputEncoding = inputEncoding
    self.rate = rate
    self.process = process
  }

  deinit { samples.deallocate() }

  /// Smooth the physical output only. Input and output clocks can differ.
  /// Host scheduling jitter and drivers repeating a timestamp are not gaps.
  private func fade(_ stamp: AudioTimeStamp, _ l: UnsafeMutableBufferPointer<Float>,
                    _ r: UnsafeMutableBufferPointer<Float>) {
    if stamp.mFlags.contains(.sampleTimeValid), stamp.mSampleTime.isFinite {
      let current = stamp.mSampleTime
      if let next = nextOutputFrame, let last = lastOutputFrame, current > last,
        current - next >= max(8, (next - last) * 0.5) {
        if recoveryHold == 0 && fadePosition == fadeFrames { fadePosition = 0 }
        // Re-arm only after 50 ms of stable output. Repeated stalls should
        // not turn a driver clock issue into audible level modulation.
        recoveryHold = Int(rate * 0.05)
      } else {
        recoveryHold = max(0, recoveryHold - l.count)
      }
      // A repeated or reversed stamp makes this interval unknowable. Do not
      // mistake the next good timestamp for lost buffers and ramp from zero.
      if let last = lastOutputFrame, current <= last {
        lastOutputFrame = nil
        nextOutputFrame = nil
      } else {
        lastOutputFrame = current
        nextOutputFrame = current + Double(l.count)
      }
    } else {
      lastOutputFrame = nil
      nextOutputFrame = nil
    }
    guard fadePosition < fadeFrames else { return }
    for i in l.indices {
      if fadePosition == 0 && l[i] == 0 && r[i] == 0 { continue }
      let gain = Float(fadePosition) / Float(fadeFrames)
      l[i] *= gain
      r[i] *= gain
      fadePosition += 1
      if fadePosition == fadeFrames { break }
    }
  }

  func render(_ input: UnsafePointer<AudioBufferList>, _ output: UnsafeMutablePointer<AudioBufferList>,
    at stamp: AudioTimeStamp = AudioTimeStamp(), outputTime: AudioTimeStamp? = nil) -> Bool {
    let source = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
    let dest = UnsafeMutableAudioBufferListPointer(output)
    guard source.count == inputCount, dest.count >= route.widths.count else { return false }
    for i in route.widths.indices where dest[i].mNumberChannels != route.widths[i] { return false }
    let lx = route.left, ry = route.right
    let stride = tap == second ? 2 : 1
    // A duplex HAL may supply a buffer for a disabled stream. Only tolerate
    // the exact, independently identifiable hardware layout. Never read it.
    for i in 0..<inputCount where i != tap && i != second && source[i].mData != nil {
      guard !widths.isEmpty, widths[i] > 2, source[i].mNumberChannels == widths[i]
      else { return false }
    }
    let frames = Int(source[tap].mDataByteSize) / (stride * 4)
    guard frames > 0, frames <= Self.capacity else { return false }
    func plane(_ buffer: AudioBuffer, _ width: Int) -> UnsafeMutableRawPointer? {
      guard buffer.mNumberChannels == width, buffer.mDataByteSize == frames * width * 4
      else { return nil }
      guard let data = buffer.mData, Int(bitPattern: data) % 4 == 0 else { return nil }
      return data
    }
    guard let a = plane(source[tap], stride), let b = plane(source[second], stride),
      let x = plane(dest[lx.stream], lx.width),
      let y = plane(dest[ry.stream], ry.width), lx.stream == ry.stream || x != y
    else { return false }
    let l = UnsafeMutableBufferPointer(start: samples, count: frames)
    let r = UnsafeMutableBufferPointer(start: samples + Self.capacity, count: frames)
    // Decode the aggregate's virtual tap format. A USB DAC's physical
    // encoding says nothing about the bytes in these input buffers.
    switch inputEncoding {
    case .float32:
      let x = a.assumingMemoryBound(to: Float.self), y = b.assumingMemoryBound(to: Float.self)
      for i in 0..<frames {
        let left = x[i * stride], right = y[i * stride + stride - 1]
        l[i] = left.isFinite ? left : 0
        r[i] = right.isFinite ? right : 0
      }
    case .signed32:
      let x = a.assumingMemoryBound(to: Int32.self), y = b.assumingMemoryBound(to: Int32.self)
      for i in 0..<frames {
        l[i] = Float(x[i * stride]) / 2_147_483_648
        r[i] = Float(y[i * stride + stride - 1]) / 2_147_483_648
      }
    }
    let inputTime = inputClock.resolve(stamp, frames: frames, rate: rate)
    process(l, r, rate, inputTime)
    if let outputTime { fade(outputTime, l, r) }
    @inline(__always) func bounded(_ value: Float) -> Float {
      value.isFinite ? min(1, max(-1, value)) : 0
    }
    switch encoding {
    case .float32:
      let left = x.assumingMemoryBound(to: Float.self), right = y.assumingMemoryBound(to: Float.self)
      for i in 0..<frames {
        left[i * lx.width + lx.offset] = bounded(l[i])
        right[i * ry.width + ry.offset] = bounded(r[i])
      }
    case .signed32:
      let left = x.assumingMemoryBound(to: Int32.self), right = y.assumingMemoryBound(to: Int32.self)
      @inline(__always) func pcm(_ value: Float) -> Int32 {
        let v = bounded(value)
        return v >= 1 ? .max : Int32(v * 2_147_483_648)
      }
      for i in 0..<frames {
        left[i * lx.width + lx.offset] = pcm(l[i])
        right[i * ry.width + ry.offset] = pcm(r[i])
      }
    }
    return true
  }
}

/// Set drift correction on the private aggregate itself. Some HALs publish a
/// sub-tap ID that cannot be used for individual property reads or writes.
@available(macOS 14.2, *)
enum PlaybackComposition3 {
  /// Avoid registering a microphone even temporarily. The device is only
  /// eligible as a clocked subdevice if its input inventory is known empty.
  static func base(output: String, physicalInputs: [AudioObjectID]?, tap: String,
                   tapOnly: Bool = false) throws -> [String: Any] {
    guard let physicalInputs, !tap.isEmpty else { throw PlaybackError3.isolation }
    var properties: [String: Any] = [
      kAudioAggregateDeviceUIDKey: AppPlayback3.prefix + UUID().uuidString,
      kAudioAggregateDeviceNameKey: "Bunla Audio",
      kAudioAggregateDeviceIsPrivateKey: true
    ]
    if tapOnly || !physicalInputs.isEmpty {
      // Do not block Restore or Quit when a player pauses during setup.
      properties[kAudioAggregateDeviceTapAutoStartKey] = false
      return attaching(tap, to: properties)
    }
    properties[kAudioAggregateDeviceMainSubDeviceKey] = output
    properties[kAudioAggregateDeviceSubDeviceListKey] = [[kAudioSubDeviceUIDKey: output]]
    return properties
  }

  static func attaching(_ tap: String, to device: [String: Any], compensate: Bool = true) -> [String: Any] {
    var config = device
    config[kAudioAggregateDeviceTapListKey] = [
      [kAudioSubTapUIDKey: tap, kAudioSubTapDriftCompensationKey: compensate,
       kAudioSubTapDriftCompensationQualityKey: kAudioAggregateDriftCompensationHighQuality] as [String: Any]
    ]
    return config
  }

  static func confirms(_ tap: String, in config: [String: Any], compensate: Bool = true) -> Bool {
    guard !tap.isEmpty, let entries = config[kAudioAggregateDeviceTapListKey] as? [[String: Any]],
      entries.count == 1, let entry = entries.first,
      entry[kAudioSubTapUIDKey] as? String == tap,
      let enabled = entry[kAudioSubTapDriftCompensationKey] as? NSNumber
    else { return false }
    return enabled == (compensate ? 1 : 0)
  }
}

@available(macOS 14.2, *)
final class PlaybackHAL3: AppPlaybackDriver3 {
  private static let system = AudioObjectID(kAudioObjectSystemObject)
  private static let input = kAudioDevicePropertyScopeInput
  private static let output = kAudioDevicePropertyScopeOutput
  var pair = 0
  var requestedOutput = ""
  var bus: PlaybackBusRoute3?
  private var nativeStream: AudioObjectID?
  var expectedClients: [UInt32: pid_t]?
  private(set) var clients = [AudioObjectID: pid_t]()
  private var app = ""
  private var tap = AudioObjectID(kAudioObjectUnknown)
  private var device = AudioDeviceID(kAudioObjectUnknown)
  private var uid = ""
  private var rate: Double = 0
  var outputInfo: AppPlayback3.OutputInfo {
    let tapRate = speaker?.inputRate ?? routedInputs.first.flatMap { formats[$0]?.mSampleRate }
    return .init(device: device, sampleRate: rate, sameClock: nativeStream != nil, tapRate: tapRate)
  }
  private var aggregate = AudioDeviceID(kAudioObjectUnknown)
  private var separatedTap: String?
  private var speaker: IsolatedPlaybackOutput3?
  private var routedInputs = [AudioObjectID]()
  private var routedOutputs = [AudioObjectID]()
  private var formats = [AudioObjectID: AudioStreamBasicDescription]()
  private let formatQueue = DispatchQueue(label: "app.bunla-studio.playback.format")
  private var formatListeners = [AudioObjectID: AudioObjectPropertyListenerBlock]()
  private var callback: AudioDeviceIOProcID?
  private var signal: DispatchSourceUserDataAdd?
  private var watchdog: DispatchSourceTimer?
  private var observers = [NSObjectProtocol]()

  private static func address(_ selector: AudioObjectPropertySelector,
    _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
  ) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
  }

  static func read<T>(_ id: AudioObjectID, _ key: AudioObjectPropertySelector, _ initial: T) -> T? {
    var a = address(key)
    var value = initial
    var size = UInt32(MemoryLayout<T>.size)
    let status = withUnsafeMutableBytes(of: &value) {
      AudioObjectGetPropertyData(id, &a, 0, nil, &size, $0.baseAddress!)
    }
    return status == noErr && size == MemoryLayout<T>.size ? value : nil
  }

  static func text(_ id: AudioObjectID, _ key: AudioObjectPropertySelector) -> String? {
    let empty: Unmanaged<CFString>? = nil
    return (read(id, key, empty) ?? nil)?.takeRetainedValue() as String?
  }

  static func ids(_ id: AudioObjectID, _ key: AudioObjectPropertySelector,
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
  static func clients(_ bundle: String? = nil) -> [String: [AudioObjectID: pid_t]] {
    var list = [String: [AudioObjectID: pid_t]]()
    for id in ids(system, kAudioHardwarePropertyProcessObjectList) ?? [] {
      // The UI enumerates every process. Avoid fetching names and PIDs for
      // idle clients. Targeted route checks still filter by exact bundle first.
      guard bundle != nil || read(id, kAudioProcessPropertyIsRunningOutput, UInt32(0)) == 1,
        let name = text(id, kAudioProcessPropertyBundleID), bundle == nil || bundle == name,
        let pid = read(id, kAudioProcessPropertyPID, pid_t(0)), AppPlayback3.eligible(name, pid: pid),
        bundle == nil || read(id, kAudioProcessPropertyIsRunningOutput, UInt32(0)) == 1
      else { continue }
      list[name, default: [:]][id] = pid
    }
    return list
  }

  static func application(_ bundle: String) -> NSRunningApplication? {
    NSRunningApplication.runningApplications(withBundleIdentifier: bundle)
      .first { !$0.isTerminated && $0.activationPolicy == .regular }
  }

  static func playingApps() -> [(id: String, name: String)] {
    clients().keys.compactMap { id -> (id: String, name: String)? in
      guard let app = application(id) else { return nil }
      return (id, app.localizedName ?? id)
    }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
  }

  static func matchesClients(_ current: [AudioObjectID: pid_t], expected: [AudioObjectID: pid_t]?) -> Bool {
    !current.isEmpty && (expected == nil || expected == current)
  }

  /// A tap of the DAC's own stream already shares the output clock.
  /// A duplex interface, split stream or cross-device route still needs mixdown.
  static func sharesDAC(_ target: AudioDeviceID, routes: [[AudioDeviceID]?],
                        format: AudioStreamBasicDescription) -> Bool {
    target != kAudioObjectUnknown && !routes.isEmpty && routes.allSatisfy { $0 == [target] } &&
      (format.mSampleRate == 44_100 || format.mSampleRate == 48_000) &&
      format.mChannelsPerFrame == 2 && PlaybackPCM3(format, rate: format.mSampleRate) != nil
  }

  private static func dacStream(_ target: AudioDeviceID, clients: [AudioObjectID: pid_t]) -> AudioObjectID? {
    guard read(target, kAudioDevicePropertyTransportType, UInt32(0)) == kAudioDeviceTransportTypeUSB,
      ids(target, kAudioDevicePropertyStreams, input) == [],
      let outputs = ids(target, kAudioDevicePropertyStreams, output), outputs.count == 1,
      let stream = outputs.first, stream != kAudioObjectUnknown,
      let format = read(stream, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription()),
      read(target, kAudioDevicePropertyNominalSampleRate, Double(0)) == format.mSampleRate,
      sharesDAC(target, routes: clients.keys.map { ids($0, kAudioProcessPropertyDevices, output) }, format: format)
    else { return nil }
    return stream
  }

  func createTap(_ bundleID: String) throws {
    guard let selected = Self.clients(bundleID)[bundleID], Self.matchesClients(selected, expected: expectedClients),
      Self.application(bundleID) != nil else { throw PlaybackError3.source }
    clients = selected
    app = bundleID
    if bus == nil, pair == 0, let target = Self.ids(Self.system, kAudioHardwarePropertyDevices)?.first(where: {
      Self.text($0, kAudioDevicePropertyDeviceUID) == requestedOutput
    }) {
      nativeStream = Self.dacStream(target, clients: clients)
    }
    let description = try AppPlayback3.tapDescription(selected.keys.sorted(),
      nativeUID: nativeStream == nil ? nil : requestedOutput)
    guard AudioHardwareCreateProcessTap(description, &tap) == noErr, tap != kAudioObjectUnknown
    else { throw PlaybackError3.permission }
  }

  func createAggregate(_ outputUID: String) throws {
    guard let target = Self.ids(Self.system, kAudioHardwarePropertyDevices)?.first(where: {
      Self.text($0, kAudioDevicePropertyDeviceUID) == outputUID
    }), Self.read(target, kAudioDevicePropertyDeviceIsAlive, UInt32(0)) == 1,
      let nativeRate = Self.read(target, kAudioDevicePropertyNominalSampleRate, Double(0)),
      let physical = Self.ids(target, kAudioDevicePropertyStreams, Self.input),
      let tapUID = Self.text(tap, kAudioTapPropertyUID)
    else { throw PlaybackError3.output }
    guard (32_000...192_000).contains(nativeRate) else { throw PlaybackError3.sampleRate(nativeRate) }
    device = target
    uid = outputUID
    rate = nativeRate
    if let bus {
      guard let first = bus.plan.devices.first, first.object == target, first.uid == uid,
        first.rate == nativeRate, first.pairs.first == pair else { throw PlaybackError3.output }
    }
    let properties = try PlaybackComposition3.base(output: uid, physicalInputs: physical, tap: tapUID,
                                                   tapOnly: bus != nil)
    if bus != nil || !physical.isEmpty {
      guard nativeStream == nil else { throw PlaybackError3.isolation }
      separatedTap = tapUID
    }
    let created = AudioHardwareCreateAggregateDevice(properties as CFDictionary, &aggregate)
    guard created == noErr, aggregate != kAudioObjectUnknown else { throw PlaybackError3.aggregate(created) }

    if separatedTap != nil { return }
    // The output-only aggregate must have no inputs until we attach the tap.
    try PlaybackStartup3.resolve {
      guard Self.text(aggregate, kAudioAggregateDevicePropertyMainSubDevice) == uid,
        Self.read(aggregate, kAudioDevicePropertyNominalSampleRate, Double(0)) == rate
      else { throw PlaybackError3.clock }
      guard Self.ids(aggregate, kAudioDevicePropertyStreams, Self.input) == [],
        Self.ids(aggregate, kAudioDevicePropertyStreams, Self.output)?.isEmpty == false
      else { throw PlaybackError3.streams }
    }
    var key = Self.address(kAudioAggregateDevicePropertyComposition)
    var config = PlaybackComposition3.attaching(tapUID, to: properties, compensate: nativeStream == nil) as CFDictionary
    let status = withUnsafePointer(to: &config) {
      AudioObjectSetPropertyData(aggregate, &key, 0, nil, UInt32(MemoryLayout<CFDictionary>.size), $0)
    }
    guard status == noErr else { throw PlaybackError3.sync }
    try PlaybackStartup3.resolve {
      let empty: Unmanaged<CFDictionary>? = nil
      guard let reported = (Self.read(aggregate, key.mSelector, empty) ?? nil)?.takeRetainedValue()
        as? [String: Any], PlaybackComposition3.confirms(tapUID, in: reported, compensate: nativeStream == nil)
      else { throw PlaybackError3.sync }
    }
  }

  static func floatWidth(_ stream: AudioObjectID, rate: Double) -> Int? {
    guard let format = read(stream, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription()),
      PlaybackPCM3(format, rate: rate) == .float32 else { return nil }
    return Int(format.mChannelsPerFrame)
  }

  // A 48 kHz process tap can retain its source format on a 44.1 kHz output.
  // The aggregate's verified drift compensation aligns callbacks to the DAC.
  // A stereo tap still requires a single consistent source clock. The renderer
  // checks the actual frame counts of both sides on every callback.
  static func tapReady(_ formats: [AudioStreamBasicDescription]) -> Bool {
    guard (1...2).contains(formats.count), let rate = formats.first?.mSampleRate,
      (32_000...192_000).contains(rate) else { return false }
    return formats.allSatisfy {
      PlaybackPCM3($0, rate: rate) == .float32 && $0.mChannelsPerFrame == 2 / formats.count
    }
  }

  static func nativeEncoding(_ formats: [AudioStreamBasicDescription], tap: AudioStreamBasicDescription,
                             rate: Double) -> PlaybackPCM3? {
    guard tap.mSampleRate == rate, tap.mChannelsPerFrame == 2, tap.mFormatID == kAudioFormatLinearPCM,
      (1...2).contains(formats.count), let first = formats.first, let sample = PlaybackPCM3(first, rate: rate),
      formats.allSatisfy({ $0.mChannelsPerFrame == 2 / formats.count && PlaybackPCM3($0, rate: rate) == sample })
    else { return nil }
    return sample
  }

  // Byte counts alone cannot distinguish Float32 from signed Int32.
  static func matches(_ a: AudioStreamBasicDescription, _ b: AudioStreamBasicDescription) -> Bool {
    a.mSampleRate == b.mSampleRate && a.mFormatID == b.mFormatID && a.mFormatFlags == b.mFormatFlags &&
      a.mChannelsPerFrame == b.mChannelsPerFrame && a.mBitsPerChannel == b.mBitsPerChannel &&
      a.mBytesPerFrame == b.mBytesPerFrame && a.mFramesPerPacket == b.mFramesPerPacket &&
      a.mBytesPerPacket == b.mBytesPerPacket
  }

  private func layout(_ makeProcess: (Double) -> AppPlayback3.Process)
    throws -> PlaybackRender3 {
    // The tap may appear before the USB output returns. Check both in the same
    // attempt and retain only the stream IDs whose formats were validated.
    let (inputs, taps, outputs, output, encoding, inputEncoding, pinned) = try PlaybackStartup3.resolve {
      guard Self.text(aggregate, kAudioAggregateDevicePropertyMainSubDevice) == uid,
        Self.read(aggregate, kAudioDevicePropertyNominalSampleRate, Double(0)) == rate
      else { throw PlaybackError3.clock }
      guard let subtaps = Self.ids(aggregate, kAudioAggregateDevicePropertySubTapList), subtaps.count == 1,
        let inputs = Self.ids(aggregate, kAudioDevicePropertyStreams, Self.input),
        let taps = PlaybackRender3.tapIndices(before: [], after: inputs)
      else { throw PlaybackError3.tapFormat }
      let tapFormats = taps.map {
        Self.read(inputs[$0], kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription())
          ?? AudioStreamBasicDescription()
      }
      let source: PlaybackPCM3
      if let nativeStream {
        guard Self.dacStream(device, clients: clients) == nativeStream,
          let raw = Self.read(tap, kAudioTapPropertyFormat, AudioStreamBasicDescription()),
          let kind = Self.nativeEncoding(tapFormats, tap: raw, rate: rate) else { throw PlaybackError3.tapFormat }
        source = kind
      } else {
        guard Self.tapReady(tapFormats) else { throw PlaybackError3.tapFormat }
        source = .float32
      }
      guard (0..<48).contains(pair), let outputs = Self.ids(aggregate, kAudioDevicePropertyStreams, Self.output),
        !outputs.contains(kAudioObjectUnknown), Set(outputs).count == outputs.count,
        Set(outputs).isDisjoint(with: inputs) else { throw PlaybackError3.streams }
      var selected = [AudioObjectID: AudioStreamBasicDescription]()
      for (index, value) in zip(taps, tapFormats) { selected[inputs[index]] = value }
      // Pin the preceding streams too. A width change can move a pair even
      // when its own stream still has the same ID, format and clock.
      var widths = [Int]()
      var channels = 0
      for id in outputs {
        guard let format = Self.read(id, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription()),
          (1...128).contains(format.mChannelsPerFrame),
          Self.read(id, kAudioStreamPropertyStartingChannel, UInt32(0)) == UInt32(channels + 1)
        else { throw PlaybackError3.streams }
        selected[id] = format
        widths.append(Int(format.mChannelsPerFrame))
        channels += Int(format.mChannelsPerFrame)
        if channels >= pair * 2 + 2 { break }
      }
      guard let output = PlaybackOutput3(pair: pair, widths: widths),
        let left = selected[outputs[output.left.stream]], let right = selected[outputs[output.right.stream]],
        let encoding = PlaybackPCM3(left, rate: rate), PlaybackPCM3(right, rate: rate) == encoding
      else { throw PlaybackError3.streams }
      return (inputs, taps, outputs, output, encoding, source, selected)
    }
    let widths = inputs.map { Self.floatWidth($0, rate: rate) ?? 0 }
    let render = try PlaybackRender3(taps: taps, inputCount: inputs.count, widths: widths,
      output: output, rate: rate, encoding: encoding, inputEncoding: inputEncoding, process: makeProcess(rate))
    routedInputs = inputs
    routedOutputs = outputs
    formats = pinned
    return render
  }

  private static func tapOnly(_ aggregate: AudioDeviceID, uid: String) -> Bool {
    let empty: Unmanaged<CFDictionary>? = nil
    guard ids(aggregate, kAudioAggregateDevicePropertyActiveSubDeviceList) == [],
      ids(aggregate, kAudioDevicePropertyStreams, output) == [],
      ids(aggregate, kAudioAggregateDevicePropertySubTapList)?.count == 1,
      let config = (read(aggregate, kAudioAggregateDevicePropertyComposition, empty) ?? nil)?.takeRetainedValue()
        as? [String: Any],
      let entries = config[kAudioAggregateDeviceTapListKey] as? [[String: Any]], entries.count == 1
    else { return false }
    return entries[0][kAudioSubTapUIDKey] as? String == uid
  }

  private func prepareSpeaker(_ tapUID: String, _ makeProcess: (Double) -> AppPlayback3.Process,
                              _ fault: DispatchSourceUserDataAdd) throws -> IsolatedPlaybackOutput3 {
    let (inputs, outputs, sourceRate, channels, pinned) = try PlaybackStartup3.resolve {
      guard Self.tapOnly(aggregate, uid: tapUID),
        let inputs = Self.ids(aggregate, kAudioDevicePropertyStreams, Self.input),
        let outputs = Self.ids(device, kAudioDevicePropertyStreams, Self.output),
        (1...2).contains(inputs.count), !outputs.isEmpty,
        Set(inputs + outputs).count == inputs.count + outputs.count,
        let sourceRate = Self.read(aggregate, kAudioDevicePropertyNominalSampleRate, Double(0)),
        (32_000...192_000).contains(sourceRate)
      else { throw PlaybackError3.streams }
      var pinned = [AudioObjectID: AudioStreamBasicDescription]()
      var channels = 0
      for id in inputs + outputs {
        guard let format = Self.read(id, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription())
        else { throw PlaybackError3.streams }
        if inputs.contains(id) {
          guard PlaybackPCM3(format, rate: sourceRate) == .float32,
            format.mChannelsPerFrame == 2 / inputs.count else { throw PlaybackError3.tapFormat }
        } else {
          guard format.mSampleRate == rate, (1...128).contains(format.mChannelsPerFrame),
            Self.read(id, kAudioStreamPropertyStartingChannel, UInt32(0)) == UInt32(channels + 1)
          else { throw PlaybackError3.streams }
          channels += Int(format.mChannelsPerFrame)
        }
        pinned[id] = format
      }
      return (inputs, outputs, sourceRate, channels, pinned)
    }
    routedInputs = inputs
    routedOutputs = outputs
    formats = pinned
    let output = try IsolatedPlaybackOutput3(device: device, pair: pair, channels: channels,
      inputRate: sourceRate, outputRate: rate, process: makeProcess(sourceRate), fault: fault, bus: bus)
    speaker = output
    try output.prepare()
    if let bus {
      guard bus.plan.devices.first?.channels == channels else { throw PlaybackError3.streams }
      // Every destination gets the same immediate format listener as the primary.
      for snapshot in bus.hardware.dropFirst() {
        for (id, format) in snapshot.formats {
          guard formats[id] == nil else { throw PlaybackError3.streams }
          formats[id] = format
        }
      }
    }
    return output
  }

  func install(_ makeProcess: (Double) -> AppPlayback3.Process,
               _ failed: @escaping AppPlayback3.Failure) throws {
    let fault = DispatchSource.makeUserDataAddSource(queue: .global(qos: .userInitiated))
    let message = PlaybackError3.interrupted.localizedDescription
    fault.setEventHandler { [gate = bus?.gate] in
      guard !fault.isCancelled else { return }
      fault.cancel()
      gate?.retire()
      failed(message)
    }
    fault.activate()
    signal = fault
    let status: OSStatus
    if let separatedTap {
      let output = try prepareSpeaker(separatedTap, makeProcess, fault)
      status = AudioDeviceCreateIOProcIDWithBlock(&callback, aggregate, nil) { _, input, stamp, _, _ in
        output.receive(input, time: stamp.pointee)
      }
    } else {
      let render = try layout(makeProcess)
      status = AudioDeviceCreateIOProcIDWithBlock(&callback, aggregate, nil) { _, input, stamp, output, outStamp in
        if !fault.isCancelled, !render.render(input, output, at: stamp.pointee, outputTime: outStamp.pointee) {
          fault.add(data: 1)
        }
      }
    }
    guard status == noErr, callback != nil else { throw PlaybackError3.callback(status) }
  }

  func begin() throws {
    guard let callback, let signal else { throw PlaybackError3.output }
    let inputRate = speaker?.inputRate ?? rate
    let destination = speaker == nil ? aggregate : device
    let busHardware = bus?.hardware ?? []
    let check = { [clients, app, device, uid, aggregate, rate, routedInputs, routedOutputs, formats, nativeStream, tap, separatedTap] in
      if let nativeStream {
        guard Self.dacStream(device, clients: clients) == nativeStream,
          Self.read(tap, kAudioTapPropertyFormat, AudioStreamBasicDescription())?.mSampleRate == rate
        else { return false }
      }
      if let separatedTap {
        guard Self.tapOnly(aggregate, uid: separatedTap), busHardware.allSatisfy({ $0.valid() }) else { return false }
      } else {
        guard Self.text(aggregate, kAudioAggregateDevicePropertyMainSubDevice) == uid,
              Self.ids(device, kAudioDevicePropertyStreams, Self.input) == [] else { return false }
      }
      guard Self.read(device, kAudioDevicePropertyDeviceIsAlive, UInt32(0)) == 1,
        Self.text(device, kAudioDevicePropertyDeviceUID) == uid,
        Self.ids(aggregate, kAudioDevicePropertyStreams, Self.input) == routedInputs,
        Self.ids(destination, kAudioDevicePropertyStreams, Self.output) == routedOutputs,
        Self.read(device, kAudioDevicePropertyNominalSampleRate, Double(0)) == rate,
        Self.read(aggregate, kAudioDevicePropertyNominalSampleRate, Double(0)) == inputRate
      else { return false }
      for (id, format) in formats {
        guard let current = Self.read(id, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription()),
          Self.matches(current, format) else { return false }
      }
      var start: UInt32 = 1
      for id in routedOutputs {
        guard let format = formats[id] else { break } // only the pinned prefix
        guard Self.read(id, kAudioStreamPropertyStartingChannel, UInt32(0)) == start else { return false }
        start += format.mChannelsPerFrame
      }
      for (id, pid) in clients {
        if Self.read(id, kAudioProcessPropertyPID, pid_t(0)) != pid ||
          Self.text(id, kAudioProcessPropertyBundleID) != app { return false }
      }
      return true
    }
    // Invalidate a changed stream on its own queue, even if its ID and clock survive.
    // No property reads or synchronization are added to the render callback.
    for (id, format) in formats {
      var address = Self.address(kAudioStreamPropertyVirtualFormat)
      let listener: AudioObjectPropertyListenerBlock = { _, _ in
        guard !signal.isCancelled else { return }
        guard let current = Self.read(id, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription()),
          Self.matches(current, format) else { signal.add(data: 1); return }
      }
      guard AudioObjectAddPropertyListenerBlock(id, &address, formatQueue, listener) == noErr
      else { throw PlaybackError3.streams }
      formatListeners[id] = listener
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
    try speaker?.begin()
    let status = AudioDeviceStart(aggregate, callback)
    guard status == noErr else { throw PlaybackError3.start(status) }
    guard check(), !signal.isCancelled else { throw PlaybackError3.interrupted }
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

  func holdMute() -> Bool {
    signal?.cancel()
    // Modify the existing description in place. Keep the original process
    // list and any device/stream restriction, including on a native USB tap.
    let empty: Unmanaged<CATapDescription>? = nil
    var address = Self.address(kAudioTapPropertyDescription)
    guard tap != kAudioObjectUnknown,
      let original = (Self.read(tap, address.mSelector, empty) ?? nil)?.takeRetainedValue() else { return false }
    original.muteBehavior = .muted
    var description = original
    let status = withUnsafePointer(to: &description) {
      AudioObjectSetPropertyData(tap, &address, 0, nil, UInt32(MemoryLayout<CATapDescription>.size), $0)
    }
    return status == noErr &&
      (Self.read(tap, address.mSelector, empty) ?? nil)?.takeRetainedValue().muteBehavior == .muted
  }

  func end() {
    watchdog?.cancel()
    signal?.cancel()
    for (id, listener) in formatListeners {
      var address = Self.address(kAudioStreamPropertyVirtualFormat)
      AudioObjectRemovePropertyListenerBlock(id, &address, formatQueue, listener)
    }
    formatListeners.removeAll()
    for observer in observers { NSWorkspace.shared.notificationCenter.removeObserver(observer) }
    observers.removeAll()
    if let callback { AudioDeviceStop(aggregate, callback) }
    speaker?.stop()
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
