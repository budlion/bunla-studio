import Foundation

enum LoopSource3: Hashable, Codable {
  // Preserve the original preset representation for channels on graph.device.
  // Additional interfaces use their stable Core Audio UID, never a scan index.
  case input(Int)
  case interface(String, Int)
  case application(String, Int)
  case system(Int)
}

enum SendStage3: String, Codable, CaseIterable, Hashable { case eq, compressor }

struct SendFX3: Codable, Equatable {
  var order: [SendStage3] = []
  var bypass = false
  var eqOff = false
  var compOff = false
  var low = 0.0
  var mid = 0.0
  var high = 0.0
  var threshold = -18.0
  var ratio = 1.0
  var attack = 10.0
  var release = 120.0
  // A graph replaces the compact rack. Its empty order also makes an older
  // reader fail rack validation instead of playing a different signal path.
  var graph: FXGraph3?

  var isEmpty: Bool { graph == nil && order.isEmpty }

  var valid: Bool {
    guard [low, mid, high].allSatisfy({ (-12...12).contains($0) }),
      (-60...0).contains(threshold), (1...12).contains(ratio),
      (1...100).contains(attack), (20...800).contains(release) else { return false }
    if let graph { return order.isEmpty && !graph.nodes.isEmpty && graph.valid }
    return (1...2).contains(order.count) && Set(order).count == order.count
  }

  var editorGraph: FXGraph3 {
    if let graph { return graph }
    let nodes = order.enumerated().map { i, stage in
      FXGraph3.Node(id: i + 1, kind: stage == .eq ? .eq : .compressor, a: i,
        values: stage == .eq ? [low, mid, high] : [threshold, ratio, attack, release],
        bypassed: stage == .eq ? eqOff : compOff)
    }
    return FXGraph3(nodes: nodes, output: nodes.count)
  }

  /// During a take the compact DSP must remain installed. Project controls
  /// back onto its existing slots only when every wire and stage still matches.
  func applying(_ next: FXGraph3, bypassed: Bool, live: Bool) -> Self? {
    guard next.valid else { return nil }
    if next.nodes.isEmpty { return Self() }
    if graph == nil && live {
      guard editorGraph.sameTopology(as: next) else { return nil }
      var value = self
      value.bypass = bypassed
      for node in next.nodes {
        switch node.kind {
        case .eq:
          value.eqOff = node.bypassed
          value.low = node.values[0]
          value.mid = node.values[1]
          value.high = node.values[2]
        case .compressor:
          value.compOff = node.bypassed
          value.threshold = node.values[0]
          value.ratio = node.values[1]
          value.attack = node.values[2]
          value.release = node.values[3]
        default: return nil
        }
      }
      return value
    }
    return Self(bypass: bypassed, graph: next)
  }
}

struct LoopCable3: Codable, Equatable, Identifiable {
  var id = UUID()
  let source: LoopSource3
  let bus: UUID
  var gainDB = 0.0
  var pan = 0.0
  var muted = false
  // Omitted for legacy and dry sends. A stereo sibling carries the same value.
  var fx: SendFX3?
  // An app/system wire owns just its own pre-insert, even if panned across.
  var sideFX: FXSide3?

  func supportsFX(_ channel: FXChannel3) -> Bool {
    switch (channel, source) {
    case (.stereo, _), (.left, .system(0)), (.left, .application(_, 0)),
      (.right, .system(1)), (.right, .application(_, 1)): return true
    default: return false
    }
  }

  func sendFX(_ channel: FXChannel3) -> SendFX3 {
    if channel == .stereo { return fx ?? SendFX3() }
    guard supportsFX(channel), let sideFX else { return SendFX3() }
    return SendFX3(bypass: sideFX.bypassed, graph: sideFX.graph)
  }

  func sameSend(as other: Self) -> Bool {
    bus == other.bus && source.mixKey == other.source.mixKey
  }

  func sameFXTopology(as other: Self) -> Bool {
    func match(_ current: FXGraph3?, _ next: FXGraph3?) -> Bool {
      switch (current, next) {
      case (nil, nil): return true
      case let (a?, b?): return a.sameTopology(as: b)
      default: return false
      }
    }
    return fx?.order == other.fx?.order && match(fx?.graph, other.fx?.graph)
      && match(sideFX?.graph, other.sideFX?.graph)
  }
}

struct LoopBus3: Codable, Equatable, Identifiable {
  var id = UUID()
  var name: String
  var gainDB = 0.0
  var muted = false
  var monitor = false
  var record = true
}

struct LoopSourceMix3: Codable, Equatable {
  var gainDB = 0.0
  var muted = false
}

struct LoopGraph3: Codable, Equatable {
  var device = ""
  var output = ""
  var buses = [LoopBus3(name: "Mix")]
  var cables: [LoopCable3] = []
  // Optional so older presets keep their original sound. Store overrides only.
  private(set) var sourceMix: [LoopSource3: LoopSourceMix3]?

  mutating func setFX(_ fx: SendFX3, for cable: LoopCable3) {
    guard cables.contains(where: { $0.id == cable.id && $0.source == cable.source && $0.bus == cable.bus })
    else { return }
    for i in cables.indices where cables[i].sameSend(as: cable) {
      cables[i].fx = fx.isEmpty ? nil : fx
    }
  }

  mutating func setSideFX(_ fx: FXSide3?, for cable: LoopCable3) {
    guard cable.source.inputIndex == nil,
      let i = cables.firstIndex(where: { $0.id == cable.id && $0.source == cable.source && $0.bus == cable.bus })
    else { return }
    cables[i].sideFX = fx
  }

  var invalidSend: LoopCable3? {
    cables.first { c in
      if let side = c.sideFX, !side.valid || !(c.supportsFX(.left) || c.supportsFX(.right)) { return true }
      guard let fx = c.fx else { return false }
      return !fx.valid || cables.contains { c.sameSend(as: $0) && $0.fx != fx }
    }
  }

  /// Each side reserves its own history, even when bypassed. Count the
  /// shared processor once regardless of which wire was added first.
  var withinSendMemoryBudget: Bool {
    var seen = [UUID: Set<LoopSource3>]()
    var count = 0
    func reserve(_ graph: FXGraph3) -> Bool {
      for node in graph.nodes {
        switch node.kind {
        case .delay, .chorus, .flanger, .reverb: count += 1
        default: continue
        }
        if count > 64 { return false }
      }
      return true
    }
    for cable in cables {
      if let side = cable.sideFX, !reserve(side.graph) { return false }
      if let graph = cable.fx?.graph, seen[cable.bus, default: []].insert(cable.source.mixKey).inserted,
        !reserve(graph) { return false }
    }
    return true
  }

  func inputSource(device uid: String, channel: Int) -> LoopSource3 {
    uid == device ? .input(channel) : .interface(uid, channel)
  }

  /// A source feeding several buses needs one stream plane. Unpatched sources
  /// open no devices, even if the original interface is no longer connected.
  var hardwareInputs: [String: [LoopSource3]] {
    var result = [String: [LoopSource3]]()
    for source in connectedSources {
      if let uid = source.inputDevice(in: self) { result[uid, default: []].append(source) }
    }
    return result
  }
  var inputDevices: Set<String> { Set(hardwareInputs.keys) }

  var connectedSources: [LoopSource3] {
    var seen = Set<LoopSource3>()
    return cables.compactMap {
      let key = $0.source.mixKey
      return seen.insert(key).inserted ? key : nil
    }
  }
  func mix(for source: LoopSource3) -> LoopSourceMix3 {
    sourceMix?[source.mixKey] ?? LoopSourceMix3()
  }
  mutating func setMix(_ mix: LoopSourceMix3, for source: LoopSource3) {
    let key = source.mixKey
    if mix == LoopSourceMix3() {
      sourceMix?.removeValue(forKey: key)
      if sourceMix?.isEmpty == true { sourceMix = nil }
    } else {
      if sourceMix == nil { sourceMix = [:] }
      sourceMix?[key] = mix
    }
  }
  var validSourceMix: Bool {
    guard let sourceMix else { return true }
    return sourceMix.count <= 96 && sourceMix.allSatisfy {
      $0.key == $0.key.mixKey && (-60...12).contains($0.value.gainDB)
    }
  }
  mutating func copySourceMix(from graph: Self) { sourceMix = graph.sourceMix }
}

extension LoopSource3 {
  /// App/system stereo is one source, including a right-only connection.
  /// Interface inputs can carry unrelated instruments and stay independent.
  var mixKey: Self {
    switch self {
    case .application(let id, _): return .application(id, 0)
    case .system: return .system(0)
    case .input, .interface: return self
    }
  }
  var app: String? {
    if case .application(let id, _) = self { return id }
    return nil
  }
  var wholeSystem: Bool {
    if case .system = self { return true }
    return false
  }
  var inputIndex: Int? {
    switch self {
    case .input(let c), .interface(_, let c): return c
    case .application, .system: return nil
    }
  }
  func inputDevice(in graph: LoopGraph3) -> String? {
    switch self {
    case .input: return graph.device
    case .interface(let uid, _): return uid
    case .application, .system: return nil
    }
  }
  var defaultPan: Double {
    switch self {
    case .input, .interface: return 0
    case .system(let c), .application(_, let c): return c == 0 ? -1 : 1
    }
  }
}

struct LoopPatch3: Codable, Equatable {
  var graph = LoopGraph3()
  var sources: [LoopSource3] = []
  private var feeds: Set<LoopSource3> { Set(graph.cables.map(\.source)) }
  var apps: Set<String> { Set(feeds.compactMap(\.app)) }
  var wholeSystem: Bool { feeds.contains(where: \.wholeSystem) }
  var needsInput: Bool { feeds.contains { $0.inputIndex != nil } }
  var monitored: Bool { graph.buses.contains(where: \.monitor) }
  var recordings: Int { graph.buses.filter(\.record).count }

  /// Both edits and history traversal must pass the host's full validation.
  /// A structurally valid patch on another platform conveys no capture rights.
  func validate() throws {
    try validateStructure()
    #if os(macOS)
      try validateMacEndpoints()
    #endif
  }

  private func validateStructure() throws {
    let invalid = OpusError(tr("请检查线路、音量和通道。", "Check the wiring, levels and channels."))
    guard sources.count <= 96, sources.count == Set(sources).count,
      (1...8).contains(graph.buses.count), graph.cables.count <= 128,
      Set(graph.buses.map(\.id)).count == graph.buses.count,
      Set(graph.cables.map(\.id)).count == graph.cables.count,
      graph.device.utf8.count <= 1024, graph.output.utf8.count <= 1024,
      graph.buses.allSatisfy({ (-60...12).contains($0.gainDB) && !$0.name.isEmpty && $0.name.utf8.count <= 100 })
    else { throw invalid }
    if let bad = graph.invalidSend {
      let name = graph.buses.first { $0.id == bad.bus }?.name ?? "?"
      let number = (graph.cables.firstIndex { $0.id == bad.id } ?? 0) + 1
      throw OpusError(tr("连线 \(number) → \(name) 的效果器无效。", "Invalid effects on connection \(number) → \(name)."))
    }
    guard graph.withinSendMemoryBudget else {
      throw OpusError(tr("所有发送合计最多可用 64 个延迟、合唱、镶边或混响节点。",
        "Across all sends, use up to 64 Delay, Chorus, Flanger or Reverb nodes in total."))
    }
    let groups = Set(sources.map(\.mixKey))
    guard graph.validSourceMix, graph.sourceMix?.keys.allSatisfy(groups.contains) != false else {
      throw invalid
    }
    for source in sources {
      switch source {
      case .input(let c): guard (0..<96).contains(c) else { throw invalid }
      case .interface(let uid, let c):
        guard !uid.isEmpty, uid.utf8.count <= 1024, uid != graph.device, (0..<96).contains(c)
        else { throw invalid }
      case .system(let c): guard (0...1).contains(c) else { throw invalid }
      case .application(let id, let c):
        guard (0...1).contains(c), !id.isEmpty, id.utf8.count <= 512 else { throw invalid }
      }
    }
    for bus in graph.buses {
      let links = graph.cables.filter { $0.bus == bus.id }
      guard Set(links.map(\.source)).count == links.count else { throw invalid }
    }
    for c in graph.cables {
      guard sources.contains(c.source), graph.buses.contains(where: { $0.id == c.bus }),
        (-60...12).contains(c.gainDB), (-1...1).contains(c.pan) else { throw invalid }
    }
  }

  mutating func connect(_ source: LoopSource3, to bus: UUID) {
    if !sources.contains(source) { sources.append(source) }
    if !graph.cables.contains(where: { $0.source == source && $0.bus == bus }) {
      let fx = graph.cables.first { $0.source.mixKey == source.mixKey && $0.bus == bus }?.fx
      graph.cables.append(LoopCable3(source: source, bus: bus, pan: source.defaultPan, fx: fx))
    }
  }
  mutating func remove(_ source: LoopSource3) {
    sources.removeAll { $0 == source }
    graph.cables.removeAll { $0.source == source }
    if !sources.contains(where: { $0.mixKey == source.mixKey }) {
      graph.setMix(LoopSourceMix3(), for: source)
    }
  }
  mutating func removeBus(_ id: UUID) {
    guard graph.buses.count > 1 else { return }
    graph.buses.removeAll { $0.id == id }
    if !monitored { graph.output = "" }
    graph.cables.removeAll { $0.bus == id }
  }
  func topologyMatches(_ next: Self) -> Bool {
    var other = next
    other.graph.copySourceMix(from: graph)
    for i in other.graph.cables.indices where i < graph.cables.count {
      guard other.graph.cables[i].sameFXTopology(as: graph.cables[i]) else { return false }
      other.graph.cables[i].fx = graph.cables[i].fx
      other.graph.cables[i].sideFX = graph.cables[i].sideFX
      other.graph.cables[i].pan = graph.cables[i].pan
      other.graph.cables[i].gainDB = graph.cables[i].gainDB
      other.graph.cables[i].muted = graph.cables[i].muted
    }
    for i in other.graph.buses.indices where i < graph.buses.count {
      other.graph.buses[i].gainDB = graph.buses[i].gainDB
      other.graph.buses[i].muted = graph.buses[i].muted
    }
    return other == self
  }
}

struct LoopEdits3 {
  private(set) var patch = LoopPatch3()
  private var history = CommandHistory3<LoopPatch3, String>(equivalent: ==)
  var canUndo: Bool { history.undoAction != nil }
  var canRedo: Bool { history.redoAction != nil }
  func canStep(_ forward: Bool, live: Bool) -> Bool {
    guard let destination = history.next(forward: forward) else { return false }
    return !live || patch.topologyMatches(destination)
  }
  mutating func drag(_ active: Bool) {
    if active {
      if !history.isGrouping { history.begin() }
    } else {
      history.finish()
    }
  }
  mutating func edit(_ next: LoopPatch3, live: Bool, graphEditor: UUID? = nil) throws {
    try next.validate()
    guard next != patch else { return }
    guard !live || patch.topologyMatches(next) else { throw Failure.invalid }
    guard graphEditor == nil || !history.isGrouping else { throw Failure.invalid }
    history.record(from: patch, to: next, label: graphEditor?.uuidString ?? "Routing")
    patch = next
  }
  func graphDestination(_ forward: Bool, editor: UUID) -> LoopPatch3? {
    let owner = forward ? history.redoAction : history.undoAction
    guard !history.isGrouping, owner == editor.uuidString else { return nil }
    return history.next(forward: forward)
  }
  mutating func step(_ forward: Bool, live: Bool) throws {
    let old = patch
    if let value = try history.step(forward: forward, current: old, validate: { next in
      try next.validate()
      guard !live || old.topologyMatches(next) else {
        throw OpusError(tr("停止后再更改接线。", "Stop before changing the wiring."))
      }
    }) { patch = value }
  }
}

#if os(macOS)
extension FXGraph3 {
  /// Old rack slots have no coordinates. The editor arranges them on open,
  /// but their undo snapshots must remain the exact original rack values.
  func matchesEditor(_ displayed: Self) -> Bool {
    if self == displayed { return true }
    guard nodes.contains(where: { $0.x == 0 && $0.y == 0 }) else { return false }
    var arranged = self
    arranged.arrange()
    return arranged == displayed
  }
}

/// A draft is local to Studio's routing sheet. It has no remembered devices,
/// permissions, virtual destination or transport state.
struct StudioRecipe3: Equatable {
  enum Kind { case practice, teaching }
  enum Source: Hashable {
    case channel(String, Int)
    case app(String)

    var device: String? {
      if case .channel(let uid, _) = self { return uid }
      return nil
    }

    func connect(to bus: UUID, in patch: inout LoopPatch3) {
      switch self {
      case .channel(let uid, let index):
        patch.connect(patch.graph.inputSource(device: uid, channel: index), to: bus)
      case .app(let id):
        patch.connect(.application(id, 0), to: bus)
        patch.connect(.application(id, 1), to: bus)
      }
    }
  }

  var kind = Kind.practice
  var first: Source?
  var second: Source?
  var output = ""
  var monitorInstrument = false

  func patch() throws -> LoopPatch3 {
    guard let first, let second else {
      throw OpusError(tr("请分别选择两个音源。", "Choose each source separately."))
    }
    guard first != second else {
      throw OpusError(tr("请使用不同的通道或应用。", "Choose different channels or apps."))
    }
    var patch = LoopPatch3()
    patch.graph.device = first.device ?? second.device ?? ""
    let a: LoopBus3, b: LoopBus3
    switch kind {
    case .practice:
      guard first.device != nil else {
        throw OpusError(tr("请为乐器选择输入通道。", "Select an input channel for the instrument."))
      }
      guard AppPlayback3.allowsOutput(output) else {
        throw OpusError(tr("请为耳机选择立体声输出。", "Choose a stereo output for headphones."))
      }
      a = LoopBus3(name: tr("乐器原声", "Dry instrument"))
      b = LoopBus3(name: tr("耳机", "Headphones"), monitor: true, record: false)
      patch.graph.output = output
      if monitorInstrument { first.connect(to: b.id, in: &patch) }
    case .teaching:
      a = LoopBus3(name: tr("声部一", "Part 1"))
      b = LoopBus3(name: tr("声部二", "Part 2"))
    }
    patch.graph.buses = [a, b]
    first.connect(to: a.id, in: &patch)
    second.connect(to: b.id, in: &patch)
    return patch
  }
}

extension LoopGraph3 {
  var hasAdvancedFX: Bool { cables.contains { $0.fx?.graph != nil || $0.sideFX != nil } }

  var recordingFX: [LoopBus3] {
    buses.filter { bus in
      bus.record && cables.contains { wire in
        guard wire.bus == bus.id else { return false }
        if let side = wire.sideFX, !side.bypassed,
          side.graph.nodes.contains(where: { $0.kind != .blend && !$0.bypassed }) { return true }
        guard let fx = wire.fx, !fx.bypass else { return false }
        if let graph = fx.graph {
          return graph.nodes.contains { $0.kind != .blend && !$0.bypassed }
        }
        return fx.order.contains { $0 == .eq ? !fx.eqOff : !fx.compOff }
      }
    }
  }
}

/// A deliberate, one-session send. Never written into a preset or undo history.
struct LoopPublish3: Equatable {
  let bus: UUID
  let excluding: String

  func validate(_ patch: LoopPatch3, inputs: [AudioPort3]) throws {
    let graph = patch.graph
    let cables = graph.cables.filter { $0.bus == bus }
    guard graph.buses.contains(where: { $0.id == bus }), !cables.isEmpty else {
      throw OpusError(tr("请先为要共享的总线接线。", "Connect a source to the bus before sharing."))
    }
    guard !excluding.isEmpty, !patch.wholeSystem, !graph.inputDevices.contains(VirtualBus3.uid),
      graph.output != VirtualBus3.uid,
      !cables.contains(where: { $0.source.app == excluding }) else {
      throw OpusError(tr("请从共享总线移除接收应用，断开系统声音或虚拟回送。",
        "Disconnect system audio, the virtual return or the receiving app from this mix."))
    }
    for cable in cables {
      guard let i = cable.source.inputIndex else { continue }
      guard let uid = cable.source.inputDevice(in: graph),
        let port = inputs.first(where: { $0.id == uid }), (0..<port.channels).contains(i)
        else { throw Failure.invalid }
      let label = port.labels.indices.contains(i) ? port.labels[i] : ""
      let name = (port.name + label).lowercased().filter { !$0.isWhitespace && $0 != "-" }
      if ["loopback", "stereomix", "回环", "回送"].contains(where: name.contains) {
        throw OpusError(tr("请把声卡回环接到单独的监听总线。",
          "Move the interface return to a separate local bus."))
      }
    }
  }
}

extension LoopPatch3 {
  private func validateMacEndpoints() throws {
    for id in sources.compactMap(\.app) {
      guard id != Bundle.main.bundleIdentifier,
        id != "studio.rebuilt.bandroom3", id != "studio.rebuilt.bandroom3.audio" else {
        throw OpusError(tr("请检查线路、音量和通道。", "Check the wiring, levels and channels."))
      }
    }
    guard apps.count <= 8, !wholeSystem || apps.isEmpty else {
      throw OpusError(tr("请连接最多八个应用，或仅接入系统声音。", "Connect up to eight apps or choose system audio alone."))
    }
  }

  func ready(inputs: [AudioPort3], outputs: [AudioPort3], available: Set<String>,
    publication: LoopPublish3? = nil) throws {
    try validate()
    try publication?.validate(self, inputs: inputs)
    guard !graph.cables.isEmpty, graph.buses.contains(where: { $0.record || $0.monitor || $0.id == publication?.bus }),
      graph.buses.allSatisfy({ bus in
        !(bus.monitor || bus.record) || graph.cables.contains(where: { $0.bus == bus.id })
      }) else { throw OpusError(tr("请给每条启用的总线连接音源。", "Connect a source to each active bus.")) }
    guard apps.isSubset(of: available) else {
      throw OpusError(tr("请打开所选应用或移除其连线。", "Launch the selected apps or disconnect their cables."))
    }
    for (uid, sources) in graph.hardwareInputs {
      guard AppPlayback3.allowsOutput(uid), let input = inputs.first(where: { $0.id == uid }),
        AudioPort3.supports(sources.compactMap(\.inputIndex), stereo: false, available: input.channels)
      else { throw OpusError(tr("输入设备或通道不可用，请刷新。", "Input or channel unavailable. Refresh devices.")) }
      // Driver labels can be empty or localized. Reject a shared device rather
      // than infer whether the driver returns its own mix on a selected channel.
      if monitored && uid == graph.output {
        throw OpusError(tr("为防止回授，请改用另一台设备监听。", "To prevent feedback, monitor on a different device."))
      }
    }
    if monitored && (graph.output.isEmpty || !outputs.contains(where: { $0.id == graph.output && $0.channels >= 2 })) {
      throw OpusError(tr("请选择可用的立体声监听输出。", "Choose an available stereo monitor output."))
    }
  }
}
#endif
