#if os(macOS)
import Foundation

extension PlaybackBusDestination3 {
  // Never use a display name or the transient Core Audio object ID as identity.
  var outputID: String { "port:\(pair):\(uid)" }
  var valid: Bool { DevicePreferences3.eligible(uid) && (0..<48).contains(pair) }
}

struct AppOutputRegistry3: Codable, Equatable {
  var main: PlaybackBusDestination3?
  var added: [PlaybackBusDestination3] = []
  var valid: Bool {
    main?.valid != false && added.count <= 48 && added.allSatisfy(\.valid)
      && Set(added).count == added.count
  }

  mutating func add(_ port: PlaybackBusDestination3) {
    guard port.valid, !added.contains(port), added.count < 48 else { return }
    added.append(port)
  }
}

struct AppOutput3: Identifiable, Equatable {
  let id: String
  var isMain: Bool { id == "main" }
  let name: String
  let detail: String
  let uid: String
  let pair: Int
  let available: Bool
  var destination: PlaybackBusDestination3 { .init(uid: uid, pair: pair) }
}

struct AppOutputLevel3: Equatable, Sendable {
  var gain = 1.0
  var muted = false
  var multiplier: Float { muted ? 0 : Float(gain) }
}

extension PlaybackProfile3 {
  var followsMain: Bool { outputUID.isEmpty && !automaticOutput }
}

extension LoopSession3 {
  var mainAppDestination: PlaybackBusDestination3? {
    if let fixed = playback.registry.main { return fixed }
    guard let port = stereoPorts3.first(where: \.isDefault) else { return nil }
    return .init(uid: port.id, pair: 0)
  }

  func outputPair(_ rack: PlaybackRack3) -> Int {
    playback.activePair(rack.bundleID) ?? playback.destination(rack)?.pair ?? rack.profile.outputPair
  }

  private func outputNode(_ port: PlaybackBusDestination3?, main: Bool) -> AppOutput3 {
    let pair = port?.pair ?? 0, uid = port?.uid ?? ""
    let device = LoopEndpoints3.unique(uid, in: stereoPorts3)
    let available = (device?.channels ?? 0) >= (pair + 1) * 2
    let name = device.map(outputName3) ?? outputOrder.first { $0.id == uid }?.name ?? tr("设备离线", "Offline")
    let label = name + (pair > 0 || (device?.channels ?? 0) > 2 ? " · " + outputPairTitle3(pair) : "")
    let system = main && playback.registry.main == nil
    let detail = system ? tr("系统 · ", "System · ") + label : label
    return AppOutput3(id: main ? "main" : port?.outputID ?? "auto",
      name: main ? tr("应用主输出", "App main output") : (port == nil ? tr("自动", "Auto") : name),
      detail: detail, uid: uid, pair: pair, available: available)
  }

  var appOutputs: [AppOutput3] {
    var nodes = [outputNode(mainAppDestination, main: true)]
    var seen = Set<String>()
    func include(_ port: PlaybackBusDestination3?) {
      if seen.insert(port?.outputID ?? "auto").inserted { nodes.append(outputNode(port, main: false)) }
    }
    for port in playback.registry.added { include(port) }
    for app in playback.apps {
      guard let rack = playback.rack(app.id) else { continue }
      let target = playback.currentDestination(rack)
      if !rack.profile.followsMain || target != mainAppDestination { include(target) }
      for port in playback.destinations(rack).dropFirst() { include(port) }
    }
    return nodes
  }

  func appOutputIDs(_ appID: String) -> [String] {
    guard let rack = playback.rack(appID) else { return ["main"] }
    let current = playback.currentDestination(rack)
    let main = rack.profile.followsMain && current == mainAppDestination
    return [main ? "main" : current?.outputID ?? "auto"] + playback.destinations(rack).dropFirst().map(\.outputID)
  }

  func availableDestination(_ target: PlaybackBusDestination3) -> Bool {
    guard target.valid, let port = LoopEndpoints3.unique(target.uid, in: stereoPorts3) else { return false }
    return port.channels >= 2 * (target.pair + 1)
  }

  var canSetAppMain: Bool {
    canAdjustPlayback && !playback.apps.contains { app in
      guard let rack = playback.rack(app.id) else { return false }
      return rack.profile.followsMain && rack.outputLocked
    }
  }

  func setAppMain(_ target: PlaybackBusDestination3?) {
    guard canSetAppMain, target.map(availableDestination) != false else { return }
    playback.updateRegistry { $0.main = target }
  }

  func createAppOutput(_ target: PlaybackBusDestination3) {
    guard canAdjustPlayback, availableDestination(target) else { return }
    playback.updateRegistry { $0.add(target) }
  }

  func canRemoveAppOutput(_ output: AppOutput3) -> Bool {
    guard !output.isMain, output.destination.valid, canAdjustPlayback else { return false }
    for app in playback.apps where appOutputIDs(app.id).contains(output.id) {
      guard let rack = playback.rack(app.id), !rack.outputLocked, !rack.profile.automaticOutput else { return false }
    }
    return true
  }

  func removeAppOutput(_ output: AppOutput3) {
    guard canRemoveAppOutput(output), appOutputs.contains(output) else { return }
    let target = output.destination
    let racks = playback.apps.compactMap { playback.rack($0.id) }
    let pinned = racks.filter { !$0.profile.followsMain && playback.destination($0) == target }
    for rack in pinned { rack.drag(false) }
    do { try PlaybackRack3.returnToMain(pinned, from: target) }
    catch {
      playback.notice = tr("未移除输出，请重新打开工作区再试。", "Output not removed. Reopen the workspace and retry.")
      return
    }
    playback.removeDestination(target, primary: Set(pinned.map(\.bundleID)))
    playback.updateRegistry { $0.added.removeAll { $0 == target } }
  }

  func visibleOutputGain(_ output: AppOutput3) -> Double { playback.level(output.destination).gain }
  func visibleOutputMuted(_ output: AppOutput3) -> Bool { playback.level(output.destination).muted }
  func canEditOutput(_ output: AppOutput3) -> Bool {
    canAdjustPlayback && output.available && output.destination.valid && appOutputs.contains(output)
  }
  func outputDrag(_ output: AppOutput3, _ active: Bool) {
    guard !active || canEditOutput(output) else { return }
    if active { focusOverview(.master) }
    playback.masterDrag(active)
  }
  func setVisibleOutputGain(_ output: AppOutput3, _ gain: Double) {
    guard canEditOutput(output), (0...1).contains(gain) else { return }
    focusOverview(.master)
    playback.editLevel(output.destination) { $0.gain = gain }
  }
  func toggleVisibleOutputMute(_ output: AppOutput3) {
    guard canEditOutput(output) else { return }
    focusOverview(.master)
    playback.masterDrag(false)
    playback.editLevel(output.destination) { $0.muted.toggle() }
  }
}
#endif
