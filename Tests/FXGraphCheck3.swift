import Foundation

enum FXGraphCheck3 {
  private typealias Graph = FXGraph3
  private static let out = Graph.Port(target: 0)

  static func run(_ check: (Bool, String) throws -> Void) throws {
    try routing(check)
    try wiring(check)
    try boundaries(check)
    #if os(macOS)
      try geometry(check)
    #endif
  }

  #if os(macOS)
    private static func geometry(_ check: (Bool, String) throws -> Void) throws {
      var graph = Graph()
      let join = try graph.insert(.blend, at: out)
      let branch = Graph.Port(target: join, b: true)
      for kind in Graph.Kind.allCases where kind != .blend { try graph.insert(kind, at: branch) }
      try graph.insert(.amp, at: .init(target: join))
      graph.arrange()
      let original = FXPatch3(graph: graph, bypass: false, name: "Original")
      var copy = original
      copy.name = "Copy"
      try check(!copy.changesRack(from: original) && !original.changesRack(from: copy),
        "G7 · importing the same graph under another name needs no host undo or redo")
      copy.bypass = true
      try check(copy.changesRack(from: original), "G7 · a bypass change still owns a host command")
      let plan = FXBoardLayout3(graph: graph, drag: nil)
      let canvas = CGRect(origin: .zero, size: plan.size)
      let boxes = graph.nodes.map { plan.frame($0) }
      try check(graph.valid && graph.nodes.count == 16 && boxes.indices.allSatisfy { i in
        canvas.contains(boxes[i]) && boxes.prefix(i).allSatisfy { !$0.intersects(boxes[i]) }
      }, "G7 · sixteen mixed-size pedals fit without overlap")
      try check(graph.nodes.allSatisfy { node in
        let box = plan.frame(node)
        let a = plan.inlet(.init(target: node.id))
        let b = plan.inlet(.init(target: node.id, b: true))
        return plan.outlet(node.id) == CGPoint(x: box.maxX, y: box.midY) && a.x == box.minX
          && (node.kind == .blend ? a.y == box.minY + 46 && b.y == box.minY + 140 : a.y == box.midY)
      }, "G7 · jacks align with each enclosure and both Blend sockets")
      let cables = plan.cables
      try check(graph.ports.allSatisfy { port in
        guard let cable = cables[port] else { return false }
        let button = CGRect(x: cable.handle.x - 13, y: cable.handle.y - 13, width: 26, height: 26)
        return canvas.contains(button) && boxes.allSatisfy { !$0.intersects(button) }
      }, "G7 · branch insertion buttons clear pedal controls")
      let previous = graph
      graph.arrange()
      try check(graph == previous, "G7 · automatic arrangement is deterministic")
      var custom = Graph()
      let wah = try custom.insert(.wah, at: out)
      custom.nodes[0].x = 380
      custom.nodes[0].y = 160
      var changed = custom
      try changed.replace(wah, with: .amp)
      try changed.insert(.fuzz, at: out)
      changed.arrange(preserving: custom)
      let moved = FXBoardLayout3(graph: changed, drag: (wah, CGSize(width: 520, height: 300)))
      try check(changed.nodes[0].x == 380 && changed.nodes[0].y == 160 && changed.nodes[1].x > 380 + 264
        && moved.outlet(wah) == CGPoint(x: 1164, y: 581)
        && CGRect(origin: .zero, size: moved.size).contains(moved.frame(changed.nodes[0])),
        "G7 · replacing a manually placed pedal keeps its origin and dragging expands the canvas")
    }
  #endif

  private static func routing(_ check: (Bool, String) throws -> Void) throws {
    var graph = Graph()
    try check(graph.valid && graph.ordered == [] && graph.source(out) == 0, "G1 · dry input goes straight to output")
    let join = try graph.insert(.blend, at: out)
    let wet = Graph.Port(target: join, b: true)
    let eq = graph.source(wet)
    try check(graph.valid && graph.nodes.count == 2 && graph.source(.init(target: join)) == 0
      && graph.ordered?.map(\.kind) == [.eq, .blend] && graph.ordered?.first?.values == [0, 0, 0]
      && graph.ordered?.last?.values == [0], "G2 · parallel starts dry with a neutral EQ on B")
    let compressor = try graph.insert(.compressor, at: wet)
    let nested = try graph.insert(.blend, at: .init(target: compressor))
    let last = try graph.insert(.eq, at: out)
    for i in graph.nodes.indices {
      if graph.nodes[i].id == join { graph.nodes[i].values = [0.35] }
      if graph.nodes[i].id == eq { graph.nodes[i].values = [1, 2, 3] }
      if graph.nodes[i].id == last { graph.nodes[i].bypassed = true }
    }
    graph.nodes.reverse()
    let saved = try JSONDecoder().decode(Graph.self, from: JSONEncoder().encode(graph))
    try check(saved == graph && saved.ordered?.map(\.kind) == [.eq, .eq, .blend, .compressor, .blend, .eq]
      && saved.source(.init(target: nested)) == eq,
      "G2 · nested branches and independent EQs round-trip in signal order")
    graph.nodes.reverse()
    graph.nodes[0].x = 270
    graph.nodes[0].y = 120
    graph.nodes[0].bypassed.toggle()
    graph.nodes[0].values[1] = -4
    try check(graph.valid && graph.sameTopology(as: saved) && graph != saved,
      "G2 · positions and knobs preserve routing")

    let copy = try graph.duplicate(last)
    try graph.move(copy, to: .init(target: last))
    try check(graph.output == last && graph.source(.init(target: last)) == copy
      && graph.nodes.first(where: { $0.id == copy })?.bypassed == true, "G2 · duplicate and reorder preserve bypass")
    try graph.replace(copy, with: .delay)
    let before = graph
    try graph.remove(copy)
    try check(graph.valid && graph.sameTopology(as: saved) && !graph.sameTopology(as: before),
      "G2 · removing a serial insert reconnects the cable")
    var history = CommandHistory3<Graph, String>(equivalent: ==)
    history.record(from: before, to: graph, label: "Remove")
    let restored = history.step(forward: false, current: graph, validate: { _ in })
    try check(restored == before && history.next(forward: true) == graph, "G2 · one undo restores wires and values")
    var draft = before
    try check(refuses(&draft, .cycle) { try $0.connect(join, to: .init(target: compressor)) }
      && history.step(forward: true, current: draft, validate: { _ in }) == graph,
      "G4 · a feedback attempt leaves the draft and redo intact")
  }

  private static func wiring(_ check: (Bool, String) throws -> Void) throws {
    var graph = Graph()
    let source = try graph.insert(.gate, at: out)
    let branch = try graph.add(.chorus)
    let inlet = Graph.Port(target: branch)
    try check(graph.issue == .incomplete && graph.ordered == nil,
      "G4 · an unconnected processor only exists in a draft")
    try graph.connect(source, to: inlet)
    try check(graph.issue == .orphan && graph.signalOrder.count == 2, "G4 · a branch without a return blocks Apply")
    let join = try graph.add(.blend)
    let a = Graph.Port(target: join), b = Graph.Port(target: join, b: true)
    try graph.connect(source, to: a)
    try check(refuses(&graph, .duplicate) { try $0.connect(source, to: b) }
      && refuses(&graph, .cycle) { try $0.connect(join, to: b) }
      && refuses(&graph, .occupied) { try $0.connect(branch, to: out) }
      && refuses(&graph, .duplicate) { try $0.connect(source, to: a) },
      "G4 · repeated inputs, self-links, occupied inputs and duplicate links refuse atomically")
    try graph.connect(branch, to: b)
    try graph.disconnect(out)
    try graph.connect(join, to: out)
    try check(graph.valid && graph.ports.count == 5, "G2 · one output feeds a processor and a Blend input")
    try graph.disconnect(a)
    try check(graph.issue == .incomplete && graph.ordered == nil,
      "G4 · a missing A input blocks Apply even at zero mix")
    try graph.connect(source, to: a)
    try check(refuses(&graph, .ambiguous) { try $0.duplicate(join) }
      && refuses(&graph, .ambiguous) { try $0.replace(join, with: .eq) }
      && refuses(&graph, .ambiguous) { try $0.move(join, to: inlet) }
      && refuses(&graph, .invalid) { try $0.connect(-1, to: inlet) }
      && refuses(&graph, .invalid) { try $0.disconnect(.init(target: 0, b: true)) },
      "G4 · ambiguous edits and invalid ports preserve both branches")
    var cut = graph
    try cut.remove(branch)
    try check(cut.source(a) == source && cut.source(b) == -1 && cut.issue == .incomplete,
      "G4 · removing the only processor on B leaves a visible open socket instead of a duplicate cable")
    try graph.remove(join)
    try check(graph.output == -1 && !graph.valid, "G4 · removing a Blend never picks a return implicitly")
    try graph.disconnect(inlet)
    try graph.disconnect(.init(target: source))
    try graph.connect(branch, to: .init(target: source))
    try check(refuses(&graph, .cycle) { try $0.connect(source, to: inlet) },
      "G4 · disconnected subgraphs cannot contain feedback")
  }

  private static func boundaries(_ check: (Bool, String) throws -> Void) throws {
    var graph = Graph()
    for kind in Graph.Kind.allCases where kind != .blend { try graph.insert(kind, at: out) }
    try check(graph.valid && graph.nodes.count == 13, "G2 · all thirteen processors can coexist")
    try graph.insert(.blend, at: out)
    try check(refuses(&graph, .limit) { try $0.insert(.blend, at: out) },
      "G4 · parallel insertion reserves both slots or changes nothing")
    try graph.insert(.eq, at: out)
    try check(graph.valid && graph.nodes.count == 16 && refuses(&graph, .limit) { try $0.add(.amp) },
      "G4 · a seventeenth node preserves all sixteen existing nodes")
    func reject(_ reason: String, _ corrupt: (inout Graph) -> Void) throws {
      var bad = graph
      corrupt(&bad)
      try check(!bad.valid && bad.ordered == nil, "G4 · reject saved graph with " + reason)
    }
    try reject("duplicate IDs") { $0.nodes[1].id = $0.nodes[0].id }
    try reject("reserved ID") { $0.nodes[0].id = 0 }
    try reject("unknown output") { $0.output = Int.max }
    try reject("negative source") { $0.nodes[0].a = -2 }
    try reject("extra EQ input") { $0.nodes[0].b = 0 }
    try reject("feedback") { $0.nodes[0].a = $0.output }
    try reject("truncated controls") { $0.nodes[0].values = [] }
    try reject("invalid number") { $0.nodes[0].values[0] = .nan }
    try reject("invalid EQ gain") { $0.nodes[0].values[0] = -13 }
    try reject("invalid release") { $0.nodes[1].values[3] = 801 }
    try reject("negative normalized knob") { $0.nodes[2].values[0] = -0.01 }
    try reject("infinite position") { $0.nodes[0].x = .infinity }
    try reject("off-canvas position") { $0.nodes[0].y = 6001 }
    try reject("invalid Blend") { $0.nodes[14].values = [1.01] }
    try reject("repeated Blend input") { $0.nodes[14].b = $0.nodes[14].a }
  }

  private static func refuses(
    _ graph: inout Graph, _ expected: Graph.Issue, _ edit: (inout Graph) throws -> Void
  ) -> Bool {
    let before = graph
    do { try edit(&graph); return false }
    catch { return error as? Graph.Issue == expected && before == graph }
  }
}
