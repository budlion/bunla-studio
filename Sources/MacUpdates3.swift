#if os(macOS)
import AppKit
import Combine

@MainActor final class MacUpdates3: ObservableObject {
  typealias Query = @Sendable (UpdateChannel3) async throws -> (MacRelease3, MacRelease3.Asset)?
  typealias Download = @Sendable (MacRelease3.Asset, MacUpdateTransfer3) async throws -> Void
  enum Phase: Equatable {
    case idle, checking, current, available, downloading, verifying, ready, scheduled
    case failed(UpdateIssue3)
    var busy: Bool { self == .checking || self == .downloading || self == .verifying }
  }

  static let window = "studio.updates"
  let product: MacUpdateProduct3
  private let defaults: UserDefaults
  private let query: Query
  private let transferFile: Download
  @Published private(set) var phase = Phase.idle
  @Published private(set) var offered: (release: MacRelease3, asset: MacRelease3.Asset)?
  @Published private(set) var canSchedule = false
  @Published private(set) var progress: Double?
  private var work: Task<Void, Never>?
  private var automatic = false

  /// Keep the previously shipped Studio preference and wire values.
  var betaEnabled: Bool {
    get { channel == .preview }
    set { channel = newValue ? .preview : .stable }
  }

  @Published var channel: UpdateChannel3 {
    didSet {
      guard channel != oldValue else { return }
      defaults.set(channel.rawValue, forKey: product.key("channel"))
      if channel == .stable {
        defaults.removeObject(forKey: product.key("offer.preview"))
        let key = product.key("nextLaunch")
        if let data = defaults.data(forKey: key),
          (try? JSONDecoder().decode(MacRelease3.self, from: data))?.channel != .stable {
          defaults.removeObject(forKey: key)
        }
      }
      if phase == .scheduled && offered?.release.channel == .stable { return }
      cancel()
      offered = nil
      canSchedule = false
      progress = nil
      phase = .idle
      if autoCheck { check(background: true) }
    }
  }
  @Published var autoCheck: Bool {
    didSet {
      defaults.set(autoCheck, forKey: product.key("check"))
      if autoCheck { check(background: true) }
      else if automatic && phase.busy { cancel() }
    }
  }
  @Published var autoDownload: Bool {
    didSet {
      defaults.set(autoDownload, forKey: product.key("download"))
      if autoCheck && autoDownload && phase == .available { download(background: true) }
      if !autoDownload && automatic && phase == .downloading { cancel() }
    }
  }

  init(defaults: UserDefaults = .standard, product: MacUpdateProduct3 = .current,
    query: Query? = nil,
    download: @escaping Download = { try await $1.download($0) }) {
    self.defaults = defaults
    self.product = product
    self.query = query ?? { try await MacUpdateTransfer3.release($0, product: product) }
    self.transferFile = download
    channel = product.preference(defaults)
    autoCheck = defaults.object(forKey: product.key("check")) as? Bool ?? (MacVersion3.packaged != nil)
    autoDownload = defaults.bool(forKey: product.key("download"))
    // Keep a preview install's initial choice when a newer stable build wins.
    if defaults.object(forKey: product.key("channel")) == nil, MacVersion3.packaged != nil {
      defaults.set(channel.rawValue, forKey: product.key("channel"))
    }
    if defaults.bool(forKey: product.key("lastFailure")) {
      phase = .failed(.install)
    } else if let data = defaults.data(forKey: offerKey),
      let release = try? JSONDecoder().decode(MacRelease3.self, from: data),
      channel.includes(release.channel),
      let asset = try? release.candidate(for: release.channel, after: .installed, product: product) {
      offered = (release, asset)
      phase = .verifying
      work = Task { [self] in await checkCache(release, asset, fetchIfMissing: false) }
    }
  }

  private var offerKey: String { product.key("offer." + channel.rawValue) }
  private var lastKey: String { product.key("last." + channel.rawValue) }
  var lastCheck: Date? { defaults.object(forKey: lastKey) as? Date }
  var due: Bool {
    guard autoCheck, phase != .failed(.install), !phase.busy, phase != .scheduled else { return false }
    guard let date = lastCheck else { return true }
    return date.timeIntervalSinceNow > 0 || date.timeIntervalSinceNow <= -86_400
  }

  func observe() async {
    do {
      try await Task.sleep(for: .seconds(10))
      while !Task.isCancelled {
        if due { check(background: true) }
        try await Task.sleep(for: .seconds(3600))
      }
    } catch { return }
  }

  func cancel() {
    work?.cancel()
    if phase == .scheduled {
      defaults.removeObject(forKey: product.key("nextLaunch"))
      phase = .ready
      return
    }
    phase = offered == nil ? .idle : .available
  }

  private func latest(_ requested: UpdateChannel3) async throws -> (MacRelease3, MacRelease3.Asset)? {
    // A preview feed can be empty or older than the latest stable. Never query
    // it when the listener has opted out. Treat a missing feed as no offer.
    var best: (MacRelease3, MacRelease3.Asset)?
    var newest = MacVersion3.installed
    var unavailable: Error?
    for source in UpdateChannel3.allCases where requested.includes(source) {
      try Task.checkCancellation()
      do {
        guard let (release, item) = try await query(source) else { continue }
        try Task.checkCancellation()
        guard let verified = try release.candidate(for: source, after: newest, product: product) else { continue }
        guard verified == item else { throw UpdateIssue3.feed }
        newest = try release.parsedVersion(for: product)
        best = (release, item)
      } catch {
        try Task.checkCancellation()
        unavailable = error
      }
    }
    // Never report "up to date" if a channel was unreachable.
    if best == nil, let unavailable { throw unavailable }
    return best
  }

  func check(background: Bool = false) {
    guard !phase.busy, phase != .scheduled, !background || autoCheck else { return }
    let requested = channel
    automatic = background
    offered = nil
    phase = .checking
    defaults.removeObject(forKey: product.key("lastFailure"))
    work = Task { [self] in
      do {
        let result = try await latest(requested)
        try Task.checkCancellation()
        defaults.set(Date(), forKey: lastKey)
        guard let (release, asset) = result else {
          defaults.removeObject(forKey: offerKey)
          phase = .current
          return
        }
        defaults.set(try JSONEncoder().encode(release), forKey: offerKey)
        offered = (release, asset)
        await checkCache(release, asset, fetchIfMissing: true)
      } catch { fail(error) }
    }
  }

  private func checkCache(_ release: MacRelease3, _ asset: MacRelease3.Asset, fetchIfMissing: Bool) async {
    let cached = await Task.detached { (try? asset.verify(asset.cache)) != nil }.value
    guard !Task.isCancelled else { return }
    if cached {
      await markReady(release)
    } else {
      phase = .available
      if fetchIfMissing && autoCheck && autoDownload { download(background: true) }
    }
  }

  private func markReady(_ release: MacRelease3) async {
    let install = await Task.detached { MacInstall3.canSchedule(release) }.value
    guard !Task.isCancelled else { return }
    canSchedule = install
    phase = .ready
  }

  func download(background: Bool = false) {
    guard let (release, asset) = offered, !phase.busy, phase != .scheduled else { return }
    automatic = background
    phase = .downloading
    progress = nil
    work = Task { [self] in
      let transfer = MacUpdateTransfer3(limit: asset.bytes) { [weak self] value in
        Task { @MainActor [weak self] in
          guard let self, self.phase == .downloading, self.offered?.asset == asset else { return }
          if value >= (self.progress ?? 0) + 0.01 { self.progress = value }
        }
      }
      do {
        try await transferFile(asset, transfer)
        try Task.checkCancellation()
        await markReady(release)
      } catch { fail(error) }
    }
  }

  /// A second hash check protects cached files that changed while the user was away.
  func confirm() {
    guard phase == .ready, let (release, asset) = offered else { return }
    phase = .verifying
    automatic = false
    work = Task { [self] in
      do {
        try await Task.detached { try asset.verify(asset.cache) }.value
        try Task.checkCancellation()
        if canSchedule {
          guard product == .current, product.preference(defaults).includes(release.channel),
            MacInstall3.canSchedule(release) else { throw UpdateIssue3.signature }
          defaults.set(try JSONEncoder().encode(release), forKey: product.key("nextLaunch"))
          phase = .scheduled
        } else {
          NSWorkspace.shared.activateFileViewerSelecting([asset.cache])
          phase = .ready
        }
      } catch { fail(error) }
    }
  }

  private func fail(_ error: Error) {
    if Task.isCancelled { return }
    phase = .failed(error as? UpdateIssue3 ?? (error is URLError ? .network : .file))
  }
}
#endif
