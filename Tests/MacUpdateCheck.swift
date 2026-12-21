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
    prefs.set(try JSONEncoder().encode(offer), forKey: MacInstall3.pending)
    try require(!MacInstall3.installOnLaunch(defaults: prefs) && prefs.data(forKey: MacInstall3.pending) == nil,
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
  }
}
