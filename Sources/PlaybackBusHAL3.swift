#if os(macOS)
import CoreAudio
import Foundation

/// Additional destinations live only in the open mixer. A primary output
/// remains the existing saved choice. Neither selection authorizes playback.
struct PlaybackBusDestination3: Codable, Hashable, Sendable {
  let uid: String
  let pair: Int
}

struct PlaybackBusPlan3: Sendable {
  struct Device: Sendable {
    let uid: String
    let object: AudioDeviceID
    let channels: Int
    let rate: Double
    var pairs: [Int]
    var trims: [Int: SIMD2<Float>]

    func matches(_ port: AudioPort3?) -> Bool {
      guard let port else { return false }
      return port.id == uid && port.objectID == object && port.sampleRate == rate && port.channels == channels
    }
  }
  let devices: [Device]

  init(_ destinations: [PlaybackBusDestination3], resolve: (String) -> AudioPort3?,
       trims: (String) -> OutputTrims3, levels: [PlaybackBusDestination3: AppOutputLevel3] = [:]) throws {
    guard (1...PlaybackBusMixer3.maximumDestinations).contains(destinations.count),
          Set(destinations).count == destinations.count else { throw PlaybackError3.streams }
    var groups = [Device]()
    for target in destinations {
      guard DevicePreferences3.eligible(target.uid), let port = resolve(target.uid),
            port.id == target.uid, port.objectID != kAudioObjectUnknown,
            (32_000...192_000).contains(port.sampleRate), (2...128).contains(port.channels),
            (0..<48).contains(target.pair), (target.pair + 1) * 2 <= port.channels else {
        throw PlaybackError3.output
      }
      let gain = trims(target.uid).gains(target.pair) * (levels[target]?.multiplier ?? 1)
      if let i = groups.firstIndex(where: { $0.uid == target.uid }) {
        guard groups[i].matches(port) else { throw PlaybackError3.output }
        groups[i].pairs.append(target.pair)
        groups[i].trims[target.pair] = gain
      } else {
        guard !groups.contains(where: { $0.object == port.objectID }) else { throw PlaybackError3.output }
        groups.append(.init(uid: port.id, object: port.objectID, channels: port.channels, rate: port.sampleRate,
                            pairs: [target.pair], trims: [target.pair: gain]))
      }
    }
    devices = groups
  }
}

/// Pinned hardware and stream layout. Read only on control/watchdog queues.
struct PlaybackBusHardware3: Sendable {
  let target: PlaybackBusPlan3.Device
  let streams: [AudioObjectID]
  let formats: [AudioObjectID: AudioStreamBasicDescription]

  @available(macOS 14.2, *)
  init(_ target: PlaybackBusPlan3.Device) throws {
    self.target = target
    guard let streams = PlaybackHAL3.ids(target.object, kAudioDevicePropertyStreams, kAudioDevicePropertyScopeOutput),
          !streams.isEmpty, streams.count <= target.channels, Set(streams).count == streams.count else {
      throw PlaybackError3.streams
    }
    self.streams = streams
    var formats = [AudioObjectID: AudioStreamBasicDescription]()
    for id in streams {
      guard let format = PlaybackHAL3.read(id, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription()),
            format.mSampleRate == target.rate, (1...128).contains(format.mChannelsPerFrame) else {
        throw PlaybackError3.streams
      }
      formats[id] = format
    }
    self.formats = formats
    guard valid() else { throw PlaybackError3.output }
  }

  @available(macOS 14.2, *)
  func valid() -> Bool {
    let id = target.object
    guard PlaybackHAL3.read(id, kAudioDevicePropertyDeviceIsAlive, UInt32(0)) == 1,
          PlaybackHAL3.text(id, kAudioDevicePropertyDeviceUID) == target.uid,
          PlaybackHAL3.read(id, kAudioDevicePropertyNominalSampleRate, Double(0)) == target.rate,
          PlaybackHAL3.ids(id, kAudioDevicePropertyStreams, kAudioDevicePropertyScopeOutput) == streams
    else { return false }
    var start: UInt32 = 1
    for stream in streams {
      guard let expected = formats[stream],
            let format = PlaybackHAL3.read(stream, kAudioStreamPropertyVirtualFormat, AudioStreamBasicDescription()),
            PlaybackHAL3.matches(format, expected),
            PlaybackHAL3.read(stream, kAudioStreamPropertyStartingChannel, UInt32(0)) == start else { return false }
      start += format.mChannelsPerFrame
    }
    return start == UInt32(target.channels + 1)
  }
}

/// A desk owns one control queue for all shared routes. The original direct
/// route still has its private queue. No hardware dictionary is read on HAL.
final class PlaybackBusHub3: @unchecked Sendable {
  let queue = DispatchQueue(label: "app.bunla-studio.playback.destinations")
  fileprivate var devices = [String: Device]()
  private let queueKey = DispatchSpecificKey<Bool>()
  init() { queue.setSpecific(key: queueKey, value: true) }
  fileprivate var onQueue: Bool { DispatchQueue.getSpecific(key: queueKey) == true }

  fileprivate final class Device: @unchecked Sendable {
    let hardware: PlaybackBusHardware3
    let mixer: PlaybackBusMixer3
    let output: PlaybackOutputUnit3
    let fault: DispatchSourceUserDataAdd
    var members = [ObjectIdentifier: DispatchSourceUserDataAdd]()
    var running = false

    @available(macOS 14.2, *)
    init(_ target: PlaybackBusPlan3.Device, queue: DispatchQueue) throws {
      hardware = try PlaybackBusHardware3(target)
      let mixer = PlaybackBusMixer3(channels: target.channels, rate: target.rate)
      self.mixer = mixer
      fault = DispatchSource.makeUserDataAddSource(queue: queue)
      output = PlaybackOutputUnit3(device: target.object, channels: target.channels, outputRate: target.rate,
        fault: fault) { data, frames in mixer.fill(data, frames: frames) }
      fault.setEventHandler { [weak self] in
        guard let self else { return }
        fault.cancel()
        for signal in members.values { signal.add(data: 1) }
      }
      fault.activate()
      do { try output.prepare() }
      catch { stop(); throw error }
    }

    func stop() {
      fault.cancel()
      output.stop()
    }
  }
}

final class PlaybackBusRoute3: @unchecked Sendable {
  let plan: PlaybackBusPlan3
  let hub: PlaybackBusHub3
  let raw = PlaybackBusPlanes3()
  let gate = PlaybackBusGate3(active: false)
  private var limited: Bool
  private struct Link {
    let device: PlaybackBusHub3.Device
    let pipe: PlaybackBusPipe3
  }
  // Frozen before AudioDeviceStart. Retired only after the tap stops.
  private var links = [Link]()
  var hardware: [PlaybackBusHardware3] { links.map { $0.device.hardware } }

  init(plan: PlaybackBusPlan3, hub: PlaybackBusHub3, limiter: Bool) {
    self.plan = plan
    self.hub = hub
    limited = limiter
  }

  @available(macOS 14.2, *)
  func prepare(inputRate: Double, fault: DispatchSourceUserDataAdd) throws {
    dispatchPrecondition(condition: .onQueue(hub.queue))
    guard links.isEmpty, (32_000...192_000).contains(inputRate) else { throw PlaybackError3.streams }
    do {
      for target in plan.devices {
        let device: PlaybackBusHub3.Device
        if let existing = hub.devices[target.uid] {
          let pinned = existing.hardware.target
          guard pinned.object == target.object, pinned.channels == target.channels, pinned.rate == target.rate,
                existing.hardware.valid(), !existing.fault.isCancelled else { throw PlaybackError3.interrupted }
          device = existing
        } else {
          guard !hub.devices.values.contains(where: { $0.hardware.target.object == target.object }) else {
            throw PlaybackError3.output
          }
          device = try PlaybackBusHub3.Device(target, queue: hub.queue)
        }
        let pipe = PlaybackBusPipe3(gate: gate, pairs: target.pairs, inputRate: inputRate, outputRate: target.rate)
        guard device.mixer.attach(pipe, trims: target.trims, limiter: limited) else {
          if device.members.isEmpty { device.stop() }
          throw PlaybackError3.busy
        }
        hub.devices[target.uid] = device
        device.members[ObjectIdentifier(pipe)] = fault
        links.append(.init(device: device, pipe: pipe))
      }
    } catch {
      stop()
      throw error
    }
  }

  @available(macOS 14.2, *)
  func begin() throws {
    dispatchPrecondition(condition: .onQueue(hub.queue))
    guard links.count == plan.devices.count else { throw PlaybackError3.output }
    for link in links {
      let device = link.device
      if !device.running {
        try device.output.begin()
        device.running = true
      }
      guard !device.fault.isCancelled, device.output.isolated, device.hardware.valid() else {
        throw PlaybackError3.interrupted
      }
    }
  }

  func stop() {
    // Normal teardown is synchronous. AppPlayback3 also stops in deinit,
    // which may run on another thread if the host disappears unexpectedly.
    gate.retire()
    if !hub.onQueue {
      hub.queue.async { [self] in stop() }
      return
    }
    for link in links.reversed() {
      let device = link.device
      device.mixer.detach(link.pipe)
      device.members[ObjectIdentifier(link.pipe)] = nil
      if device.members.isEmpty {
        device.stop()
        hub.devices[device.hardware.target.uid] = nil
      }
    }
    links.removeAll()
  }

  func setLimiter(_ enabled: Bool) {
    dispatchPrecondition(condition: .onQueue(hub.queue))
    guard limited != enabled else { return }
    limited = enabled
    for link in links { link.device.mixer.setLimiter(enabled) }
  }

  func updateTrims(_ values: [String: OutputTrims3], levels: [PlaybackBusDestination3: AppOutputLevel3]) {
    hub.queue.async { [self] in
      for link in links {
        guard let trim = values[link.device.hardware.target.uid] else { continue }
        for pair in link.pipe.pairs {
          let key = PlaybackBusDestination3(uid: link.device.hardware.target.uid, pair: pair)
          link.device.mixer.setTrim(pair, trim.gains(pair) * (levels[key]?.multiplier ?? 1))
        }
      }
    }
  }

  /// Called only by this app's tap. A full destination fails the whole route.
  func send(frames: Int, at stamp: UInt64) -> Bool {
    guard (1...PlaybackBusPlanes3.capacity).contains(frames) else { return false }
    guard let generation = gate.generation(at: stamp) else { return true }
    let (l, r) = raw.planes(frames)
    for link in links {
      if !link.pipe.fifo.push(l, r, generation: generation) { return false }
    }
    return true
  }
}
#endif
