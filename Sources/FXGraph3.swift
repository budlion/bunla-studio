import Foundation

// A board is an edit target, not a routing mode. The side boards are
// optional, so a legacy file still goes straight to its stereo processor.
enum FXChannel3: String, CaseIterable, Sendable {
  case left, right, stereo
}

struct FXSide3: Codable, Equatable, Sendable {
  var graph: FXGraph3
  var bypassed = false

  var valid: Bool { graph.valid && !graph.nodes.isEmpty }
}

/// A destination owns a single incoming cable. A source can feed any number of destinations.
/// Source 0 is dry input, -1 an empty socket in a draft. Positive IDs survive layout and reordering.
struct FXGraph3: Codable, Equatable, Sendable {
  static let limit = 16
  var nodes: [Node] = []
  var output: Int = 0

  enum Kind: String, Codable, CaseIterable, Sendable {
    case eq, compressor, gate, wah, overdrive, distortion, fuzz, amp, chorus, flanger, tremolo, delay, reverb, blend

    // EQ and compressor use the existing rack units. Other processors use Studio's normalized knobs.
    var defaults: [Double] {
      switch self {
      case .eq: return [0, 0, 0]
      case .compressor: return [-18, 3, 8, 120]
      case .gate: return [0.35, 0.15, 0.38]
      case .wah: return [0.3, 0.8, 0.42]
      case .overdrive: return [0.42, 0.56, 0.52]
      case .distortion: return [0.58, 0.53, 0.46]
      case .fuzz: return [0.54, 0.58, 0.43]
      case .amp: return [0.36, 0.55, 0.55]
      case .chorus: return [0.23, 0.53, 0.32]
      case .flanger: return [0.1, 0.42, 0.42]
      case .tremolo: return [0.32, 0.54, 0.2]
      case .delay: return [0.32, 0.34, 0.21]
      case .reverb: return [0.52, 0.6, 0.25]
      case .blend: return [0]  // B fraction. A is always 1 - B.
      }
    }

    var ranges: [ClosedRange<Double>] {
      switch self {
      case .eq: return [-12...12, -12...12, -12...12]
      case .compressor: return [-60...0, 1...12, 1...100, 20...800]
      case .blend: return [0...1]
      default: return [0...1, 0...1, 0...1]
      }
    }
  }

  struct Node: Identifiable, Codable, Equatable, Sendable {
    var id: Int
    var kind: Kind
    var a: Int
    var b: Int = -1
    var values: [Double]
    var bypassed = false
    var x = 0.0, y = 0.0
  }

  struct Port: Hashable, Sendable {
    let target: Int  // Destination 0 is the final output.
    var b = false
  }

  enum Issue: Error, Equatable {
    case limit, invalid, cycle, duplicate, occupied, incomplete, orphan, ambiguous
  }

  var issue: Issue? { inspection.issue }
  var valid: Bool { issue == nil }
  var ordered: [Node]? {
    let result = inspection
    return result.issue == nil ? result.order : nil
  }

  /// Include unfinished paths for keyboard navigation. Playback must use ordered.
  var signalOrder: [Node] { inspection.order }
  var ports: [Port] {
    var result = [Port]()
    for node in signalOrder {
      result.append(Port(target: node.id))
      if node.kind == .blend { result.append(Port(target: node.id, b: true)) }
    }
    result.append(Port(target: 0))
    return result
  }

  func source(_ port: Port) -> Int? {
    if port.target == 0 { return port.b ? nil : output }
    guard let node = nodes.first(where: { $0.id == port.target }) else { return nil }
    if port.b { return node.kind == .blend ? node.b : nil }
    return node.a
  }

  func sameTopology(as other: Self) -> Bool {
    guard output == other.output, nodes.count == other.nodes.count else { return false }
    return nodes.allSatisfy { node in
      guard let peer = other.nodes.first(where: { $0.id == node.id }) else { return false }
      return node.kind == peer.kind && node.a == peer.a && node.b == peer.b
    }
  }

  /// Visit each upstream node once, A before B. Also check disconnected components for cycles
  /// so that an invalid cable can never be hidden by a second, unfinished edit.
  private var inspection: (order: [Node], issue: Issue?) {
    guard nodes.count <= Self.limit else { return (nodes, .limit) }
    var byID = [Int: Node]()
    for node in nodes {
      let ranges = node.kind.ranges
      guard node.id > 0, byID[node.id] == nil, node.kind == .blend || node.b == -1,
        (0...6000).contains(node.x), (0...6000).contains(node.y),
        node.values.count == ranges.count, zip(ranges, node.values).allSatisfy({ $0.contains($1) })
      else { return (nodes, .invalid) }
      if node.a >= 0 && node.a == node.b { return (nodes, .duplicate) }
      byID[node.id] = node
    }
    func known(_ id: Int) -> Bool { id == -1 || id == 0 || byID[id] != nil }
    guard known(output), nodes.allSatisfy({ known($0.a) && known($0.b) }) else { return (nodes, .invalid) }
    var visiting = Set<Int>(), visited = Set<Int>()
    var order = [Node]()
    func visit(_ id: Int) -> Bool {
      if id <= 0 || visited.contains(id) { return true }
      guard let node = byID[id], visiting.insert(id).inserted, visit(node.a), visit(node.b) else { return false }
      visiting.remove(id)
      visited.insert(id)
      order.append(node)
      return true
    }
    guard visit(output) else { return (nodes, .cycle) }
    let orphan = visited.count != nodes.count
    guard nodes.allSatisfy({ visit($0.id) }) else { return (nodes, .cycle) }
    if output == -1 || nodes.contains(where: { $0.a == -1 || ($0.kind == .blend && $0.b == -1) }) {
      return (order, .incomplete)
    }
    return (order, orphan ? .orphan : nil)
  }
}

extension FXGraph3 {
  /// Check the entire change on a copy, including edits which touch several destinations.
  /// Missing cables and unused branches may exist only until Apply.
  private mutating func edit<T>(_ change: (inout Self) throws -> T) throws -> T {
    var next = self
    let result = try change(&next)
    try next.checkDraft()
    self = next
    return result
  }

  private func checkDraft() throws {
    if let issue, issue != .incomplete && issue != .orphan { throw issue }
  }

  private mutating func set(_ id: Int, at port: Port) throws {
    if port.target == 0 && !port.b { output = id; return }
    guard let i = nodes.firstIndex(where: { $0.id == port.target }), !port.b || nodes[i].kind == .blend
    else { throw Issue.invalid }
    if port.b { nodes[i].b = id } else { nodes[i].a = id }
  }

  private mutating func append(_ kind: Kind, a: Int, b: Int = -1) throws -> Int {
    guard nodes.count < Self.limit else { throw Issue.limit }
    var id = 1
    while nodes.contains(where: { $0.id == id }) { id += 1 }
    nodes.append(Node(id: id, kind: kind, a: a, b: b, values: kind.defaults))
    return id
  }

  @discardableResult mutating func add(_ kind: Kind) throws -> Int {
    try edit { try $0.append(kind, a: -1) }
  }

  /// Blend insertion creates a distinct neutral branch. Its initial contribution is zero.
  @discardableResult mutating func insert(_ kind: Kind, at port: Port) throws -> Int {
    guard let from = source(port) else { throw Issue.invalid }
    return try edit { next in
      let b = kind == .blend ? try next.append(.eq, a: from) : -1
      let id = try next.append(kind, a: from, b: b)
      try next.set(id, at: port)
      return id
    }
  }

  mutating func connect(_ id: Int, to port: Port) throws {
    guard id >= 0, let existing = source(port) else { throw Issue.invalid }
    guard existing != id else { throw Issue.duplicate }
    try edit { next in
      try next.set(id, at: port)
      if existing != -1 {
        // Prefer a feedback warning when dragging back to an occupied upstream socket.
        try next.checkDraft()
        throw Issue.occupied
      }
    }
  }

  mutating func disconnect(_ port: Port) throws {
    try edit { try $0.set(-1, at: port) }
  }

  mutating func remove(_ id: Int) throws {
    guard let node = nodes.first(where: { $0.id == id }) else { throw Issue.invalid }
    let destinations = ports.filter { source($0) == id }
    try edit { next in
      next.nodes.removeAll { $0.id == id }
      for port in destinations {
        // A deleted join has no single predecessor. In a split, don't duplicate a cable
        // already on the other socket of the same join. Leave those sockets visibly open.
        let sibling = Port(target: port.target, b: !port.b)
        let canBridge = node.kind != .blend && next.source(sibling) != node.a
        try next.set(canBridge ? node.a : -1, at: port)
      }
    }
  }

  mutating func replace(_ id: Int, with kind: Kind) throws {
    guard let i = nodes.firstIndex(where: { $0.id == id }) else { throw Issue.invalid }
    if nodes[i].kind == kind { return }
    guard nodes[i].kind != .blend, kind != .blend else { throw Issue.ambiguous }
    try edit { next in
      next.nodes[i].kind = kind
      next.nodes[i].values = kind.defaults
    }
  }

  @discardableResult mutating func duplicate(_ id: Int) throws -> Int {
    guard let node = nodes.first(where: { $0.id == id }) else { throw Issue.invalid }
    guard node.kind != .blend else { throw Issue.ambiguous }
    let destinations = ports.filter { source($0) == id }
    return try edit { next in
      let copy = try next.append(node.kind, a: id)
      let index = next.nodes.count - 1
      next.nodes[index].values = node.values
      next.nodes[index].bypassed = node.bypassed
      for port in destinations { try next.set(copy, at: port) }
      return copy
    }
  }

  /// Move an insert along a cable, preserving its ID and parameters. Canvas drags only set x/y.
  mutating func move(_ id: Int, to port: Port) throws {
    guard let i = nodes.firstIndex(where: { $0.id == id }), let from = source(port) else { throw Issue.invalid }
    guard port.target != id else { throw Issue.cycle }
    guard nodes[i].kind != .blend else { throw Issue.ambiguous }
    if from == id { return }
    let destinations = ports.filter { source($0) == id }
    try edit { next in
      for destination in destinations { try next.set(next.nodes[i].a, at: destination) }
      next.nodes[i].a = from
      try next.set(id, at: port)
    }
  }
}
