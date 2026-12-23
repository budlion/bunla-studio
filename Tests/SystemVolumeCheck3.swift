#if os(macOS)
import AudioToolbox
import CoreAudio

/// Synthetic HAL values only. Never change the developer's output or level.
enum SystemVolumeCheck3 {
  static func run(_ check: (Bool, String) throws -> Void) throws {
    let main = kAudioHardwareServiceDeviceProperty_VirtualMainVolume
    let scalar = kAudioDevicePropertyVolumeScalar
    func sample(_ id: AudioDeviceID = 1, _ uid: String = "A", _ level: Float = 0.65,
                writable: Bool = true, selector: AudioObjectPropertySelector = kAudioHardwareServiceDeviceProperty_VirtualMainVolume,
                muted: Bool = false) -> SystemVolumeValue3 {
      SystemVolumeValue3(device: id, uid: uid, name: "Fixture", muted: muted) {
        $0 == selector ? (level, writable) : nil
      }
    }
    var output = sample()
    var writes = [Float]()
    func write(_ target: SystemVolumeValue3.Target, _ level: Float) -> Bool {
      writes.append(level)
      output = sample(1, "A", level)
      return true
    }
    var gesture = SystemVolumeGesture3()
    try check(output.target?.selector == main && output.level == 0.65,
      "System volume reads the virtual main level without writing on startup")
    gesture.drag(true, current: output)
    let command = gesture.command(0.35, current: output)
    try check(command?.apply(read: { output }, write: write) == true && output.level == 0.35 && writes.count == 1,
      "Dragging the Mac slider writes the selected default output once")
    output = sample(1, "A", 0.25, muted: true)
    try check(output.level == 0.25 && output.muted && writes.count == 1,
      "Keyboard volume and mute changes have no write-back")
    output = sample(1, "B")
    try check(gesture.command(0.99, current: output) == nil
      && command?.apply(read: { output }, write: write) == false && writes.count == 1,
      "A device UID change during drag rejects both new and queued writes even if the HAL ID is reused")
    gesture.drag(false, current: output)
    try check(gesture.command(0.4, current: output)?.target.uid == "B",
      "A fresh edit can target the replacement output")
    for state in [sample(2), sample(writable: false), sample(selector: scalar), sample(1, "A", .nan), .unavailable] {
      try check(command?.apply(read: { state }, write: write) == false && writes.count == 1,
        "System level writes recheck device, property and availability")
    }
    try check(sample(selector: scalar).target?.selector == scalar
      && sample(writable: false).level != nil && sample(writable: false).target == nil
      && sample(1, "A", .infinity).level == nil && sample(1, "A", -1).level == nil,
      "A scalar main is a fallback, read-only levels remain visible, invalid levels are unavailable")
    try check(gesture.command(Double.nan, current: sample()) == nil
      && gesture.command(1.01, current: sample()) == nil
      && gesture.command(0.3, current: sample(writable: false)) == nil
      && command?.apply(read: { sample() }, write: { _, _ in false }) == false,
      "Bad slider values, fixed-volume outputs and rejected HAL writes cannot report success")
  }
}
#endif
