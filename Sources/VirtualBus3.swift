#if os(macOS)
import AudioToolbox
import CoreAudio
import Foundation

/// The host owns the routing lease and serializes start/stop. This sender
/// targets only the optional virtual device, never a default output.
final class VirtualBus3: @unchecked Sendable {
  static let uid = "app.bunla-studio.virtualbus.v1"
  static var installed: Bool { destination() != nil }
  typealias Render = @Sendable (UnsafeMutableBufferPointer<Float>, UnsafeMutableBufferPointer<Float>) -> Void

  private static func destination() -> AudioDeviceID? {
    var address = AudioObjectPropertyAddress(
      mSelector: kAudioHardwarePropertyTranslateUIDToDevice,
      mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    let key = uid as CFString
    var device = AudioDeviceID(kAudioObjectUnknown)
    var size = UInt32(MemoryLayout<AudioDeviceID>.size)
    let status = withExtendedLifetime(key) {
      var name = Unmanaged.passUnretained(key)
      return AudioObjectGetPropertyData(
        AudioObjectID(kAudioObjectSystemObject), &address, UInt32(MemoryLayout<CFString>.size),
        &name, &size, &device)
    }
    guard status == noErr, device != kAudioObjectUnknown else { return nil }
    var value: Unmanaged<CFString>?
    address.mSelector = kAudioDevicePropertyModelUID
    size = UInt32(MemoryLayout<CFString>.size)
    guard AudioObjectGetPropertyData(device, &address, 0, nil, &size, &value) == noErr,
      let model = value?.takeRetainedValue(), model as String == "app.bunla-studio.virtualbus.stereo48"
    else { return nil }
    address.mSelector = kAudioDevicePropertyDeviceIsAlive
    var alive: UInt32 = 0
    size = UInt32(MemoryLayout<UInt32>.size)
    guard AudioObjectGetPropertyData(device, &address, 0, nil, &size, &alive) == noErr,
      alive == 1 else { return nil }
    return device
  }

  /// Keep the callback alive until HAL has stopped. Signal a failure once,
  /// off the render thread, if the device is lost or no longer pulls audio.
  private final class Output: @unchecked Sendable {
    let render: Render
    let pulses: DispatchSourceUserDataAdd
    let watchdog: DispatchSourceTimer
    private var active = false

    init(device: AudioDeviceID, render: @escaping Render, failed: @escaping @Sendable (String) -> Void) {
      self.render = render
      let queue = DispatchQueue(label: "app.bunla-studio.virtualbus.health")
      pulses = DispatchSource.makeUserDataAddSource(queue: queue)
      watchdog = DispatchSource.makeTimerSource(queue: queue)
      let message = tr("虚拟总线已中断，请检查设备后重新连接。",
                       "Virtual bus interrupted. Check the device and reconnect.")
      pulses.setEventHandler { [weak self] in self?.active = true }
      watchdog.setEventHandler { [weak self] in
        guard let self, !self.watchdog.isCancelled else { return }
        if !self.active || destination() != device {
          guard !self.watchdog.isCancelled else { return }
          self.watchdog.cancel()
          failed(message)
        }
        self.active = false
      }
      pulses.activate()
      watchdog.activate()
    }

    static func fill(
      _ list: UnsafeMutablePointer<AudioBufferList>, count: Int, render: Render
    ) -> OSStatus {
      let buffers = UnsafeMutableAudioBufferListPointer(list)
      guard count > 0, count <= 16384, buffers.count == 2,
        buffers[0].mNumberChannels == 1, buffers[1].mNumberChannels == 1,
        Int(buffers[0].mDataByteSize) >= count * 4, Int(buffers[1].mDataByteSize) >= count * 4,
        let left = buffers[0].mData, let right = buffers[1].mData
      else { return kAudio_ParamError }
      render(UnsafeMutableBufferPointer(start: left.assumingMemoryBound(to: Float.self), count: count),
             UnsafeMutableBufferPointer(start: right.assumingMemoryBound(to: Float.self), count: count))
      return noErr
    }
  }

  private var unit: AudioUnit?
  private var output: Output?

  func start(render: @escaping Render, failed: @escaping @Sendable (String) -> Void) throws {
    stop()
    let unavailable = OpusError(tr("无法连接 Bunla Virtual Bus。请检查虚拟设备后重试。",
                                  "Bunla Virtual Bus is unavailable. Check the virtual device and retry."))
    var description = AudioComponentDescription(
      componentType: kAudioUnitType_Output, componentSubType: kAudioUnitSubType_HALOutput,
      componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0)
    var instance: AudioUnit?
    guard let device = Self.destination(), let component = AudioComponentFindNext(nil, &description),
      AudioComponentInstanceNew(component, &instance) == noErr, let instance
    else { throw unavailable }
    unit = instance
    var ready = false
    defer { if !ready { stop() } }
    var disabled: UInt32 = 0
    var enabled: UInt32 = 1
    var chosen = device
    var format = AudioStreamBasicDescription(
      mSampleRate: 48000, mFormatID: kAudioFormatLinearPCM,
      mFormatFlags: kAudioFormatFlagsNativeFloatPacked | kAudioFormatFlagIsNonInterleaved,
      mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2,
      mBitsPerChannel: 32, mReserved: 0)
    guard AudioUnitSetProperty(instance, kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Input,
            1, &disabled, 4) == noErr,
      AudioUnitSetProperty(instance, kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Output,
            0, &enabled, 4) == noErr,
      AudioUnitSetProperty(instance, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global,
            0, &chosen, 4) == noErr,
      AudioUnitSetProperty(instance, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input,
            0, &format, UInt32(MemoryLayout<AudioStreamBasicDescription>.size)) == noErr
    else { throw unavailable }

    let context = Output(device: device, render: render, failed: failed)
    output = context
    var callback = AURenderCallbackStruct(inputProc: { ref, _, _, _, frames, data in
      guard let data else { return kAudio_ParamError }
      let target = Unmanaged<Output>.fromOpaque(ref).takeUnretainedValue()
      let status = Output.fill(data, count: Int(frames), render: target.render)
      if status == noErr { target.pulses.add(data: 1) }
      return status
    }, inputProcRefCon: Unmanaged.passUnretained(context).toOpaque())
    var current = AudioDeviceID(kAudioObjectUnknown)
    var size: UInt32 = 4
    guard AudioUnitSetProperty(instance, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input,
            0, &callback, UInt32(MemoryLayout<AURenderCallbackStruct>.size)) == noErr,
      AudioUnitInitialize(instance) == noErr,
      AudioUnitGetProperty(instance, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global,
            0, &current, &size) == noErr, current == device, Self.destination() == device,
      AudioOutputUnitStart(instance) == noErr else { throw unavailable }
    context.watchdog.schedule(deadline: .now() + 2, repeating: 1)
    ready = true
  }

  func stop() {
    output?.watchdog.cancel()
    if let unit {
      AudioOutputUnitStop(unit)
      AudioUnitUninitialize(unit)
      AudioComponentInstanceDispose(unit)
      self.unit = nil
    }
    output?.pulses.cancel()
    output = nil
  }

  deinit { stop() }
}
#endif
