#if os(macOS)
import AVFoundation
import Accelerate
import Foundation

/// One take. Input timestamps are mach host ticks for the first 48 kHz frame.
/// A short floating-point history absorbs delivery skew between independent
/// applications and hardware. Older audio goes straight into the WAV allocation.
final class LoopMixer3: @unchecked Sendable {
  private typealias Stereo = SIMD2<Float>
  private static let rate = 48000
  private static let history = 65536
  private static let delay = 3840
  private static let minimum = 4800
  private static let header = 44
  static let maxTakeBytes = 96 * 1024 * 1024

  /// The transport and the recorder use the same whole-frame limit. An
  /// unarmed patch streams through the ring and has no recording deadline.
  static func recordingFrames(armed: Int, seconds: Double, bytes: Int) -> Int? {
    guard armed > 0 else { return nil }
    guard (0.1...900).contains(seconds), bytes >= 0 else { return 0 }
    let timeline = Int((seconds * Double(rate)).rounded(.down))
    let perBus = min(maxTakeBytes, bytes) / armed
    let frames = min(timeline, (perBus - header) / 4)
    return frames >= minimum ? frames : 0
  }

  static func recordingDuration(armed: Int, seconds: Double, bytes: Int) -> Double? {
    recordingFrames(armed: armed, seconds: seconds, bytes: bytes).map { Double($0) / Double(rate) }
  }

  enum InputLevel: Equatable {
    case waiting, stalled, silent, peak(Int)
  }

  /// Preserve channel balance and unity gain up to the last dB of headroom.
  /// Apply only to the complete sum so opposing sources can cancel cleanly.
  @inline(__always) private static func limited(_ sample: Stereo) -> Stereo {
    let peak = max(abs(sample.x), abs(sample.y))
    guard peak > 0.90 else { return sample }
    let excess = peak - 0.90
    return sample * ((0.90 + excess / (1 + 10 * excess)) / peak)
  }

  private final class Lane {
    let bus: LoopBus3
    let ring = UnsafeMutableBufferPointer<Stereo>.allocate(capacity: history)
    private var file: UnsafeMutableRawPointer?
    var first = 0
    var end = 0
    var opened = false

    init(_ bus: LoopBus3, capacity: Int) throws {
      self.bus = bus
      ring.initialize(repeating: .zero)
      if bus.record {
        file = calloc(1, header + capacity * 4)
        guard file != nil else { throw OpusError("Insufficient recording memory.") }
      }
    }
    deinit {
      ring.deinitialize()
      ring.deallocate()
      free(file)
    }

    // Frames outside the history window are immutable. Skip arbitrary gaps
    // in constant time after draining the live window. calloc supplies silence.
    func seal(before frame: Int) {
      guard frame > first else { return }
      let stop = min(frame, end)
      if first < stop {
        let out = file?.advanced(by: header).assumingMemoryBound(to: Int16.self)
        for j in first..<stop {
          let index = j & (history - 1)
          if let out {
            let v = limited(ring[index]) * 32767
            out[2 * j] = Int16(v.x.rounded()).littleEndian
            out[2 * j + 1] = Int16(v.y.rounded()).littleEndian
          }
          ring[index] = .zero
        }
      }
      first = frame
    }

    func finish(frames: Int) throws -> Data {
      seal(before: frames)
      guard let file else { throw OpusError("Missing recording buffer.") }
      let bytes = header + frames * 4
      let prefix = Bounce3.wavHeader(frames: frames, rate: rate, bits: 16)
      guard prefix.count == header else { throw OpusError("Invalid stereo WAV header.") }
      prefix.copyBytes(to: file.assumingMemoryBound(to: UInt8.self), count: header)
      // Shrink short takes before handing ownership to the project.
      let result = realloc(file, bytes) ?? file
      self.file = nil
      return Data(bytesNoCopy: result, count: bytes, deallocator: .free)
    }
  }

  private final class Route {
    let lane: Lane
    var gain: Stereo
    var target: Stereo
    var audibleFrom = 0
    var fx: SendFXInsert3?
    var sideFX: SendFXInsert3?
    let right: Bool
    var partner: Route?
    var follows = false
    private var previousEnd: Int?
    private var fade = 0

    func resetFX() {
      sideFX?.reset()
      resetCommon()
    }

    func resetCommon() {
      fx?.reset()
      fade = 240
      // A side mute clears the shared detector but must not erase the
      // timestamp used to invalidate the other side's tail on a gap.
    }

    // Only the left route drives a shared detector. With side inserts alone
    // each route can run independently, including an unpaired right wire.
    func insert(_ input: UnsafePointer<Float>, other: UnsafePointer<Float>?, at start: Int, count: Int) {
      guard target != .zero || (partner?.target ?? .zero) != .zero else { return }
      let stop = start + count
      lane.seal(before: stop - history)
      let begin = max(start, lane.first, min(audibleFrom, partner?.audibleFrom ?? audibleFrom))
      guard begin < stop else { return }
      if let previousEnd, previousEnd != begin {
        resetFX()
        partner?.sideFX?.reset()
      }
      previousEnd = stop
      lane.opened = true
      lane.end = max(lane.end, stop)
      let second = partner
      let rightTarget = second?.target ?? .zero
      var rightGain = second?.gain ?? .zero
      let ramp = min(240, stop - begin)
      let step = (target - gain) / Float(ramp)
      let rightStep = (rightTarget - rightGain) / Float(ramp)
      let rightStart = second?.audibleFrom ?? Int.max
      let firstFX = sideFX, secondFX = second?.sideFX
      for frame in begin..<stop {
        if frame - begin < ramp { gain += step; rightGain += rightStep }
        let offset = frame - start
        var x = Stereo.zero
        if target != .zero && frame >= audibleFrom {
          let a = input[offset]
          x.x = a.isFinite ? min(64, max(-64, a)) : 0
          if let firstFX { x.x = firstFX.processSide(x.x, right: right) }
        }
        if rightTarget != .zero && frame >= rightStart {
          let b = other?[offset] ?? 0
          x.y = b.isFinite ? min(64, max(-64, b)) : 0
          if let secondFX { x.y = secondFX.processSide(x.y, right: true) }
        }
        var out = fx?.process(x) ?? x
        if fade > 0 { fade -= 1; out *= 1 - Float(fade) / 240 }
        lane.ring[frame & (history - 1)] += gain * out.x + rightGain * out.y
      }
      gain = target
      second?.gain = rightTarget
    }

    init(_ lane: Lane, _ gain: Stereo, cable: LoopCable3) {
      self.lane = lane
      self.gain = gain
      target = gain
      right = cable.supportsFX(.right)
      if let side = cable.sideFX { sideFX = SendFXInsert3(.init(side)) }
    }

    func add(_ input: UnsafePointer<Float>, at start: Int, count: Int) {
      guard target != .zero else { return }
      let stop = start + count
      lane.seal(before: stop - history)
      let begin = max(start, lane.first, audibleFrom)
      guard begin < stop else { return }
      lane.opened = true
      lane.end = max(lane.end, stop)
      let ramp = gain == target ? 0 : min(240, stop - begin)
      let increment = (target - gain) / Float(max(1, ramp))
      var current = gain
      for frame in begin..<stop {
        if frame - begin < ramp { current += increment }
        let value = input[frame - start]
        if value.isFinite {
          lane.ring[frame & (history - 1)] += current * min(64, max(-64, value))
        }
      }
      gain = target
    }
  }

  private final class Feed {
    var routes = [Route]()
    var next: Int?
    var generation: UInt64 = 0
    var peak: Float = 0
    var peakEnd = 0

    // One pre-fader value per physical input, even when it feeds several
    // buses. Keep a short peak hold across the UI's 65 ms polling interval.
    func measure(_ input: UnsafePointer<Float>, count: Int, end: Int) {
      var magnitude: Float = 0
      vDSP_maxmgv(input, 1, &magnitude, vDSP_Length(count))
      if !magnitude.isFinite { magnitude = 0 }
      if magnitude > peak || end - peakEnd >= rate / 5 {
        peak = magnitude
        peakEnd = end
      }
    }

    func level(at now: Int) -> InputLevel {
      guard let next else { return now < rate / 2 ? .waiting : .stalled }
      if now - next >= rate / 2 { return .stalled }
      if peak <= 0 { return .silent }
      return .peak(Int((20 * log10(peak)).rounded()))
    }
  }

  private let graph: LoopGraph3
  private let capacity: Int
  private let lanes: [Lane]
  private let routes: [Route]
  private let feeds: [LoopSource3: Feed]
  private let clock: @Sendable () -> UInt64
  private let lock = NSLock()
  private var origin: UInt64?
  private var closedAt: Int?
  private var stopAt: Int?
  private var cue: Int?
  private var publishCue: Int?
  private var discardPublishedBefore = 0
  private let publishedBus: UUID?
  private var received = false

  private static func gains(_ graph: LoopGraph3) -> [Stereo]? {
    guard graph.validSourceMix, graph.invalidSend == nil, graph.withinSendMemoryBudget,
      graph.buses.allSatisfy({ (-60...12).contains($0.gainDB) }) else { return nil }
    var gains = [Stereo]()
    for cable in graph.cables {
      guard let bus = graph.buses.first(where: { $0.id == cable.bus }),
        (-60...12).contains(cable.gainDB), (-1...1).contains(cable.pan) else { return nil }
      let source = graph.mix(for: cable.source)
      let scale = source.muted || bus.muted || cable.muted
        ? 0 : pow(10, (source.gainDB + bus.gainDB + cable.gainDB) / 20)
      let angle = (cable.pan + 1) * .pi / 4
      gains.append(Stereo(cable.pan == 1 ? 0 : Float(scale * cos(angle)), Float(scale * sin(angle))))
    }
    return gains
  }

  init(graph: LoopGraph3, seconds: Double, bytes: Int,
    publishedBus: UUID? = nil, clock: @escaping @Sendable () -> UInt64 = { mach_absolute_time() }) throws
  {
    // Direct mixer callers may not have a LoopPatch3. Duplicate wires would
    // advance a partner's insert twice and undercount common time histories.
    var connected = [UUID: Set<LoopSource3>]()
    guard (0.1...900).contains(seconds), bytes >= 0, (1...8).contains(graph.buses.count),
      (1...128).contains(graph.cables.count), Set(graph.buses.map(\.id)).count == graph.buses.count,
      Set(graph.cables.map(\.id)).count == graph.cables.count,
      graph.cables.allSatisfy({ wire in
        (wire.source.inputIndex != nil || wire.supportsFX(.left) || wire.supportsFX(.right))
          && connected[wire.bus, default: []].insert(wire.source).inserted
      }),
      publishedBus.map({ id in graph.buses.contains { $0.id == id }
        && graph.cables.contains { $0.bus == id } }) ?? true,
      graph.buses.contains(where: { $0.monitor || $0.record || $0.id == publishedBus }), let gains = Self.gains(graph)
    else { throw OpusError("Invalid routing, gain or recording duration.") }
    let armed = graph.buses.filter(\.record).count
    let limit = Self.recordingFrames(armed: armed, seconds: seconds, bytes: bytes) ?? Int.max / 4
    guard limit >= Self.minimum else { throw OpusError("Insufficient space for a stereo recording.") }
    let lanes = try graph.buses.map { try Lane($0, capacity: limit) }
    var feeds = [LoopSource3: Feed]()
    var routes = [Route]()
    for (cable, gain) in zip(graph.cables, gains) {
      guard let lane = lanes.first(where: { $0.bus.id == cable.bus }) else {
        throw OpusError("Unknown mix bus.")
      }
      let route = Route(lane, gain, cable: cable)
      routes.append(route)
      let feed = feeds[cable.source] ?? Feed()
      feed.routes.append(route)
      feeds[cable.source] = feed
    }
    for (i, cable) in graph.cables.enumerated() {
      guard let settings = cable.fx else { continue }
      let route = routes[i]
      if cable.source.defaultPan != 0,
        let j = graph.cables.firstIndex(where: { $0.sameSend(as: cable) && $0.source != cable.source }) {
        guard cable.source.defaultPan < 0 else { route.follows = true; continue }
        route.partner = routes[j]
      }
      route.fx = SendFXInsert3(.init(settings))
    }
    self.graph = graph
    self.clock = clock
    self.publishedBus = publishedBus
    self.capacity = limit
    self.lanes = lanes
    self.routes = routes
    self.feeds = feeds
  }

  /// Compile on the control thread. A take cannot switch sources, destinations
  /// or record arms. Only scalar controls and bypass can change under the audio lock.
  func update(_ graph: LoopGraph3) {
    guard graph.device == self.graph.device, graph.output == self.graph.output,
      graph.buses.count == lanes.count, graph.cables.count == routes.count,
      zip(graph.buses, self.graph.buses).allSatisfy({
        $0.id == $1.id && $0.record == $1.record && $0.monitor == $1.monitor
      }), zip(graph.cables, self.graph.cables).allSatisfy({
        $0.id == $1.id && $0.source == $1.source && $0.bus == $1.bus && $0.sameFXTopology(as: $1)
      }), let gains = Self.gains(graph) else { return }
    let plans = graph.cables.map { $0.fx.map(SendFXInsert3.Plan.init) }
    let sidePlans = graph.cables.map { $0.sideFX.map(SendFXInsert3.Plan.init) }
    lock.lock()
    defer { lock.unlock() }
    guard closedAt == nil else { return }
    for i in routes.indices {
      if let plan = plans[i] { routes[i].fx?.update(plan) }
      if let plan = sidePlans[i] { routes[i].sideFX?.update(plan) }
      if gains[i] == .zero && routes[i].target != .zero {
        // Clear only this side's history and the common detector or tail.
        routes[i].resetFX()
        if routes[i].follows {
          routes.first { $0.partner === routes[i] }?.resetCommon()
        }
      }
      if let publishedBus, routes[i].lane.bus.id == publishedBus,
         gains[i] == .zero, routes[i].target != .zero, let origin {
        // Never re-emit a muted source already in the alignment buffer.
        // Drop the pending mix on this bus only. The local recording is unaffected.
        discardPublishedBefore = max(discardPublishedBefore, routes[i].lane.end, frame(clock(), from: origin))
      }
      // A worker can still be converting audio from the muted interval.
      // Trim only this path. Another send from the same source may be open.
      if routes[i].target == .zero, gains[i] != .zero, let origin {
        routes[i].audibleFrom = max(routes[i].audibleFrom, frame(clock(), from: origin))
      }
      routes[i].target = gains[i]
      if gains[i] == .zero || origin == nil { routes[i].gain = gains[i] }
    }
  }

  func begin(at host: UInt64) {
    lock.lock()
    defer { lock.unlock() }
    guard host > 0, origin == nil, closedAt == nil else { return }
    origin = host
  }

  private func frame(_ host: UInt64, from start: UInt64) -> Int {
    let ticks = host >= start ? host - start : start - host
    let distance = AVAudioTime.seconds(forHostTime: ticks) * Double(Self.rate)
    return Int(min(distance.rounded(), Double(Int.max / 2))) * (host >= start ? 1 : -1)
  }

  /// Switch both planes under the same lock as push and publish. The virtual
  /// reader lags the recorder, so discard its queued mix on a privacy edge.
  func gate(_ id: String, generation: UInt64) {
    lock.lock()
    defer { lock.unlock() }
    guard closedAt == nil else { return }
    for channel in 0...1 {
      guard let feed = feeds[.application(id, channel)] else { continue }
      if generation != feed.generation { for route in feed.routes { route.resetFX() } }
      feed.generation = generation
      if let origin, let publishedBus {
        for route in feed.routes where route.lane.bus.id == publishedBus {
          discardPublishedBefore = max(discardPublishedBefore, route.lane.end, frame(clock(), from: origin))
        }
      }
    }
  }

  func push(_ source: LoopSource3, host: UInt64, samples: UnsafeBufferPointer<Float>, generation: UInt64 = 0) {
    lock.lock()
    defer { lock.unlock() }
    append(source, host: host, samples: samples, other: nil, generation: generation)
  }

  func pushStereo(_ a: LoopSource3, _ b: LoopSource3, host: UInt64,
    left: UnsafeBufferPointer<Float>, right: UnsafeBufferPointer<Float>, generation: UInt64 = 0) {
    guard a.mixKey == b.mixKey, a.defaultPan == -1, b.defaultPan == 1, left.count == right.count else { return }
    lock.lock()
    defer { lock.unlock() }
    append(a, host: host, samples: left, other: right.baseAddress, generation: generation)
    append(b, host: host, samples: right, other: nil, generation: generation)
  }

  private func append(_ source: LoopSource3, host: UInt64, samples: UnsafeBufferPointer<Float>,
    other: UnsafePointer<Float>?, generation: UInt64) {
    guard host > 0, let feed = feeds[source], let base = samples.baseAddress else { return }
    guard let origin, closedAt == nil, generation == feed.generation else { return }
    var start = frame(host, from: origin)
    // The device resampler can round adjacent timestamps one frame apart.
    if let next = feed.next, abs(start - next) <= 1 { start = next }
    let first = max(0, start, feed.next ?? 0)
    let skip = first - start
    guard first < capacity, skip < samples.count else { return }
    let count = min((stopAt ?? capacity) - first, samples.count - skip)
    guard count > 0 else { return }
    feed.next = first + count
    if source.inputIndex != nil {
      feed.measure(base + skip, count: count, end: first + count)
    }
    received = true
    var done = 0
    while done < count {
      let n = min(2048, count - done)
      for route in feed.routes where !route.follows {
        if route.fx != nil || route.sideFX != nil {
          route.insert(base + skip + done, other: other?.advanced(by: skip + done), at: first + done, count: n)
        } else {
          route.add(base + skip + done, at: first + done, count: n)
        }
      }
      done += n
    }
  }

  func listen(left: UnsafeMutableBufferPointer<Float>, right: UnsafeMutableBufferPointer<Float>) {
    read(left: left, right: right, sharing: false)
  }

  func publish(left: UnsafeMutableBufferPointer<Float>, right: UnsafeMutableBufferPointer<Float>) {
    read(left: left, right: right, sharing: true)
  }

  private func read(left: UnsafeMutableBufferPointer<Float>, right: UnsafeMutableBufferPointer<Float>, sharing: Bool) {
    left.update(repeating: 0)
    right.update(repeating: 0)
    guard left.count == right.count, !left.isEmpty, lock.try() else { return }
    defer { lock.unlock() }
    guard let origin, closedAt == nil else { return }
    guard stopAt == nil else { return }
    // A delayed reader must not keep publishing while the UI is busy
    // and the control task has not noticed the recording deadline yet.
    let now = frame(clock(), from: origin)
    guard now >= Self.delay, !sharing || now < capacity else { return }
    let target = now - Self.delay
    guard target < capacity else { return }
    let cursor = sharing ? publishCue : cue
    // Tolerate one callback of jitter (at least 10 ms) on either side.
    // Cap the end instead of rewinding the cursor. Excess pulls stay silent
    // until the host catches up, without replaying audio or consuming future frames.
    let slack = max(left.count, 480)
    let previous = cursor ?? target
    let start = previous < target - Self.history ? target : max(previous, target - slack)
    let horizon = target + min(Self.delay, slack + left.count)
    // A pull can straddle the deadline. Zero-fill the rest of that block.
    let count = sharing ? min(left.count, capacity - now) : left.count
    let stop = min(capacity, start + count, horizon)
    guard start < stop else { return }
    for j in start..<stop {
      if sharing && j < discardPublishedBefore { continue }
      var sample = Stereo.zero
      for lane in lanes where (sharing ? lane.bus.id == publishedBus : lane.bus.monitor) && j >= lane.first && j < lane.end {
        sample += lane.ring[j & (Self.history - 1)]
      }
      let out = Self.limited(sample)
      left[j-start] = out.x
      right[j-start] = out.y
    }
    if sharing { publishCue = stop } else { cue = stop }
  }

  func status() -> (elapsed: Double, levels: [Float], full: Bool, inputs: [LoopSource3: InputLevel]) {
    var levels = [Float](repeating: 0, count: lanes.count)
    var inputs = [LoopSource3: InputLevel]()
    inputs.reserveCapacity(feeds.count)
    lock.lock()
    defer { lock.unlock() }
    guard let origin else { return (0, levels, false, inputs) }
    let n = closedAt ?? stopAt ?? min(capacity, max(0, frame(clock(), from: origin)))
    if closedAt == nil {
      for (source, feed) in feeds where source.inputIndex != nil {
        inputs[source] = feed.level(at: n)
      }
      for (i, lane) in lanes.enumerated() {
        let start = max(0, n - 4800, lane.first)
        let stop = min(n, lane.end)
        if start >= stop { continue }
        // A meter can straddle the circular buffer boundary. Inspect its
        // two contiguous spans with vDSP while keeping the audio lock short.
        var a = start
        while a < stop {
          let index = a & (Self.history - 1)
          let count = min(stop - a, Self.history - index)
          var peak: Float = 0
          (lane.ring.baseAddress! + index).withMemoryRebound(to: Float.self, capacity: 2 * count) {
            vDSP_maxmgv($0, 1, &peak, vDSP_Length(count * 2))
          }
          levels[i] = min(1, max(levels[i], peak))
          a += count
        }
      }
    }
    return (Double(n) / Double(Self.rate), levels, n == capacity, inputs)
  }

  // Silence monitoring immediately and bound late, time-stamped packets to
  // the button press, even when shutting the device down takes longer.
  func stopReceiving() {
    lock.lock()
    defer { lock.unlock() }
    guard let origin, closedAt == nil, stopAt == nil else { return }
    stopAt = min(capacity, max(0, frame(clock(), from: origin)))
  }

  func close(interrupted: Bool = false) throws -> [(bus: LoopBus3, wav: Data, duration: Double)] {
    lock.lock()
    guard let origin, closedAt == nil else {
      lock.unlock()
      throw OpusError("No active loopback take.")
    }
    let deadline = stopAt ?? min(capacity, max(0, frame(clock(), from: origin)))
    // A watchdog may report a lost device well after its last block. Keep the
    // common timeline through the last valid recorded frame, even on short takes.
    let n = interrupted ? min(deadline, lanes.reduce(0) { max($0, $1.bus.record ? $1.end : 0) }) : deadline
    closedAt = n
    lock.unlock()
    // No callback can mutate a sealed take. Final conversion and ownership
    // transfer happen outside the critical section, on the caller's worker.
    guard lanes.contains(where: { $0.bus.record }) else { return [] }
    if interrupted && n == 0 { return [] }
    guard interrupted || n >= Self.minimum else { throw OpusError("Record at least 0.1 seconds.") }
    guard received else {
      throw OpusError("No audio buffers arrived. Check the selected sources.")
    }
    return try lanes.compactMap { lane in
      guard lane.bus.record, lane.opened else { return nil }
      return (lane.bus, try lane.finish(frames: n), Double(n) / Double(Self.rate))
    }
  }
}
#endif
