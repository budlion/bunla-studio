#if os(macOS)
import AudioToolbox
import CoreAudio
import SwiftUI

/// The macOS default output is independent of the console routes and their undo history.
struct SystemVolumeValue3: Equatable, Sendable {
  struct Target: Equatable, Sendable {
    let device: AudioDeviceID
    let uid: String
    let selector: AudioObjectPropertySelector
  }
  let device: AudioDeviceID
  let name: String
  let muted: Bool
  private(set) var level: Float?
  private(set) var target: Target?

  static let unavailable = Self(device: kAudioObjectUnknown, uid: "", name: "", muted: false) { _ in nil }

  init(device: AudioDeviceID, uid: String, name: String, muted: Bool,
       control: (AudioObjectPropertySelector) -> (Float, Bool)?) {
    self.device = device
    self.name = name
    self.muted = muted
    guard device != kAudioObjectUnknown, !uid.isEmpty else { return }
    // The virtual control preserves channel balance on interfaces without a scalar main.
    for selector in [kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioDevicePropertyVolumeScalar] {
      guard let (value, writable) = control(selector), (0...1).contains(value) else { continue }
      if level == nil { level = value }
      if writable {
        level = value
        target = Target(device: device, uid: uid, selector: selector)
        return
      }
    }
  }
}

struct SystemVolumeGesture3 {
  struct Command: Equatable, Sendable {
    let target: SystemVolumeValue3.Target
    let value: Float

    func apply(read: () -> SystemVolumeValue3, write: (SystemVolumeValue3.Target, Float) -> Bool) -> Bool {
      (0...1).contains(value) && read().target == target && write(target, value)
    }
  }

  private var origin: SystemVolumeValue3.Target?
  mutating func drag(_ active: Bool, current: SystemVolumeValue3) {
    origin = active ? current.target : nil
  }

  func command(_ value: Double, current: SystemVolumeValue3) -> Command? {
    guard (0...1).contains(value), let target = current.target,
      origin == nil || origin == target else { return nil }
    return Command(target: target, value: Float(value))
  }
}

/// Serialize HAL access off the main actor. Only an explicit slider edit reaches write().
private actor SystemVolumeHAL3 {
  private static let system = AudioObjectID(kAudioObjectSystemObject)
  private static let primary = kAudioHardwarePropertyDefaultOutputDevice

  private static func address(_ key: AudioObjectPropertySelector,
                              _ element: AudioObjectPropertyElement = kAudioObjectPropertyElementMain)
    -> AudioObjectPropertyAddress {
    let global = key == primary || key == kAudioDevicePropertyDeviceUID || key == kAudioObjectPropertyName
    return AudioObjectPropertyAddress(mSelector: key,
      mScope: global ? kAudioObjectPropertyScopeGlobal : kAudioDevicePropertyScopeOutput, mElement: element)
  }

  #if BANDROOM_TESTING
  private var simulated: Float = 0.64
  func read() -> SystemVolumeValue3 {
    SystemVolumeValue3(device: 1, uid: "test.output", name: "Studio headphones", muted: false) { _ in (simulated, true) }
  }
  private func write(_ target: SystemVolumeValue3.Target, _ value: Float) -> Bool {
    simulated = value
    return true
  }
  #else
  private func property<T>(_ id: AudioObjectID, _ key: AudioObjectPropertySelector,
                           _ initial: T, channel: UInt32 = 0) -> T? {
    var a = Self.address(key, channel)
    var value = initial
    var size = UInt32(MemoryLayout<T>.size)
    let status = withUnsafeMutableBytes(of: &value) {
      AudioObjectGetPropertyData(id, &a, 0, nil, &size, $0.baseAddress!)
    }
    return status == noErr && size == MemoryLayout<T>.size ? value : nil
  }

  func read() -> SystemVolumeValue3 {
    guard let id = property(Self.system, Self.primary, AudioDeviceID(0)), id != kAudioObjectUnknown else {
      return .unavailable
    }
    func text(_ key: AudioObjectPropertySelector) -> String {
      let empty: Unmanaged<CFString>? = nil
      return (property(id, key, empty) ?? nil)?.takeRetainedValue() as String? ?? ""
    }
    func mute(_ channel: UInt32) -> Bool? {
      property(id, kAudioDevicePropertyMute, UInt32(0), channel: channel).map { $0 != 0 }
    }
    let muted = mute(0) ?? (mute(1) == true && mute(2) == true)
    return SystemVolumeValue3(device: id, uid: text(kAudioDevicePropertyDeviceUID),
      name: text(kAudioObjectPropertyName), muted: muted) { key in
        guard let level = property(id, key, Float(0)) else { return nil }
        var a = Self.address(key)
        var writable: DarwinBoolean = false
        return (level, AudioObjectIsPropertySettable(id, &a, &writable) == noErr && writable.boolValue)
      }
  }

  private func write(_ target: SystemVolumeValue3.Target, _ value: Float) -> Bool {
    var a = Self.address(target.selector)
    var level = value
    return AudioObjectSetPropertyData(target.device, &a, 0, nil, UInt32(MemoryLayout<Float>.size), &level) == noErr
  }
  #endif

  func apply(_ command: SystemVolumeGesture3.Command) -> Bool {
    !Task.isCancelled && command.apply(read: read, write: write)
  }

  /// Listen to keyboard and Control Center changes without intercepting key events.
  /// Some interfaces only report changes on individual output channels.
  static func changes(_ device: AudioDeviceID) -> AsyncStream<Void> {
    AsyncStream(bufferingPolicy: .bufferingNewest(1)) { continuation in
      #if !BANDROOM_TESTING
      let queue = DispatchQueue(label: "app.bunla-studio.system-volume")
      let notify: AudioObjectPropertyListenerBlock = { _, _ in continuation.yield(()) }
      var entries = [(system, address(primary))]
      if device != kAudioObjectUnknown {
        entries.append((device, address(kAudioHardwareServiceDeviceProperty_VirtualMainVolume)))
        for key in [kAudioDevicePropertyVolumeScalar, kAudioDevicePropertyMute] {
          entries.append((device, address(key, kAudioObjectPropertyElementWildcard)))
        }
      }
      let installed = entries.filter { id, property in
        var a = property
        return AudioObjectAddPropertyListenerBlock(id, &a, queue, notify) == noErr
      }
      // Recover on drivers that omit notifications or after an audio service restart.
      let timer = DispatchSource.makeTimerSource(queue: queue)
      timer.setEventHandler { continuation.yield(()) }
      timer.schedule(deadline: .now() + 2, repeating: 2, leeway: .milliseconds(200))
      timer.activate()
      continuation.onTermination = { _ in
        timer.cancel()
        for (id, property) in installed {
          var a = property
          AudioObjectRemovePropertyListenerBlock(id, &a, queue, notify)
        }
      }
      #endif
      continuation.yield(())
    }
  }
}

struct SystemVolume3: View {
  @Environment(\.studioSkin) private var skin
  @State private var io = SystemVolumeHAL3()
  @State private var output = SystemVolumeValue3.unavailable
  @State private var gesture = SystemVolumeGesture3()
  @State private var pending: SystemVolumeGesture3.Command?
  @State private var refused = false
  private var value: Double { Double(pending?.value ?? output.level ?? 0) }
  private var label: String { tr("系统音量", "System volume") }
  private var help: String {
    if output.device == kAudioObjectUnknown { return tr("没有默认输出设备", "No default output") }
    if refused { return output.name + tr(" · 无法更改音量", " · Could not change volume") }
    if output.target == nil { return output.name + tr(" · 请使用设备调节音量", " · Adjust volume on the device") }
    return output.name + (output.muted ? tr(" · 系统已静音", " · System muted") : " · " + label)
  }

  var body: some View {
    HStack(spacing: 5) {
      Image(systemName: output.muted || value == 0 ? "speaker.slash.fill" : "speaker.wave.2.fill")
        .frame(width: 15).accessibilityHidden(true)
      Text(tr("系统", "System")).fixedSize()
      Slider(value: Binding(get: { value }, set: { newValue in
        if let edit = gesture.command(newValue, current: output) { pending = edit }
      }), in: 0...1, onEditingChanged: { gesture.drag($0, current: output) })
        .controlSize(.small).tint(skin.audioTint).disabled(output.target == nil)
        .accessibilityLabel(label).accessibilityHint(help).accessibilityIdentifier("audio.system.volume")
      Text(refused ? "!" : output.level == nil ? "—" : "\(Int((value * 100).rounded()))%")
        .monospacedDigit().frame(width: 35, alignment: .trailing)
        .foregroundStyle(refused ? skin.accent : skin.text)
    }.font(.system(size: 11, weight: .medium)).foregroundStyle(skin.muted)
      .frame(height: 26).help(help)
      .task(id: output.device) {
        for await _ in SystemVolumeHAL3.changes(output.device) {
          guard pending == nil else { continue }
          let latest = await io.read()
          guard !Task.isCancelled, pending == nil else { continue }
          if latest != output { output = latest; refused = false }
        }
      }
      .task(id: pending) {
        guard let edit = pending else { return }
        let accepted = await io.apply(edit)
        let latest = await io.read()
        guard !Task.isCancelled, pending == edit else { return }
        output = latest
        refused = !accepted && latest.target == edit.target
        pending = nil
      }
      .onDisappear { pending = nil; gesture = SystemVolumeGesture3() }
  }
}
#endif
