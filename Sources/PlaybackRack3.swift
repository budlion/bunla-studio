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
  var graph: FXGraph3? = nil
  var leftFX: FXSide3? = nil
  var rightFX: FXSide3? = nil

  /// The editor can inspect a legacy chain without migrating the saved profile.
  var editableGraph: FXGraph3 {
    if let graph { return graph }
    let nodes = inserts.enumerated().map { index, insert -> FXGraph3.Node in
      switch insert {
      case .eq:
        return .init(id: index + 1, kind: .eq, a: index,
          values: [eq.lowDB, eq.midDB, eq.highDB], bypassed: eq.bypassed)
      case .compressor:
        return .init(id: index + 1, kind: .compressor, a: index,
          values: [compressor.thresholdDB, compressor.ratio, compressor.attackMS, compressor.releaseMS],
          bypassed: compressor.bypassed)
      }
    }
    return FXGraph3(nodes: nodes, output: nodes.count)
  }

  func editableGraph(for channel: FXChannel3) -> FXGraph3 {
    switch channel {
    case .left: return leftFX?.graph ?? FXGraph3()
    case .right: return rightFX?.graph ?? FXGraph3()
    case .stereo: return editableGraph
    }
  }

  func bypassed(for channel: FXChannel3) -> Bool {
    switch channel {
    case .left: return leftFX?.bypassed ?? false
    case .right: return rightFX?.bypassed ?? false
    case .stereo: return bypassed
    }
  }

  var effectsActive: Bool {
    func active(_ graph: FXGraph3) -> Bool {
      graph.nodes.contains { !$0.bypassed && $0.kind != .blend }
    }
    if let leftFX, !leftFX.bypassed, active(leftFX.graph) { return true }
    if let rightFX, !rightFX.bypassed, active(rightFX.graph) { return true }
    guard !bypassed else { return false }
    if let graph { return active(graph) }
    return inserts.contains { $0 == .eq ? !eq.bypassed : !compressor.bypassed }
  }

  static func validID(_ id: String) -> Bool {
    !id.isEmpty && id.utf8.count <= 255 && !id.hasPrefix(".") && !id.hasSuffix(".")
      && !id.contains("..") && id.utf8.allSatisfy {
        (65...90).contains($0) || (97...122).contains($0) || (48...57).contains($0) || $0 == 45 || $0 == 46
      }
  }

  var valid: Bool {
    if let graph, !inserts.isEmpty || graph.nodes.isEmpty || !graph.valid { return false }
    if leftFX?.valid == false || rightFX?.valid == false { return false }
    return (0...1).contains(gain) && (-1...1).contains(pan) && outputUID.utf8.count <= 512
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
    graph = data.contains(.graph) ? try data.decode(FXGraph3.self, forKey: .graph) : nil
    leftFX = data.contains(.leftFX) ? try data.decode(FXSide3.self, forKey: .leftFX) : nil
    rightFX = data.contains(.rightFX) ? try data.decode(FXSide3.self, forKey: .rightFX) : nil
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
    guard saved.version == saved.requiredVersion, saved.profiles.count <= 128,
      saved.profiles.allSatisfy({ PlaybackProfile3.validID($0.key) && $0.value.valid }) else { throw Failure.invalid }
    return saved
  }

  /// Older hosts must reject files containing boards they would drop on save.
  /// Return to the oldest compatible schema when the last such board is removed.
  private var requiredVersion: Int {
    if profiles.values.contains(where: { $0.leftFX != nil || $0.rightFX != nil }) { return 3 }
    return profiles.values.contains { $0.graph != nil } ? 2 : 1
  }

  mutating func write(_ url: URL) throws {
    guard profiles.count <= 128 else { throw Failure.invalid }
    let previous = version
    version = requiredVersion
    let bytes = try JSONEncoder().encode(self)
    guard bytes.count <= Self.maxBytes else { throw Failure.invalid }
    let files = FileManager.default
    try files.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    if previous < version, files.fileExists(atPath: url.path(percentEncoded: false)) {
      let backup = url.deletingLastPathComponent()
        .appending(path: url.deletingPathExtension().lastPathComponent + "-v\(previous).json")
      if !files.fileExists(atPath: backup.path(percentEncoded: false)) {
        try files.copyItem(at: url, to: backup)
      }
    }
    try bytes.write(to: url, options: .atomic)
  }
}

@MainActor final class PlaybackRack3: ObservableObject {
  let bundleID: String
  @Published private(set) var profile = PlaybackProfile3()
  @Published var outputLocked = false
  @Published var transitioning = false
  var onChange: ((PlaybackProfile3) -> Void)?
  var mayApplyGraph: (() -> Bool)?
  private(set) var revision = 0
  private let url: URL
  private enum Action: Equatable { case playback, graph(UUID, FXChannel3) }
  private var commands = CommandHistory3<PlaybackProfile3, Action>(equivalent: ==)
  private var dragOrigin: PlaybackProfile3?
  @Published private var problem: Problem?
  private enum Problem { case invalid, read, save, changed, locked, capture }
  var error: String {
    switch problem {
    case .invalid: return tr("应用或参数无效。", "Invalid app identifier or controls.")
    case .read: return tr("无法读取应用设置，原文件已保留。", "Couldn’t read app settings. The file was preserved.")
    case .save: return tr("无法保存设置，已恢复上次设置。", "Couldn’t save. Restored the previous settings.")
    case .changed: return tr("设置已更改。请重新打开音频路由。", "Settings changed. Reopen Audio routing.")
    case .locked: return tr("请先停止播放路由。", "Stop playback routing to change the output.")
    case .capture: return tr("采集期间不能更改效果器连接。", "Stop capture before changing effect connections.")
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

  private func allowsConnections(_ next: PlaybackProfile3) -> Bool {
    if mayApplyGraph?() != false { return true }
    guard profile.editableGraph(for: .left).sameTopology(as: next.editableGraph(for: .left)),
      profile.editableGraph(for: .right).sameTopology(as: next.editableGraph(for: .right)) else { return false }
    if profile.graph == nil, next.graph == nil { return profile.inserts == next.inserts }
    return profile.editableGraph.sameTopology(as: next.editableGraph)
  }

  private func canApply(_ next: PlaybackProfile3) -> Bool {
    guard PlaybackProfile3.validID(bundleID), next.valid else { problem = .invalid; return false }
    guard !outputLocked || next.sameOutput(as: profile) else { problem = .locked; return false }
    guard allowsConnections(next) else { problem = .capture; return false }
    return true
  }

  /// A node may own several rows. Save once before publishing any edit so a
  /// stale profile or a failed disk write cannot strand a half-removed output.
  static func returnToMain(_ racks: [PlaybackRack3], from port: PlaybackBusDestination3) throws {
    guard let url = racks.first?.url else { return }
    var store = try PlaybackProfiles3.read(url)
    var updates = [(PlaybackRack3, PlaybackProfile3)]()
    for rack in racks {
      var value = rack.profile
      guard rack.url == url, !rack.outputLocked, !rack.transitioning, rack.dragOrigin == nil,
        value.outputUID == port.uid, value.outputPair == port.pair, store.profiles[rack.bundleID] == value
      else { throw Failure.invalid }
      value.outputUID = ""
      value.outputPair = 0
      store.profiles[rack.bundleID] = value == PlaybackProfile3() ? nil : value
      updates.append((rack, value))
    }
    try store.write(url)
    for (rack, next) in updates {
      rack.commands.record(from: rack.profile, to: next, label: .playback)
      rack.apply(next)
    }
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
    revision &+= 1
    profile = value
    onChange?(value)
  }

  /// Keep all mixer controls and device choices. An editor invalidated by an
  /// intervening edit (even edit → undo) must reopen against a fresh snapshot.
  func applyGraph(_ graph: FXGraph3, bypassed: Bool, expecting version: Int,
    editor: UUID? = nil, forward: Bool? = nil, channel: FXChannel3 = .stereo) -> Bool {
    guard version == revision, !transitioning, dragOrigin == nil, graph.valid else { return false }
    let bypass = !graph.nodes.isEmpty && bypassed
    if let forward {
      // A sheet can own multiple boards. Their graphs may even be identical.
      let owner = forward ? commands.redoAction : commands.undoAction
      guard let editor, owner == .graph(editor, channel), let target = commands.next(forward: forward),
        target.bypassed(for: channel) == bypass, target.editableGraph(for: channel).matchesEditor(graph)
      else { return false }
      history(forward)
      return profile == target
    }
    var next = profile
    let existing = profile.editableGraph(for: channel)
    switch channel {
    case .stereo:
      let unchanged = profile.graph == nil ? existing.matchesEditor(graph) : existing == graph
      if !unchanged {
        next.inserts = []
        next.eq = .init()
        next.compressor = .init()
        next.graph = graph.nodes.isEmpty ? nil : graph
      }
      next.bypassed = bypass
    case .left, .right:
      let side = graph.nodes.isEmpty ? nil : FXSide3(graph: graph, bypassed: bypass)
      if channel == .left { next.leftFX = side } else { next.rightFX = side }
    }
    commit(next, action: editor.map { .graph($0, channel) } ?? .playback)
    return profile == next
  }

  func edit(_ body: (inout PlaybackProfile3) -> Void) {
    guard !transitioning else { return }
    var next = profile
    body(&next)
    commit(next)
  }

  private func commit(_ next: PlaybackProfile3, action: Action = .playback) {
    guard next != profile, canApply(next) else { return }
    guard dragOrigin != nil || save(next, replacing: profile) else { return }
    commands.record(from: profile, to: next, label: action)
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
        commands.record(from: profile, to: start, label: .playback)
        apply(start)
      }
      commands.finish()
    } else { return }
    objectWillChange.send()
  }

  private func canStep(_ redo: Bool) -> Bool {
    guard !transitioning, dragOrigin == nil, let next = commands.next(forward: redo) else { return false }
    return (!outputLocked || next.sameOutput(as: profile)) && allowsConnections(next)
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
