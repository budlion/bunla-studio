#if os(macOS)
import AVFAudio
import AudioToolbox
import CoreAudio

/// A duplex device is an output destination only. Never make it a member of
/// the private tap aggregate, even with disabled hardware input streams.
@available(macOS 14.2, *)
final class IsolatedPlaybackOutput3: @unchecked Sendable {
  private let device: AudioDeviceID
  private let channels: Int
  private let left: Int
  private let fifo: IsolatedPlaybackBuffer3?
  private let bus: PlaybackBusRoute3?
  private let scratch: AVAudioPCMBuffer
  private var inputClock = PlaybackInputClock3()
  private let process: AppPlayback3.Process
  private let fault: DispatchSourceUserDataAdd
  private var output: PlaybackOutputUnit3?
  let inputRate: Double
  private let outputRate: Double

  static func firstLane(pair: Int, channels: Int) -> Int? {
    guard (0..<48).contains(pair), (2...128).contains(channels),
          pair * 2 + 1 < channels else { return nil }
    return pair * 2
  }

  init(device: AudioDeviceID, pair: Int, channels: Int, inputRate: Double, outputRate: Double,
       process: @escaping AppPlayback3.Process, fault: DispatchSourceUserDataAdd,
       bus: PlaybackBusRoute3? = nil) throws {
    guard let left = Self.firstLane(pair: pair, channels: channels),
          let format = AVAudioFormat(standardFormatWithSampleRate: inputRate, channels: 2),
          let scratch = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 8192)
    else { throw PlaybackError3.streams }
    self.device = device
    self.channels = channels
    self.left = left
    self.inputRate = inputRate
    self.outputRate = outputRate
    self.process = process
    self.fault = fault
    self.scratch = scratch
    self.bus = bus
    fifo = bus == nil ? IsolatedPlaybackBuffer3(inputRate: inputRate, outputRate: outputRate) : nil
  }

  func receive(_ input: UnsafePointer<AudioBufferList>, time: AudioTimeStamp) {
    guard !fault.isCancelled else { return }
    guard let packet = TapStereo3(input), packet.frames <= Int(scratch.frameCapacity),
          let planes = scratch.floatChannelData else { fault.add(data: 1); return }
    packet.copy(offset: 0, count: packet.frames, into: planes)
    let l = UnsafeMutableBufferPointer(start: planes[0], count: packet.frames)
    let r = UnsafeMutableBufferPointer(start: planes[1], count: packet.frames)
    let stamp = inputClock.resolve(time, frames: packet.frames, rate: inputRate)
    process(l, r, inputRate, stamp)
    if let bus {
      if !bus.send(frames: packet.frames, at: stamp.mHostTime) { fault.add(data: 1) }
    } else if fifo?.push(l, r) != true { fault.add(data: 1) }
  }

  // The audio unit owns the planes. Silence every channel before selecting a
  // stereo pair, including during priming, interruption and cancellation.
  func fill(_ data: UnsafeMutablePointer<AudioBufferList>, frames: Int) -> OSStatus {
    let buffers = UnsafeMutableAudioBufferListPointer(data)
    guard (1...8192).contains(frames), buffers.count == channels else { return kAudio_ParamError }
    for i in 0..<channels {
      let plane = buffers[i]
      guard plane.mNumberChannels == 1, plane.mDataByteSize >= frames * 4,
            let p = plane.mData, Int(bitPattern: p) % 4 == 0 else { return kAudio_ParamError }
      memset(p, 0, frames * 4)
    }
    if fault.isCancelled { return noErr }
    guard let fifo, let a = buffers[left].mData, let b = buffers[left + 1].mData, a != b,
          fifo.pull(.init(start: a.assumingMemoryBound(to: Float.self), count: frames),
                    .init(start: b.assumingMemoryBound(to: Float.self), count: frames))
    else { return kAudio_ParamError }
    // Keep the physical output bounded after rate conversion.
    for index in 0..<2 {
      let lane = index == 0 ? a : b
      let samples = lane.assumingMemoryBound(to: Float.self)
      for i in 0..<frames {
        samples[i] = samples[i].isFinite ? max(-1, min(1, samples[i])) : 0
      }
    }
    return noErr
  }

  func prepare() throws {
    if let bus {
      try bus.prepare(inputRate: inputRate, fault: fault)
      return
    }
    let output = PlaybackOutputUnit3(device: device, channels: channels, outputRate: outputRate,
      fault: fault) { [unowned self] data, frames in fill(data, frames: frames) }
    self.output = output
    try output.prepare()
  }

  func begin() throws {
    if let bus { try bus.begin(); return }
    guard let output else { throw PlaybackError3.output }
    try output.begin()
  }

  func stop() {
    output?.stop()
    output = nil
    bus?.stop()
  }
}

/// The direct path and shared outputs enforce the exact same AUHAL input
/// isolation, device pinning, planar layout and startup checks.
final class PlaybackOutputUnit3: @unchecked Sendable {
  private let device: AudioDeviceID
  private let channels: Int
  private let outputRate: Double
  private let fault: DispatchSourceUserDataAdd
  private let render: @Sendable (UnsafeMutablePointer<AudioBufferList>, Int) -> OSStatus
  private var unit: AudioUnit?

  init(device: AudioDeviceID, channels: Int, outputRate: Double, fault: DispatchSourceUserDataAdd,
       render: @escaping @Sendable (UnsafeMutablePointer<AudioBufferList>, Int) -> OSStatus) {
    self.device = device
    self.channels = channels
    self.outputRate = outputRate
    self.fault = fault
    self.render = render
  }

  private func value(_ key: AudioUnitPropertyID, _ scope: AudioUnitScope, _ bus: UInt32) -> UInt32? {
    var result: UInt32 = 0, size: UInt32 = 4
    guard let unit, AudioUnitGetProperty(unit, key, scope, bus, &result, &size) == noErr,
          size == 4 else { return nil }
    return result
  }

  var isolated: Bool {
    value(kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Input, 1) == 0 &&
    value(kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Output, 0) == 1 &&
    value(kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0) == device
  }

  func prepare() throws {
    var desc = AudioComponentDescription(componentType: kAudioUnitType_Output,
      componentSubType: kAudioUnitSubType_HALOutput, componentManufacturer: kAudioUnitManufacturer_Apple,
      componentFlags: 0, componentFlagsMask: 0)
    var instance: AudioUnit?
    guard unit == nil, let component = AudioComponentFindNext(nil, &desc),
          AudioComponentInstanceNew(component, &instance) == noErr, let instance
    else { throw PlaybackError3.output }
    unit = instance
    var disabled: UInt32 = 0, enabled: UInt32 = 1, target = device
    guard AudioUnitSetProperty(instance, kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Input,
            1, &disabled, 4) == noErr,
          AudioUnitSetProperty(instance, kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Output,
            0, &enabled, 4) == noErr,
          AudioUnitSetProperty(instance, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global,
            0, &target, 4) == noErr, isolated else { throw PlaybackError3.isolation }

    var format = AudioStreamBasicDescription(mSampleRate: outputRate, mFormatID: kAudioFormatLinearPCM,
      mFormatFlags: kAudioFormatFlagsNativeFloatPacked | kAudioFormatFlagIsNonInterleaved,
      mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: UInt32(channels),
      mBitsPerChannel: 32, mReserved: 0)
    var callback = AURenderCallbackStruct(inputProc: { ref, _, _, _, count, data in
      let output = Unmanaged<PlaybackOutputUnit3>.fromOpaque(ref).takeUnretainedValue()
      let status = data.map { output.render($0, Int(count)) } ?? kAudio_ParamError
      if status != noErr { output.fault.add(data: 1) }
      return status
    }, inputProcRefCon: Unmanaged.passUnretained(self).toOpaque())
    guard AudioUnitSetProperty(instance, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input,
            0, &format, UInt32(MemoryLayout<AudioStreamBasicDescription>.size)) == noErr,
          AudioUnitSetProperty(instance, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input,
            0, &callback, UInt32(MemoryLayout<AURenderCallbackStruct>.size)) == noErr,
          AudioUnitInitialize(instance) == noErr, isolated else { throw PlaybackError3.streams }
  }

  func begin() throws {
    guard let unit, isolated else { throw PlaybackError3.isolation }
    let status = AudioOutputUnitStart(unit)
    guard status == noErr else { throw PlaybackError3.start(status) }
    guard isolated else { throw PlaybackError3.isolation }
  }

  func stop() {
    if let unit {
      AudioOutputUnitStop(unit)
      AudioUnitUninitialize(unit)
      AudioComponentInstanceDispose(unit)
      self.unit = nil
    }
  }
}
#endif
