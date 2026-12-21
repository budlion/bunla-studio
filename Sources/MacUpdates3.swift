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
  private let defaults: UserDefaults
  private let query: Query
  private let transferFile: Download
  @Published private(set) var phase = Phase.idle
  @Published private(set) var offered: (release: MacRelease3, asset: MacRelease3.Asset)?
  @Published private(set) var canSchedule = false
  @Published private(set) var progress: Double?
  private var work: Task<Void, Never>?
  private var automatic = false

  @Published var channel: UpdateChannel3 {
    didSet {
      guard channel != oldValue else { return }
      defaults.set(channel.rawValue, forKey: "studio.updates.channel")
      cancel()
      offered = nil
      phase = .idle
      if autoCheck { check() }
    }
  }
  @Published var autoCheck: Bool {
    didSet {
      defaults.set(autoCheck, forKey: "studio.updates.check")
      if autoCheck { check(background: true) }
      else if automatic && phase.busy { cancel() }
    }
  }
  @Published var autoDownload: Bool {
    didSet {
      defaults.set(autoDownload, forKey: "studio.updates.download")
      if autoCheck && autoDownload && phase == .available { download(background: true) }
      if !autoDownload && automatic && phase == .downloading { cancel() }
    }
  }

  init(defaults: UserDefaults = .standard,
    query: @escaping Query = { try await MacUpdateTransfer3.release($0) },
    download: @escaping Download = { try await $1.download($0) }) {
    self.defaults = defaults
    self.query = query
    self.transferFile = download
    channel = defaults.string(forKey: "studio.updates.channel").flatMap(UpdateChannel3.init)
      ?? MacVersion3.packaged?.channel ?? .stable
    autoCheck = defaults.object(forKey: "studio.updates.check") as? Bool ?? (MacVersion3.packaged != nil)
    autoDownload = defaults.bool(forKey: "studio.updates.download")
    if defaults.bool(forKey: MacInstall3.failure) {
      phase = .failed(.install)
    } else if let data = defaults.data(forKey: offerKey),
      let release = try? JSONDecoder().decode(MacRelease3.self, from: data),
      let asset = try? release.candidate(for: channel, after: .installed) {
      offered = (release, asset)
      phase = .verifying
      work = Task { [self] in await checkCache(release, asset, fetchIfMissing: false) }
    }
  }

  private var offerKey: String { "studio.updates.offer." + channel.rawValue }
  private var lastKey: String { "studio.updates.last." + channel.rawValue }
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
      defaults.removeObject(forKey: MacInstall3.pending)
      phase = .ready
      return
    }
    phase = offered == nil ? .idle : .available
  }

  func check(background: Bool = false) {
    guard !phase.busy, phase != .scheduled, !background || autoCheck else { return }
    let requested = channel
    automatic = background
    offered = nil
    phase = .checking
    defaults.removeObject(forKey: MacInstall3.failure)
    work = Task { [self] in
      do {
        let result = try await query(requested)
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
          guard MacInstall3.canSchedule(release) else { throw UpdateIssue3.signature }
          defaults.set(try JSONEncoder().encode(release), forKey: MacInstall3.pending)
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
