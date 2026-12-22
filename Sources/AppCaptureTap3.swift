#if os(macOS)
import AppKit
import CoreAudio

/// Borrow a single HAL packet only for the duration of the callback. LoopInputStream3
/// owns the destination planes and splits large packets into preallocated slots.
struct TapStereo3 {
  let frames: Int
  private let left: UnsafePointer<Float>
  private let right: UnsafePointer<Float>
  private let stride: Int

  init?(_ input: UnsafePointer<AudioBufferList>) {
    let buffers = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
    guard buffers.count == 1 || buffers.count == 2 else { return nil }
    let first = buffers[0], last = buffers[buffers.count - 1]
    let width = 2 / buffers.count
    let bytes = Int(first.mDataByteSize), frameSize = width * MemoryLayout<Float>.stride
    guard first.mNumberChannels == width, last.mNumberChannels == width,
      bytes > 0, bytes <= 65536 * frameSize, bytes % frameSize == 0, last.mDataByteSize == bytes,
      let l = first.mData, let r = last.mData,
      Int(bitPattern: l) % MemoryLayout<Float>.alignment == 0,
      Int(bitPattern: r) % MemoryLayout<Float>.alignment == 0 else { return nil }
    frames = bytes / frameSize
    stride = width
    left = UnsafePointer(l.assumingMemoryBound(to: Float.self))
    right = UnsafePointer(r.assumingMemoryBound(to: Float.self)) + (width - 1)
  }

  func copy(offset: Int, count: Int, into planes: UnsafePointer<UnsafeMutablePointer<Float>>) {
    for i in 0..<count {
      let index = (offset + i) * stride
      let l = left[index], r = right[index]
      planes[0][i] = l.isFinite ? l : 0
      planes[1][i] = r.isFinite ? r : 0
    }
  }
}

/// Recording only. There is no output subdevice, no mute and no global tap.
/// The routing queue owns start, failure unwinding and stop.
@available(macOS 14.2, *)
final class AppCaptureTap3 {
  private var tap = AudioObjectID(kAudioObjectUnknown)
  private var aggregate = AudioDeviceID(kAudioObjectUnknown)
  private var callback: AudioDeviceIOProcID?
  private var stream: LoopInputStream3?
  private var watchdog: DispatchSourceTimer?

  func start(bundle: String, mixer: LoopMixer3, signal: LoopFault3) throws {
    guard let clients = PlaybackHAL3.clients(bundle)[bundle], !clients.isEmpty,
      let application = PlaybackHAL3.application(bundle) else {
      throw OpusError(tr("请让所选应用播放声音后重试。", "Start playback in the selected app and retry."))
    }
    do {
      try connect(bundle: bundle, clients: clients, application: application, mixer: mixer, signal: signal)
    } catch {
      stop()
      throw error
    }
  }

  private func connect(bundle: String, clients: [AudioObjectID: pid_t],
    application: NSRunningApplication, mixer: LoopMixer3, signal: LoopFault3
  ) throws {
    try Task.checkCancellation()
    let description = try AppPlayback3.tapDescription(clients.keys.sorted(), recording: true)
    let created = AudioHardwareCreateProcessTap(description, &tap)
    guard created == noErr, tap != kAudioObjectUnknown,
      let uid = PlaybackHAL3.text(tap, kAudioTapPropertyUID), !uid.isEmpty else {
      throw OpusError(tr("无法连接应用音频。请检查系统录音授权。", "Could not open app audio. Check System Audio Recording access.") + " (tap \(created))")
    }
    try Task.checkCancellation()
    let config = PlaybackComposition3.attaching(uid, to: [
      kAudioAggregateDeviceUIDKey: AppPlayback3.prefix + UUID().uuidString,
      kAudioAggregateDeviceNameKey: "Bunla Audio Input",
      kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceTapAutoStartKey: true
    ])
    let status = AudioHardwareCreateAggregateDevice(config as CFDictionary, &aggregate)
    guard status == noErr, aggregate != kAudioObjectUnknown else {
      throw OpusError(tr("无法创建应用输入。", "Could not create app input.") + " (HAL \(status))")
    }
    guard let (inputs, rate) = layout() else {
      throw OpusError(tr("应用输入未就绪。请重新播放并重试。", "App input is not ready. Resume playback and retry."))
    }
    let pipe = try LoopInputStream3(sources: [.application(bundle, 0), .application(bundle, 1)],
      nativeCount: 2, rate: rate, mixer: mixer, signal: signal)
    stream = pipe
    try Task.checkCancellation()
    let install = AudioDeviceCreateIOProcIDWithBlock(&callback, aggregate, nil) { _, input, time, _, _ in
      pipe.receiveTap(time.pointee, buffers: input)
    }
    guard install == noErr, let callback else {
      throw OpusError(tr("无法连接应用输入。", "Could not attach app input.") + " (I/O \(install))")
    }
    let valid = { [aggregate] in
      !application.isTerminated &&
      PlaybackHAL3.ids(aggregate, kAudioDevicePropertyStreams, kAudioDevicePropertyScopeInput) == inputs &&
      PlaybackHAL3.read(aggregate, kAudioDevicePropertyNominalSampleRate, Double(0)) == rate &&
      clients.allSatisfy { id, pid in
        PlaybackHAL3.read(id, kAudioProcessPropertyPID, pid_t(0)) == pid &&
        PlaybackHAL3.text(id, kAudioProcessPropertyBundleID) == bundle
      }
    }
    try Task.checkCancellation()
    guard valid(), !signal.cancelled else {
      throw OpusError(tr("应用音源已改变，请重新播放后连接。", "The app source changed. Resume playback and reconnect."))
    }
    let start = AudioDeviceStart(aggregate, callback)
    guard start == noErr else {
      throw OpusError(tr("无法启动应用音频采集。", "Could not start app capture.") + " (start \(start))")
    }
    try Task.checkCancellation()
    let timer = DispatchSource.makeTimerSource(queue: .global(qos: .utility))
    timer.setEventHandler { [aggregate] in
      if !valid() || PlaybackHAL3.read(aggregate, kAudioDevicePropertyDeviceIsRunning, UInt32(0)) != 1 {
        signal.report()
      }
    }
    timer.schedule(deadline: .now() + .milliseconds(500), repeating: .milliseconds(500))
    timer.activate()
    watchdog = timer
  }

  private func layout() -> ([AudioObjectID], Double)? {
    for _ in 0..<25 {
      if Task.isCancelled { return nil }
      if let rate = PlaybackHAL3.read(aggregate, kAudioDevicePropertyNominalSampleRate, Double(0)),
        (8000...384000).contains(rate),
        let inputs = PlaybackHAL3.ids(aggregate, kAudioDevicePropertyStreams, kAudioDevicePropertyScopeInput),
        (1...2).contains(inputs.count),
        inputs.allSatisfy({ PlaybackHAL3.floatWidth($0, rate: rate) == 2 / inputs.count }) {
        return (inputs, rate)
      }
      Thread.sleep(forTimeInterval: 0.01)
    }
    return nil
  }

  func stop() {
    watchdog?.cancel()
    watchdog = nil
    if let callback {
      AudioDeviceStop(aggregate, callback)
      AudioDeviceDestroyIOProcID(aggregate, callback)
    }
    callback = nil
    stream?.finish()
    stream = nil
    if aggregate != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(aggregate) }
    aggregate = kAudioObjectUnknown
    if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
    tap = kAudioObjectUnknown
  }

  deinit { stop() }
}
#endif
