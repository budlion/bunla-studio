#if os(macOS)
import AVFoundation
import CoreAudio

/// A UID selects a device between takes. During a take the original object,
/// layout and clock must also survive. Never match by name or list position.
struct LoopEndpoints3: Sendable {
  let inputs: [AudioPort3]
  let monitor: AudioPort3?

  static func unique(_ uid: String, in ports: [AudioPort3]) -> AudioPort3? {
    guard let port = ports.first(where: { $0.id == uid }),
      !ports.contains(where: { port.objectID != 0 && $0.objectID == port.objectID && $0.id != uid }),
      ports.lazy.filter({ $0.id == uid }).count == 1 else { return nil }
    return port
  }

  init(_ patch: LoopPatch3, inputs: [AudioPort3], outputs: [AudioPort3]) throws {
    self.inputs = try patch.graph.inputDevices.sorted().map { uid in
      guard let port = Self.unique(uid, in: inputs), (8000...384000).contains(port.sampleRate) else {
        throw OpusError(tr("无法确认输入设备或采样率。", "Cannot verify the input device or sample rate."))
      }
      return port
    }
    monitor = patch.monitored ? Self.unique(patch.graph.output, in: outputs) : nil
    if patch.monitored && monitor == nil {
      throw OpusError(tr("无法确认监听设备。", "Cannot verify the monitor output."))
    }
  }

  func inputProblem(_ ports: [AudioPort3]) -> String? {
    for input in inputs {
      guard let port = Self.unique(input.id, in: ports), input.objectID == port.objectID,
        input.channels == port.channels, input.labels == port.labels else {
        return input.name + tr(" · 输入已断开或通道已改变", " · Input disconnected or channels changed")
      }
      if input.sampleRate != port.sampleRate {
        return input.name + tr(" · 采样率改变，无法保持同步", " · Sample rate changed, alignment lost")
      }
    }
    return nil
  }

  func monitorLost(_ ports: [AudioPort3]) -> Bool {
    guard let monitor else { return false }
    guard let port = Self.unique(monitor.id, in: ports) else { return true }
    return port.objectID != monitor.objectID || port.channels != monitor.channels ||
      port.labels != monitor.labels || port.sampleRate != monitor.sampleRate
  }
}

/// Called on the routing queue. One input engine per UID, one separate
/// monitor engine. A playing app uses a private input-only aggregate.
/// Nothing changes the system default or installs a persistent device.
/// App-only graphs never access inputNode.
final class LoopHardware3: @unchecked Sendable {
  private var engines = [AVAudioEngine]()
  private var observations = [NSObjectProtocol]()
  private var stopTaps = [() -> Void]()
  private var inputStreams = [LoopInputStream3]()
  private var fault: LoopFault3?
  private var monitorEngine: AVAudioEngine?
  private var monitorFault: LoopFault3?

  func start(
    _ graph: LoopGraph3, mixer: LoopMixer3, apps: [String] = [],
    endpoints: LoopEndpoints3? = nil, monitorSignal: LoopFault3? = nil,
    failed: @escaping @Sendable (String) -> Void
  ) throws {
    stop()
    try Task.checkCancellation()
    let inputs = graph.hardwareInputs
    let monitor = graph.buses.contains(where: \.monitor)
    guard !apps.isEmpty || !inputs.isEmpty || monitor else { return }
    guard !monitor || (!graph.output.isEmpty && inputs[graph.output] == nil) else { throw Self.unavailable }

    // Dispatch a single interruption off the audio thread. Never re-open a
    // different interface or switch to speakers automatically after a change.
    let signal = LoopFault3(failed)
    fault = signal
    do {
      for app in apps {
        try Task.checkCancellation()
        guard #available(macOS 14.2, *), !signal.cancelled else { throw Self.unavailable }
        let tap = AppCaptureTap3()
        try tap.start(bundle: app, mixer: mixer, signal: signal)
        stopTaps.append { tap.stop() }
      }
      for (uid, sources) in inputs {
        try Task.checkCancellation()
        guard !signal.cancelled, let input = endpoints?.inputs.first(where: { $0.id == uid })
        else { throw Self.unavailable }
        try startInput(input, sources: sources, mixer: mixer, signal: signal)
      }
      try Task.checkCancellation()
      if monitor {
        guard let monitorSignal, let port = endpoints?.monitor, port.id == graph.output,
          !monitorSignal.cancelled else { throw Self.unavailable }
        monitorFault = monitorSignal
        try startMonitor(port, mixer: mixer, signal: monitorSignal)
      }
      try Task.checkCancellation()
      guard !signal.cancelled, engines.allSatisfy(\.isRunning), monitorEngine?.isRunning != false,
        monitorFault?.cancelled != true else { throw Self.unavailable }
      if !inputs.isEmpty, let problem = endpoints?.inputProblem(AudioPort3.inputs()) {
        throw OpusError(problem)
      }
    } catch {
      stop()
      throw error
    }
  }

  func stopMonitor() {
    monitorFault?.cancel()
    monitorFault = nil
    monitorEngine?.stop()
    monitorEngine = nil
  }

  func stop() {
    fault?.cancel()
    fault = nil
    for observer in observations { NotificationCenter.default.removeObserver(observer) }
    observations.removeAll()
    stopMonitor()
    for stop in stopTaps.reversed() { stop() }
    stopTaps.removeAll()
    for engine in engines { engine.stop() }
    engines.removeAll()
    // Stop every producer before draining any converter. All inputs share
    // one take deadline and the same failure signal, including partial starts.
    for stream in inputStreams { stream.finish() }
    inputStreams.removeAll()
  }

  deinit { stop() }

  private static var unavailable: OpusError {
    OpusError(tr("无法连接所选声卡或输入通道。请刷新并重新选择。",
      "The selected interface or input channel is unavailable. Refresh and select it again."))
  }

  private func startInput(
    _ port: AudioPort3, sources: [LoopSource3], mixer: LoopMixer3, signal: LoopFault3
  ) throws {
    let expected = try AudioPort3.resolve(port.id, outputs: false)
    let engine = AVAudioEngine()
    engines.append(engine)
    let node = engine.inputNode
    guard expected != kAudioObjectUnknown, expected == port.objectID else { throw Self.unavailable }
    try AudioEngineAPI3.withUnit(node) { unit in
      if unit.deviceID != expected { try unit.setDeviceID(expected) }
      guard unit.deviceID == expected else { throw Self.unavailable }
    }
    let format = node.outputFormat(forBus: 0)
    let physical = node.inputFormat(forBus: 0)
    guard !format.isInterleaved, format.commonFormat == .pcmFormatFloat32,
      format.sampleRate == physical.sampleRate, format.channelCount == physical.channelCount,
      format.sampleRate == port.sampleRate, Int(format.channelCount) == port.channels,
      AudioPort3.supports(sources.compactMap(\.inputIndex), stereo: false, available: Int(format.channelCount))
    else { throw Self.unavailable }

    // A sink must match the hardware format. Convert only the requested planes.
    let stream = try LoopInputStream3(
      sources: sources, nativeCount: Int(format.channelCount),
      rate: format.sampleRate, mixer: mixer, signal: signal)
    inputStreams.append(stream)
    let sink = AVAudioSinkNode { timestamp, frames, buffers in
      stream.receive(timestamp.pointee, frames: Int(frames), buffers: buffers)
    }
    engine.attach(sink)
    try AudioEngineAPI3.connect(engine, node, to: sink, format: format)
    try run(engine, signal)
    guard AudioEngineAPI3.withUnit(node, { $0.deviceID }) == expected else { throw Self.unavailable }
  }

  private func startMonitor(
    _ port: AudioPort3, mixer: LoopMixer3, signal: LoopFault3
  ) throws {
    let engine = AVAudioEngine()
    monitorEngine = engine
    try AudioPort3.route(engine, to: port.id)
    let output = engine.outputNode
    let format = output.outputFormat(forBus: 0)
    guard format.channelCount >= 2, format.sampleRate > 0,
      let stereo = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)
    else { throw Self.unavailable }
    let source = AVAudioSourceNode(format: stereo) { _, _, frames, list in
      Self.monitor(list, frames: Int(frames), mixer: mixer, signal: signal)
    }
    engine.attach(source)
    try AudioEngineAPI3.connect(engine, source, to: engine.mainMixerNode, format: stereo)
    try run(engine, signal)
    let expected = try AudioPort3.resolve(port.id, outputs: true)
    guard expected == port.objectID, AudioEngineAPI3.withUnit(output, { $0.deviceID }) == expected
    else { throw Self.unavailable }
  }

  static func monitor(
    _ list: UnsafeMutablePointer<AudioBufferList>, frames n: Int,
    mixer: LoopMixer3, signal: LoopFault3
  ) -> OSStatus {
    guard n > 0 else { return noErr }
    let buffers = UnsafeMutableAudioBufferListPointer(list)
    guard buffers.count == 2, buffers[0].mNumberChannels == 1, buffers[1].mNumberChannels == 1,
      Int(buffers[0].mDataByteSize) >= n * 4, Int(buffers[1].mDataByteSize) >= n * 4,
      let l = buffers[0].mData, let r = buffers[1].mData
    else {
      signal.report()
      return kAudio_ParamError
    }
    let left = UnsafeMutableBufferPointer(start: l.assumingMemoryBound(to: Float.self), count: n)
    let right = UnsafeMutableBufferPointer(start: r.assumingMemoryBound(to: Float.self), count: n)
    if !signal.cancelled { mixer.listen(left: left, right: right) }
    if signal.cancelled {
      left.update(repeating: 0)
      right.update(repeating: 0)
    }
    return noErr
  }

  private func run(_ engine: AVAudioEngine, _ signal: LoopFault3) throws {
    try engine.start()
    observations.append(NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
    ) { _ in signal.report() })
  }
}

/// A device unplug can interrupt multiple engines and pending callbacks.
/// Trigger one recovery on a dispatch queue, never directly on an IO thread.
final class LoopFault3: @unchecked Sendable {
  // Cancel this gate synchronously at the fault boundary. The notification
  // source remains independent so reporting never waits for the main actor.
  private let gate = DispatchSource.makeUserDataAddSource()
  private let event = DispatchSource.makeUserDataAddSource(queue: .global(qos: .userInitiated))
  init(_ failed: @escaping @Sendable (String) -> Void) {
    let message = tr("音源或时钟中断，无法保持同步。", "Source or clock interrupted. Alignment lost.")
    event.setEventHandler { [weak self] in
      guard let self, !self.event.isCancelled else { return }
      self.event.cancel()
      failed(message)
    }
    gate.activate()
    event.activate()
  }
  var cancelled: Bool { gate.isCancelled }
  func report() { gate.cancel(); event.add(data: 1) }
  func cancel() { gate.cancel(); event.cancel() }
}

/// Each slot belongs to the capture callback or the conversion queue, never
/// both. Neither the converter nor the downstream mixer runs on the input IO thread.
final class LoopInputStream3: @unchecked Sendable {
  private static let block = 1024
  private static let depth = 64
  private let queue = DispatchQueue(label: "studio.bandroom.loop.input", qos: .userInteractive)
  private let wake: DispatchSourceUserDataAdd
  private let signal: LoopFault3
  private let available = DispatchSemaphore(value: depth)
  private let pending = DispatchSemaphore(value: 0)
  private let channels: [Int]
  private let sources: [LoopSource3]
  private let nativeCount: Int
  private let rate: Double
  private let mixer: LoopMixer3
  private let converter: AVAudioConverter?
  private let output: AVAudioPCMBuffer
  private final class Slot {
    let buffer: AVAudioPCMBuffer
    var host: UInt64 = 0
    var generation: UInt64 = 0
    init(_ buffer: AVAudioPCMBuffer) { self.buffer = buffer }
  }
  private let slots: [Slot]
  private var inputFailed = false
  private var write = 0
  private var read = 0
  private var nextHost: UInt64 = 0
  private var generation: UInt64 = 0
  private var inputFrames: Int64 = 0
  private var outputFrames: Int64 = 0
  private var origin: UInt64 = 0
  private var interrupted = false
  private var finished = false
  private var lastHost: UInt64 = 0

  convenience init(
    channels: [Int], nativeCount: Int, rate: Double, mixer: LoopMixer3, signal: LoopFault3
  ) throws {
    try self.init(sources: channels.map(LoopSource3.input), nativeCount: nativeCount,
      rate: rate, mixer: mixer, signal: signal)
  }

  init(
    sources: [LoopSource3], nativeCount: Int, rate: Double, mixer: LoopMixer3, signal: LoopFault3
  ) throws {
    let channels: [Int]
    if case let .application(app, 0) = sources.first, nativeCount == 2,
      sources == [.application(app, 0), .application(app, 1)] {
      channels = [0, 1]
    } else {
      channels = sources.compactMap(\.inputIndex)
    }
    self.sources = sources
    self.channels = channels
    self.nativeCount = nativeCount
    self.rate = rate
    self.mixer = mixer
    self.signal = signal
    guard channels.count == sources.count, (8000...384000).contains(rate),
      AudioPort3.supports(channels, stereo: false, available: nativeCount),
      let layout = AVAudioChannelLayout(
        layoutTag: kAudioChannelLayoutTag_DiscreteInOrder | UInt32(channels.count))
    else { throw Failure.invalid }
    let source = AVAudioFormat(standardFormatWithSampleRate: rate, channelLayout: layout)
    let target = AVAudioFormat(standardFormatWithSampleRate: 48000, channelLayout: layout)
    guard let result = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: 8192)
    else { throw Failure.invalid }
    output = result
    if rate != 48000 {
      guard let conversion = AVAudioConverter(from: source, to: target) else { throw Failure.invalid }
      conversion.sampleRateConverterQuality = AVAudioQuality.high.rawValue
      converter = conversion
    } else {
      converter = nil
    }
    slots = try (0..<Self.depth).map { _ in
      guard let slot = AVAudioPCMBuffer(pcmFormat: source, frameCapacity: UInt32(Self.block))
      else { throw Failure.invalid }
      return Slot(slot)
    }
    wake = DispatchSource.makeUserDataAddSource(queue: queue)
    wake.setEventHandler { [weak self] in self?.drain() }
    wake.activate()
  }

  func receive(_ time: AudioTimeStamp, frames: Int, buffers: UnsafePointer<AudioBufferList>) -> OSStatus {
    guard frames > 0 else { return noErr }
    guard !wake.isCancelled, !inputFailed, !signal.cancelled else { return kAudio_ParamError }
    let input = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: buffers))
    guard input.count == nativeCount, channels.allSatisfy({ index in
      input[index].mNumberChannels == 1 && input[index].mData != nil
        && Int(input[index].mDataByteSize) >= frames * 4
    }) else {
      inputFailed = true
      signal.report()
      return kAudio_ParamError
    }
    return enqueue(time, frames: frames) { block, offset, n in
      for plane in channels.indices {
        let src = input[channels[plane]].mData!.assumingMemoryBound(to: Float.self)
        block.floatChannelData![plane].update(from: src + offset, count: n)
      }
    }
  }

  func receiveTap(_ time: AudioTimeStamp, buffers: UnsafePointer<AudioBufferList>) {
    guard !wake.isCancelled, !inputFailed, !signal.cancelled else { return }
    guard channels.count == 2, let stereo = TapStereo3(buffers) else {
      inputFailed = true
      signal.report()
      return
    }
    _ = enqueue(time, frames: stereo.frames) { block, offset, n in
      stereo.copy(offset: offset, count: n, into: block.floatChannelData!)
    }
  }

  func gate(_ generation: UInt64) {
    if let app = sources.first?.app { mixer.gate(app, generation: generation) }
  }

  /// Only a playback feed writes this stereo stream. Do not retain the HAL
  /// planes or let the local output's mute ramp enter a take.
  func receivePlayback(_ time: AudioTimeStamp, left: UnsafeMutableBufferPointer<Float>,
    right: UnsafeMutableBufferPointer<Float>, generation: UInt64, muted: Bool
  ) {
    guard !wake.isCancelled, !inputFailed, !signal.cancelled else { return }
    guard channels.count == 2, left.count == right.count, !left.isEmpty,
      let l = left.baseAddress, let r = right.baseAddress else {
      inputFailed = true
      signal.report()
      return
    }
    _ = enqueue(time, frames: left.count, generation: generation) { block, offset, count in
      let planes = block.floatChannelData!
      if muted {
        planes[0].update(repeating: 0, count: count)
        planes[1].update(repeating: 0, count: count)
      } else {
        planes[0].update(from: l + offset, count: count)
        planes[1].update(from: r + offset, count: count)
      }
    }
  }

  private func enqueue(_ time: AudioTimeStamp, frames: Int, generation: UInt64 = 0,
    copy: (AVAudioPCMBuffer, Int, Int) -> Void
  ) -> OSStatus {
    let span = AVAudioTime.hostTime(forSeconds: Double(frames) / rate)
    let host: UInt64
    if time.mFlags.contains(.hostTimeValid), time.mHostTime != 0 {
      host = time.mHostTime
    } else {
      host = nextHost > 0 ? nextHost : mach_absolute_time() &- span
    }
    nextHost = host &+ span
    var offset = 0
    while offset < frames {
      guard available.wait(timeout: .now()) == .success else {
        inputFailed = true
        signal.report()
        return kAudio_ParamError
      }
      let slot = slots[write]
      let block = slot.buffer
      let n = min(Self.block, frames - offset)
      block.frameLength = UInt32(n)
      copy(block, offset, n)
      slot.generation = generation
      slot.host = host &+ AVAudioTime.hostTime(forSeconds: Double(offset) / rate)
      write = (write + 1) % Self.depth
      pending.signal()
      wake.add(data: 1)
      offset += n
    }
    return noErr
  }

  private func drain() {
    while pending.wait(timeout: .now()) == .success {
      let slot = slots[read]
      let block = slot.buffer
      if !interrupted {
        // Abandon the previous converter tail at a privacy boundary. A
        // delayed old slot carries its own generation through delivery.
        if generation != slot.generation {
          converter?.reset()
          inputFrames = 0
          outputFrames = 0
          origin = 0
          generation = slot.generation
        }
        let host = slot.host
        let expected = origin &+ AVAudioTime.hostTime(forSeconds: Double(inputFrames) / rate)
        let delta = host > expected ? host - expected : expected - host
        if origin == 0 {
          origin = host
        } else if delta > AVAudioTime.hostTime(forSeconds: 0.001) {
          // Drain the previous region before advancing the timestamp. A
          // converter may still hold its last few frames at a discontinuity.
          if converter != nil { convert(nil) }
          if host < expected {
            interrupted = true
            signal.report()
          } else {
            converter?.reset()
            inputFrames = 0
            outputFrames = 0
            origin = host
          }
        } else if delta > AVAudioTime.hostTime(forSeconds: 1.0 / 48000) {
          // Follow small clock drift before it accumulates into a larger gap.
          let elapsed = AVAudioTime.hostTime(forSeconds: Double(inputFrames) / rate)
          if host > elapsed { origin = host - elapsed }
        }
        if !interrupted {
          inputFrames += Int64(block.frameLength)
          if converter == nil { deliver(block) } else { convert(block) }
        }
      }
      read = (read + 1) % Self.depth
      available.signal()
    }
  }

  private func convert(_ input: AVAudioPCMBuffer?) {
    guard let converter else { return }
    var supplied = false
    var error: NSError?
    repeat {
      output.frameLength = 0
      let status = converter.convert(to: output, error: &error) { _, state in
        guard let input else { state.pointee = .endOfStream; return nil }
        guard !supplied else { state.pointee = .noDataNow; return nil }
        supplied = true
        state.pointee = .haveData
        return input
      }
      if status == .error || error != nil {
        interrupted = true
        signal.report()
        return
      }
      guard output.frameLength > 0 else { return }
      deliver(output)
      if status != .haveData { return }
    } while true
  }

  private func deliver(_ buffer: AVAudioPCMBuffer) {
    let count = Int(buffer.frameLength)
    let host = origin &+ AVAudioTime.hostTime(forSeconds: Double(outputFrames) / 48000)
    guard host > lastHost else {
      interrupted = true
      signal.report()
      return
    }
    lastHost = host
    if sources.count == 2, sources[0].app != nil, let data = buffer.floatChannelData {
      mixer.pushStereo(sources[0], sources[1], host: host,
        left: UnsafeBufferPointer(start: data[0], count: count),
        right: UnsafeBufferPointer(start: data[1], count: count), generation: generation)
    } else {
      for plane in channels.indices {
        mixer.push(sources[plane], host: host,
          samples: UnsafeBufferPointer(start: buffer.floatChannelData![plane], count: count), generation: generation)
      }
    }
    outputFrames += Int64(count)
  }

  /// Stop the input engine before calling this so no slot can arrive after EOF.
  func finish() {
    wake.cancel()
    queue.sync {
      guard !finished else { return }
      finished = true
      drain()
      if !interrupted && inputFrames > 0 { convert(nil) }
    }
  }
}
#endif
