#if os(macOS)
import AVFoundation

/// Inject constant samples and a deterministic clock. Presets use a disposable folder.
enum SendFXCheck3 {
  private static func stamp(_ frame: Int) -> UInt64 {
    AVAudioTime.hostTime(forSeconds: 12 + Double(frame) / 48000)
  }
  private final class Clock: @unchecked Sendable {
    var frame = 0
    func now() -> UInt64 { stamp(frame) }
  }
  private static func read(_ mixer: LoopMixer3, shared: Bool) -> ([Float], [Float]) {
    var left = [Float](repeating: .nan, count: 1920), right = left
    left.withUnsafeMutableBufferPointer { l in
      right.withUnsafeMutableBufferPointer { r in
        if shared { mixer.publish(left: l, right: r) }
        else { mixer.listen(left: l, right: r) }
      }
    }
    return (left, right)
  }

  @MainActor static func run(_ check: (Bool, String) throws -> Void) throws {
    try patchHistory(check)
    try graphHistory(check)
    try sheetHistory(check)
    try graphSession(check)
    try sideHistory(check)
    try sidePresets(check)
    try graphBudget(check)
    try graphMute(check)
    try sideAudio(check)
    try sideReset(check)
    try split(check)
    try split(check, advanced: true)
    try linked(check)
    try linked(check, advanced: true)
  }

  @MainActor private static func sideHistory(_ check: (Bool, String) throws -> Void) throws {
    let session = LoopSession3(testPresetURL: .temporaryDirectory.appending(path: UUID().uuidString))
    let bus = session.graph.buses[0].id, dry = LoopBus3(name: "Dry")
    let legacy = SendFX3(order: [.compressor], bypass: true, ratio: 3)
    session.edit {
      $0.graph.buses.append(dry)
      $0.connect(.system(1), to: bus)
      $0.graph.setFX(legacy, for: $0.graph.cables[0])
      $0.connect(.system(0), to: bus)
      $0.connect(.system(1), to: dry.id)
      $0.connect(.input(0), to: dry.id)
    }
    let original = session.edits.patch
    session.pane = .overview
    session.openSendEditor(session.graph.cables[3], title: "Input", scope: "", channel: .left)
    session.openSendEditor(session.graph.cables[0], title: "Wrong", scope: "", channel: .left)
    try check(session.sendEditor == nil && session.edits.patch == original,
      "Side FX · hardware and the opposite wire cannot own a left editor")
    session.openSendEditor(session.graph.cables[0], title: "R", scope: "", channel: .right)
    guard let right = session.sendEditor else { throw Failure.invalid }
    func apply(_ graph: FXGraph3, off: Bool = false, forward: Bool? = nil) -> Bool {
      session.applySendGraph(graph, bypassed: off, editor: right.id, forward: forward)
    }
    let side = FXSide3(graph: parallel)
    var expected = original
    expected.graph.cables[0].sideFX = side
    try check(apply(parallel) && session.edits.patch == expected && session.pane == .overview
      && session.graph.recordingFX.map(\.id) == [bus] && session.graph.hasAdvancedFX,
      "Side FX · Overview edits only the chosen wire and warns even when the shared rack is bypassed")
    session.previewMeters([0.2, 0])
    var tuned = parallel
    tuned.nodes[1].values = [0.1]
    try check(!apply(FXGraph3()) && !apply(FXGraph3(), forward: false)
      && !session.edits.canStep(false, live: true) && session.edits.patch == expected
      && apply(tuned, off: true) && session.graph.recordingFX.isEmpty
      && apply(parallel, forward: false) && apply(tuned, off: true, forward: true)
      && apply(parallel, forward: false) && session.edits.patch == expected && session.live,
      "Side FX · capture locks wiring and permits parameters, bypass, undo and redo on one side")
    session.previewMeters([])
    session.pane = .canvas
    try check(!apply(tuned) && session.edits.patch == expected, "Side FX · a pane change invalidates the sheet")
    session.sendEditor = nil
    session.openSendEditor(session.graph.cables[1], title: "L", scope: "", channel: .left)
    guard let left = session.sendEditor else { throw Failure.invalid }
    try check(!session.applySendGraph(tuned, bypassed: true, editor: left.id, forward: true)
      && session.applySendGraph(tuned, bypassed: false, editor: left.id)
      && session.graph.cables[0].sideFX == side && session.graph.cables[1].sideFX?.graph == tuned
      && session.graph.cables[1].fx == legacy, "Side FX · left cannot redo right or overwrite its insert")
    session.sendEditor = nil
    session.openSendEditor(session.graph.cables[1], title: "Pair", scope: "")
    guard let pair = session.sendEditor else { throw Failure.invalid }
    try check(Set([left.draftKey, right.draftKey, pair.draftKey]).count == 3
      && session.applySendGraph(parallel, bypassed: false, editor: pair.id)
      && session.graph.cables.prefix(2).allSatisfy { $0.fx?.graph == parallel }
      && session.graph.cables[0].sideFX == side && session.graph.cables[1].sideFX?.graph == tuned,
      "Side FX · common Apply preserves both inserts and each scope owns its draft")
    session.sendEditor = nil
    session.history(false)
    session.history(false)
    try check(session.edits.patch == expected, "Side FX · routing undo restores the exact compact rack and side")
    var reconnected = expected
    reconnected.remove(.system(0))
    reconnected.connect(.system(0), to: bus)
    reconnected.graph.setSideFX(side, for: expected.graph.cables[1])
    try check(reconnected.graph.cables.last?.sideFX == nil && reconnected.graph.cables.last?.fx == legacy,
      "Side FX · a new sibling inherits only the common rack and rejects stale wire edits")
    var duplicate = expected.graph
    duplicate.cables.append(LoopCable3(source: .system(0), bus: bus, fx: legacy))
    try check((try? LoopMixer3(graph: duplicate, seconds: 1, bytes: 400000)) == nil,
      "Side FX · a duplicate left wire cannot double-process a linked right insert")
    var bad = parallel
    bad.nodes[0].values[0] = .nan
    for (index, graph) in [(0, bad), (1, FXGraph3()), (3, parallel)] {
      var patch = original
      patch.graph.cables[index].sideFX = FXSide3(graph: graph)
      try check((try? patch.validate()) == nil && (try? LoopMixer3(graph: patch.graph, seconds: 1, bytes: 400000)) == nil,
        "Side FX · invalid controls, empty inserts and hardware side data fail before allocating DSP")
    }
  }

  @MainActor private static func sidePresets(_ check: (Bool, String) throws -> Void) throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let url = folder.appending(path: "Patches.json")
    let session = LoopSession3(testPresetURL: url)
    let id = "test.fx.side"
    session.previewDevices([], apps: [(id, "Example")])
    session.edit { $0.connect(.application(id, 1), to: $0.graph.buses[0].id) }
    let dry = session.edits.patch
    session.savePreset("Dry")
    let v1 = try Data(contentsOf: url)
    session.edit { $0.graph.setFX(SendFX3(graph: SendFX3(order: [.eq]).editorGraph), for: $0.graph.cables[0]) }
    let common = session.edits.patch
    session.savePreset("Common")
    let v2 = try Data(contentsOf: url)
    session.edit {
      $0 = dry
      $0.graph.setSideFX(FXSide3(graph: parallel), for: $0.graph.cables[0])
    }
    let side = session.edits.patch
    session.savePreset("Right")
    let v3 = try Data(contentsOf: url)
    let root = try JSONSerialization.jsonObject(with: v3) as? [String: Any]
    try check(root?["version"] as? Int == 3
      && (try? Data(contentsOf: folder.appending(path: "Patches-v1.json"))) == v1
      && (try? Data(contentsOf: folder.appending(path: "Patches-v2.json"))) == v2
      && !String(decoding: v2, as: UTF8.self).contains("\"sideFX\""),
      "Side FX · a v3 bank preserves exact legacy and v2 backups and omits absent side data")
    session.loadPreset("Common")
    session.previewDevices([])
    session.loadPreset("Right")
    try check(session.edits.patch == common && session.dryPreset?.patch == dry,
      "Side FX · missing app blocks a side-only preset and offers dry recovery")
    session.previewDevices([], apps: [(id, "Example")])
    session.loadPreset("Right")
    try check(session.edits.patch == side && !session.locked && (try? Data(contentsOf: url)) == v3,
      "Side FX · a right-only send round trips without starting or rewriting the bank")
    let corrupt = Data(String(decoding: v3, as: UTF8.self).replacingOccurrences(of: "\"blend\"", with: "\"unknown\"").utf8)
    try corrupt.write(to: url, options: .atomic)
    session.loadPreset("Right")
    guard let preview = session.dryPreset else { throw Failure.invalid }
    try check(session.edits.patch == side && session.message.contains("Right") && preview.patch == dry,
      "Side FX · an unknown side processor identifies the preset and leaves the patch untouched")
    session.openDryCopy(preview)
    session.savePreset("Other")
    try check(session.edits.patch == dry && (try? Data(contentsOf: url)) == corrupt,
      "Side FX · dry recovery clears side data without overwriting a damaged library")
  }

  @MainActor private static func sheetHistory(_ check: (Bool, String) throws -> Void) throws {
    let session = LoopSession3(testPresetURL: .temporaryDirectory.appending(path: UUID().uuidString))
    let legacy = SendFX3(order: [.compressor, .eq], compOff: true, low: -4, ratio: 5)
    session.edit {
      $0.connect(.system(0), to: $0.graph.buses[0].id)
      $0.connect(.system(1), to: $0.graph.buses[0].id)
      $0.graph.setFX(legacy, for: $0.graph.cables[0])
    }
    let original = session.edits.patch
    session.openSendEditor(session.graph.cables[0], title: "Pair", scope: "Recording")
    guard let editor = session.sendEditor else { throw Failure.invalid }
    func send(_ graph: FXGraph3, _ forward: Bool? = nil) -> Bool {
      session.applySendGraph(graph, bypassed: false, editor: editor.id, forward: forward)
    }
    var opened = legacy.editorGraph
    opened.arrange()
    var installed = parallel
    installed.arrange()
    var pedal = installed
    pedal.nodes[1].bypassed = true
    var drag = installed
    drag.nodes[1].values = [0.21]
    try check(!send(FXGraph3(), false) && session.edits.patch == original,
      "G2 · sheet undo cannot consume a routing edit from before it opened")
    try check(send(installed) && send(pedal) && !send(opened, false) && send(installed, false)
      && send(pedal, true) && send(installed, false) && send(drag) && send(installed, false)
      && session.graph.cables.allSatisfy { $0.fx?.graph == installed } && session.edits.canRedo,
      "G2 · sheet bypass, redo and Blend undo move the stereo host cursor")
    session.sendEditor = nil
    session.history(false)
    try check(session.edits.patch == original,
      "G2 · after Done one routing undo restores the exact pre-Apply rack")
    session.openSendEditor(session.graph.cables[1], title: "Pair", scope: "Recording")
    guard let fresh = session.sendEditor else { throw Failure.invalid }
    try check(!session.applySendGraph(installed, bypassed: false, editor: fresh.id, forward: true)
      && session.edits.canRedo, "G2 · a new sheet cannot redo another editor’s command")
    session.previewMeters([0.2])
    var moved = opened
    moved.nodes[0].x += 40
    try check(session.applySendGraph(moved, bypassed: false, editor: fresh.id)
      && session.applySendGraph(opened, bypassed: false, editor: fresh.id, forward: false)
      && session.edits.patch == original && session.edits.canRedo,
      "G6 · live compact layout undo preserves the host redo branch")
  }

  private static func graphMute(_ check: (Bool, String) throws -> Void) throws {
    let delay = FXGraph3(nodes: [.init(id: 1, kind: .delay, a: 0, values: [0, 0, 1])], output: 1)
    let bus = LoopBus3(name: "Phones", monitor: true, record: false)
    let wire = LoopCable3(source: .input(0), bus: bus.id, pan: -1, fx: SendFX3(graph: delay))
    for mute in [false, true] {
      let clock = Clock()
      var graph = LoopGraph3(buses: [bus], cables: [wire])
      let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 0, clock: { clock.now() })
      mixer.begin(at: stamp(0))
      [Float](repeating: 0.5, count: 1920).withUnsafeBufferPointer {
        mixer.push(wire.source, host: stamp(0), samples: $0)
      }
      if mute {
        graph.cables[0].muted = true
        mixer.update(graph)
        graph.cables[0].muted = false
        mixer.update(graph)
      }
      [Float](repeating: 0, count: 1920).withUnsafeBufferPointer {
        mixer.push(wire.source, host: stamp(1920), samples: $0)
      }
      clock.frame = 5760
      let monitor = read(mixer, shared: false)
      try check(monitor.0.allSatisfy { $0 == (mute ? 0 : 0.5) } && monitor.1.allSatisfy { $0 == 0 },
        mute ? "G6 · mute clears a delayed send before resuming" : "G5 · a 40 ms delay reaches only its chosen channel")
      _ = try mixer.close()
    }
  }

  private static func graphBudget(_ check: (Bool, String) throws -> Void) throws {
    var patch = LoopPatch3()
    patch.graph.buses = (1...5).map { LoopBus3(name: "Mix \($0)") }
    let chain = (1...16).map { FXGraph3.Node(id: $0, kind: .delay, a: $0 - 1, values: [0.2, 0.2, 0.2]) }
    for (index, bus) in patch.graph.buses.enumerated() {
      patch.connect(.system(1), to: bus.id)
      patch.connect(.system(0), to: bus.id)
      let nodes = index == 4 ? [chain[0]] : chain
      patch.graph.setFX(SendFX3(bypass: true, graph: FXGraph3(nodes: nodes, output: nodes.count)),
        for: patch.graph.cables.last!)
      if index == 3 { try patch.validate() }
    }
    try check((try? patch.validate()) == nil
      && (try? LoopMixer3(graph: patch.graph, seconds: 1, bytes: 1_000_000)) == nil,
      "G6 · the history budget counts linked sends once and refuses a 65th delay even when bypassed")
    // Three linked graphs with 16 delays, then two independent 8-delay inserts.
    patch.graph.setFX(SendFX3(), for: patch.graph.cables[8])
    patch.graph.setFX(SendFX3(), for: patch.graph.cables[6])
    let side = FXSide3(graph: FXGraph3(nodes: Array(chain.prefix(8)), output: 8), bypassed: true)
    patch.graph.cables[6].sideFX = side
    patch.graph.cables[7].sideFX = side
    try patch.validate()
    patch.graph.cables[8].sideFX = FXSide3(graph: FXGraph3(nodes: [chain[0]], output: 1))
    try check((try? patch.validate()) == nil
      && (try? LoopMixer3(graph: patch.graph, seconds: 1, bytes: 1_000_000)) == nil,
      "Side FX · the 64-node budget includes each bypassed side independently and each common graph once")
  }

  private static func sideAudio(_ check: (Bool, String) throws -> Void) throws {
    let clock = Clock(), left = LoopSource3.system(0), right = LoopSource3.system(1)
    let wet = LoopBus3(name: "Pair", monitor: true), dry = LoopBus3(name: "Dry")
    func eq(_ dB: Double) -> FXSide3 {
      FXSide3(graph: SendFX3(order: [.eq], low: dB, mid: dB, high: dB).editorGraph)
    }
    // Compression would engage if the common rack ran before the side EQs.
    let common = SendFX3(order: [.compressor, .eq], low: 3, mid: 3, high: 3, threshold: -12, ratio: 6, attack: 1)
    var graph = LoopGraph3(buses: [wet, dry], cables: [
      LoopCable3(source: right, bus: wet.id, pan: -1, fx: common, sideFX: eq(6)),
      LoopCable3(source: left, bus: wet.id, pan: 1, fx: common, sideFX: eq(-12)),
      LoopCable3(source: left, bus: dry.id, pan: -1),
      LoopCable3(source: right, bus: dry.id, pan: 1)
    ])
    let mix = try LoopMixer3(graph: graph, seconds: 1, bytes: 400000, publishedBus: wet.id, clock: { clock.now() })
    mix.begin(at: stamp(0))
    for start in [0, 1920] {
      if start > 0 {
        graph.cables[0].sideFX?.bypassed = true
        graph.cables[1].sideFX = eq(-9)
        mix.update(graph)
        graph.cables[1].sideFX = nil
        graph.cables[0].muted = true
        mix.update(graph) // The entire update, including mute, must be refused.
      }
      [Float](repeating: 0.5, count: 1920).withUnsafeBufferPointer { l in
        [Float](repeating: -0.0625, count: 1920).withUnsafeBufferPointer { r in
          mix.pushStereo(left, right, host: stamp(start), left: l, right: r)
        }
      }
    }
    clock.frame = 3840
    let cue = read(mix, shared: false)
    let expectedL = -0.0625 * pow(10.0, 9.0 / 20), expectedR = 0.5 * pow(10.0, -9.0 / 20)
    try check(cue == read(mix, shared: true) && abs(Double(cue.0[1800]) - expectedL) < 0.0001
      && abs(Double(cue.1[1800]) - expectedR) < 0.0001,
      "Side FX · audio runs each side before one shared rack and follows crossed pans in monitor and publish")
    clock.frame += 1920
    let live = read(mix, shared: false)
    try check(abs(Double(live.0[1800]) + 0.0625 * pow(10.0, 3.0 / 20)) < 0.0001
      && abs(Double(live.1[1800]) - 0.5 * pow(10.0, -6.0 / 20)) < 0.0001,
      "Side FX · right bypass and left tuning update live while removing a processor is refused atomically")
    let takes = try mix.close()
    let pcm = takes.map { $0.wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) } }
    try check(pcm.count == 2 && abs(Double(pcm[0][3600]) / 32767 - expectedL) < 0.0001
      && abs(Double(pcm[0][3601]) / 32767 - expectedR) < 0.0001
      && pcm[1][3600] == 16384 && pcm[1][3601] == -2048,
      "Side FX · recorded samples match the processed pair and leave the other bus dry")
  }

  private static func sideReset(_ check: (Bool, String) throws -> Void) throws {
    let id = "test.side.delay", bus = LoopBus3(name: "R", monitor: true, record: false)
    let left = LoopSource3.application(id, 0), right = LoopSource3.application(id, 1)
    let delay = FXSide3(graph: FXGraph3(nodes: [.init(id: 1, kind: .delay, a: 0, values: [0, 0, 1])], output: 1))
    let chorus = FXSide3(graph: FXGraph3(nodes: [.init(id: 1, kind: .chorus, a: 0, values: [0, 1, 1])], output: 1))
    for (gate, gap) in [(false, 0), (true, 0), (false, 80)] {
      let clock = Clock()
      let linked = SendFX3(order: [.eq])
      var graph = LoopGraph3(buses: [bus], cables: [
        LoopCable3(source: right, bus: bus.id, pan: 1, fx: linked, sideFX: delay),
        LoopCable3(source: left, bus: bus.id, pan: -1, fx: linked, sideFX: delay)
      ])
      let single = LoopBus3(name: "Single", record: false)
      graph.buses.append(single)
      graph.cables.append(LoopCable3(source: right, bus: single.id, pan: -1, sideFX: chorus))
      let mix = try LoopMixer3(graph: graph, seconds: 1, bytes: 0, publishedBus: single.id, clock: { clock.now() })
      func push(_ start: Int, _ level: Float, _ generation: UInt64) {
        [Float](repeating: level, count: 1920).withUnsafeBufferPointer { samples in
          mix.pushStereo(left, right, host: stamp(start), left: samples, right: samples, generation: generation)
        }
      }
      mix.begin(at: stamp(0))
      push(0, 0.5, 0)
      if gate {
        mix.gate(id, generation: 1)
      } else {
        graph.cables[0].muted = true
        mix.update(graph)
        graph.cables[0].muted = false
        mix.update(graph)
      }
      push(1920 + gap, 0, gate ? 1 : 0)
      clock.frame = 3840
      let solo = read(mix, shared: true)
      if !gate && gap == 0 {
        // Quadrature modulation places the left tap near 770 and the right near 1020.
        try check(solo.0[900] == 0 && solo.0[1200] == 0.5 && solo.1.allSatisfy { $0 == 0 },
          "Side FX · a lone right wire uses the right chorus tap even when panned hard left")
      }
      clock.frame = 5760 + gap
      let cue = read(mix, shared: false)
      try check(cue.0[1800] == (gate || gap != 0 ? 0 : 0.5) && cue.1.allSatisfy { $0 == 0 },
        gap != 0 ? "Side FX · a discontinuity after a mute also clears the opposite tail"
          : gate ? "Side FX · generation changes clear both delayed histories"
          : "Side FX · muting one wire clears its tail and preserves the other side")
      _ = try mix.close()
    }
  }

  @MainActor private static func graphSession(_ check: (Bool, String) throws -> Void) throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let url = folder.appending(path: "Patches.json")
    let session = LoopSession3(testPresetURL: url)
    let input = AudioPort3(id: "test.graph", name: "Example", channels: 1)
    session.previewDevices([], inputs: [input])
    session.edit {
      $0.graph.device = input.id
      $0.connect(.input(0), to: $0.graph.buses[0].id)
    }
    let dry = session.edits.patch
    session.savePreset("Dry")
    let prior = try Data(contentsOf: url)
    session.openSendEditor(dry.graph.cables[0], title: "IN 1", scope: "Recording")
    guard let editor = session.sendEditor else { throw Failure.invalid }
    try check(session.applySendGraph(parallel, bypassed: false, editor: editor.id)
      && session.graph.cables[0].fx?.graph == parallel && !session.locked,
      "G2 · apply a graph to a dry send without opening capture")
    let processed = session.edits.patch
    session.previewMeters([0.25])
    try check(!session.applySendGraph(FXGraph3(), bypassed: false, editor: editor.id)
      && session.edits.patch == processed && session.live,
      "G6 · a running take cannot clear a graph or be stopped by Apply")
    try check(session.applySendGraph(parallel, bypassed: true, editor: editor.id)
      && session.graph.cables[0].fx?.bypass == true && session.live,
      "G6 · repeated Apply accepts a live send bypass")
    session.history(false)
    try check(!session.applySendGraph(parallel, bypassed: true, editor: editor.id)
      && session.edits.patch == processed && session.edits.canRedo,
      "G6 · an editor invalidated by undo cannot overwrite the restored graph")
    session.previewMeters([])
    session.sendEditor = nil
    session.savePreset("Graph")
    let backup = try Data(contentsOf: folder.appending(path: "Patches-v1.json"))
    let saved = try Data(contentsOf: url)
    try check(prior == backup && (try? JSONDecoder().decode([String: LoopPatch3].self, from: saved)) == nil,
      "G2 · the first graph save keeps the exact pre-upgrade bank, and an old reader refuses the new one")
    session.loadPreset("Dry")
    session.previewDevices([])
    session.loadPreset("Graph")
    try check(session.edits.patch == dry && !session.message.isEmpty && (try? Data(contentsOf: url)) == saved,
      "G6 · missing input preserves the patch and the saved graph")
    session.previewDevices([], inputs: [input])
    session.loadPreset("Graph")
    try check(session.edits.patch == processed && !session.locked && (try? Data(contentsOf: url)) == saved,
      "G2 · reopening a graph preset keeps its settings and leaves the library untouched")
    session.openSendEditor(session.graph.cables[0], title: "IN 1", scope: "Recording")
    guard let next = session.sendEditor else { throw Failure.invalid }
    session.previewDevices([])
    try check(!session.applySendGraph(parallel, bypassed: true, editor: next.id)
      && session.edits.patch == processed, "G6 · removing a device invalidates its open editor")
    session.sendEditor = nil
    let corrupt = Data(String(decoding: saved, as: UTF8.self).replacingOccurrences(of: "\"blend\"", with: "\"missing\"").utf8)
    try corrupt.write(to: url, options: .atomic)
    session.loadPreset("Graph")
    try check(session.edits.patch == processed && session.message.contains("Graph") && (try? Data(contentsOf: url)) == corrupt,
      "G6 · an unreadable graph identifies the preset and preserves both bank and session")
    guard let preview = session.dryPreset else { throw Failure.invalid }
    try check(preview.patch == dry && session.edits.patch == processed,
      "G6 · previewing a dry copy of an unknown effect does not activate it")
    session.openDryCopy(preview)
    try check(session.edits.patch == dry && !session.locked && (try? Data(contentsOf: url)) == corrupt,
      "G6 · explicit dry recovery removes all processors without a start or preset rewrite")
    session.history(false)
    try check(session.edits.patch == processed && !session.locked,
      "G6 · dry recovery undoes in one step")
  }

  private static var parallel: FXGraph3 {
    FXGraph3(nodes: [
      .init(id: 1, kind: .eq, a: 0, values: [-6, 0, 0]),
      .init(id: 2, kind: .blend, a: 0, b: 1, values: [0.75]),
      .init(id: 3, kind: .eq, a: 2, values: [-3, 0, 0])
    ], output: 3)
  }

  @MainActor private static func graphHistory(_ check: (Bool, String) throws -> Void) throws {
    var patch = LoopPatch3()
    let bus = patch.graph.buses[0].id
    patch.connect(.system(0), to: bus)
    let wire = patch.graph.cables[0]
    let legacy = SendFX3(order: [.compressor, .eq], bypass: true, compOff: true,
      low: -3, mid: 1, high: 4, threshold: -12, ratio: 3, attack: 5, release: 600)
    let opened = legacy.editorGraph
    try check(opened.valid && opened.nodes.map(\.kind) == [.compressor, .eq]
      && opened.nodes[0].bypassed && opened.nodes[0].values == [-12, 3, 5, 600]
      && opened.nodes[1].values == [-3, 1, 4]
      && !String(decoding: try JSONEncoder().encode(legacy), as: UTF8.self).contains("\"graph\""),
      "G1 · opening a legacy send preserves switches, controls and the original preset representation")
    patch.graph.setFX(SendFX3(graph: parallel), for: wire)
    patch.connect(.system(1), to: bus)
    let restored = try JSONDecoder().decode(LoopPatch3.self, from: JSONEncoder().encode(patch))
    try restored.validate()
    try check(restored == patch && patch.graph.cables.allSatisfy { $0.fx?.graph == parallel }
      && patch.graph.recordingFX.map(\.id) == [bus],
      "G2 · both sides inherit the repeated EQs, Blend and recording warning on reopen")

    var edits = LoopEdits3()
    try edits.edit(patch, live: false)
    var adjusted = patch
    var tuned = parallel
    tuned.nodes[1].values = [0.2]
    tuned.nodes[2].bypassed = true
    adjusted.graph.setFX(SendFX3(bypass: true, graph: tuned), for: wire)
    try edits.edit(adjusted, live: true)
    try edits.step(false, live: true)
    try check(edits.patch == patch && edits.canRedo && adjusted.graph.recordingFX.isEmpty,
      "G6 · undo restores a live graph adjustment and bypass for the stereo pair")
    var invalid = parallel
    invalid.nodes[0].a = 2
    for bad in [SendFX3(graph: invalid), SendFX3(order: [.eq], graph: parallel), SendFX3(graph: FXGraph3())] {
      var rejected = patch
      rejected.graph.setFX(bad, for: wire)
      try check((try? edits.edit(rejected, live: false)) == nil && edits.patch == patch && edits.canRedo,
        "G4 · a cyclic, ambiguous or empty stored graph cannot consume redo")
    }
    var alternate = patch
    var reconnected = parallel
    reconnected.nodes[1].a = 1
    reconnected.nodes[1].b = 0
    alternate.graph.setFX(SendFX3(graph: reconnected), for: wire)
    try check((try? edits.edit(alternate, live: true)) == nil && edits.patch == patch && edits.canRedo,
      "G6 · changing only Blend wiring still requires stopping capture")
    try edits.edit(alternate, live: false)
    try check(!edits.canStep(false, live: true) && (try? edits.step(false, live: true)) == nil
      && edits.patch == alternate, "G6 · live undo refuses a structural send edit")
    try edits.step(false, live: false)
    try check(!edits.canStep(true, live: true) && (try? edits.step(true, live: true)) == nil
      && edits.patch == patch, "G6 · live redo refuses a structural send edit")
  }

  private static func patchHistory(_ check: (Bool, String) throws -> Void) throws {
    let left = LoopSource3.system(0), right = LoopSource3.system(1)
    var patch = LoopPatch3()
    let bus = patch.graph.buses[0].id
    patch.connect(right, to: bus)
    let legacy = try JSONEncoder().encode(patch)
    let dry = try JSONDecoder().decode(LoopPatch3.self, from: legacy)
    try check(!String(decoding: legacy, as: UTF8.self).contains("\"fx\"") && dry == patch
      && dry.graph.cables[0].fx == nil, "FX1 · a legacy cable without an effects field stays dry")
    let original = patch.graph.cables[0]
    var fx = SendFX3(order: [.eq, .compressor], low: -3, ratio: 3)
    patch.graph.setFX(fx, for: original)
    patch.connect(left, to: bus)
    try check(patch.graph.cables.map(\.fx) == [fx, fx], "FX1 · a new stereo sibling inherits the send")
    let restored = try JSONDecoder().decode(LoopPatch3.self, from: JSONEncoder().encode(patch))
    try restored.validate()
    try check(restored == patch, "FX1 · the stereo rack survives a preset round trip")
    var edits = LoopEdits3()
    try edits.edit(patch, live: false)
    var bad = patch
    bad.graph.cables[1].fx = nil
    try check((try? edits.edit(bad, live: false)) == nil && edits.patch == patch,
      "FX1 · conflicting siblings cannot replace the active patch")
    for invalid in [SendFX3(order: [.eq, .eq]), SendFX3(order: [.eq], low: .nan),
                    SendFX3(order: [.compressor], ratio: 13)] {
      bad.graph.setFX(invalid, for: original)
      try check((try? bad.validate()) == nil, "FX1 · invalid stage order or controls are rejected")
    }
    fx.bypass = true
    fx.mid = 4
    patch.graph.setFX(fx, for: original)
    try edits.edit(patch, live: true)
    try edits.step(false, live: true)
    try check(edits.patch == restored, "FX2 · one live undo restores both sides and all controls")
    try edits.step(true, live: true)
    var reordered = patch
    fx.order.reverse()
    reordered.graph.setFX(fx, for: original)
    try check((try? edits.edit(reordered, live: true)) == nil && edits.patch == patch,
      "FX2 · live redo works and changing insert order is refused")
    try edits.edit(reordered, live: false)
    try check(!edits.canStep(false, live: true) && (try? edits.step(false, live: true)) == nil
      && edits.patch == reordered, "FX2 · undo cannot reorder live processing")
    patch.remove(left)
    patch.remove(right)
    patch.connect(right, to: bus)
    patch.graph.setFX(fx, for: original)
    try check(patch.graph.cables[0].fx == nil, "FX1 · disconnect drops the rack and invalidates stale edits")
  }

  private static func split(_ check: (Bool, String) throws -> Void, advanced: Bool = false) throws {
    let dry = LoopBus3(name: "Dry"), wet = LoopBus3(name: "Mix", monitor: true)
    let mic = LoopSource3.input(0), backing = LoopSource3.input(1), clock = Clock()
    var graph = LoopGraph3(buses: [dry, wet], cables: [
      LoopCable3(source: mic, bus: dry.id, pan: -1),
      LoopCable3(source: mic, bus: wet.id, pan: -1),
      LoopCable3(source: backing, bus: wet.id, pan: 1)
    ])
    var fx = advanced ? SendFX3(graph: parallel) : SendFX3(order: [.eq], low: -6)
    graph.setFX(fx, for: graph.cables[1])
    let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 400000, publishedBus: wet.id, clock: { clock.now() })
    mixer.begin(at: stamp(0))
    for start in [0, 1920] {
      if start > 0 {
        fx.bypass = true
        graph.setFX(fx, for: graph.cables[1])
        mixer.update(graph)
      }
      for (source, level) in [(mic, Float(0.5)), (backing, Float(-0.25))] {
        [Float](repeating: level, count: 1920).withUnsafeBufferPointer {
          mixer.push(source, host: stamp(start), samples: $0)
        }
      }
    }
    clock.frame = 3840
    let cue = read(mixer, shared: false), feed = read(mixer, shared: true)
    let wetLevel = cue.0[1800]
    if advanced {
      let expected = 0.5 * (0.25 + 0.75 * pow(10.0, -6.0 / 20)) * pow(10.0, -3.0 / 20)
      try check(abs(Double(wetLevel) - expected) < 0.0001 && cue == feed,
        "G5 · parallel processing and two independent EQs match the virtual and monitor paths")
    }
    try check(cue == feed && wetLevel > 0.1 && wetLevel < 0.4 && cue.1.allSatisfy { $0 == -0.25 },
      "FX3 · EQ affects only the chosen send and both readers hear the same mix")
    clock.frame += 1920
    let bypassed = read(mixer, shared: true)
    try check(abs(bypassed.0[1800] - 0.5) < 0.0001, "FX3 · live bypass returns to unity")
    let takes = try mixer.close()
    guard takes.map({ $0.bus.id }) == [dry.id, wet.id] else { throw Failure.invalid }
    let pcm = takes.map { $0.wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) } }
    try check(pcm[0][3600] == 16384 && pcm[0][3601] == 0 && pcm[1][3601] == -8192
      && abs(Float(pcm[1][3600]) / 32767 - wetLevel) < 0.0001 && pcm[1][7440] == 16384,
      "FX3 · the dry WAV stays dry and the processed WAV matches monitor and virtual samples")
  }

  private static func linked(_ check: (Bool, String) throws -> Void, advanced: Bool = false) throws {
    let clock = Clock(), id = "test.fx"
    let left = LoopSource3.application(id, 0), right = LoopSource3.application(id, 1)
    let pair = LoopBus3(name: "Pair", record: false), single = LoopBus3(name: "Single", monitor: true, record: false)
    let legacy = SendFX3(order: [.compressor], ratio: 6, attack: 1, release: 800)
    let fx = advanced ? SendFX3(graph: legacy.editorGraph) : legacy
    let graph = LoopGraph3(buses: [pair, single], cables: [
      LoopCable3(source: left, bus: pair.id, pan: -1, fx: fx),
      LoopCable3(source: right, bus: pair.id, pan: 1, fx: fx),
      LoopCable3(source: right, bus: single.id, pan: 1, fx: fx)
    ])
    let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 0, publishedBus: pair.id, clock: { clock.now() })
    func push(_ start: Int, _ level: Float, _ generation: UInt64) {
      [Float](repeating: level, count: 1920).withUnsafeBufferPointer { l in
        [Float](repeating: -level / 16, count: 1920).withUnsafeBufferPointer { r in
          mixer.pushStereo(left, right, host: stamp(start), left: l, right: r, generation: generation)
        }
      }
    }
    mixer.begin(at: stamp(0))
    push(0, 0.5, 0)
    push(1920, 0.5, 0)
    clock.frame = 3840
    let stereo = read(mixer, shared: true), mono = read(mixer, shared: false)
    try check(stereo.0[1800] > 0 && stereo.0[1800] < 0.35 && abs(stereo.0[1800] + 16 * stereo.1[1800]) < 0.0001,
      "FX4 · linked compression preserves the asymmetric stereo ratio")
    try check(mono.0.allSatisfy { $0 == 0 } && abs(mono.1[1800] + 0.03125) < 0.0001,
      "FX4 · an unconnected left plane cannot drive the right-only detector")
    mixer.gate(id, generation: 1)
    push(3840, 0.5, 0)
    push(3840, 0.03125, 1)
    clock.frame += 1920
    let dropped = read(mixer, shared: true)
    clock.frame += 1920
    let resumed = read(mixer, shared: true)
    try check((dropped.0 + dropped.1).allSatisfy { $0 == 0 } && abs(resumed.0[1800] - 0.03125) < 0.0001,
      "FX5 · gate drops queued and stale stereo and resets the long compressor release")
    _ = try mixer.close()
  }
}
#endif
