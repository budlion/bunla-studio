#if os(macOS)
import AppKit
import Combine
import Foundation

/// Only the serial control queue touches the HAL route and its DSP reference.
/// The audio thread receives an already prepared processor.
private final class PlaybackConnection3: @unchecked Sendable {
  private let queue = DispatchQueue(label: "app.bunla-studio.playback.control")
  private let tap = AppPlayback3()
  private var processor: PlaybackRackDSP3?

  func start(_ id: String, profile: PlaybackProfile3,
             started: @escaping @Sendable () -> Void, failed: @escaping AppPlayback3.Failure) {
    queue.async { [self] in
      do {
        try tap.start(bundleID: id, outputUID: profile.outputUID, makeProcess: { rate in
          let dsp = PlaybackRackDSP3(sampleRate: rate, profile: profile)
          processor = dsp
          return { left, right, _ in dsp.process(left, right) }
        }, failed: failed)
        started()
      } catch { failed(error.localizedDescription) }
    }
  }

  func update(_ profile: PlaybackProfile3) {
    queue.async { [self] in processor?.update(profile) }
  }

  func stop(_ done: @escaping @Sendable () -> Void) {
    queue.async { [self] in
      tap.stop()
      processor = nil
      done()
    }
  }
}

@MainActor final class PlaybackDesk3: ObservableObject {
  enum State { case starting, playing, stopping }
  typealias App = (id: String, name: String)
  @Published private(set) var apps = [App]()
  private var favorites = [App]()
  private var players = [App]()
  private let preferences: UserDefaults
  private let favoriteKey = "audio.playback.favorites.v1"
  private var watching = false

  init(preferences: UserDefaults = .standard) { self.preferences = preferences }

  var savedFavorites: [String]? { preferences.stringArray(forKey: favoriteKey) }
  func isFavorite(_ id: String) -> Bool { favorites.contains { $0.id == id } }
  func canRoute(_ id: String) -> Bool { players.contains { $0.id == id } }
  @Published private(set) var selected: PlaybackRack3?
  @Published private(set) var states = [String: State]()
  @Published private(set) var scanning = false
  @Published var notice = ""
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
  var active: Bool { !states.isEmpty }
  var onIdle: (() -> Void)?

  var target: EditTarget3 {
    EditTarget3(undoTitle: tr("撤销应用混音", "Undo app mix"),
      redoTitle: tr("重做应用混音", "Redo app mix"),
      canUndo: selected?.canUndo == true, canRedo: selected?.canRedo == true,
      step: { [weak self, weak selected] redo in
        guard let selected, selected === self?.selected else { return }
        selected.history(redo)
      })
  }

  func rack(_ id: String) -> PlaybackRack3? { profiles[id] }
  func name(_ id: String) -> String { apps.first { $0.id == id }?.name ?? id }
  func select(_ id: String) {
    guard selected?.bundleID != id, apps.contains(where: { $0.id == id }) else { return }
    selected?.drag(false)
    let rack = profiles[id] ?? PlaybackRack3(bundleID: id)
    profiles[id] = rack
    selected = rack
    observing = rack.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
  }

  #if BANDROOM_TESTING
    func previewPlaying(_ id: String?) {
      guard routes.isEmpty else { return }
      states = id.map { [$0: .playing] } ?? [:]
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

  func scan() {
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
    let visible = favorites + players.filter { seen.insert($0.id).inserted }
    apps = visible + apps.filter { !seen.contains($0.id) && states[$0.id] != nil }
    let keep = Set(apps.map(\.id))
    if let selected, !keep.contains(selected.bundleID) {
      selected.drag(false)
      self.selected = nil
      observing = nil
    }
    if let effectsID, !keep.contains(effectsID) { self.effectsID = nil }
    profiles = profiles.filter { keep.contains($0.key) }
    profiles.merge(PlaybackRack3.rows(keep.subtracting(profiles.keys))) { existing, _ in existing }
    if selected == nil, let first = apps.first { select(first.id) }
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

  func checkCapture(_ patch: LoopPatch3) throws {
    for id in states.keys {
      guard let rack = profiles[id] else { throw Failure.invalid }
      let uid = rack.profile.outputUID
      if patch.wholeSystem || patch.apps.contains(id) || patch.graph.inputDevices.contains(uid) {
        throw OpusError(tr("请在应用混音器中停止冲突的输出。", "Stop the conflicting output in App mixer."))
      }
    }
  }

  func start(_ rack: PlaybackRack3) {
    let id = rack.bundleID
    guard rack === selected, routes[id] == nil else { return }
    guard canRoute(id) else {
      notice = tr("请先在此应用中播放声音。", "Start playback in this app first.")
      if !active { onIdle?() }
      return
    }
    rack.drag(false)
    let route = PlaybackConnection3()
    routes[id] = route
    states[id] = .starting
    notice = ""
    rack.transitioning = true
    rack.outputLocked = true
    rack.onChange = { [weak route] in route?.update($0) }
    route.start(id, profile: rack.profile, started: { [weak self, weak route] in
      Task { @MainActor in
        guard let self, let route, self.routes[id] === route, self.states[id] == .starting else { return }
        self.states[id] = .playing
        self.profiles[id]?.transitioning = false
      }
    }, failed: { [weak self, weak route] reason in
      Task { @MainActor in
        guard let self, let route, self.routes[id] === route, self.states[id] != .stopping else { return }
        self.notice = self.name(id) + " · " + reason
        self.stop(id)
      }
    })
  }

  func stop(_ id: String) {
    guard let route = routes[id], states[id] != .stopping else { return }
    profiles[id]?.drag(false)
    profiles[id]?.transitioning = true
    states[id] = .stopping
    profiles[id]?.onChange = nil
    route.stop { [self] in
      Task { @MainActor in
        routes[id] = nil
        profiles[id]?.outputLocked = false
        profiles[id]?.transitioning = false
        states[id] = nil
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
    populate([])
    notice = ""
  }
}
#endif
