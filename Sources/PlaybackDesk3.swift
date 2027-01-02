#if os(macOS)
import AppKit
import Combine
import Foundation

/// Only the serial control queue touches the HAL route and its DSP reference.
/// The audio thread receives an already prepared processor.
private final class PlaybackConnection3: @unchecked Sendable {
  let id = UUID()
  let feed = PlaybackFeed3()
  let outputUID: String
  var outputName = ""
  let pair: Int
  let gain: PlaybackOutputGain3
  let bus: PlaybackBusRoute3?
  @MainActor var clients: [UInt32: pid_t]?
  @MainActor var info: AppPlayback3.OutputInfo?

  init(uid: String, pair: Int, trims: OutputTrims3, multiplier: Float, bus: PlaybackBusRoute3?) {
    self.bus = bus
    queue = bus?.hub.queue ?? DispatchQueue(label: "app.bunla-studio.playback.control")
    outputUID = uid
    self.pair = pair
    gain = PlaybackOutputGain3(trims.gains(pair) * multiplier)
  }
  @MainActor private var silent = false

  @MainActor private func applyMute(_ profile: PlaybackProfile3) {
    let next = profile.muted || profile.gain <= 0
    guard silent != next else { return }
    silent = next
    bus?.gate.setMuted(next)
    feed.setMuted(next)
  }
  private let queue: DispatchQueue
  let tap = AppPlayback3()
  private var processor: PlaybackRackDSP3?
  let meter = PlaybackMeter3()

  @MainActor func start(_ id: String, profile: PlaybackProfile3, limiter: Bool,
             expected: [UInt32: pid_t]?, started: @escaping @Sendable ([UInt32: pid_t]?, AppPlayback3.OutputInfo?) -> Void,
             failed: @escaping AppPlayback3.Failure) {
    applyMute(profile)
    queue.async { [self] in
      do {
        try tap.start(bundleID: id, outputUID: outputUID, pair: pair, expectedClients: expected,
                      bus: bus, makeProcess: { rate in
          let dsp = PlaybackRackDSP3(sampleRate: rate, profile: profile, limiter: limiter, meter: meter)
          processor = dsp
          feed.configure(rate)
          return { [feed, gain, raw = bus?.raw] left, right, _, stamp in
            dsp.process(left, right, preLimit: raw)
            feed.offer(stamp, left: left, right: right)
            if raw == nil { gain.process(left, right, rate: rate) }
          }
        }, failed: failed)
        started(tap.activeClients, tap.outputInfo)
      } catch { failed(error.localizedDescription) }
    }
  }

  @MainActor func update(_ profile: PlaybackProfile3, limiter: Bool) {
    applyMute(profile)
    queue.async { [self] in
      processor?.update(profile, limiter: limiter)
      bus?.setLimiter(limiter)
    }
  }

  func holdOutput(_ done: @escaping @Sendable (Bool) -> Void) {
    bus?.gate.retire()
    queue.async { [self] in
      let silenced = tap.holdOutput()
      processor = nil
      done(silenced)
    }
  }

  func stop(_ done: @escaping @Sendable () -> Void) {
    bus?.gate.retire()
    queue.async { [self] in
      tap.stop()
      processor = nil
      done()
    }
  }
}

@MainActor final class PlaybackDesk3: ObservableObject {
  enum State { case starting, playing, interrupted, stopping }
  typealias App = (id: String, name: String)
  @Published private(set) var apps = [App]()
  private var favorites = [App]()
  private var players = [App]()
  private let preferences: UserDefaults
  private let favoriteKey = "audio.playback.favorites.v1"
  private static let consoleKey = "audio.playback.console.v1"
  #if BANDROOM_TESTING
  let transport = PlayerTransport3(preview: true)
  let supportsAppMain = true
  #else
  let transport = PlayerTransport3()
  let supportsAppMain = Bundle.main.object(forInfoDictionaryKey: "BunlaAudioOnly") as? Bool == true
  #endif
  private var watching = false
  private var availablePlayers: AnyCancellable?
  private static let registryKey = "audio.appOutputs.v1"
  @Published private(set) var registry = AppOutputRegistry3()
  var mainDestination: (() -> PlaybackBusDestination3?)?

  func updateRegistry(_ change: (inout AppOutputRegistry3) -> Void) {
    var next = registry
    change(&next)
    guard next != registry, next.valid, let data = try? JSONEncoder().encode(next) else { return }
    preferences.set(data, forKey: Self.registryKey)
    registry = next
  }

  func destination(_ rack: PlaybackRack3) -> PlaybackBusDestination3? {
    let p = rack.profile
    if p.followsMain { return supportsAppMain ? mainDestination?() : nil }
    let uid = p.automaticOutput ? preferred?(p.outputPair)?.id ?? "" : p.outputUID
    return uid.isEmpty ? nil : .init(uid: uid, pair: p.outputPair)
  }

  func currentDestination(_ rack: PlaybackRack3) -> PlaybackBusDestination3? {
    if let route = routes[rack.bundleID] { return .init(uid: route.outputUID, pair: route.pair) }
    return destination(rack)
  }

  func removeDestination(_ port: PlaybackBusDestination3, primary: Set<String>) {
    for id in Array(selections.keys) {
      if primary.contains(id), let main = mainDestination?() {
        let keep = (selections[id] ?? []).dropFirst().filter { $0 != main && $0 != port }
        selections[id] = [main] + keep
      } else if primary.contains(id) {
        selections[id] = nil
      } else {
        selections[id]?.removeAll { $0 == port }
      }
    }
  }
  @Published private(set) var consoleMode: Bool

  init(preferences: UserDefaults = .standard) {
    self.preferences = preferences
    consoleMode = preferences.object(forKey: Self.consoleKey) as? Bool ?? true
    if supportsAppMain, let bytes = preferences.data(forKey: Self.registryKey),
       let saved = try? JSONDecoder().decode(AppOutputRegistry3.self, from: bytes), saved.valid {
      registry = saved
    }
    #if !BANDROOM_TESTING
    availablePlayers = transport.$available.dropFirst().sink { [weak self] _ in
      Task { @MainActor in
        guard let self, self.watching else { return }
        self.populate(self.players, favorites: self.favorites)
      }
    }
    #endif
  }

  func setConsoleMode(_ value: Bool) {
    guard value != consoleMode else { return }
    selected?.drag(false)
    masterDrag(false)
    effectsID = nil
    preferences.set(value, forKey: Self.consoleKey)
    consoleMode = value
  }

  var savedFavorites: [String]? { preferences.stringArray(forKey: favoriteKey) }
  func isFavorite(_ id: String) -> Bool { favorites.contains { $0.id == id } }
  func canRoute(_ id: String) -> Bool { players.contains { $0.id == id } }
  @Published private(set) var selected: PlaybackRack3?
  @Published private(set) var states = [String: State]()
  @Published private(set) var scanning = false
  private var failedDestination: AnyCancellable?
  @Published var notice = "" {
    willSet { failedDestination = nil }
  }

  /// Clear only the error tied to the old destination, including on undo.
  func routeFailure(_ reason: String, for rack: PlaybackRack3) {
    notice = name(rack.bundleID) + " · " + reason
    failedDestination = rack.$profile.removeDuplicates(by: { $0.sameOutput(as: $1) }).dropFirst()
      .sink { [weak self] _ in self?.notice = "" }
  }

  @Published private(set) var effectsID: String?

  func toggleEffects(_ id: String) {
    guard profiles[id] != nil else { return }
    select(id)
    effectsID = effectsID == id ? nil : id
  }
  private var token = UUID()
  private var profiles = [String: PlaybackRack3]()
  private var observing: AnyCancellable?
  private var routes = [String: PlaybackConnection3]()
  private let busHub = PlaybackBusHub3()
  @Published private(set) var sharedOutputs = false
  @Published private var selections = [String: [PlaybackBusDestination3]]()

  // Change the ownership model only while idle. This prevents a second
  // output path from bypassing the shared ceiling during a live migration.
  func setSharedOutputs(_ enabled: Bool) {
    guard !active, sharedOutputs != enabled else { return }
    selections.removeAll()
    sharedOutputs = enabled
    notice = ""
  }

  func destinations(_ rack: PlaybackRack3) -> [PlaybackBusDestination3] {
    guard sharedOutputs, !rack.profile.automaticOutput, let primary = currentDestination(rack) else { return [] }
    guard let previous = selections[rack.bundleID], previous.first == primary else { return [primary] }
    return previous
  }

  func clearDestinations(_ rack: PlaybackRack3) {
    guard !rack.outputLocked else { return }
    selections[rack.bundleID] = nil
  }

  func toggleDestination(_ target: PlaybackBusDestination3, rack: PlaybackRack3) {
    var current = destinations(rack)
    guard profiles[rack.bundleID] === rack, !rack.outputLocked, !current.isEmpty, current.first != target
    else { return }
    if let index = current.firstIndex(of: target) {
      current.remove(at: index)
    } else {
      guard current.count < PlaybackBusMixer3.maximumDestinations, DevicePreferences3.eligible(target.uid),
            (0..<48).contains(target.pair), let port = outputPort?(target.uid),
            port.channels >= (target.pair + 1) * 2 else { return }
      current.append(target)
    }
    selections[rack.bundleID] = current
    notice = ""
  }

  func busPlan(_ rack: PlaybackRack3) throws -> PlaybackBusPlan3? {
    guard sharedOutputs else { return nil }
    guard routes.count < PlaybackBusMixer3.maximumApps else {
      throw OpusError(tr("共享输出最多接管 8 个应用。", "Shared outputs support up to eight apps."))
    }
    guard !rack.profile.automaticOutput else {
      throw OpusError(tr("共享输出需要指定设备。", "Choose a fixed device for shared outputs."))
    }
    return try PlaybackBusPlan3(destinations(rack), resolve: { outputPort?($0) },
      trims: { readTrims?($0) ?? OutputTrims3() }, levels: master.levels)
  }

  func routeID(_ id: String) -> UUID? { routes[id]?.id }
  var active: Bool { !states.isEmpty }
  var onIdle: (() -> Void)?
  var preferred: ((Int) -> AudioPort3?)?
  var outputPort: ((String) -> AudioPort3?)?
  @Published private(set) var lostOutputs = [String: String]()
  var maySwitch: (() -> Bool)?
  var mayApplyGraph: (() -> Bool)?
  var readTrims: ((String) -> OutputTrims3)?
  private var switching = Set<String>()

  func activeUID(_ id: String) -> String? { routes[id]?.outputUID }
  func activePair(_ id: String) -> Int? { routes[id]?.pair }

  func outputInfo(_ id: String) -> AppPlayback3.OutputInfo? {
    states[id] == .playing ? routes[id]?.info : nil
  }

  func updateTrims() {
    for route in routes.values {
      if let bus = route.bus {
        var values = [String: OutputTrims3]()
        for device in bus.plan.devices { values[device.uid] = readTrims?(device.uid) }
        bus.updateTrims(values, levels: master.levels)
      } else if let trims = readTrims?(route.outputUID) {
        let key = PlaybackBusDestination3(uid: route.outputUID, pair: route.pair)
        route.gain.update(trims.gains(route.pair) * level(key).multiplier)
      }
    }
  }

  private func followTarget(_ rack: PlaybackRack3) -> AudioPort3? {
    let p = rack.profile
    if p.automaticOutput { return preferred?(p.outputPair) }
    guard supportsAppMain, p.followsMain, registry.main == nil, !sharedOutputs,
      let target = destination(rack) else { return nil }
    return outputPort?(target.uid)
  }

  /// An automatic change is continuation of one explicit playback request.
  /// Recheck the same process set in createTap. Never resume a stopped player.
  func reconcileOutputs() {
    guard maySwitch?() == true, soloIDs.isEmpty else { return }
    for id in Array(routes.keys) {
      guard let route = routes[id], states[id] == .playing, let rack = profiles[id],
        canRoute(id), passesMix(id), level(.init(uid: route.outputUID, pair: route.pair)).multiplier > 0,
        let target = followTarget(rack),
        route.outputUID != target.id || (route.info != nil && route.info?.device != target.objectID)
      else { continue }
      stop(id, switchingOutput: true)
    }
  }

  /// A missed HAL notification must not leave a dead output marked playing.
  /// A successful automatic switch has already moved its route to .stopping.
  func checkOutputs(_ ports: [AudioPort3]) {
    for id in Array(routes.keys) {
      guard let route = routes[id], states[id] == .playing else { continue }
      if let bus = route.bus, !bus.plan.devices.allSatisfy({ $0.matches(LoopEndpoints3.unique($0.uid, in: ports)) }) {
        interruptOutput(id, route)
      } else {
        checkOutput(id, route, against: LoopEndpoints3.unique(route.outputUID, in: ports))
      }
    }
  }

  private func checkOutput(_ id: String, _ route: PlaybackConnection3, against port: AudioPort3?) {
    if let port, port.channels >= (route.pair + 1) * 2,
      route.info.map({ $0.device == port.objectID && $0.sampleRate == port.sampleRate }) ?? true { return }
    interruptOutput(id, route)
  }

  private func interruptOutput(_ id: String, _ route: PlaybackConnection3) {
    states[id] = .interrupted
    onRouteEnding?(id)
    profiles[id]?.onChange = nil
    profiles[id]?.drag(false)
    let label = name(id) + " · " + route.outputName
    lostOutputs[id] = label + tr(" · 输出中断", " · Output interrupted")
    route.holdOutput { [weak self, weak route] muted in
      Task { @MainActor in
        guard let self, let route, self.routes[id] === route, self.states[id] == .interrupted else { return }
        self.lostOutputs[id] = label + (muted
          ? tr(" · 路由已静音，还原后可能外放", " · Route muted. Restore may use speakers.")
          : tr(" · 输出中断，应用可能外放", " · Output lost. The app may use speakers."))
      }
    }
  }
  var onRouteEnding: ((String) -> Void)?
  var onSoloLoss: (() -> Void)?

  /// Session controls are applied to a copy at each playback route. They never
  /// rewrite a saved profile or hardware volume. Linked takes follow this mix.
  private struct Master: Equatable {
    var gain = 1.0
    var muted = false
    var limiter = false
    var levels = [PlaybackBusDestination3: AppOutputLevel3]()
  }
  func level(_ port: PlaybackBusDestination3) -> AppOutputLevel3 { master.levels[port] ?? .init() }

  func editLevel(_ port: PlaybackBusDestination3, _ change: (inout AppOutputLevel3) -> Void) {
    guard port.valid else { return }
    var value = level(port)
    change(&value)
    guard (0...1).contains(value.gain) else { return }
    editMaster { $0.levels[port] = value == AppOutputLevel3() ? nil : value }
  }
  @Published private var master = Master()
  @Published private(set) var masterSelected = false
  @Published private(set) var soloIDs = Set<String>()
  private var masterCommands = CommandHistory3<Master, String>(equivalent: ==)
  private var masterRevision = 0
  var masterGain: Double { master.gain }
  var masterMuted: Bool { master.muted }
  var limiterEnabled: Bool { master.limiter }

  func meter(_ id: String) -> PlaybackMeter3? {
    guard states[id] == .playing else { return nil }
    #if BANDROOM_TESTING
      if let meter = previewMeters[id] { return meter }
    #endif
    return routes[id]?.meter
  }

  func mixedProfile(_ profile: PlaybackProfile3, for id: String) -> PlaybackProfile3 {
    var result = profile
    result.gain *= master.gain
    result.muted = profile.muted || master.muted || (!soloIDs.isEmpty && !soloIDs.contains(id))
    return result
  }

  func isAudible(_ id: String) -> Bool {
    canRoute(id) && passesMix(id)
  }

  func passesMix(_ id: String) -> Bool {
    guard states[id] == .playing, let rack = profiles[id] else { return false }
    let result = mixedProfile(rack.profile, for: id)
    return !result.muted && result.gain > 0
  }

  var masterAudible: Bool { states.keys.contains(where: isAudible) }

  /// Ignore stale peaks on newly muted or restored routes. Read only the
  /// post-fader peaks, so decorating the title never runs another spectrum FFT.
  var masterHasSignal: Bool {
    states.keys.contains { id in
      guard isAudible(id), let peaks = meter(id)?.read(includeSpectrum: false) else { return false }
      return max(peaks.left, peaks.right) > 0.001
    }
  }

  private func refreshMix() {
    reconcileOutputs()
    for (id, route) in routes where states[id] != .stopping {
      guard let rack = profiles[id] else { continue }
      route.update(mixedProfile(rack.profile, for: id), limiter: limiterEnabled)
    }
  }

  /// Solo is an audition of live routes. Restoring a route releases its solo
  /// even if the player stays in favorites or reconnects under the same ID.
  func toggleSolo(_ id: String) {
    guard states[id] == .playing else { return }
    select(id)
    soloIDs.formSymmetricDifference([id])
    refreshMix()
  }

  func clearSolos() {
    guard !soloIDs.isEmpty else { return }
    soloIDs.removeAll()
    refreshMix()
  }

  func selectMaster() {
    guard !masterSelected else { return }
    selected?.drag(false)
    masterSelected = true
  }

  func masterDrag(_ active: Bool) {
    guard active != masterCommands.isGrouping else { return }
    objectWillChange.send()
    if active {
      selectMaster()
      masterCommands.begin()
    } else { masterCommands.finish() }
  }

  func setMasterGain(_ value: Double) {
    guard value.isFinite else { return }
    editMaster { $0.gain = min(1, max(0, value)) }
  }

  func toggleMasterMute() {
    masterDrag(false)
    editMaster { $0.muted.toggle() }
  }

  func toggleLimiter() {
    masterDrag(false)
    editMaster { $0.limiter.toggle() }
  }

  private func editMaster(_ change: (inout Master) -> Void) {
    selectMaster()
    var next = master
    change(&next)
    guard next != master else { return }
    masterCommands.record(from: master, to: next, label: "Master")
    masterRevision &+= 1
    let changed = master.levels != next.levels
    master = next
    if changed { updateTrims() } else { refreshMix() }
  }

  var target: EditTarget3 {
    if masterSelected {
      let revision = masterRevision
      return EditTarget3(undoTitle: tr("撤销主输出调整", "Undo master mix"),
        redoTitle: tr("重做主输出调整", "Redo master mix"),
        canUndo: !masterCommands.isGrouping && masterCommands.undoAction != nil,
        canRedo: !masterCommands.isGrouping && masterCommands.redoAction != nil,
        step: { [weak self] redo in
          guard let self, masterSelected, revision == masterRevision, !masterCommands.isGrouping,
            let next = masterCommands.step(forward: redo, current: master, validate: { _ in }) else { return }
          masterRevision &+= 1
          let changed = master.levels != next.levels
          master = next
          if changed { updateTrims() } else { refreshMix() }
        })
    }
    return EditTarget3(undoTitle: tr("撤销应用混音", "Undo app mix"),
      redoTitle: tr("重做应用混音", "Redo app mix"),
      canUndo: selected?.canUndo == true, canRedo: selected?.canRedo == true,
      step: { [weak self, weak selected] redo in
        guard let self, !masterSelected, let selected, selected === self.selected else { return }
        selected.history(redo)
      })
  }

  func rack(_ id: String) -> PlaybackRack3? { profiles[id] }
  func name(_ id: String) -> String { apps.first { $0.id == id }?.name ?? id }
  func select(_ id: String) {
    guard let rack = profiles[id] else { return }
    if masterSelected {
      masterDrag(false)
      masterSelected = false
      masterRevision &+= 1
    }
    observeRack(rack)
  }

  private func observeRack(_ rack: PlaybackRack3?) {
    guard selected !== rack else { return }
    selected?.drag(false)
    selected = rack
    observing = rack?.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
  }

  #if BANDROOM_TESTING
    var fixtureDriver: AppPlaybackDriver3?
    private var previewApps = false
    func usePreviewApps(_ enabled: Bool) {
      previewApps = enabled
      token = UUID()
      scanning = false
    }
    private var previewMeters = [String: PlaybackMeter3]()
    func previewRoutes(_ meters: [String: PlaybackMeter3]) {
      guard routes.isEmpty else { return }
      previewMeters = meters
      states = meters.mapValues { _ in .playing }
      soloIDs.formIntersection(meters.keys)
    }

    func previewPlaying(_ id: String?) {
      previewRoutes(id.map { [$0: PlaybackMeter3()] } ?? [:])
    }
  #endif
  /// Resolve a handful of familiar players through Launch Services. Never launch an
  /// app, start an audio tap or guess a browser helper from its bundle prefix.
  private static func installed(_ id: String) -> App? {
    guard AppPlayback3.eligibleApp(id),
      let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id),
      let bundle = Bundle(url: url), bundle.bundleIdentifier == id,
      bundle.object(forInfoDictionaryKey: "LSBackgroundOnly") as? Bool != true,
      bundle.object(forInfoDictionaryKey: "LSUIElement") as? Bool != true else { return nil }
    let name = bundle.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String
      ?? bundle.object(forInfoDictionaryKey: "CFBundleName") as? String
      ?? url.deletingPathExtension().lastPathComponent
    return (id, name)
  }

  func addFavorite(_ url: URL) {
    let access = url.startAccessingSecurityScopedResource()
    defer { if access { url.stopAccessingSecurityScopedResource() } }
    guard let id = Bundle(url: url)?.bundleIdentifier, let app = Self.installed(id) else {
      notice = tr("请选择已安装的播放器或浏览器。", "Choose an installed player or browser.")
      return
    }
    if !isFavorite(id) { saveFavorites(favorites + [app]) }
    select(id)
  }

  func toggleFavorite(_ id: String) {
    guard let app = apps.first(where: { $0.id == id }) else { return }
    saveFavorites(isFavorite(id) ? favorites.filter { $0.id != id } : favorites + [app])
  }

  private func saveFavorites(_ rows: [App]) {
    guard rows.count <= 32 else {
      notice = tr("最多可收藏 32 个应用。", "You can keep up to 32 favorites.")
      return
    }
    preferences.set(rows.map(\.id), forKey: favoriteKey)
    populate(players, favorites: rows)
  }

  /// Keep the requested app visible through scans even when it has no active audio
  /// client. Only the exact client list grants routing eligibility.
  private var routingSource: App?

  func showRoutingSource(_ app: App) {
    guard AppPlayback3.eligibleApp(app.id) else { return }
    effectsID = nil
    routingSource = app
    populate(players, favorites: favorites)
    select(app.id)
  }

  func clearRoutingSource() {
    guard routingSource != nil else { return }
    routingSource = nil
    populate(players, favorites: favorites)
  }

  var routingIndex: Int? {
    guard let source = routingSource, !masterSelected, selected?.bundleID == source.id else { return nil }
    return apps.firstIndex { $0.id == source.id }
  }

  var waitingForSource: String? {
    guard !scanning, let i = routingIndex, states[apps[i].id] == nil, !canRoute(apps[i].id) else { return nil }
    return apps[i].name
  }

  func scan() {
    #if BANDROOM_TESTING
      if previewApps { return }
    #endif
    guard AppPlayback3.supported else { return }
    let defaults = ["com.apple.Music", "com.google.Chrome", "com.colliderli.iina", "com.apple.logic10",
      "com.spotify.client", "com.apple.Safari", "org.videolan.vlc", "com.apple.QuickTimePlayerX"]
    // An intentionally empty list is distinct from a first launch.
    let rows = savedFavorites.map { $0.prefix(32).compactMap(Self.installed) }
      ?? Array(defaults.compactMap(Self.installed).prefix(4))
    watching = true
    populate(players, favorites: rows)
    scanning = true
    token = UUID()
    Task { [weak self] in await self?.refreshPlayers() }
  }

  /// The mixer view owns the polling task. No reads after close and no redraws
  /// when the set of exact, active Core Audio clients is unchanged.
  func refreshPlayers() async {
    #if BANDROOM_TESTING
      if previewApps { return }
    #endif
    guard watching else { return }
    let request = token
    let result = await Task.detached(priority: .utility) { AppPlayback3.apps() }.value
    guard !Task.isCancelled, request == token else { return }
    if scanning || !result.elementsEqual(players, by: ==) {
      populate(result, favorites: favorites)
    }
  }

  func populate(_ rows: [App], favorites pinned: [App] = []) {
    scanning = false
    var seen = Set<String>()
    favorites = pinned.filter { AppPlayback3.eligibleApp($0.id) && seen.insert($0.id).inserted }
    players = rows.filter { AppPlayback3.eligibleApp($0.id) }
    // Keep the user's order and preserve access to Restore while a route drains.
    var visible = favorites + players.filter { seen.insert($0.id).inserted }
    #if !BANDROOM_TESTING
    if watching {
      for id in transport.available.sorted() where seen.insert(id).inserted {
        if let player = Self.installed(id) { visible.append(player) }
      }
    }
    #endif
    if let routingSource, seen.insert(routingSource.id).inserted { visible.append(routingSource) }
    apps = visible + apps.filter { !seen.contains($0.id) && states[$0.id] != nil }
    let keep = Set(apps.map(\.id))
    if let effectsID, !keep.contains(effectsID) { self.effectsID = nil }
    profiles = profiles.filter { keep.contains($0.key) }
    selections = selections.filter { keep.contains($0.key) }
    let added = PlaybackRack3.rows(keep.subtracting(profiles.keys))
    for (id, rack) in added {
      rack.mayApplyGraph = { [weak self] in
        guard let self else { return false }
        return mayApplyGraph?() ?? true
      }
      profiles[id] = rack
    }
    // A player appearing or disappearing must not steal the master fader's undo focus.
    let retained = selected.flatMap { profiles[$0.bundleID] }
    observeRack(retained ?? apps.first.flatMap { profiles[$0.id] })
  }

  static func check(id: String, output: String, outputs: [AudioPort3], capturing: LoopPatch3?) throws {
    guard AppPlayback3.supported, AppPlayback3.allowsOutput(output),
      outputs.contains(where: { $0.id == output && $0.channels >= 2 }) else {
      throw OpusError(tr("请选择在线的立体声输出。", "Choose an available stereo output."))
    }
    if let capturing, capturing.wholeSystem || capturing.apps.contains(id)
      || capturing.graph.inputDevices.contains(output) {
      throw OpusError(tr("此应用或设备正用于采集。请先停止冲突的路由。",
        "This app or device is in use. Stop the conflicting route first."))
    }
  }

  @discardableResult
  func checkCapture(_ patch: LoopPatch3, publication: LoopPublish3? = nil) throws -> AudioCapturePlan3 {
    var feeds = [String: PlaybackFeed3]()
    for (id, state) in states {
      guard let rack = profiles[id] else { throw Failure.invalid }
      let uid = activeUID(id) ?? rack.profile.outputUID
      let conflict = routes[id]?.bus?.plan.devices.contains { patch.graph.inputDevices.contains($0.uid) } ?? false
      if patch.wholeSystem || conflict || patch.graph.inputDevices.contains(uid) {
        throw OpusError(tr("请在应用混音器中停止冲突的输出。", "Stop the conflicting output in App mixer."))
      }
      guard patch.apps.contains(id) else { continue }
      let buses = patch.graph.buses.filter { bus in
        patch.graph.cables.contains { $0.source.app == id && $0.bus == bus.id }
      }
      if let bus = buses.first(where: \.monitor) {
        throw OpusError(tr("混音器正在播放此应用，请关闭「\(bus.displayName)」的监听。",
          "Mixer already plays this app. Turn off Monitor on \(bus.displayName)."))
      }
      guard buses.contains(where: { $0.record || $0.id == publication?.bus }) else {
        throw OpusError(tr("请为已接管的应用启用录音或共享。", "Arm a bus or share it for the routed app."))
      }
      guard state == .playing, let feed = routes[id]?.feed, !uid.isEmpty else {
        throw OpusError(tr("请等待应用接管完成后再试。", "Wait for playback routing to finish and try again."))
      }
      feeds[id] = feed
    }
    return AudioCapturePlan3(feeds: feeds, independent: patch.apps.subtracting(feeds.keys))
  }

  func owns(_ plan: AudioCapturePlan3) -> Bool {
    plan.feeds.allSatisfy { id, feed in states[id] == .playing && routes[id]?.feed === feed }
  }

  func start(_ rack: PlaybackRack3, busPlan: PlaybackBusPlan3? = nil) {
    guard rack === selected, sharedOutputs == (busPlan != nil) else { return }
    let uid = destination(rack)?.uid ?? ""
    start(rack, uid: uid, expected: nil, busPlan: busPlan)
  }

  private func start(_ rack: PlaybackRack3, uid: String, expected: [UInt32: pid_t]?,
                     busPlan: PlaybackBusPlan3? = nil) {
    let id = rack.bundleID
    guard routes[id] == nil else { return }
    guard canRoute(id) else {
      notice = tr("请先在此应用中播放声音。", "Start playback in this app first.")
      if !active { onIdle?() }
      return
    }
    rack.drag(false)
    let pair = destination(rack)?.pair ?? rack.profile.outputPair
    let route = PlaybackConnection3(uid: uid, pair: pair,
      trims: readTrims?(uid) ?? OutputTrims3(), multiplier: level(.init(uid: uid, pair: pair)).multiplier,
      bus: busPlan.map { PlaybackBusRoute3(plan: $0, hub: busHub, limiter: limiterEnabled) })
    let requestedPort = outputPort?(uid)
    route.outputName = requestedPort?.name ?? tr("所选输出", "Selected output")
    if let busPlan {
      route.outputName = busPlan.devices.compactMap { outputPort?($0.uid)?.name }.joined(separator: " + ")
    }
    #if BANDROOM_TESTING
      route.tap.fixtureDriver = fixtureDriver
    #endif
    routes[id] = route
    states[id] = .starting
    notice = ""
    rack.transitioning = true
    rack.outputLocked = true
    rack.onChange = { [weak self, weak route] profile in
      guard let self else { return }
      reconcileOutputs()
      guard states[id] != .stopping else { return }
      route?.update(mixedProfile(profile, for: id), limiter: limiterEnabled)
    }
    let initial = mixedProfile(rack.profile, for: id)
    route.start(id, profile: initial, limiter: limiterEnabled, expected: expected, started: { [weak self, weak route] clients, info in
      Task { @MainActor in
        guard let self, let route, self.routes[id] === route, self.states[id] == .starting else { return }
        route.clients = clients
        route.info = info
        #if BANDROOM_TESTING
          if self.fixtureDriver != nil {
            route.clients = [1: 2]
            if let port = requestedPort {
              route.info = .init(device: port.objectID, sampleRate: port.sampleRate, sameClock: false)
            }
          }
        #endif
        self.profiles[id]?.transitioning = false
        if let bus = route.bus {
          guard let primary = bus.plan.devices.first, let info = route.info, info.device == primary.object,
                info.sampleRate == primary.rate,
                bus.plan.devices.allSatisfy({ $0.matches(self.outputPort?($0.uid)) }), bus.gate.activate() else {
            self.interruptOutput(id, route)
            return
          }
        }
        self.states[id] = .playing
        self.reconcileOutputs()
        // A device scan can finish while the HAL start callback is queued.
        // Let Auto switch first, then validate any route that remains here.
        if self.states[id] == .playing, let outputPort = self.outputPort, route.info != nil {
          self.checkOutput(id, route, against: outputPort(uid))
        }
      }
    }, failed: { [weak self, weak route] reason in
      Task { @MainActor in
        guard let self, let route, self.routes[id] === route, self.states[id] != .stopping else { return }
        guard self.states[id] != .interrupted else { return }
        if self.states[id] == .playing {
          // A borrowed feed must close before any output discovery delay.
          self.onRouteEnding?(id)
          // The watchdog can beat the device list notification on removal.
          try? await Task.sleep(for: .milliseconds(135))
          guard self.routes[id] === route, self.states[id] == .playing else { return }
          await self.onOutputFault?()
          guard self.routes[id] === route, self.states[id] == .playing else { return }
          // A stale device list does not authorize restoring a pinned route.
          if self.profiles[id]?.profile.automaticOutput == false && self.canRoute(id) {
            self.interruptOutput(id, route)
            return
          }
        }
        if let rack = self.profiles[id] { self.routeFailure(reason, for: rack) }
        self.stop(id)
      }
    })
  }

  var onOutputFault: (() async -> Void)?
  func stop(_ id: String) { stop(id, switchingOutput: false) }

  private func stop(_ id: String, switchingOutput: Bool) {
    if !switchingOutput { switching.remove(id) }
    guard let route = routes[id], states[id] != .stopping else { return }
    if switchingOutput {
      guard route.clients?.isEmpty == false else { return }
      switching.insert(id)
    }
    let clients = route.clients
    // A drag may roll back if its final save loses a race. Retire the
    // callback before that rollback can request a second automatic switch.
    profiles[id]?.onChange = nil
    lostOutputs[id] = nil
    states[id] = .stopping
    onRouteEnding?(id)
    profiles[id]?.drag(false)
    profiles[id]?.transitioning = true
    route.stop { [self] in
      Task { @MainActor in
        routes[id] = nil
        profiles[id]?.outputLocked = false
        profiles[id]?.transitioning = false
        states[id] = nil
        if switching.remove(id) != nil, maySwitch?() == true, soloIDs.isEmpty,
          let clients, let rack = profiles[id],
          let target = followTarget(rack), canRoute(id),
          !rack.profile.muted, !master.muted, master.gain > 0, rack.profile.gain > 0 {
          start(rack, uid: target.id, expected: clients)
          return
        }
        if soloIDs.contains(id) {
          if soloIDs.count == 1 { onSoloLoss?() }
          soloIDs.remove(id)
          refreshMix()
        }
        if !canRoute(id) && !isFavorite(id) { populate(players, favorites: favorites) }
        if !active { onIdle?() }
      }
    }
  }

  func stopAll() {
    for id in Array(routes.keys) { stop(id) }
  }

  func clear() {
    watching = false
    token = UUID()
    scanning = false
    guard !active else { return }
    masterDrag(false)
    masterCommands = CommandHistory3(equivalent: ==)
    masterRevision &+= 1
    master = Master()
    sharedOutputs = false
    selections.removeAll()
    masterSelected = false
    routingSource = nil
    populate([])
    notice = ""
  }
}
#endif
