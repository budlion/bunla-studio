#if os(macOS)
import CoreAudio
import Foundation
import os

/// Control-side output trim model: 96 physical channels, 48 adjacent pairs. No hardware access.
struct OutputTrims3: Codable, Equatable, Sendable {
  static let channelCount = 96                         // physical channels 0...95
  static let pairCount = channelCount / 2              // pair = channel / 2, so 0...47
  static let range: ClosedRange<Double> = -60.0...0.0  // trim limits in dB; 0 dB = unity

  private var trims = [Double](repeating: 0, count: OutputTrims3.channelCount)
  private var pairs = [Bool](repeating: true, count: OutputTrims3.pairCount)
  private(set) var allLinked = false

  init() {}

  /// Check after decoding: Codable is synthesized, so decoded data may have
  /// wrong array sizes or out-of-range / non-finite values.
  var valid: Bool {
    trims.count == Self.channelCount && pairs.count == Self.pairCount
      && trims.allSatisfy { $0.isFinite && Self.range.contains($0) }
  }

  /// Trim in dB for a channel; an out-of-range index reads as unity (0 dB).
  func db(_ channel: Int) -> Double {
    // Bound by both the constant and the real array size (decoded data may be short).
    channel >= 0 && channel < min(trims.count, Self.channelCount) ? trims[channel] : 0
  }

  /// Link state of an adjacent pair; an out-of-range pair reads as unlinked.
  func linked(_ pair: Int) -> Bool {
    pair >= 0 && pair < min(pairs.count, Self.pairCount) && pairs[pair]
  }

  /// nil targets the all-channels link and sets it to `enabled`; per-pair flags are kept.
  /// Linking never moves any trim, so existing relative offsets are preserved.
  mutating func link(_ pair: Int?, enabled: Bool) {
    guard valid else { return }                      // never mutate a bad decoded state
    guard let pair else { allLinked = enabled; return }
    guard pair >= 0, pair < Self.pairCount else { return } // invalid pair: no change
    pairs[pair] = enabled
  }

  /// Moves `channel` toward `db`. `count` is the number of active channels (1...96);
  /// linked channels move by the same delta so their offsets in dB are preserved.
  mutating func trim(_ channel: Int, db: Double, count: Int) {
    // No change on invalid state, non-finite target, bad count or channel outside 0..<count.
    guard valid, db.isFinite, count >= 1, count <= Self.channelCount,
        channel >= 0, channel < count else { return }
    let last = count - 1
    let group: ClosedRange<Int>
    if allLinked {
      group = 0...last                             // every active channel, incl. an odd final one
    } else if pairs[channel / 2] {
      let first = channel / 2 * 2
      // With an odd count the final channel has no active partner: the group is just itself.
      group = first...min(first + 1, last)
    } else {
      group = channel...channel
    }
    let slice = trims[group]
    guard let lowest = slice.min(), let highest = slice.max() else { return }
    // Clamp the common delta so the lowest member stays >= -60 and the highest <= 0.
    // The target channel is in the group, so an out-of-range `db` is limited here too.
    let delta = min(max(db - trims[channel], Self.range.lowerBound - lowest),
            Self.range.upperBound - highest)
    for i in group {
      // Per-channel clamp only absorbs floating-point rounding at the limits.
      trims[i] = min(max(trims[i] + delta, Self.range.lowerBound), Self.range.upperBound)
    }
  }
}

#if !BANDROOM_TESTING
enum SystemOutputWriter3 {
  private static let systemObject = AudioObjectID(kAudioObjectSystemObject)
  private static let defaultOutputAddress = AudioObjectPropertyAddress(
    mSelector: AudioObjectPropertySelector(kAudioHardwarePropertyDefaultOutputDevice),
    mScope: AudioObjectPropertyScope(kAudioObjectPropertyScopeGlobal),
    mElement: AudioObjectPropertyElement(kAudioObjectPropertyElementMain)
  )

  static func current() -> AudioDeviceID? {
    var address = defaultOutputAddress
    var deviceID = AudioDeviceID(kAudioObjectUnknown)
    var size = UInt32(MemoryLayout<AudioDeviceID>.size)
    let status = AudioObjectGetPropertyData(systemObject, &address, 0, nil, &size, &deviceID)
    guard status == OSStatus(noErr), size == UInt32(MemoryLayout<AudioDeviceID>.size),
        deviceID != AudioDeviceID(kAudioObjectUnknown) else { return nil }
    return deviceID
  }

  static func choose(_ uid: String, ports: [AudioPort3]) -> Bool {
    guard !uid.isEmpty,
        let target = AudioPort3.outputs().first(where: { port in
          port.id == uid && port.channels >= 2 &&
          port.objectID != AudioDeviceID(kAudioObjectUnknown) &&
          ports.contains { $0.id == uid && $0.channels >= 2 && $0.objectID == port.objectID }
        }), isAlive(target.objectID) else { return false }
    if current() == target.objectID { return true }
    var address = defaultOutputAddress
    var settable: DarwinBoolean = false
    guard AudioObjectIsPropertySettable(systemObject, &address, &settable) == OSStatus(noErr),
        settable.boolValue else { return false }
    var deviceID = target.objectID
    let size = UInt32(MemoryLayout<AudioDeviceID>.size)
    guard !Task.isCancelled,
      AudioObjectSetPropertyData(systemObject, &address, 0, nil, size, &deviceID) == noErr else { return false }
    // Some USB drivers notify listeners before the new default can be read back.
    for _ in 0..<10 {
      if current() == target.objectID { return true }
      guard !Task.isCancelled else { return false }
      Thread.sleep(forTimeInterval: 0.02)
    }
    return current() == target.objectID
  }

  private static func isAlive(_ deviceID: AudioDeviceID) -> Bool {
    var address = AudioObjectPropertyAddress(
      mSelector: AudioObjectPropertySelector(kAudioDevicePropertyDeviceIsAlive),
      mScope: AudioObjectPropertyScope(kAudioObjectPropertyScopeGlobal),
      mElement: AudioObjectPropertyElement(kAudioObjectPropertyElementMain)
    )
    var alive: UInt32 = 0
    var size = UInt32(MemoryLayout<UInt32>.size)
    let status = AudioObjectGetPropertyData(deviceID, &address, 0, nil, &size, &alive)
    return status == OSStatus(noErr) && size == UInt32(MemoryLayout<UInt32>.size) && alive != 0
  }
}
#endif

struct PreferredOutput3: Codable, Equatable, Identifiable {
  let id: String
  let name: String
}

/// Only the workspace owner edits this file. A preference is never permission
/// to create a tap. Missing outputs stay in their original positions.
struct DevicePreferences3: Codable, Equatable {
  var version = 1
  var order = [PreferredOutput3]()
  var system = false
  var channels = [String: OutputTrims3]()

  static func eligible(_ id: String) -> Bool {
    AppPlayback3.allowsOutput(id) && id.utf8.count <= 512 && id.rangeOfCharacter(from: .controlCharacters) == nil
  }

  var valid: Bool {
    version == 1 && order.count <= 64 && channels.count <= 128 &&
      Set(order.map(\.id)).count == order.count &&
      order.allSatisfy { Self.eligible($0.id) && $0.name.utf8.count <= 1024 } &&
      channels.allSatisfy { Self.eligible($0.key) && $0.value.valid }
  }

  static func load(_ url: URL) throws -> Self {
    guard FileManager.default.fileExists(atPath: url.path(percentEncoded: false)) else { return Self() }
    let f = try FileHandle(forReadingFrom: url)
    defer { try? f.close() }
    guard let bytes = try f.read(upToCount: 524289), bytes.count <= 524288 else { throw Failure.invalid }
    let next = try JSONDecoder().decode(Self.self, from: bytes)
    guard next.valid else { throw Failure.invalid }
    return next
  }

  func save(_ url: URL, replacing old: Self) throws {
    guard valid, try Self.load(url) == old else { throw Failure.invalid }
    let bytes = try JSONEncoder().encode(self)
    guard bytes.count <= 524288 else { throw Failure.invalid }
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try bytes.write(to: url, options: .atomic)
  }

  func preferred(in ports: [AudioPort3], pair: Int = 0) -> AudioPort3? {
    for item in order {
      if let port = LoopEndpoints3.unique(item.id, in: ports), port.channels >= (pair + 1) * 2 { return port }
    }
    return nil
  }
}

/// Local review state, independent of the live playback order.
struct PriorityDraft3 {
  private struct Mark: Hashable {
    let object: UInt32
    let channels: Int
  }
  private typealias Inventory = [String: [Mark: Int]]
  private static let limit = 64

  private(set) var order: [PreferredOutput3]
  var system: Bool
  private(set) var needsReview = false
  private let originalOrder: [PreferredOutput3]
  private let originalSystem: Bool
  private var inventory: Inventory

  var changed: Bool { order != originalOrder || system != originalSystem }

  init(_ settings: DevicePreferences3, ports: [AudioPort3]) {
    order = settings.order
    system = settings.system
    originalOrder = settings.order
    originalSystem = settings.system
    inventory = Self.scan(ports)
  }

  private static func usable(_ port: AudioPort3) -> Bool {
    port.channels > 1 && DevicePreferences3.eligible(port.id)
  }

  private static func scan(_ ports: [AudioPort3]) -> Inventory {
    var result = Inventory()
    for port in ports where usable(port) {
      let mark = Mark(object: port.objectID, channels: port.channels)
      result[port.id, default: [:]][mark, default: 0] += 1
    }
    return result
  }

  private static func unique(_ entry: [Mark: Int]?) -> Mark? {
    guard let entry = entry, entry.count == 1, let only = entry.first, only.value == 1 else { return nil }
    return only.key
  }

  mutating func refresh(_ ports: [AudioPort3]) {
    let next = Self.scan(ports)
    guard next != inventory else { return }
    inventory = next
    needsReview = true
  }

  mutating func review() {
    needsReview = false
  }

  mutating func move(_ uid: String, to index: Int) {
    guard let from = order.firstIndex(where: { $0.id == uid }),
       order.indices.contains(index), from != index else { return }
    let item = order.remove(at: from)
    order.insert(item, at: index)
  }

  mutating func add(_ port: AudioPort3) {
    let mark = Mark(object: port.objectID, channels: port.channels)
    guard Self.usable(port), order.count < Self.limit,
       !order.contains(where: { $0.id == port.id }),
       Self.unique(inventory[port.id]) == mark else { return }
    order.append(PreferredOutput3(id: port.id, name: port.name))
  }

  mutating func remove(_ uid: String) {
    let before = order.count
    order.removeAll(where: { $0.id == uid })
    if order.count != before && order.isEmpty { system = false }
  }

  func candidate(_ current: DevicePreferences3, ports: [AudioPort3]) -> DevicePreferences3? {
    guard !needsReview, changed, order.count <= Self.limit,
       Set(order.map(\.id)).count == order.count,
       Self.scan(ports) == inventory,
       inventory.values.allSatisfy({ Self.unique($0) != nil }),
       current.order == originalOrder, current.system == originalSystem else { return nil }
    var next = current
    next.order = order
    next.system = system
    return next.valid ? next : nil
  }
}

/// Per-device attenuation on the playback copy only. Control-side conversion
/// keeps pow, dictionary reads and allocation out of the render loop.
final class PlaybackOutputGain3: @unchecked Sendable {
  private let pending = OSAllocatedUnfairLock<SIMD2<Float>?>(initialState: nil)
  private var current: SIMD2<Float>
  private var target: SIMD2<Float>
  private var remaining = 0

  init(_ value: SIMD2<Float>) { current = value; target = value }

  func update(_ value: SIMD2<Float>) { pending.withLock { $0 = value } }

  func process(_ left: UnsafeMutableBufferPointer<Float>, _ right: UnsafeMutableBufferPointer<Float>, rate: Double) {
    if let next = pending.withLockIfAvailable({ value -> SIMD2<Float>? in
      defer { value = nil }
      return value
    }) ?? nil, target != next {
      target = next
      remaining = Int(rate * 0.008)
    }
    if remaining == 0 && current == SIMD2(repeating: 1) { return }
    for i in left.indices {
      if remaining > 0 {
        current += (target - current) / Float(remaining)
        remaining -= 1
      }
      left[i] *= current.x
      right[i] *= current.y
    }
  }
}

extension OutputTrims3 {
  func gains(_ pair: Int) -> SIMD2<Float> {
    SIMD2(Float(pow(10, db(pair * 2) / 20)), Float(pow(10, db(pair * 2 + 1) / 20)))
  }
}

/// Listen to the system list, never the audio callback queue. The owner
/// debounces notification bursts and separately checks rate/label changes.
final class DeviceWatch3 {
  enum Scope: Sendable {
    case inputs, all

    static func forChanges(_ changes: UnsafeBufferPointer<AudioObjectPropertyAddress>) -> Self {
      !changes.isEmpty && changes.allSatisfy { $0.mSelector == kAudioHardwarePropertyDefaultInputDevice }
        ? .inputs : .all
    }
  }

  private let root = AudioObjectID(kAudioObjectSystemObject)
  private var addresses = [AudioObjectPropertyAddress]()
  private let block: AudioObjectPropertyListenerBlock

  init(_ notify: @escaping @MainActor @Sendable (Scope) -> Void) {
    block = { count, addresses in
      let scope = Scope.forChanges(.init(start: addresses, count: Int(count)))
      Task { @MainActor in notify(scope) }
    }
    for key in [kAudioHardwarePropertyDevices, kAudioHardwarePropertyDefaultInputDevice,
                kAudioHardwarePropertyDefaultOutputDevice] {
      var address = AudioObjectPropertyAddress(mSelector: key, mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain)
      if AudioObjectAddPropertyListenerBlock(root, &address, .main, block) == noErr { addresses.append(address) }
    }
  }

  deinit {
    for var address in addresses { AudioObjectRemovePropertyListenerBlock(root, &address, .main, block) }
  }
}
#endif
