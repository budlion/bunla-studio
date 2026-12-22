#if os(macOS)
import AppKit
import Security

/// The updater never asks the running editor to exit. A user-confirmed installation
/// is consumed before any document, recording, or audio device opens on a later GUI launch.
enum MacInstall3 {
  static let pending = MacUpdateProduct3.current.key("nextLaunch")
  static let failure = MacUpdateProduct3.current.key("lastFailure")
  private static let flags = SecCSFlags(rawValue:
    kSecCSCheckAllArchitectures | kSecCSCheckNestedCode | kSecCSStrictValidate)

  static func developerRequirement(product: MacUpdateProduct3 = .current) throws -> SecRequirement {
    let rule = """
      anchor apple generic and identifier "\(product.identifier)"
      and certificate 1[field.1.2.840.113635.100.6.2.6] exists
      and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and notarized
      """
    var requirement: SecRequirement?
    guard SecRequirementCreateWithString(rule as CFString, [], &requirement) == errSecSuccess,
      let requirement else { throw UpdateIssue3.signature }
    return requirement
  }

  /// Bind the new app to the running Developer ID build, never to a team from a feed.
  private static func team(_ code: SecStaticCode) throws -> String {
    var info: CFDictionary?
    guard SecCodeCopySigningInformation(code, SecCSFlags(rawValue: kSecCSSigningInformation), &info) == errSecSuccess,
      let info = info as? [String: Any], let team = info[kSecCodeInfoTeamIdentifier as String] as? String,
      !team.isEmpty else { throw UpdateIssue3.signature }
    return team
  }

  private static func host() throws -> (requirement: SecRequirement, team: String) {
    var current: SecCode?, code: SecStaticCode?, identity: SecRequirement?
    let requirement = try developerRequirement()
    guard MacUpdateProduct3.current.matches(identifier: Bundle.main.bundleIdentifier,
        audioOnly: Bundle.main.object(forInfoDictionaryKey: "BunlaAudioOnly") as? Bool == true),
      SecCodeCopySelf([], &current) == errSecSuccess, let current,
      SecCodeCheckValidity(current, [], requirement) == errSecSuccess,
      SecCodeCopyStaticCode(current, [], &code) == errSecSuccess, let code,
      SecCodeCopyDesignatedRequirement(code, [], &identity) == errSecSuccess, let identity
    else { throw UpdateIssue3.signature }
    return (identity, try team(code))
  }

  static func canSchedule(_ release: MacRelease3) -> Bool {
    guard let version = MacVersion3.packaged, release.signed, release.notarized,
      (try? release.candidate(for: release.channel, after: version)) != nil else { return false }
    return (try? host()) != nil
  }

  private static func validate(_ candidate: URL, release: MacRelease3, identity: (requirement: SecRequirement, team: String)) throws {
    var code: SecStaticCode?
    let requirement = try developerRequirement()
    guard SecStaticCodeCreateWithPath(candidate as CFURL, [], &code) == errSecSuccess, let code,
      SecStaticCodeCheckValidity(code, flags, identity.requirement) == errSecSuccess,
      try team(code) == identity.team,
      SecStaticCodeCheckValidity(code, flags, requirement) == errSecSuccess,
      let bundle = Bundle(url: candidate),
      MacUpdateProduct3.current.matches(identifier: bundle.bundleIdentifier,
        audioOnly: bundle.object(forInfoDictionaryKey: "BunlaAudioOnly") as? Bool == true),
      bundle.executableArchitectures?.map(\.int32Value) == [CPU_TYPE_ARM64],
      bundle.object(forInfoDictionaryKey: "CFBundleExecutable") as? String == "Bunla",
      bundle.object(forInfoDictionaryKey: "LSRequiresNativeExecution") as? Bool == true,
      let version = MacVersion3.stamped(bundle.infoDictionary),
      MacUpdateProduct3.current.tagPrefix + version.name == release.version
      else { throw UpdateIssue3.signature }
  }

  private static func run(_ tool: String, _ arguments: [String]) throws {
    let process = Process()
    process.executableURL = URL(filePath: tool)
    process.arguments = arguments
    process.environment = ["PATH": "/usr/bin:/bin"]
    try process.run()
    process.waitUntilExit()
    guard process.terminationStatus == 0 else { throw UpdateIssue3.install }
  }

  static func unpack(_ archive: URL, directory: URL, name: String,
    product: MacUpdateProduct3 = .current) throws -> URL {
    // Extract just the expected app in a private, empty directory. Leave bsdtar's
    // path and symlink protections enabled. No shell or installer scripts.
    try run("/usr/bin/tar", ["-xkf", archive.path(percentEncoded: false), "-C", directory.path(percentEncoded: false), "--no-same-owner",
      "--no-same-permissions", "--no-acls", "--no-xattrs", "--", "\(name)/\(product.bundleName)"])
    let folder = directory.appending(path: name)
    let candidate = folder.appending(path: product.bundleName)
    for url in [folder, candidate] {
      let values = try url.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
      guard values.isDirectory == true, values.isSymbolicLink != true else { throw UpdateIssue3.signature }
    }
    return candidate
  }

  static func swap(_ app: URL, _ candidate: URL, preserve: () -> Void = {}, launch: () throws -> Void) throws {
    guard renamex_np(app.path(percentEncoded: false), candidate.path(percentEncoded: false), UInt32(RENAME_SWAP)) == 0 else { throw UpdateIssue3.install }
    do { try launch() } catch {
      // The old bundle remains in staging even if the rollback itself fails.
      if renamex_np(app.path(percentEncoded: false), candidate.path(percentEncoded: false), UInt32(RENAME_SWAP)) != 0 {
        preserve()
      }
      throw UpdateIssue3.install
    }
  }

  static func installOnLaunch(defaults: UserDefaults = .standard) -> Bool {
    guard let bytes = defaults.data(forKey: pending) else { return false }
    defaults.removeObject(forKey: pending)
    do {
      let release = try JSONDecoder().decode(MacRelease3.self, from: bytes)
      let product = MacUpdateProduct3.current
      // A previous confirmation cannot override a later opt-out.
      guard product.preference(defaults).includes(release.channel) else { return false }
      guard let version = MacVersion3.packaged, release.signed, release.notarized,
        let asset = try release.candidate(for: release.channel, after: version),
        NSRunningApplication.runningApplications(withBundleIdentifier: product.identifier)
          .allSatisfy({ $0.processIdentifier == ProcessInfo.processInfo.processIdentifier })
        else { throw UpdateIssue3.signature }
      let identity = try host()
      let app = Bundle.main.bundleURL
      let parent = app.deletingLastPathComponent()
      let directory = parent.appending(path: ".Bunla-Update-" + UUID().uuidString)
      let manager = FileManager.default
      try manager.createDirectory(at: directory, withIntermediateDirectories: false,
        attributes: [.posixPermissions: 0o700])
      var retainBackup = false
      defer { if !retainBackup { try? manager.removeItem(at: directory) } }
      let archive = directory.appending(path: asset.name)
      try manager.copyItem(at: asset.cache, to: archive)
      try asset.verify(archive)
      let candidate = try unpack(archive, directory: directory, name: String(asset.name.dropLast(4)))
      try validate(candidate, release: release, identity: identity)
      // Keep the old app adjacent until Launch Services accepts the new instance.
      try swap(app, candidate, preserve: { retainBackup = true }) {
        try run("/usr/bin/open", ["-n", app.path(percentEncoded: false)])
      }
      defaults.removeObject(forKey: failure)
      return true
    } catch {
      defaults.set(true, forKey: failure)
      return false
    }
  }
}
#endif
