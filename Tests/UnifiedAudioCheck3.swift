#if os(macOS)
import AVFoundation
import os

/// An injected playback driver and host clock exercise both adapters without
/// enumerating user applications, opening a device or requesting permission.
enum UnifiedAudioCheck3 {
  private final class Driver: AppPlaybackDriver3 {
    let rate: Double
    var process: AppPlayback3.Process?
    var starts = 0
    init(rate: Double) { self.rate = rate }
    func createTap(_ bundleID: String) throws {}
    func createAggregate(_ outputUID: String) throws {}
    func install(_ factory: (Double) -> AppPlayback3.Process, _ failure: @escaping AppPlayback3.Failure) throws {
      process = factory(rate)
    }
    func begin() throws { starts += 1 }
    func end() {}
    func removeIO() { process = nil }
    func destroyAggregate() {}
    func destroyTap() {}
  }

  private static func stamp(_ base: UInt64, _ seconds: Double) -> AudioTimeStamp {
    var time = AudioTimeStamp()
    time.mFlags = .hostTimeValid
    time.mHostTime = base + AVAudioTime.hostTime(forSeconds: seconds)
    return time
  }

  private static func publication(_ check: (Bool, String) throws -> Void) throws {
    let id = "test.player", base = mach_absolute_time()
    let now = OSAllocatedUnfairLock(initialState: 0)
    var graph = LoopGraph3()
    let bus = graph.buses[0].id
    let source = LoopSource3.application(id, 0)
    graph.cables = [LoopCable3(source: source, bus: bus, pan: -1)]
    let mix = try LoopMixer3(graph: graph, seconds: 1, bytes: 400000, publishedBus: bus,
      clock: { stamp(base, Double(now.withLock { $0 }) / 48000).mHostTime })
    func push(_ first: Int, _ count: Int, _ generation: UInt64) {
      [Float](repeating: 0.5, count: count).withUnsafeBufferPointer {
        mix.push(source, host: stamp(base, Double(first) / 48000).mHostTime, samples: $0, generation: generation)
      }
    }
    func pull(_ frame: Int) -> [Float] {
      now.withLock { $0 = frame + 3840 }
      var left = [Float](repeating: .nan, count: 480), right = left
      left.withUnsafeMutableBufferPointer { l in
        right.withUnsafeMutableBufferPointer { r in mix.publish(left: l, right: r) }
      }
      return left
    }
    mix.begin(at: base)
    push(0, 3840, 0)
    try check(pull(0).allSatisfy { $0 == 0.5 }, "UA2 · a linked bus can record and publish together")
    mix.gate(id, generation: 1)
    push(3840, 480, 0)
    try check((1...8).allSatisfy { pull($0 * 480).allSatisfy { $0 == 0 } },
      "UA2 · mute drops buffered publication and delayed stale blocks")
    mix.gate(id, generation: 2)
    push(7680, 480, 1)
    push(8160, 480, 2)
    try check((9...16).allSatisfy { pull($0 * 480).allSatisfy { $0 == 0 } }
      && pull(8160).allSatisfy { $0 == 0.5 }, "UA2 · only the fresh generation resumes")
    mix.stopReceiving()
    let take = try mix.close()[0].wav
    let samples = take.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
    try check(samples[960] > 16000 && samples[7680] == 0 && samples[16320] > 16000,
      "UA2 · mute protects the delayed send and preserves already recorded frames")
  }

  /// A delayed block must respect the downstream mute interval for this cable
  /// only. A sibling recording receives the same source without that mute.
  private static func delayedInput(_ check: (Bool, String) throws -> Void) throws {
    let source = LoopSource3.application("test.delay", 0)
    let local = LoopBus3(name: "Local"), shared = LoopBus3(name: "Shared")
    var graph = LoopGraph3(buses: [local, shared], cables: [
      LoopCable3(source: source, bus: local.id, pan: -1),
      LoopCable3(source: source, bus: shared.id, pan: -1, muted: true)
    ])
    let base = mach_absolute_time()
    let now = OSAllocatedUnfairLock(initialState: stamp(base, 0.01).mHostTime)
    let mix = try LoopMixer3(graph: graph, seconds: 1, bytes: 400000, publishedBus: shared.id,
      clock: { now.withLock { $0 } })
    mix.begin(at: base)
    graph.cables[1].muted = false
    mix.update(graph)
    [Float](repeating: 0.5, count: 960).withUnsafeBufferPointer { mix.push(source, host: base, samples: $0) }
    now.withLock { $0 = stamp(base, 0.08).mHostTime }
    var left = [Float](repeating: .nan, count: 960), right = left
    left.withUnsafeMutableBufferPointer { l in
      right.withUnsafeMutableBufferPointer { r in mix.publish(left: l, right: r) }
    }
    now.withLock { $0 = stamp(base, 0.12).mHostTime }
    let takes = try mix.close().map { $0.wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) } }
    try check(takes.count == 2 && takes[0][16] > 16000 && takes[1][16] == 0 && takes[1][1800] > 16000
      && left.prefix(480).allSatisfy { $0 == 0 } && left[900] > 0.49,
      "UA2 · unmuting trims a delayed block on just the affected WAV and virtual path")
  }

  /// Drive one real subscription to two independent destinations. A late
  /// old callback and a second attach must not reach the next generation.
  @MainActor private static func fanOut(_ rate: Double, _ check: (Bool, String) throws -> Void) throws {
    let id = "test.player"
    let feed = PlaybackFeed3()
    feed.configure(rate)
    var patch = LoopPatch3()
    let bus = patch.graph.buses[0].id
    for channel in 0...1 { patch.connect(.application(id, channel), to: bus) }
    let plan = AudioCapturePlan3(feeds: [id: feed], independent: [])
    let now = OSAllocatedUnfairLock(initialState: mach_absolute_time())
    let mix = try LoopMixer3(graph: patch.graph, seconds: 1, bytes: 400000, publishedBus: bus,
      clock: { now.withLock { $0 } })
    let fault = OSAllocatedUnfairLock(initialState: false)
    let link = try plan.prepare(mix) { _ in fault.withLock { $0 = true } }[0]
    try feed.attach(link.stream)
    try check((try? feed.attach(link.stream)) == nil, "UA1 · no duplicate subscription at \(Int(rate)) Hz")
    let base = mach_absolute_time()
    now.withLock { $0 = base }
    mix.begin(at: base)
    func offer(_ offset: Double, _ level: Float) {
      var left = [Float](repeating: level, count: Int(rate / 20))
      var right = left.map { -$0 }
      left.withUnsafeMutableBufferPointer { l in
        right.withUnsafeMutableBufferPointer { r in feed.offer(stamp(base, offset), left: l, right: r) }
      }
    }
    feed.setMuted(true)
    offer(0.01, 0.9)
    feed.setMuted(false)
    offer(0, 0.9)
    offer(0.06, 0.25)
    link.detach()
    offer(0.11, 0.9)
    link.stream.finish()
    now.withLock { $0 = stamp(base, 0.16).mHostTime }
    var left = [Float](repeating: .nan, count: 480), right = left
    left.withUnsafeMutableBufferPointer { l in
      right.withUnsafeMutableBufferPointer { r in mix.publish(left: l, right: r) }
    }
    let wav = try mix.close()[0].wav
    let data = wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
    try check(!fault.withLock { $0 } && data.prefix(4800).allSatisfy { $0 == 0 }
      && abs(Int(data[7680]) - 8192) < 10 && data.suffix(3840).allSatisfy { $0 == 0 }
      && left.allSatisfy { abs($0 - 0.25) < 0.001 } && right.allSatisfy { abs($0 + 0.25) < 0.001 },
      "UA2 · linked WAV and virtual stereo reject old, muted and detached buffers at \(Int(rate)) Hz")
  }

  @MainActor static func run(_ check: (Bool, String) throws -> Void) throws {
    try publication(check)
    try delayedInput(check)
    guard AppPlayback3.supported else { return }
    for rate in [44_100.0, 48_000.0] {
      try fanOut(rate, check)
      try exercise(rate, check)
    }
  }

  @MainActor private static func exercise(_ rate: Double, _ check: (Bool, String) throws -> Void) throws {
    let id = "test.fixture.player"
    let output = AudioPort3(id: "fixture.dac", name: "Test DAC", channels: 2)
    let player = (id: id, name: "Fixture")
    let session = LoopSession3(testPresetURL: URL.temporaryDirectory.appending(path: UUID().uuidString))
    let desk = session.playback
    let driver = Driver(rate: rate)
    let base = mach_absolute_time()
    let now = OSAllocatedUnfairLock(initialState: base)
    session.useCaptureClock { now.withLock { $0 } }
    session.previewDevices([output], apps: [player])
    desk.fixtureDriver = driver
    desk.usePreviewApps(true)
    desk.populate([player])
    guard let rack = desk.rack(id) else { throw Failure.invalid }
    rack.edit { $0 = PlaybackProfile3(gain: 0.5, outputUID: output.id) }
    let bus = session.graph.buses[0].id
    session.add([.application(id, 0), .application(id, 1)], to: bus)
    func until(_ predicate: () -> Bool) throws {
      let limit = Date().addingTimeInterval(5)
      while !predicate() {
        guard Date() < limit else { throw OpusError("UA · transition timeout \(session.message) \(desk.notice)") }
        RunLoop.main.run(until: Date().addingTimeInterval(0.005))
      }
    }
    session.redirect(rack)
    try check(desk.states[id] == .starting && (try? desk.checkCapture(session.edits.patch)) == nil,
      "UA4 · pending playback is never borrowed")
    try until { desk.states[id] == .playing }
    let reviewed = session.shareReview
    let plan = try desk.checkCapture(session.edits.patch)
    session.setMonitor(bus, output: output.id)
    try check(!session.edits.patch.monitored && session.linkedHint != nil, "UA4 · the playback path already provides monitoring")
    let inputs = plan.inputs(playing: [id])
    try check(plan.feeds.count == 1 && inputs.taps.isEmpty && inputs.scoped.isEmpty &&
      plan.inputs(playing: []).scoped.isEmpty, "UA1 · a live owner excludes both fallback adapters")
    var mixed = session.edits.patch
    mixed.connect(.application("test.app.2", 0), to: bus)
    mixed.connect(.application("test.app.3", 0), to: bus)
    let other = try desk.checkCapture(mixed).inputs(playing: [id, "test.app.3"])
    try check(other.taps == ["test.app.3"] && other.scoped == ["test.app.2"], "UA4 · independent adapters stay scoped")
    var patch = session.edits.patch
    patch.graph.buses[0].record = false
    let send = LoopPublish3(bus: bus, excluding: "test.receiver")
    try check((try? desk.checkCapture(patch)) == nil && (try? desk.checkCapture(patch, publication: send)) != nil,
      "UA4 · a dormant cable needs a real destination")
    patch.graph.buses[0].monitor = true
    patch.graph.cables[1].muted = true
    try check((try? desk.checkCapture(patch, publication: send)) == nil, "UA4 · muted sends cannot add a second monitor")
    guard let process = driver.process else { throw Failure.invalid }
    func render(_ offset: Double) -> Float {
      var left = [Float](repeating: 0.5, count: Int(rate / 10))
      var right = [Float](repeating: -0.25, count: left.count)
      left.withUnsafeMutableBufferPointer { l in
        right.withUnsafeMutableBufferPointer { r in process(l, r, rate, stamp(base, offset)) }
      }
      return left[0]
    }
    // Even before the asynchronous DSP fade reaches zero, the captured branch
    // must be silent. Pin test stamps after the real control edge.
    session.start(nil)
    try until { session.live }
    session.stop("Fixture interruption")
    try until { !session.locked }
    try check(session.takes.isEmpty && session.canRetry && desk.owns(plan),
      "CR7 · an empty interrupted take leaves the original player alone")
    session.retryCapture(nil)
    try until { session.live }
    try check(session.recovery == nil && session.isLinked(id) && driver.starts == 1 && session.sharedBus == nil,
      "CR7 · explicit Retry opens only a new take against the same player, without sharing")
    desk.toggleMasterMute()
    let mutedStart = mach_absolute_time()
    let offset = AVAudioTime.seconds(forHostTime: mutedStart - base) + 0.01
    _ = render(offset)
    _ = render(offset + 0.1)
    now.withLock { $0 = stamp(base, offset + 0.2).mHostTime }
    session.stop()
    try until { !session.locked }
    try check(session.takes.first?.wav.dropFirst(44).allSatisfy { $0 == 0 } == true,
      "UA2 · the master mute gates the actual subscribed stream during its fade")
    session.discard()
    desk.toggleMasterMute()
    // Wait for the playback control queue to complete its fade before the
    // next constant-level check.
    let resumed = mach_absolute_time()
    try until { abs(render(0) - 0.25) < 0.0001 }
    let resumeOffset = AVAudioTime.seconds(forHostTime: resumed - base) + 0.1
    session.fixtureAccess = false
    for restore in [false, true] {
      now.withLock { $0 = stamp(base, resumeOffset).mHostTime }
      session.start(nil)
      try until { session.live }
      session.updateDevices([AudioPort3(id: "other.mic", name: "Mic", channels: 1)], [], virtual: false,
                            scope: .inputs)
      session.updateDevices([], [], virtual: false, scope: .inputs)
      try check(session.live && desk.owns(plan) && session.isLinked(id) && driver.starts == 1,
        "UA1 · microphone changes leave the app-only recording and its original playback owner linked")
      let rows = session.overviewRows.filter { $0.appID == id }
      try check(rows.count == 1 && rows[0].linked && rows[0].buses.count == 1 && !rows[0].shared,
        "UA1 · one row traces the app and its recording bus")
      try check(render(resumeOffset) == 0.25 && render(resumeOffset + 0.1) == 0.25 && driver.starts == 1,
        "UA1 · one playback owner and unchanged stereo output at \(Int(rate)) Hz")
      now.withLock { $0 = stamp(base, resumeOffset + 0.2).mHostTime }
      if restore { desk.stop(id) } else { session.stop() }
      try check(session.phase == .stopping && !session.isLinked(id), "UA3 · teardown closes the branch synchronously")
      try until { !session.locked && (!restore || !desk.active) }
      guard let wav = session.takes.first?.wav else { throw OpusError("UA3 · missing take \(session.message)") }
      let samples = wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
      try check(samples.count == 19200 && (400..<9200).allSatisfy { i in
        abs(Int(samples[i * 2]) - 8192) < 10 && abs(Int(samples[i * 2 + 1]) + 4096) < 10
      }, "UA5 · linked post-fader stereo reaches exactly 9,600 WAV frames at \(Int(rate)) Hz")
      if restore {
        try check(!desk.owns(plan) && !session.message.isEmpty, "UA3 · Restore preserves a valid take and invalidates the owner")
      } else {
        try check(desk.owns(plan) && render(0.2) == 0.25, "UA3 · stopping recording leaves playback alone")
      }
      session.discard()
    }
    session.fixtureAccess = true
    try check(reviewed != session.shareReview, "UA4 · losing a route invalidates a pending share")
    session.redirect(rack)
    try until { desk.states[id] == .playing }
    try check(reviewed != session.shareReview, "UA4 · replacing the owner invalidates share consent")
    try check(!desk.owns(plan), "UA3 · a replacement with the same bundle ID cannot revive an old subscription")
    session.start(nil)
    desk.stop(id)
    try until { !session.locked && !desk.active }
    try check(session.takes.isEmpty && !session.message.isEmpty, "UA3 · Restore cancels pending startup without an empty take")

    // Losing the only solo would unmute this player's send. Stop before
    // releasing solo and never silently resume after the other player exits.
    let otherID = "test.fixture.second"
    desk.populate([player, (otherID, "Second")])
    desk.select(id)
    session.redirect(rack)
    try until { desk.states[id] == .playing }
    desk.select(otherID)
    guard let second = desk.rack(otherID) else { throw Failure.invalid }
    second.edit { $0 = PlaybackProfile3(outputUID: output.id) }
    desk.fixtureDriver = Driver(rate: rate)
    session.redirect(second)
    try until { desk.states[otherID] == .playing }
    desk.toggleSolo(otherID)
    let reviewedMuted = session.shareReview
    desk.stop(otherID)
    try until { desk.states[otherID] == nil }
    try check(reviewedMuted.owners == session.shareReview.owners && reviewedMuted != session.shareReview,
      "UA4 · losing an unrelated solo before Start requires a fresh share decision")
    desk.select(otherID)
    session.redirect(second)
    try until { desk.states[otherID] == .playing }
    desk.toggleSolo(otherID)
    session.start(nil)
    try check(session.restoreHint(id) != nil, "UA3 · Restore warns while a linked capture is still starting")
    try until { session.live }
    try check(!desk.passesMix(id) && session.restoreHint(otherID) != nil,
      "UA2 · the last solo warns before exposing a silent linked player")
    desk.stop(otherID)
    try until { !session.locked && desk.states[otherID] == nil }
    try check(desk.states[id] == .playing && !session.message.isEmpty && !session.isLinked(id),
      "UA3 · automatic solo removal never opens a previously muted send")
    desk.stop(id)
    try until { !desk.active }
  }
}
#endif
