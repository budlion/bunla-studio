import Foundation
import CryptoKit

@main @MainActor struct MacUpdateCheck {
  typealias Asset = MacRelease3.Asset
  struct Failure: Error { let message: String }

  static func require(_ value: Bool, _ label: String) throws {
    guard value else { throw Failure(message: label) }
    print("PASS", label)
  }

  static func reject(_ label: String, _ run: () throws -> Void) throws {
    do { try run() }
    catch { print("PASS", label); return }
    throw Failure(message: label)
  }

  static func wait(_ updates: MacUpdates3) async throws {
    for _ in 0..<300 where updates.phase.busy { try await Task.sleep(for: .milliseconds(20)) }
    if updates.phase.busy { throw Failure(message: "Update did not finish") }
  }

  static func main() async throws {
    let fm = FileManager.default
    let root = fm.temporaryDirectory.appending(path: UUID().uuidString)
    try fm.createDirectory(at: root, withIntermediateDirectories: true)
    defer { try? fm.removeItem(at: root) }
    let suite = "studio.updates.tests." + UUID().uuidString
    let prefs = UserDefaults(suiteName: suite)!
    defer { prefs.removePersistentDomain(forName: suite) }
    let current = MacVersion3("3.2.0-preview.2")!
    let info = ["BunlaReleaseVersion": current.name, "CFBundleShortVersionString": "3.2.0"]
    try require(MacVersion3.stamped(info) == current && current.channel == .preview, "Package preserves preview.2")
    try require(MacVersion3.stamped(["BunlaReleaseVersion": current.name,
      "CFBundleShortVersionString": "3.3.0"]) == nil, "Reject mismatched stamp")
    let order = ["3.2.0-preview.1", current.name, "3.2.0-preview.3", "3.2.0-preview.10",
      "3.2.0-rc.1", "3.2.0", "3.2.1", "3.10.0", "12.0.0"]
    try require(order.map { MacVersion3($0)! }.reversed().sorted().map(\.name) == order,
      "Numeric prerelease and stable precedence")
    try require(["3.2", "3.2.0-", "3.2.0-01", "3.2.0-a..1", "3.02.0", "3.2.0/evil",
      "3.2.0+a", "3.2.0-ᚠ"].allSatisfy({ MacVersion3($0) == nil }), "Reject malformed versions")
    try require(UpdateChannel3.stable.feed.absoluteString == "https://update.bunla-studio.app/stable.json"
      && UpdateChannel3.preview.feed.absoluteString == "https://update.bunla-studio.app/preview.json", "Fixed feeds")

    let payload = Data([80, 75, 3, 4]) + Data(UUID().uuidString.utf8)
    let digest = SHA256.hash(data: payload).map { String(format: "%02x", $0) }.joined()
    func fixture(_ version: String = "3.2.0-preview.3", _ channel: UpdateChannel3 = .preview,
      signed: Bool = false, domain: String = "download.bunla-studio.app", arch: String = "arm64",
      size: Int64? = nil, hash: String? = nil, copies: Int = 1) -> MacRelease3 {
      let name = "Bunla-Studio-\(version)-macOS-\(arch)-\(signed ? "signed" : "unsigned").zip"
      let url = "https://\(domain)/v\(version)/\(name)"
      let item = Asset(name: name, sha256: hash ?? digest, url: url, bytes: size ?? Int64(payload.count))
      return MacRelease3(version: "v" + version, channel: channel, signed: signed, notarized: signed,
        downloads: Array(repeating: item, count: copies))
    }
    for older in ["3.2.0-preview.1", current.name] {
      try require(try fixture(older).candidate(for: .preview, after: current) == nil, "No reinstall or downgrade to " + older)
    }
    try require(try fixture("3.2.0", .stable).candidate(for: .stable, after: current) != nil,
      "Stable release can replace a preview")
    for (index, invalid) in [fixture("3.2.0"), fixture("3.2.1-dev.1", .stable), fixture(arch: "x86_64"),
      fixture(domain: "download.bunla-studio.app.example"), fixture(domain: "other.example"),
      fixture(copies: 2), fixture(size: -2), fixture(size: 700_000_000), fixture(hash: "../")].enumerated() {
      try reject("Reject invalid feed \(index)") { _ = try invalid.candidate(for: .preview, after: current) }
    }
    let offer = fixture()
    let decoded = try JSONDecoder().decode(MacRelease3.self, from: JSONEncoder().encode(offer))
    guard let asset = try decoded.candidate(for: .preview, after: current) else {
      throw Failure(message: "Missing preview.3")
    }
    try require(offer == decoded, "Decode preview.3 from the update service shape")
    let audio = MacUpdateProduct3.audio
    try require(audio.feed(.stable).absoluteString == "https://update.bunla-studio.app/audio-stable.json"
      && audio.feed(.preview).absoluteString == "https://update.bunla-studio.app/audio-preview.json",
      "Standalone Audio has separate feeds")
    try require(audio.matches(identifier: "studio.rebuilt.bandroom3.audio", audioOnly: true)
      && !audio.matches(identifier: "studio.rebuilt.bandroom3", audioOnly: true)
      && !audio.matches(identifier: "studio.rebuilt.bandroom3.audio", audioOnly: false)
      && !MacUpdateProduct3.studio.matches(identifier: "studio.rebuilt.bandroom3", audioOnly: true),
      "Bundle ID and Audio-only flag must agree")
    _ = try MacInstall3.developerRequirement(product: audio)
    func audioOffer(_ label: String, signed: Bool = true, notarized: Bool = true) -> MacRelease3 {
      let name = "Bunla-Audio-\(label)-macOS-arm64.zip"
      let file = Asset(name: name, sha256: digest, url: "https://download.bunla-studio.app/audio-v\(label)/\(name)",
        bytes: Int64(payload.count))
      return MacRelease3(version: "audio-v" + label, channel: MacVersion3(label)!.channel,
        signed: signed, notarized: notarized, downloads: [file])
    }
    let beta = audioOffer("3.2.4-beta.2"), stable = audioOffer("3.2.4")
    let betaAsset = beta.downloads[0], stableAsset = stable.downloads[0]
    try require(try beta.candidate(for: .preview, after: current, product: audio) == betaAsset &&
      beta.notes.absoluteString.hasSuffix("/audio-v3.2.4-beta.2"), "Audio preview URL, version and release notes")
    try require(try stable.candidate(for: .stable, after: MacVersion3("3.2.4-beta.2")!, product: audio) == stableAsset,
      "Stable Audio may replace Beta with matching core")
    try require(try stable.candidate(for: .stable, after: MacVersion3("3.2.5-beta.1")!, product: audio) == nil,
      "Disabling Beta cannot downgrade an installed preview")
    try reject("Studio rejects Audio offers") { _ = try beta.candidate(for: .preview, after: current, product: .studio) }
    try reject("Audio rejects Studio offers") { _ = try offer.candidate(for: .preview, after: current, product: audio) }
    try reject("Audio rejects an ad hoc feed") {
      _ = try audioOffer("3.2.4", signed: false, notarized: false).candidate(for: .stable, after: current, product: audio)
    }
    try reject("Audio rejects missing notarization") {
      _ = try audioOffer("3.2.4", notarized: false).candidate(for: .stable, after: current, product: audio)
    }
    try reject("Studio rejects unsigned stable releases after the Developer ID transition") {
      _ = try fixture("3.2.4", .stable).candidate(for: .stable, after: current)
    }
    for suffix in ["alpha.1", "dev.1.2", "beta.x", "rc"] {
      try reject("Audio rejects unsupported label " + suffix) {
        _ = try audioOffer("3.2.5-" + suffix).candidate(for: .preview, after: current, product: audio)
      }
    }
    try require(betaAsset.cache.path.contains("studio.rebuilt.bandroom3.audio/Updates/") &&
      asset.cache.path.contains("studio.rebuilt.bandroom3/Updates/"), "Cache is scoped to product")
    let tampered = root.appending(path: "bad.zip")
    try Data(payload.dropFirst()).write(to: tampered)
    try reject("Truncated package refused") { try asset.verify(tampered) }
    try (payload.dropLast() + Data([0])).write(to: tampered)
    try reject("Same-size tampering refused") { try asset.verify(tampered) }
    try payload.write(to: tampered)
    let link = root.appending(path: "link")
    try fm.createSymbolicLink(at: link, withDestinationURL: tampered)
    try reject("Cache symlink refused") { try asset.verify(link) }

    try require(!MacInstall3.canSchedule(offer), "Unsigned preview stays manual")
    _ = try MacInstall3.developerRequirement()
    try require(!MacInstall3.canSchedule(fixture(signed: true)), "Feed flags cannot authorize an unsigned host")
    prefs.set("preview", forKey: "studio.updates.channel")
    prefs.set(try JSONEncoder().encode(offer), forKey: MacInstall3.pending)
    try require(!MacInstall3.installOnLaunch(defaults: prefs) && prefs.data(forKey: MacInstall3.pending) == nil
      && prefs.bool(forKey: MacInstall3.failure),
      "Reject forged unsigned install requests")
    prefs.removeObject(forKey: MacInstall3.failure)

    // Only use temporary fixtures. Never run a bundled app or touch user defaults in these tests.
    let app = root.appending(path: "Current.app"), replacement = root.appending(path: "New.app")
    try fm.createDirectory(at: app, withIntermediateDirectories: true)
    try fm.createDirectory(at: replacement, withIntermediateDirectories: true)
    try payload.write(to: app.appending(path: "original"))
    try reject("Launch failure rolls back atomically") {
      try MacInstall3.swap(app, replacement) { throw UpdateIssue3.install }
    }
    try require(try Data(contentsOf: app.appending(path: "original")) == payload, "Original bundle restored")
    try MacInstall3.swap(app, replacement) {}
    try require(try Data(contentsOf: replacement.appending(path: "original")) == payload, "Same-volume exchange")
    if CommandLine.arguments.count > 1 {
      let package = URL(filePath: CommandLine.arguments[1])
      let unpacked = try MacInstall3.unpack(package, directory: root, name: "Fixture")
      try require(try Data(contentsOf: unpacked.appending(path: "Contents/check")) == Data("fixture".utf8)
        && !fm.fileExists(atPath: root.appending(path: "Fixture/NOTICE").path(percentEncoded: false)),
        "Extract only the candidate bundle from a ditto archive")
      let destination = root.appending(path: "audio")
      try fm.createDirectory(at: destination, withIntermediateDirectories: false)
      let companion = try MacInstall3.unpack(package, directory: destination, name: "Fixture", product: .audio)
      try require(try Data(contentsOf: companion.appending(path: "Contents/check")) == Data("audio".utf8)
        && !fm.fileExists(atPath: destination.appending(path: "Fixture/Bunla.app").path(percentEncoded: false)),
        "Standalone extraction selects Bunla Audio.app and leaves Studio behind")
    }
    prefs.set("preview", forKey: "studio.updates.channel")
    prefs.set(true, forKey: "studio.updates.check")
    prefs.set(true, forKey: "studio.updates.download")
    if CommandLine.arguments.count > 2 {
      let origin = URL(string: CommandLine.arguments[2])!
      guard origin.host() == "127.0.0.1" else { throw Failure(message: "Loopback required") }
      let feed = MacUpdateTransfer3(limit: 65536)
      let manifest = try await feed.fetch(origin.appending(path: "preview.json"), feed: true)!
      defer { try? fm.removeItem(at: manifest) }
      try require(try Data(contentsOf: manifest) == Data(#"{"channel":"preview"}"#.utf8), "Manifest response")
      try require(try await feed.fetch(origin.appending(path: "stable.json"), feed: true) == nil, "Absent stable channel")
      let client = MacUpdateTransfer3(limit: 8)
      let file = try await client.fetch(origin.appending(path: "package"), feed: false)!
      defer { try? fm.removeItem(at: file) }
      try require(try Data(contentsOf: file).count == 8, "ZIP transfer")
      for bad in ["redirect", "oversized", "wrong"] {
        do { _ = try await client.fetch(origin.appending(path: bad), feed: false) }
        catch { print("PASS Reject", bad); continue }
        throw Failure(message: bad)
      }
    }
    let store = asset.cache.deletingLastPathComponent()
    try require(!fm.fileExists(atPath: store.path(percentEncoded: false)), "New isolated cache")
    defer { try? fm.removeItem(at: store) }
    let updates = MacUpdates3(defaults: prefs, query: { channel in
      if channel == .stable { return nil }
      return (offer, asset)
    }, download: { item, _ in try item.store(tampered) })
    try require(updates.channel == .preview && updates.autoDownload && updates.due, "Persisted automatic settings")
    updates.check(background: true)
    try await wait(updates)
    try require(updates.phase == .ready && !updates.canSchedule && !updates.due,
      "Background check verifies a cached download without installation")
    let reopened = MacUpdates3(defaults: prefs)
    try await wait(reopened)
    try require(reopened.phase == .ready && !reopened.due, "Restore verified cache without a second network check")
    try asset.verify(asset.cache)
    try require(try asset.cache.resourceValues(forKeys: [.quarantinePropertiesKey]).quarantineProperties != nil,
      "Downloaded ZIP retains system quarantine")
    try Data("changed".utf8).write(to: asset.cache)
    updates.confirm()
    try await wait(updates)
    try require(updates.phase == .failed(.integrity), "Recheck before manual ZIP handoff")
    updates.channel = .stable
    try await wait(updates)
    try require(updates.phase == .current && updates.offered == nil, "No stable package yet")
    updates.autoCheck = false
    updates.channel = .preview
    updates.check(background: true)
    try require(!updates.due && updates.phase == .idle, "Automatic check opt-out")
    let stale = MacUpdates3(defaults: prefs, query: { _ in
      try? await Task.sleep(for: .milliseconds(80))
      return (offer, asset)
    })
    stale.check()
    stale.channel = .stable
    try await Task.sleep(for: .milliseconds(130))
    try require(stale.phase == .idle && stale.offered == nil, "Reject a late response after switching channels")

    let queued = audio.key("nextLaunch")
    prefs.set(false, forKey: audio.key("check"))
    let companion = MacUpdates3(defaults: prefs, product: audio, query: { source in
      source == .stable ? (stable, stableAsset) : (beta, betaAsset)
    })
    try require(!companion.betaEnabled && !companion.autoDownload, "Audio starts with separate preferences")
    companion.betaEnabled = true
    companion.check()
    try await wait(companion)
    try require(companion.offered?.release == stable, "Beta listeners get a newer stable build")
    prefs.set(try JSONEncoder().encode(stable), forKey: queued)
    companion.betaEnabled = false
    try require(prefs.data(forKey: queued) != nil, "Beta opt-out preserves a scheduled stable install")
    prefs.removeObject(forKey: queued)

    let newer = audioOffer("3.2.5-beta.1")
    // Storing Studio's transfer moved the first temporary file into its cache.
    try payload.write(to: tampered)
    let automatic = MacUpdates3(defaults: prefs, product: audio, query: { source in
      source == .stable ? (stable, stableAsset) : (newer, newer.downloads[0])
    }, download: { item, _ in try item.store(tampered) })
    automatic.betaEnabled = true
    automatic.autoDownload = true
    automatic.autoCheck = true
    try await wait(automatic)
    try require(automatic.phase == .ready && automatic.offered?.release == newer && !automatic.canSchedule,
      "Audio automatically downloads a newer Beta and waits for approval")
    let restored = MacUpdates3(defaults: prefs, product: audio, query: { source in
      guard source == .stable else { throw UpdateIssue3.feed }
      return nil
    })
    try await wait(restored)
    try require(restored.betaEnabled && restored.phase == .ready, "Restore Audio Beta choice and verified package")
    prefs.set(try JSONEncoder().encode(newer), forKey: queued)
    restored.betaEnabled = false
    try await wait(restored)
    try require(restored.phase == .current && restored.offered == nil && prefs.data(forKey: queued) == nil
      && prefs.data(forKey: audio.key("offer.preview")) == nil,
      "Beta off drops the pending preview, clears its offer and queries only stable")
    try require(!MacUpdates3(defaults: prefs, product: audio).betaEnabled && !updates.autoCheck &&
      prefs.bool(forKey: "studio.updates.check") == false && prefs.bool(forKey: audio.key("check")),
      "Beta opt-out survives relaunch and the products keep independent daily checks")
    prefs.set(try JSONEncoder().encode(offer), forKey: MacInstall3.pending)
    try require(!MacInstall3.installOnLaunch(defaults: prefs) && prefs.data(forKey: MacInstall3.pending) == nil
      && !prefs.bool(forKey: MacInstall3.failure), "Launch discards a stale preview after opting out")
    prefs.set(false, forKey: audio.key("check"))
    let delayed = MacUpdates3(defaults: prefs, product: audio, query: { source in
      source == .stable ? nil : (beta, betaAsset)
    }, download: { _, _ in try? await Task.sleep(for: .milliseconds(100)) })
    delayed.betaEnabled = true
    delayed.check()
    try await wait(delayed)
    try require(delayed.phase == .available && delayed.offered?.release == beta, "Audio may have only a preview")
    delayed.download()
    await Task.yield()
    delayed.betaEnabled = false
    try await Task.sleep(for: .milliseconds(140))
    try require(delayed.phase == .idle && delayed.offered == nil, "A late download cannot revive a disabled Beta")
    for failed in UpdateChannel3.allCases {
      let fallback = MacUpdates3(defaults: prefs, product: audio, query: { source in
        if source == failed { throw URLError(.timedOut) }
        return source == .stable ? (stable, stableAsset) : (beta, betaAsset)
      })
      fallback.betaEnabled = true
      try await wait(fallback)
      fallback.check()
      try await wait(fallback)
      try require(fallback.offered?.release == (failed == .stable ? beta : stable),
        "An unavailable \(failed.rawValue) feed cannot hide a valid update")
    }
    let incomplete = MacUpdates3(defaults: prefs, product: audio, query: { source in
      if source == .preview { throw URLError(.timedOut) }
      return nil
    })
    try await wait(incomplete)
    incomplete.check()
    try await wait(incomplete)
    try require(incomplete.phase == .failed(.network), "Do not claim current when one feed was unreachable")
  }
}
