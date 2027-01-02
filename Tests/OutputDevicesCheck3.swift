#if os(macOS)
import AVFoundation
import CoreAudio

enum OutputDevicesCheck3 {
  private final class Driver: AppPlaybackDriver3 {
    var destinations = [String]()
    var ends = 0
    var held = 0
    var released = 0
    func holdMute() -> Bool { held += 1; return true }
    var render: AppPlayback3.Process?
    func createTap(_ bundleID: String) throws {}
    func createAggregate(_ outputUID: String) throws { destinations.append(outputUID) }
    func install(_ factory: (Double) -> AppPlayback3.Process, _ failure: @escaping AppPlayback3.Failure) throws {
      render = factory(44_100)
    }
    func begin() throws {}
    func end() { ends += 1 }
    func removeIO() { render = nil }
    func destroyAggregate() {}
    func destroyTap() { released += 1 }
  }

  @MainActor static func run(_ check: (Bool, String) throws -> Void) throws {
    let delay = ConsoleRefresh3.interval
    try check(delay(false, true, true, false) == nil, "Occluded mixer has no visual sampling timer")
    try check(delay(true, true, false, false) == 125, "Silent console backs off to eight probes per second")
    try check(delay(true, true, true, false) == 42, "Active meters retain their normal cadence")
    try check(delay(true, false, true, false) == 83 && delay(true, true, true, true) == 83,
      "Background and reduced-motion meters halve visual work")
    try check([Double.nan, -.infinity, -1, 0, 0.5, 1, 2, .infinity].map {
      ConsoleRefresh3.segments(level: $0, count: 20)
    } == [0, 0, 0, 0, 10, 20, 20, 20], "LED count is bounded even with invalid meter readings")
    let url = URL.temporaryDirectory.appending(path: UUID().uuidString)
    let preferences = url.appendingPathExtension("outputs.json")
    defer { try? FileManager.default.removeItem(at: preferences) }
    let a = AudioPort3(id: "test.usb", name: "Interface", channels: 4, sampleRate: 48000, objectID: 3)
    let b = AudioPort3(id: "test.dac", name: "Interface", channels: 2, sampleRate: 44100, objectID: 5)
    var d = PriorityDraft3(DevicePreferences3(), ports: [a, b])
    d.add(a)
    d.add(b)
    try check(d.order.map(\.id) == [a.id, b.id], "P52 initial draft order")
    d.move(b.id, to: 0)
    try check(d.order.map(\.id) == [b.id, a.id] && d.changed, "P52 move changes order and marks changed")
    d.refresh([b])
    try check(d.order.map(\.id) == [b.id, a.id] && d.needsReview, "P52 hotplug keeps offline rows and needs review")
    try check(d.candidate(DevicePreferences3(), ports: [b]) == nil, "P52 refuses candidate until review")
    d.review()
    try check(!d.needsReview, "P52 review clears needsReview")
    try check(d.candidate(DevicePreferences3(), ports: [b]) != nil, "P52 candidate succeeds after review")
    var staleOrder = DevicePreferences3()
    staleOrder.order = [PreferredOutput3(id: "internal", name: "Speakers")]
    try check(d.candidate(staleOrder, ports: [b]) == nil, "P52 rejects stale order")
    try check(d.candidate(DevicePreferences3(), ports: [a,b]) == nil, "P52 rechecks inventory on Apply")
    d.refresh([b,b])
    d.review()
    try check(d.candidate(DevicePreferences3(), ports: [b,b]) == nil, "P52 rejects ambiguous device identity")
    d.system = true
    d.remove(a.id)
    d.remove(b.id)
    try check(!d.system && !d.changed, "P52 empty order clears opt-in")
    let s = LoopSession3(testPresetURL: url)
    var writes = [String]()
    s.testDefaultOutput = { uid in writes.append(uid); return true }
    s.updateDevices([], [a,b], virtual: false)
    var pending = PriorityDraft3(s.devices.settings, ports: [a,b])
    pending.add(a)
    try check(s.outputOrder.isEmpty && writes.isEmpty && s.commitPriority(pending),
      "P52 only Apply commits the order")
    try check(!s.commitPriority(pending), "P52 cannot apply a draft twice")
    s.addOutput(a)
    s.addOutput(b)
    s.moveOutput(b.id, by: -1)
    try check(s.outputOrder.map(\.id) == [b.id,a.id] && writes.isEmpty, "D2 · UIDs, not names, set the order. System follows only by request")
    func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.30)) }
    s.setSystemFollow(true)
    s.setSystemFollow(false)
    settle()
    try check(writes.isEmpty, "D2 · turning follow off cancels a pending system write")
    s.setSystemFollow(true)
    settle()
    s.updateDevices([], [a,b], virtual: false)
    settle()
    try check(writes == [b.id], "D2 · no write loop on a repeated discovery")
    s.updateDevices([], [a], virtual: false)
    settle()
    s.updateDevices([], [b,a], virtual: false)
    settle()
    try check(writes == [b.id,a.id,b.id], "D2 · removal falls back and a higher priority DAC wins on return")
    s.setSystemFollow(false)
    s.previewPendingTake()
    s.updateDevices([a], [a], virtual: true)
    try check(s.outputs.count == 1 && s.inputs.count == 1 && s.busInstalled && !s.takes.isEmpty && writes.count == 3,
      "D4 · inventory refresh does not require clearing a recording or changing system output")
    s.discard()
    s.previewMeters([0.02])
    s.setSystemFollow(true)
    s.updateDevices([a], [a, b], virtual: false)
    settle()
    try check(writes.count == 3 && s.outputs.count == 2, "D4 · device discovery stays live while capture defers a switch")
    s.previewMeters([])
    s.applyOutputOrder()
    settle()
    try check(writes == [b.id, a.id, b.id, b.id], "D2 · deferred preference is applied after capture drains")
    s.setSystemFollow(false)
    s.updateDevices([], [a], virtual: false)
    s.link(a.id, pair: 0, enabled: false)
    s.trim(a.id, channel: 0, db: -10)
    s.link(a.id, pair: 0, enabled: true)
    s.trimDrag(true)
    s.trim(a.id, channel: 1, db: -1)
    s.trim(a.id, channel: 1, db: -2)
    s.trimDrag(false)
    try check(s.trims(a.id).db(0) == -12 && s.trims(a.id).db(1) == -2 && s.trims(a.id).db(2) == 0,
      "D5 · linking preserves pair offsets")
    s.showOutputDesk = true
    let stale = s.trimTarget
    s.showOutputDesk = false
    stale.step(false)
    try check(s.trims(a.id).db(0) == -12, "D5 · closing output settings invalidates queued undo")
    s.trimTarget.step(false)
    try check(s.trims(a.id).db(0) == -10 && s.trims(a.id).db(1) == 0, "D5 · one drag is one undo")
    s.trimTarget.step(true)
    s.link(a.id, pair: nil, enabled: true)
    s.trim(a.id, channel: 2, db: -59)
    try check(s.trims(a.id).db(0) == -60 && s.trims(a.id).db(3) == -48, "D5 · link all stops at the first rail")
    let reload = LoopSession3(testPresetURL: url)
    try check(reload.outputOrder.map(\.id) == [b.id,a.id] && reload.trims(a.id) == s.trims(a.id) && !reload.followSystem,
      "D2 · device order and levels survive relaunch")
    guard AppPlayback3.supported else { return }
    let app = "test.auto.player"
    let desk = s.playback, driver = Driver()
    desk.fixtureDriver = driver
    desk.usePreviewApps(true)
    desk.populate([(app, "Player")])
    guard let rack = desk.rack(app) else { throw Failure.invalid }
    s.selectOutput(rack, uid: "", automatic: true)
    try check(s.outputUID(rack) == a.id && rack.profile.automaticOutput, "D2 · auto resolves only an approved device")
    func until(_ predicate: () -> Bool) throws {
      let limit = Date().addingTimeInterval(5)
      while !predicate() {
        guard Date() < limit else { throw OpusError("Device transition timeout " + desk.notice) }
        RunLoop.main.run(until: Date().addingTimeInterval(0.005))
      }
    }
    s.redirect(rack)
    try until { desk.states[app] == .playing }
    func changes(_ selectors: AudioObjectPropertySelector...) -> DeviceWatch3.Scope {
      selectors.map { AudioObjectPropertyAddress(mSelector: $0, mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain) }.withUnsafeBufferPointer(DeviceWatch3.Scope.forChanges)
    }
    let inputEvent = changes(kAudioHardwarePropertyDefaultInputDevice)
    let listEvent = changes(kAudioHardwarePropertyDevices)
    try check(inputEvent == .inputs && listEvent == .all &&
      changes(kAudioHardwarePropertyDefaultOutputDevice, kAudioHardwarePropertyDefaultInputDevice) == .all,
      "Only a default-input notification can skip output discovery")
    let mic = AudioPort3(id: "test.mic", name: "Mic", channels: 1, sampleRate: 48_000, isDefault: true, objectID: 8)
    let owner = desk.routeID(app), generation = s.devices.generation
    // A microphone-only scan has no valid output or virtual bus snapshot.
    for inputs: [AudioPort3] in [[mic], []] {
      s.fixtureInventory = (inputs, [], true)
      s.deviceChanged(inputEvent)
      try until { s.inputs.count == inputs.count }
      try check(s.outputs.map(\.id) == [a.id] && !s.busInstalled && owner != nil && desk.routeID(app) == owner &&
        desk.states[app] == .playing && driver.ends == 0 && driver.held == 0 && driver.destinations == [a.id] &&
        generation == s.devices.generation && writes.count == 4,
        "A default microphone change keeps the playing tap and system output untouched")
    }
    s.fixtureInventory = nil
    var left = [Float](repeating: 1, count: 8), right = left
    left.withUnsafeMutableBufferPointer { l in
      right.withUnsafeMutableBufferPointer { r in driver.render?(l, r, 44100, AudioTimeStamp()) }
    }
    try check(abs(left[0] - 0.001) < 0.00001 && right[0] > left[0], "D5 · physical channels are attenuated independently")
    rack.edit { $0.muted = true }
    s.updateDevices([], [a,b], virtual: false)
    try check(s.outputUID(rack) == a.id && desk.states[app] == .playing, "D2 · switching never releases a muted source")
    rack.edit { $0.muted = false }
    try until { desk.states[app] == .playing && s.outputUID(rack) == b.id }
    try check(driver.ends == 1 && driver.destinations == [a.id,b.id], "D2 · one active auto route follows the higher device")
    var replacement = b
    replacement.objectID = 11
    s.updateDevices([], [a, replacement], virtual: false)
    try until { desk.states[app] == .playing && desk.outputInfo(app)?.device == 11 }
    try check(driver.destinations == [a.id,b.id,b.id] && driver.ends == 2,
      "D2 · rapid reconnection with the same UID and a new device object replaces the stale route once")
    s.updateDevices([], [a], virtual: false)
    s.stopAll()
    try until { !desk.active }
    try check(driver.destinations.count == 3, "D3 · Stop cancels any pending switch")
    s.selectOutput(rack, uid: a.id, pair: 1)
    s.updateDevices([], [a,b], virtual: false)
    s.redirect(rack)
    try until { desk.states[app] == .playing }
    s.moveOutput(a.id, by: -1)
    s.moveOutput(b.id, by: -1)
    try check(s.outputUID(rack) == a.id && !rack.profile.automaticOutput && rack.profile.outputPair == 1 &&
      driver.destinations.count == 4, "D2 · fixed pair stays pinned across priority changes")
    s.fixtureInventory = ([], [b], false)
    s.deviceChanged(inputEvent)
    s.deviceChanged(listEvent)
    s.deviceChanged(inputEvent)
    try until { s.outputs.count == 1 }
    try check(desk.states[app] == .interrupted, "Microphone notifications cannot mask a simultaneous output loss")
    s.fixtureInventory = nil
    s.updateDevices([], [b], virtual: false)
    try check(desk.states[app] != .playing && desk.active && !desk.isAudible(app)
      && rack.profile.outputUID == a.id && !s.followSystem && driver.destinations.count == 4,
      "CR1 · losing a pinned pair silences its route and leaves explicit Restore")
    s.updateDevices([], [a,b], virtual: false)
    try check(desk.states[app] != .playing && driver.destinations.count == 4,
      "CR1 · replug does not restart a pinned player")
    try until { driver.ends == 4 }
    try check(desk.lostOutputs[app]?.contains(a.name) == true && driver.held == 1 && driver.released == 3,
      "CR1 · interrupted output closes I/O once and holds its named tap until Restore")
    s.stopAll()
    try until { !desk.active }
    try check(driver.ends == 4 && driver.released == 4 && desk.lostOutputs.isEmpty,
      "CR1 · explicit Restore releases the held tap once")
    s.selectOutput(rack, uid: b.id, pair: 1)
    try check(s.outputUID(rack) == a.id, "D5 · a missing pair never falls through to outputs 1–2")
    // Both operations run in the same main-actor turn. The new inventory
    // therefore arrives before the control queue can confirm the old route.
    var changedRate = b
    changedRate.sampleRate = 48_000
    for inventory in [[a], [a, changedRate], [a, replacement]] {
      s.updateDevices([], [a, b], virtual: false)
      s.selectOutput(rack, uid: b.id)
      s.redirect(rack)
      try check(desk.states[app] == .starting, "CR1 · fixture has a pending DAC start")
      s.updateDevices([], inventory, virtual: false)
      try until { desk.states[app] != .starting }
      try check(desk.states[app] == .interrupted && desk.outputInfo(app) == nil
        && !desk.passesMix(app) && !rack.transitioning && desk.activeUID(app) == b.id,
        "CR1 · delayed startup cannot revive a missing, retimed or replaced DAC")
      s.stopAll()
      try until { !desk.active }
    }
    try check(driver.held == 4 && driver.ends == 7 && driver.released == 7 && writes.count == 4,
      "CR1 · delayed starts hold once, release on Restore and never write system output")
    let recording = LoopSession3(testPresetURL: url.appendingPathExtension("mic"))
    recording.updateDevices([mic], [a], virtual: false)
    recording.addInput(device: mic.id, channel: 0, to: recording.graph.buses[0].id)
    let base = mach_absolute_time()
    let mix = try LoopMixer3(graph: recording.graph, seconds: 1, bytes: 200_000, clock: { base })
    mix.begin(at: base)
    try recording.simulateCapture(mix)
    recording.updateDevices([], [], virtual: false, scope: .inputs)
    try check(recording.phase == .stopping && recording.outputs.first?.id == a.id,
      "An input-only refresh still stops a recording whose selected microphone disappeared")
    try until { !recording.locked }
    s.updateDevices([], [a, b], virtual: false)
    s.setSystemFollow(true)
    let termination = AudioTermination3()
    termination.attach(s, embedded: false)
    let answer = termination.beginQuit(review: { .alertSecondButtonReturn }, reply: { _ in })
    settle()
    try check(answer == .terminateNow && writes.count == 4 && !s.ownsWorkspace,
      "D3 · quitting cancels the pending change to the system default")
    let invalid = Data("{".utf8)
    try invalid.write(to: preferences, options: .atomic)
    let damaged = LoopSession3(testPresetURL: url)
    damaged.updateDevices([], [a, b], virtual: false)
    damaged.playback.fixtureDriver = driver
    damaged.playback.usePreviewApps(true)
    damaged.playback.populate([(app, "Player")])
    guard let restored = damaged.playback.rack(app) else { throw Failure.invalid }
    damaged.selectOutput(restored, uid: a.id)
    damaged.redirect(restored)
    try check(!damaged.playback.active && !damaged.playback.notice.isEmpty &&
      (try? Data(contentsOf: preferences)) == invalid,
      "D5 · unreadable trims cannot silently start full-level playback or overwrite the saved file")
    damaged.close()
  }
}
#endif
