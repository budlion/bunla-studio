#if os(macOS)
import Foundation
import Combine

/// App playback settings only. Device activity and permission grants never enter the file or undo stack.
struct PlaybackProfile3: Codable, Equatable, Sendable {
  enum Insert: String, Codable, CaseIterable, Sendable { case eq, compressor }
  struct EQ: Codable, Equatable, Sendable {
    var lowDB = 0.0, midDB = 0.0, highDB = 0.0
    var bypassed = false
  }
  struct Compressor: Codable, Equatable, Sendable {
    var thresholdDB = -18.0, ratio = 3.0, attackMS = 8.0, releaseMS = 120.0
    var bypassed = false
  }
  var gain = 1.0
  var pan = 0.0
  var muted = false
  var outputUID = ""
  var automaticOutput = false
  var outputPair = 0

  func sameOutput(as other: Self) -> Bool {
    automaticOutput == other.automaticOutput && outputPair == other.outputPair && outputUID == other.outputUID
  }
  var inserts: [Insert] = []
  var bypassed = false
  var eq = EQ()
  var compressor = Compressor()

  static func validID(_ id: String) -> Bool {
    !id.isEmpty && id.utf8.count <= 255 && !id.hasPrefix(".") && !id.hasSuffix(".")
      && !id.contains("..") && id.utf8.allSatisfy {
        (65...90).contains($0) || (97...122).contains($0) || (48...57).contains($0) || $0 == 45 || $0 == 46
      }
  }

  var valid: Bool {
    (0...1).contains(gain) && (-1...1).contains(pan) && outputUID.utf8.count <= 512
      && (0..<48).contains(outputPair) && (!automaticOutput || outputUID.isEmpty)
      && outputUID.rangeOfCharacter(from: .controlCharacters) == nil
      && inserts.count <= 2 && Set(inserts).count == inserts.count
      && [eq.lowDB, eq.midDB, eq.highDB].allSatisfy { (-12...12).contains($0) }
      && (-48...0).contains(compressor.thresholdDB) && (1...12).contains(compressor.ratio)
      && (1...50).contains(compressor.attackMS) && (30...500).contains(compressor.releaseMS)
  }

  mutating func remove(_ insert: Insert) {
    inserts.removeAll { $0 == insert }
    if insert == .eq { eq = EQ() } else { compressor = Compressor() }
    if inserts.isEmpty { bypassed = false }
  }
}

extension PlaybackProfile3 {
  // Existing v1 files have no pan. A present but malformed value must still fail the read.
  init(from decoder: Decoder) throws {
    let data = try decoder.container(keyedBy: CodingKeys.self)
    gain = try data.decode(Double.self, forKey: .gain)
    pan = data.contains(.pan) ? try data.decode(Double.self, forKey: .pan) : 0
    muted = try data.decode(Bool.self, forKey: .muted)
    outputUID = try data.decode(String.self, forKey: .outputUID)
    automaticOutput = data.contains(.automaticOutput) ? try data.decode(Bool.self, forKey: .automaticOutput) : false
    outputPair = data.contains(.outputPair) ? try data.decode(Int.self, forKey: .outputPair) : 0
    inserts = try data.decode([Insert].self, forKey: .inserts)
    bypassed = try data.decode(Bool.self, forKey: .bypassed)
    eq = try data.decode(EQ.self, forKey: .eq)
    compressor = try data.decode(Compressor.self, forKey: .compressor)
  }
}

/// The workspace lease serializes writes across both hosts. Keys are identifiers,
/// never paths. Do not overwrite a newer file, a failed read or an unknown schema.
private struct PlaybackProfiles3: Codable {
  var version = 1
  var profiles: [String: PlaybackProfile3] = [:]
  static let maxBytes = 256 * 1024

  static func read(_ url: URL) throws -> Self {
    guard FileManager.default.fileExists(atPath: url.path(percentEncoded: false)) else { return Self() }
    let file = try FileHandle(forReadingFrom: url)
    defer { try? file.close() }
    guard let bytes = try file.read(upToCount: maxBytes + 1), bytes.count <= maxBytes else {
      throw Failure.invalid
    }
    let saved = try JSONDecoder().decode(Self.self, from: bytes)
    guard saved.version == 1, saved.profiles.count <= 128,
      saved.profiles.allSatisfy({ PlaybackProfile3.validID($0.key) && $0.value.valid }) else { throw Failure.invalid }
    return saved
  }

  func write(_ url: URL) throws {
    guard profiles.count <= 128 else { throw Failure.invalid }
    let bytes = try JSONEncoder().encode(self)
    guard bytes.count <= Self.maxBytes else { throw Failure.invalid }
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try bytes.write(to: url, options: .atomic)
  }
}

@MainActor final class PlaybackRack3: ObservableObject {
  let bundleID: String
  @Published private(set) var profile = PlaybackProfile3()
  @Published var outputLocked = false
  @Published var transitioning = false
  var onChange: ((PlaybackProfile3) -> Void)?
  private let url: URL
  private var commands = CommandHistory3<PlaybackProfile3, String>(equivalent: ==)
  private var dragOrigin: PlaybackProfile3?
  @Published private var problem: Problem?
  private enum Problem { case invalid, read, save, changed, locked }
  var error: String {
    switch problem {
    case .invalid: return tr("应用或参数无效。", "Invalid app identifier or controls.")
    case .read: return tr("无法读取应用设置，原文件已保留。", "Couldn’t read app settings. The file was preserved.")
    case .save: return tr("无法保存设置，已恢复上次设置。", "Couldn’t save. Restored the previous settings.")
    case .changed: return tr("设置已更改。请重新打开音频路由。", "Settings changed. Reopen Audio routing.")
    case .locked: return tr("请先停止播放路由。", "Stop playback routing to change the output.")
    case nil: return ""
    }
  }

  private static var location: URL { URL.applicationSupportDirectory.appending(path: "Bunla Audio/Playback.json") }

  convenience init(bundleID: String, url: URL? = nil) {
    let file = url ?? Self.location
    self.init(bundleID: bundleID, file: file, saved: try? PlaybackProfiles3.read(file))
  }

  /// App rows share a single disk snapshot on refresh. Existing racks retain live edits and history.
  static func rows(_ ids: Set<String>) -> [String: PlaybackRack3] {
    guard !ids.isEmpty else { return [:] }
    let file = location
    let snapshot = try? PlaybackProfiles3.read(file)
    return Dictionary(uniqueKeysWithValues: ids.map { ($0, PlaybackRack3(bundleID: $0, file: file, saved: snapshot)) })
  }

  private init(bundleID: String, file: URL, saved: PlaybackProfiles3?) {
    self.bundleID = bundleID
    url = file
    guard PlaybackProfile3.validID(bundleID) else { problem = .invalid; return }
    guard let saved else { problem = .read; return }
    profile = saved.profiles[bundleID] ?? PlaybackProfile3()
  }

  private func canApply(_ next: PlaybackProfile3) -> Bool {
    guard PlaybackProfile3.validID(bundleID), next.valid else { problem = .invalid; return false }
    guard !outputLocked || next.sameOutput(as: profile) else { problem = .locked; return false }
    return true
  }

  private func save(_ next: PlaybackProfile3, replacing previous: PlaybackProfile3) -> Bool {
    do {
      var store = try PlaybackProfiles3.read(url)
      guard (store.profiles[bundleID] ?? PlaybackProfile3()) == previous else {
        problem = .changed
        return false
      }
      store.profiles[bundleID] = next == PlaybackProfile3() ? nil : next
      try store.write(url)
      problem = nil
      return true
    } catch { problem = .save; return false }
  }

  private func apply(_ value: PlaybackProfile3) {
    profile = value
    onChange?(value)
  }

  func edit(_ body: (inout PlaybackProfile3) -> Void) {
    guard !transitioning else { return }
    var next = profile
    body(&next)
    guard next != profile, canApply(next) else { return }
    guard dragOrigin != nil || save(next, replacing: profile) else { return }
    commands.record(from: profile, to: next, label: "Playback")
    apply(next)
  }

  /// Publish every slider position to the live processor. Save only the final one.
  func drag(_ active: Bool) {
    if active {
      guard !transitioning, dragOrigin == nil else { return }
      dragOrigin = profile
      commands.begin()
    } else if let start = dragOrigin {
      dragOrigin = nil
      if start != profile && !save(profile, replacing: start) {
        commands.record(from: profile, to: start, label: "Playback")
        apply(start)
      }
      commands.finish()
    } else { return }
    objectWillChange.send()
  }

  private func canStep(_ redo: Bool) -> Bool {
    guard !transitioning, dragOrigin == nil, let next = commands.next(forward: redo) else { return false }
    return !outputLocked || next.sameOutput(as: profile)
  }

  var canUndo: Bool { canStep(false) }
  var canRedo: Bool { canStep(true) }

  func history(_ redo: Bool) {
    guard canStep(redo), let next = commands.next(forward: redo), canApply(next),
      save(next, replacing: profile) else { return }
    if let restored = commands.step(forward: redo, current: profile, validate: { _ in }) { apply(restored) }
  }

  func reset() {
    drag(false)
    edit { value in
      var clean = PlaybackProfile3()
      if outputLocked {
        clean.gain = value.gain
        clean.pan = value.pan
        clean.outputUID = value.outputUID
        clean.automaticOutput = value.automaticOutput
        clean.outputPair = value.outputPair
        clean.muted = value.muted
      }
      value = clean
    }
  }
}
#endif
