#if os(macOS)
import CryptoKit
import Foundation
import CoreServices

/// CFBundleShortVersionString must stay numeric even on a prerelease.
struct MacVersion3: Comparable {
  let name: String
  let core: [Substring]
  let prerelease: [Substring]
  var channel: UpdateChannel3 { prerelease.isEmpty ? .stable : .preview }

  init?(_ name: String) {
    guard (1...64).contains(name.utf8.count),
      name.utf8.allSatisfy({ (48...57).contains($0) || (65...90).contains($0)
        || (97...122).contains($0) || $0 == 45 || $0 == 46 }) else { return nil }
    let parts = name.split(separator: "-", maxSplits: 1, omittingEmptySubsequences: false)
    let numbers = parts[0].split(separator: ".", omittingEmptySubsequences: false)
    let label = parts.count == 2 ? parts[1].split(separator: ".", omittingEmptySubsequences: false) : []
    func valid(_ value: Substring) -> Bool { !value.isEmpty && (value == "0" || value.first != "0") }
    guard numbers.count == 3, numbers.allSatisfy({ $0.allSatisfy(\.isNumber) && valid($0) }),
      label.allSatisfy({ !$0.allSatisfy(\.isNumber) || valid($0) }) else { return nil }
    self.name = name
    core = numbers
    prerelease = label
  }

  static func < (lhs: Self, rhs: Self) -> Bool {
    func lower(_ a: Substring, _ b: Substring) -> Bool {
      let x = a.allSatisfy(\.isNumber), y = b.allSatisfy(\.isNumber)
      if x != y { return x }
      if x && a.count != b.count { return a.count < b.count }
      return a < b
    }
    if lhs.core != rhs.core { return lhs.core.lexicographicallyPrecedes(rhs.core, by: lower) }
    if lhs.prerelease.isEmpty { return false }
    return rhs.prerelease.isEmpty || lhs.prerelease.lexicographicallyPrecedes(rhs.prerelease, by: lower)
  }

  static func stamped(_ info: [String: Any]?) -> Self? {
    guard let raw = info?["BunlaReleaseVersion"] as? String, let version = Self(raw),
      info?["CFBundleShortVersionString"] as? String == version.core.joined(separator: ".") else { return nil }
    return version
  }

  static let packaged = stamped(Bundle.main.infoDictionary)
  static let installed: Self = {
    if let packaged { return packaged }
    let label = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0"
    return Self(label + (label.split(separator: ".").count == 2 ? ".0-dev" : "-dev")) ?? Self("0.0.0-dev")!
  }()
}

enum UpdateChannel3: String, Codable, CaseIterable {
  case stable, preview
  var feed: URL { URL(string: "https://update.bunla-studio.app/\(rawValue).json")! }
}

enum UpdateIssue3: Error, Equatable {
  case feed, integrity, network, file, signature, install
}

struct MacRelease3: Codable, Equatable {
  struct Asset: Codable, Equatable {
    let name, sha256, url: String
    let bytes: Int64
  }
  let version: String
  let channel: UpdateChannel3
  let signed, notarized: Bool
  let downloads: [Asset]

  /// Bind every path component to the selected channel, architecture and version.
  /// Never use a remote release-notes URL, filename or redirect as an instruction.
  func candidate(for selected: UpdateChannel3, after current: MacVersion3) throws -> Asset? {
    guard version.first == "v", let next = MacVersion3(String(version.dropFirst())),
      channel == selected, next.channel == selected, !notarized || signed else { throw UpdateIssue3.feed }
    let suffix = signed ? "signed" : "unsigned"
    let name = "Bunla-Studio-\(next.name)-macOS-arm64-\(suffix).zip"
    let matches = downloads.filter { $0.name == name }
    guard matches.count == 1, let item = matches.first,
      item.url == "https://download.bunla-studio.app/\(version)/\(name)",
      (1...536_870_912).contains(item.bytes), item.sha256.utf8.count == 64,
      item.sha256.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
      else { throw UpdateIssue3.feed }
    return current < next ? item : nil
  }
  var notes: URL { URL(string: "https://github.com/budlion/bunla-studio/releases/tag/" + version)! }
}

extension MacRelease3.Asset {
  var cache: URL {
    URL.cachesDirectory.appending(path: "studio.rebuilt.bandroom3/Updates/\(sha256)/\(name)")
  }
  func verify(_ location: URL) throws {
    var file = location
    file.removeAllCachedResourceValues()
    let properties = try file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
    guard properties.isRegularFile == true, properties.isSymbolicLink != true,
      properties.fileSize == Int(bytes) else { throw UpdateIssue3.integrity }
    let stream = try FileHandle(forReadingFrom: file)
    defer { try? stream.close() }
    var digest = SHA256(), length: Int64 = 0
    while let data = try stream.read(upToCount: 1_048_576), !data.isEmpty {
      try Task.checkCancellation()
      if length == 0 && !data.starts(with: [0x50, 0x4b, 3, 4]) { throw UpdateIssue3.integrity }
      length += Int64(data.count)
      guard length <= bytes else { throw UpdateIssue3.integrity }
      digest.update(data: data)
    }
    guard length == bytes, digest.finalize().map({ String(format: "%02x", $0) }).joined() == sha256
    else { throw UpdateIssue3.integrity }
  }

  func store(_ temporary: URL) throws {
    try verify(temporary)
    let manager = FileManager.default
    try manager.createDirectory(at: cache.deletingLastPathComponent(), withIntermediateDirectories: true,
      attributes: [.posixPermissions: 0o700])
    // Preserve the platform's normal user approval flow, even for manual ZIP handoff.
    var file = temporary, values = URLResourceValues()
    values.quarantineProperties = [
      kLSQuarantineTypeKey as String: kLSQuarantineTypeWebDownload as String,
      kLSQuarantineDataURLKey as String: URL(string: url)!
    ]
    try file.setResourceValues(values)
    if manager.fileExists(atPath: cache.path(percentEncoded: false)) {
      _ = try manager.replaceItemAt(cache, withItemAt: file, options: .usingNewMetadataOnly)
    } else {
      try manager.moveItem(at: file, to: cache)
    }
  }
}

/// Use a cookie-free session. Reject all HTTP redirects, including redirects between trusted hosts.
final class MacUpdateTransfer3: NSObject, URLSessionDownloadDelegate {
  private let limit: Int64
  private let progress: @Sendable (Double) -> Void
  init(limit: Int64, progress: @escaping @Sendable (Double) -> Void = { _ in }) {
    self.limit = limit
    self.progress = progress
  }
  func urlSession(_ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask,
    didFinishDownloadingTo location: URL) {}

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64,
    totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
    if totalBytesWritten > limit || totalBytesExpectedToWrite > limit {
      downloadTask.cancel()
    } else { progress(Double(totalBytesWritten) / Double(limit)) }
  }

  func fetch(_ url: URL, feed: Bool) async throws -> URL? {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    config.urlCache = nil
    config.timeoutIntervalForRequest = 30
    config.timeoutIntervalForResource = feed ? 60 : 1800
    let session = URLSession(configuration: config)
    defer { session.finishTasksAndInvalidate() }
    var request = URLRequest(url: url)
    request.setValue("BunlaStudio-MacUpdater/1.0", forHTTPHeaderField: "User-Agent")
    let (file, response) = try await session.download(for: request, delegate: self)
    guard let http = response as? HTTPURLResponse, http.url == url else {
      try? FileManager.default.removeItem(at: file)
      throw UpdateIssue3.network
    }
    if feed && http.statusCode == 404 {
      try? FileManager.default.removeItem(at: file)
      return nil
    }
    guard http.statusCode == 200,
      http.mimeType == (feed ? "application/json" : "application/zip"),
      let size = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= limit else {
      try? FileManager.default.removeItem(at: file)
      throw UpdateIssue3.network
    }
    return file
  }

  static func release(_ channel: UpdateChannel3) async throws -> (MacRelease3, MacRelease3.Asset)? {
    guard let file = try await Self(limit: 65_536).fetch(channel.feed, feed: true) else { return nil }
    defer { try? FileManager.default.removeItem(at: file) }
    guard let release = try? JSONDecoder().decode(MacRelease3.self, from: Data(contentsOf: file))
    else { throw UpdateIssue3.feed }
    guard let asset = try release.candidate(for: channel, after: .installed) else { return nil }
    return (release, asset)
  }

  func download(_ asset: MacRelease3.Asset) async throws {
    guard let url = URL(string: asset.url), let file = try await fetch(url, feed: false)
    else { throw UpdateIssue3.network }
    defer { try? FileManager.default.removeItem(at: file) }
    try Task.checkCancellation()
    try asset.store(file)
  }
}
#endif
