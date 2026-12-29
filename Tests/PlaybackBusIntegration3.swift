#if os(macOS)
import CoreAudio
import Foundation

/// Runs in the editor suite's isolated home. Never enumerate or start hardware.
enum PlaybackBusIntegration3 {
  private final class Driver: AppPlaybackDriver3 {
    var taps = 0
    func createTap(_ bundleID: String) throws { taps += 1 }
    func createAggregate(_ outputUID: String) throws {}
    func install(_ makeProcess: (Double) -> AppPlayback3.Process, _ failed: @escaping AppPlayback3.Failure) throws {
      _ = makeProcess(44_100)
    }
    func begin() throws {}
    func holdMute() -> Bool { true }
    func end() {}
    func removeIO() {}
    func destroyAggregate() {}
    func destroyTap() {}
  }

  @MainActor static func run(_ check: (Bool, String) throws -> Void) throws {
    let source = PlaybackBusPlanes3()
    let dsp = PlaybackRackDSP3(sampleRate: 48_000, profile: PlaybackProfile3(), limiter: true)
    let (l, r) = source.planes(128)
    l.update(repeating: 1.5)
    r.update(repeating: -0.75)
    let raw = PlaybackBusPlanes3()
    dsp.process(l, r, preLimit: raw)
    try check(abs(l[0] - 0.89125094) < 0.00001 && abs(r[0] + 0.44562547) < 0.00001 &&
      raw.left[0] == 1.5 && raw.right[0] == -0.75,
      "Shared output taps unclipped FX while preserving the existing recording copy")
    guard #available(macOS 14.2, *) else { return }
    let config = try PlaybackComposition3.base(output: "fixture", physicalInputs: [], tap: "private", tapOnly: true)
    try check(config[kAudioAggregateDeviceSubDeviceListKey] == nil &&
      config[kAudioAggregateDeviceMainSubDeviceKey] == nil && PlaybackComposition3.confirms("private", in: config),
      "Shared mode isolates even an output-only DAC from the process tap")

    let a = AudioPort3(id: "fixture.alpha", name: "Output", channels: 6, sampleRate: 44_100, objectID: 41)
    let b = AudioPort3(id: "fixture.beta", name: "Output", channels: 4, sampleRate: 48_000, objectID: 42)
    let first = PlaybackBusDestination3(uid: a.id, pair: 0)
    let second = PlaybackBusDestination3(uid: b.id, pair: 1)
    let third = PlaybackBusDestination3(uid: a.id, pair: 2)
    let fourth = PlaybackBusDestination3(uid: b.id, pair: 0)
    let fifth = PlaybackBusDestination3(uid: a.id, pair: 1)
    func valid(_ endpoints: [PlaybackBusDestination3], _ inventory: [AudioPort3]) -> Bool {
      (try? PlaybackBusPlan3(endpoints, resolve: { LoopEndpoints3.unique($0, in: inventory) },
        trims: { _ in OutputTrims3() })) != nil
    }
    try check(valid([first, second, third], [a, b]) && !valid([first, first], [a]) &&
      !valid([first, second], [a]) && !valid([first, second], [a, b, b]) &&
      !valid([first, second, third, fourth, fifth], [a, b]) &&
      !valid([.init(uid: b.id, pair: 2)], [b]) && !valid([.init(uid: a.id, pair: Int.max)], [a]),
      "Destination plan rejects duplicate, ambiguous, unavailable and out-of-bounds outputs")

    let session = LoopSession3(testPresetURL: URL.temporaryDirectory.appending(path: UUID().uuidString))
    let desk = session.playback
    let player = (id: "fixture.shared.player", name: "Bus test")
    let driver = Driver()
    session.previewDevices([a, b], apps: [player])
    desk.fixtureDriver = driver
    desk.usePreviewApps(true)
    desk.populate([player])
    guard let rack = desk.rack(player.id) else { throw Failure.invalid }
    rack.edit { $0 = PlaybackProfile3(outputUID: a.id) }
    let original = rack.profile
    try check(try desk.busPlan(rack) == nil, "A fresh mixer retains the direct playback path")
    desk.setSharedOutputs(true)
    for target in [second, third, fourth, fifth] { desk.toggleDestination(target, rack: rack) }
    guard let plan = try desk.busPlan(rack) else { throw Failure.invalid }
    try check(plan.devices.count == 2 && plan.devices[0].pairs == [0, 2] &&
      plan.devices[1].pairs == [1, 0] && rack.profile == original && !desk.active,
      "One clock per device, four bounded pairs and no persisted sends or implicit start")

    func until(_ condition: () -> Bool) throws {
      let deadline = Date().addingTimeInterval(4)
      while !condition() {
        guard Date() < deadline else { throw OpusError("Shared playback transition timeout") }
        RunLoop.main.run(until: Date().addingTimeInterval(0.005))
      }
    }
    session.redirect(rack)
    try until { desk.states[player.id] == .playing }
    desk.setSharedOutputs(false)
    desk.toggleDestination(second, rack: rack)
    try check(driver.taps == 1 && desk.sharedOutputs && desk.destinations(rack).count == 4,
      "One tap supplies every destination and live ownership cannot be changed")
    var conflict = session.edits.patch
    conflict.connect(.interface(b.id, 0), to: conflict.graph.buses[0].id)
    try check((try? desk.checkCapture(conflict)) == nil, "Secondary playback devices also reject input feedback")

    var replacement = b
    replacement.objectID = 43
    desk.checkOutputs([a, replacement])
    try check(desk.states[player.id] == .interrupted && desk.outputInfo(player.id) == nil,
      "Replacing a secondary device interrupts the app without automatic fallback")
    desk.stop(player.id)
    try until { !desk.active }

    session.redirect(rack)
    session.previewDevices([a], apps: [player])
    try until { desk.states[player.id] == .interrupted }
    try check(driver.taps == 2, "A missing secondary device during startup is detected before activation")
    desk.stop(player.id)
    try until { !desk.active }
    desk.clear()
    try check(!desk.sharedOutputs && desk.destinations(rack).isEmpty && rack.profile == original,
      "Ending the session releases extra destinations and preserves the original saved output")
  }
}
#endif
