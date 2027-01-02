#if os(macOS)
import Foundation

@MainActor enum AppOutputsCheck3 {
  static func run(_ check: (Bool, String) throws -> Void) throws {
    let file = URL.temporaryDirectory.appending(path: UUID().uuidString)
    let session = LoopSession3(testPresetURL: file)
    let desk = session.playback
    let saved = desk.registry
    defer { desk.updateRegistry { $0 = saved } }
    desk.updateRegistry { $0 = .init() }
    var writes = 0
    session.testDefaultOutput = { _ in writes += 1; return false }
    let a = AudioPort3(id: "app.speakers", name: "Speakers", channels: 2, sampleRate: 48_000, isDefault: true, objectID: 99)
    let b = AudioPort3(id: "app.usb", name: "Interface", channels: 4, sampleRate: 44_100, objectID: 98)
    let aux = PlaybackBusDestination3(uid: b.id, pair: 1)
    let front = PlaybackBusDestination3(uid: b.id, pair: 0)
    session.updateDevices([], [a,b], virtual: false)
    let x = "test.player.x", y = "test.player.y", z = "test.player.z"
    desk.usePreviewApps(true)
    desk.populate([(x,"Player"), (y,"Browser"), (z,"DAW")])
    guard let player = desk.rack(x), let browser = desk.rack(y), let daw = desk.rack(z) else { throw Failure.invalid }
    for rack in [player, browser, daw] { rack.edit { $0 = .init() } }
    try check(session.appOutputs.count == 1 && session.appOutputs.first?.uid == a.id &&
      desk.apps.allSatisfy { session.appOutputIDs($0.id) == ["main"] } && !desk.active,
      "Default assignments follow system output without authorizing a tap")
    session.createAppOutput(aux)
    session.createAppOutput(aux)
    session.createAppOutput(.init(uid: b.id, pair: 2))
    try check(session.appOutputs.count == 2 && desk.registry.added == [aux] && session.outputUID(browser) == a.id,
      "Adding an empty hardware pair is idempotent and rejects missing channels")
    session.selectOutput(player, uid: b.id, pair: 1)
    session.selectOutput(daw, uid: b.id, pair: 0)
    session.setAppMain(front)
    try check(session.outputPair(browser) == 0 && session.outputUID(browser) == b.id &&
      session.appOutputIDs(x) == [aux.outputID] && session.appOutputIDs(z) == [front.outputID],
      "Main reassignment preserves pinned channels even on the same interface")
    session.setAppMain(aux)
    try check(session.outputPair(browser) == 1 && desk.destination(browser) == aux &&
      PlaybackDesk3().registry == desk.registry, "Fixed main resolves its real pair after reload")
    session.setAppMain(nil)
    session.updateDevices([], [a], virtual: false)
    try check(session.outputUID(player) == b.id && session.appOutputs.first { $0.id == aux.outputID }?.available == false &&
      session.outputUID(browser) == a.id, "Offline pins never fall back to the system device")
    session.updateDevices([], [b,a], virtual: false)
    guard let node = session.appOutputs.first(where: { $0.id == aux.outputID }) else { throw Failure.invalid }
    session.setVisibleOutputGain(node, 0.35)
    session.toggleVisibleOutputMute(node)
    try check(node.available && desk.level(aux).multiplier == 0 && desk.level(front).multiplier == 1 &&
      desk.masterGain == 1 && !desk.masterMuted, "Pair mute leaves the other pair and global master intact")
    session.toggleVisibleOutputMute(node)
    let plan = try PlaybackBusPlan3([front,aux], resolve: { _ in b }, trims: { _ in OutputTrims3() },
      levels: [aux: desk.level(aux)])
    try check(plan.devices.first?.trims[0] == SIMD2<Float>(repeating: 1) &&
      plan.devices.first?.trims[1] == SIMD2<Float>(repeating: 0.35), "Shared bus starts with per-pair levels")
    desk.setSharedOutputs(true)
    desk.toggleDestination(front, rack: player)
    desk.toggleDestination(front, rack: player)
    desk.toggleDestination(front, rack: player)
    try check(desk.destinations(player) == [aux,front] && desk.destinations(browser).first?.uid == a.id,
      "Shared outputs resolve default main and deduplicate pinned pairs")
    player.outputLocked = true
    session.removeAppOutput(node)
    try check(!session.canRemoveAppOutput(node) && session.appOutputIDs(x) == [node.id, front.outputID] &&
      desk.registry.added == [aux], "Cannot remove an owned output or its other send while connected")
    player.outputLocked = false
    player.edit { $0.gain = 0.63 }
    session.removeAppOutput(node)
    try check(session.appOutputIDs(x) == ["main", front.outputID] && session.appOutputIDs(z) == [front.outputID] &&
      session.appOutputIDs(y) == ["main"] &&
      player.profile.gain == 0.63 && desk.registry.added.isEmpty && PlaybackRack3(bundleID: x).profile == player.profile,
      "Removing an output returns only its pins to main, retaining the player mix on disk")
    try check(desk.destinations(player) == [PlaybackBusDestination3(uid: a.id, pair: 0),front],
      "Deleting a pin retains the other send on the same interface")
    desk.setSharedOutputs(false)
    try check(writes == 0 && !desk.active, "Changing Bunla assignments never switches macOS or starts audio")
    for rack in [player, browser, daw] { rack.edit { $0 = .init() } }
  }
}
#endif
