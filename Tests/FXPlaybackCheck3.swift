#if os(macOS)
import Foundation

/// Synthetic in-memory samples and temporary profiles. No tap, player or device.
@MainActor enum FXPlaybackCheck3 {
  static func run() throws {
    try profiles()
    try channelProfiles()
    try sheetHistory()
    try transitions()
    try mutedTails()
    try staleSource()
  }

  private static func sheetHistory() throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let url = folder.appending(path: "Playback.json")
    let rack = PlaybackRack3(bundleID: "org.bunla.sheet", url: url)
    let original = legacy()
    rack.edit { $0 = original }
    let editor = UUID()
    func apply(_ graph: FXGraph3, bypassed: Bool = false, forward: Bool? = nil) -> Bool {
      rack.applyGraph(graph, bypassed: bypassed, expecting: rack.revision, editor: editor, forward: forward)
    }
    var opened = original.editableGraph
    opened.arrange()
    var installed = opened
    try installed.insert(.blend, at: .init(target: 0))
    installed.arrange()
    try check(!apply(FXGraph3(), forward: false) && apply(installed) && apply(installed, bypassed: true)
      && !apply(opened, forward: false) && apply(installed, forward: false) && rack.canRedo,
      "G2 · bypass undo only moves the current sheet’s expected command")
    try check(!rack.applyGraph(installed, bypassed: true, expecting: rack.revision, editor: UUID(), forward: true)
      && apply(installed, bypassed: true, forward: true) && apply(installed, forward: false)
      && apply(opened, forward: false) && rack.profile == original && apply(installed, forward: true),
      "G2 · sheet undo and redo preserve exact legacy settings and reject stale owners")
    var adjusted = installed
    adjusted.nodes[adjusted.nodes.count - 1].values = [0.25]
    try check(apply(adjusted) && apply(installed, forward: false),
      "G2 · sheet undo coalesces a Blend gesture without recording a new command")
    rack.history(false)
    try check(rack.profile == original && PlaybackRack3(bundleID: rack.bundleID, url: url).profile == original,
      "G2 · one host undo after the sheet closes restores the persisted legacy profile")
  }

  private static func check(_ condition: Bool, _ label: String) throws {
    guard condition else { throw OpusError("Playback graph · " + label) }
    print("PASS Playback graph", label)
  }

  private static func legacy() -> PlaybackProfile3 {
    var p = PlaybackProfile3(gain: 0.625, outputUID: "fixture", outputPair: 1, inserts: [.compressor, .eq])
    p.eq = .init(lowDB: -6, midDB: 5, highDB: -2)
    p.compressor = .init(thresholdDB: -29, ratio: 5.5, attackMS: 2, releaseMS: 330)
    return p
  }

  private static func profiles() throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let url = folder.appending(path: "Playback.json")
    let backup = folder.appending(path: "Playback-v1.json")
    let key = "org.bunla.fixture"
    let rack = PlaybackRack3(bundleID: key, url: url)
    var original = legacy()
    original.bypassed = true
    original.eq.bypassed = true
    rack.edit { $0 = original }
    let bytes = try Data(contentsOf: url)
    let graph = rack.profile.editableGraph
    let opened = try Data(contentsOf: url)
    try check(graph.valid && graph.nodes.map(\.kind) == [.compressor, .eq]
      && graph.nodes[0].values == [-29, 5.5, 2, 330] && graph.nodes[1].bypassed
      && rack.profile.bypassed && rack.profile.graph == nil && bytes == opened
      && !FileManager.default.fileExists(atPath: backup.path), "G1 · inspection leaves the original profile intact")
    var nested = graph
    let join = try nested.insert(.blend, at: .init(target: 0))
    try nested.insert(.blend, at: .init(target: join, b: true))
    nested.nodes[2].values = [2, -1, 3]
    nested.nodes[2].x = 420
    let stale = rack.revision
    rack.outputLocked = true
    try check(rack.applyGraph(nested, bypassed: false, expecting: stale)
      && rack.profile.graph == nested && rack.profile.inserts.isEmpty && rack.profile.effectsActive
      && rack.profile.sameOutput(as: original) && rack.profile.gain == original.gain,
      "G2 · one app graph replaces the inserts and preserves the active route")
    let installed = rack.profile
    let copied = try Data(contentsOf: backup)
    let saved = try Data(contentsOf: url)
    let json = try JSONSerialization.jsonObject(with: saved) as? [String: Any]
    try check(json?["version"] as? Int == 2 && copied == bytes
      && PlaybackRack3(bundleID: key, url: url).profile == installed
      && PlaybackRack3(bundleID: "org.bunla.other", url: url).profile == PlaybackProfile3(),
      "G2 · nested graph persists in v2 and the original survives in a separate v1 file")
    var capture = true
    rack.mayApplyGraph = { !capture }
    rack.history(false)
    rack.reset()
    try check(!rack.canUndo && rack.profile == installed
      && !rack.applyGraph(FXGraph3(), bypassed: false, expecting: rack.revision),
      "G6 · capture blocks structural apply, reset and undo")
    var tweaked = nested
    tweaked.nodes[2].values[1] = 7
    try check(rack.applyGraph(tweaked, bypassed: true, expecting: rack.revision) && !rack.profile.effectsActive,
      "G6 · parameters and bypass remain editable during capture")
    rack.history(false)
    capture = false
    rack.history(false)
    let restored = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
    try check(rack.profile == original && rack.canRedo && restored?["version"] as? Int == 1
      && !rack.applyGraph(nested, bypassed: false, expecting: stale),
      "G2 · undo restores the exact legacy chain and invalidates stale requests")
    var broken = nested
    broken.output = -1
    var mixed = original
    mixed.graph = nested
    try check(!mixed.valid && !rack.applyGraph(broken, bypassed: false, expecting: rack.revision)
      && rack.profile == original && rack.canRedo, "G4 · ambiguous and incomplete profiles leave redo available")
    rack.history(true)
    let preserved = try Data(contentsOf: backup)
    try check(preserved == bytes && rack.profile == installed, "G2 · redo never overwrites the backup")
    var invalid = installed
    invalid.graph = broken
    let object = try JSONSerialization.jsonObject(with: JSONEncoder().encode(invalid))
    let badFile = try JSONSerialization.data(withJSONObject: ["version": 2, "profiles": [key: object]])
    try badFile.write(to: url)
    rack.history(false)
    let rejected = PlaybackRack3(bundleID: key, url: url)
    let retained = try Data(contentsOf: url)
    try check(!rejected.error.isEmpty && rejected.profile == PlaybackProfile3()
      && retained == badFile && rack.profile == installed && rack.canUndo,
      "G4 · invalid saved wiring cannot replace a working graph or move history")
  }

  private static func channelProfiles() throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let url = folder.appending(path: "Playback.json")
    let key = "org.bunla.channels"
    let rack = PlaybackRack3(bundleID: key, url: url)
    let editor = UUID()
    func apply(_ channel: FXChannel3, _ graph: FXGraph3, bypass: Bool = false, forward: Bool? = nil) -> Bool {
      rack.applyGraph(graph, bypassed: bypass, expecting: rack.revision, editor: editor,
        forward: forward, channel: channel)
    }
    func version() throws -> Int? {
      let file = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
      return file?["version"] as? Int
    }

    var original = legacy()
    original.bypassed = true
    rack.edit { $0 = original }
    let v1 = try Data(contentsOf: url)
    let stale = rack.revision
    rack.outputLocked = true
    var graph = FXGraph3()
    try graph.insert(.delay, at: .init(target: 0))
    var leftOnly = original
    leftOnly.leftFX = .init(graph: graph)
    try check(apply(.left, graph) && rack.profile == leftOnly && rack.profile.effectsActive
      && !rack.applyGraph(graph, bypassed: false, expecting: stale, channel: .right),
      "Side FX · active left survives shared bypass and preserves legacy inserts, route and revision")
    let backup1 = try Data(contentsOf: folder.appending(path: "Playback-v1.json"))
    try check(try version() == 3 && backup1 == v1 && PlaybackRack3(bundleID: key, url: url).profile == leftOnly,
      "Side FX · direct v1 to v3 migration backs up the original bytes")
    var placed = graph
    placed.arrange()
    try check(placed != graph && apply(.left, placed) && rack.profile.leftFX?.graph == placed
      && apply(.left, graph, forward: false) && rack.profile == leftOnly,
      "Side FX · arranging an unplaced side creates and undoes its own layout command")
    var both = leftOnly
    both.rightFX = .init(graph: graph, bypassed: true)
    try check(apply(.right, graph, bypass: true) && rack.profile == both
      && PlaybackRack3(bundleID: key, url: url).profile == both
      && !apply(.left, graph, forward: false) && !apply(.stereo, original.editableGraph, bypass: true, forward: false),
      "Side FX · one sheet cannot undo a different board even if its target graph matches")

    rack.mayApplyGraph = { false }
    rack.reset()
    rack.history(false)
    try check(!rack.canUndo && rack.profile == both && !apply(.left, FXGraph3()) && !apply(.right, FXGraph3()),
      "Side FX · capture locks connections on both boards, including reset and undo")
    var adjusted = graph
    adjusted.nodes[0].values[0] = 0.75
    try check(apply(.left, adjusted, bypass: true) && !rack.profile.effectsActive
      && rack.profile.rightFX == both.rightFX && apply(.left, graph, forward: false) && rack.profile == both,
      "Side FX · capture allows a side parameter and bypass edit and its undo")
    rack.mayApplyGraph = nil
    try check(apply(.right, FXGraph3(), forward: false) && rack.profile == leftOnly
      && !apply(.left, graph, forward: true) && apply(.right, graph, bypass: true, forward: true)
      && rack.profile == both, "Side FX · redo belongs to the original side")
    try check(apply(.left, FXGraph3(), bypass: true) && rack.profile.leftFX == nil
      && rack.profile.rightFX == both.rightFX && !rack.profile.effectsActive,
      "Side FX · clearing a side removes only that board and its bypass")
    rack.history(false)
    rack.history(false)
    rack.history(false)
    try check(try version() == 1 && rack.profile == original, "Side FX · host undo restores the exact v1 profile")

    try check(apply(.stereo, graph), "Side FX · stereo graph can replace the legacy chain")
    let v2 = try Data(contentsOf: url)
    let shared = rack.profile
    try check(apply(.right, adjusted) && rack.profile.graph == graph, "Side FX · v2 stereo chain remains installed")
    rack.history(false)
    try check(try version() == 2 && rack.profile == shared, "Side FX · removing the last side restores v2")
    rack.edit { $0.gain = 0.5 }
    try check(apply(.left, graph) && apply(.stereo, graph, bypass: true) && rack.profile.effectsActive
      && rack.profile.leftFX == leftOnly.leftFX, "Side FX · shared bypass leaves a matching left graph active")
    let backup2 = try Data(contentsOf: folder.appending(path: "Playback-v2.json"))
    try check(try version() == 3 && backup2 == v2, "Side FX · first v2 backup survives repeated upgrades")

    var invalid = rack.profile
    invalid.leftFX?.graph = FXGraph3()
    try check(!invalid.valid, "Side FX · empty saved boards are invalid")
    invalid.leftFX?.graph = FXGraph3(output: -1)
    for (schema, settings) in [(2, rack.profile), (3, invalid)] {
      let object = try JSONSerialization.jsonObject(with: JSONEncoder().encode(settings))
      let broken = try JSONSerialization.data(withJSONObject: ["version": schema, "profiles": [key: object]])
      try broken.write(to: url)
      let refused = PlaybackRack3(bundleID: key, url: url)
      refused.edit { $0.gain = 0.3 }
      let retained = try Data(contentsOf: url)
      try check(!refused.error.isEmpty && refused.profile == PlaybackProfile3() && retained == broken,
        "Side FX · reject mismatched schema or invalid saved wiring without overwriting v\(schema)")
    }
  }

  private static func render(_ dsp: PlaybackRackDSP3, _ input: [Float]) -> [Float] {
    var left = input, right = input.map { -0.5 * $0 }
    left.withUnsafeMutableBufferPointer { l in
      right.withUnsafeMutableBufferPointer { r in dsp.process(l, r) }
    }
    precondition(zip(left, right).allSatisfy { $0.isFinite && abs($0) <= 1 && abs($0 * 0.5 + $1) < 1e-6 })
    return left
  }

  private static func transitions() throws {
    for rate in [44_100.0, 48_000] {
      let input = (0..<4096).map { Float(0.3 * sin(2 * .pi * 1200 * Double($0) / rate)) }
      var settings = legacy()
      for _ in 0..<2 {
        let expected = render(PlaybackRackDSP3(sampleRate: rate, profile: settings), input)
        var profile = settings
        profile.graph = settings.editableGraph
        profile.inserts = []
        let actual = render(PlaybackRackDSP3(sampleRate: rate, profile: profile), input)
        try check(actual == expected, "G1 · \(Int(rate)) Hz · \(settings.inserts) exact linked stereo and gain")
        settings.inserts.reverse()
      }
      let block = [Float](repeating: 0.2, count: 128)
      var wet = PlaybackProfile3(graph: .init(nodes: [.init(id: 1, kind: .eq, a: 0, values: [-12, 0, 0])], output: 1))
      let dsp = PlaybackRackDSP3(sampleRate: rate, profile: .init())
      var signal = render(dsp, block)
      dsp.update(wet)
      for _ in 0..<12 { signal += render(dsp, block) }
      let reduced = signal.last! < 0.055
      wet.bypassed = true
      dsp.update(wet)
      for _ in 0..<8 { signal += render(dsp, block) }
      try check(reduced && signal.last == 0.2 && zip(signal, signal.dropFirst()).allSatisfy { abs($0 - $1) < 0.002 },
        "G6 · \(Int(rate)) Hz · structural change and graph bypass ramp across 128-frame blocks")
      wet.bypassed = false
      dsp.update(wet)
      _ = render(dsp, block)
      wet.graph?.nodes[0].values = [12, 0, 0]
      dsp.update(wet)
      wet.muted = true
      dsp.update(wet)
      let mute = render(dsp, .init(repeating: 0.2, count: 384))
      try check(mute.last == 0, "G6 · \(Int(rate)) Hz · mute reaches zero within 8 ms during a queued graph edit")
      wet.muted = false
      dsp.update(wet, limiter: true)
      let limited = render(dsp, .init(repeating: 0.7, count: 4096))
      try check(abs(limited.last! - 0.891251) < 1e-5 && limited.max()! <= 0.891252,
        "G6 · \(Int(rate)) Hz · coalescing preserves the last graph and linked −1 dBFS limiter")
      var echo = PlaybackProfile3(graph: .init(nodes: [.init(id: 1, kind: .delay, a: 0, values: [0, 0, 1])], output: 1))
      let delay = PlaybackRackDSP3(sampleRate: rate, profile: echo)
      _ = render(delay, [0.8])
      echo.gain = 0.5
      delay.update(echo)
      _ = render(delay, .init(repeating: 0, count: 512))
      echo.graph?.nodes[0].x = 300
      delay.update(echo)
      let tail = render(delay, .init(repeating: 0, count: Int(rate / 12)))
      try check(abs((tail.max() ?? 0) - 0.4) < 1e-5, "G6 · \(Int(rate)) Hz · gain and layout preserve pending echoes")
    }
  }

  private static func mutedTails() throws {
    // A 40 ms echo on both sides, followed by a separate shared echo.
    let echo = FXGraph3(nodes: [.init(id: 1, kind: .delay, a: 0, values: [0, 0, 0.5])], output: 1)
    let audible = PlaybackProfile3(graph: echo, leftFX: .init(graph: echo), rightFX: .init(graph: echo))
    let silence = [Float](repeating: 0, count: 4096)
    for zeroGain in [false, true] {
      var muted = audible
      if zeroGain { muted.gain = 0 } else { muted.muted = true }
      let dsp = PlaybackRackDSP3(sampleRate: 48_000, profile: audible)
      _ = render(dsp, [0.8])
      dsp.update(muted)
      let release = render(dsp, .init(repeating: 0.4, count: 384))
      let hidden = render(dsp, .init(repeating: 0.7, count: 64))
      dsp.update(audible)
      let resumed = render(dsp, silence)
      try check(release[0] > release[191] && release[382] > 0 && release[383] == 0
        && hidden.allSatisfy { $0 == 0 } && resumed == silence,
        "Side FX · \(zeroGain ? "zero gain" : "mute") ramps for 8 ms and clears side and stereo echoes")
      _ = render(dsp, [0.8])
      let fresh = render(dsp, silence)
      try check(fresh[1919] > 0.39 && fresh[3839] > 0.19, "Side FX · fresh echoes resume after mute")
    }

    // Schedule a pre-mute echo inside the remaining 12 ms crossfade. Both
    // the new and outgoing graphs must start clean, even on an early reversal.
    for frames in [128, 400] {
      let dsp = PlaybackRackDSP3(sampleRate: 48_000, profile: audible)
      _ = render(dsp, [0.8])
      _ = render(dsp, .init(repeating: 0, count: 1439))
      var next = audible
      next.graph?.nodes[0].values[2] = 0.75
      next.leftFX?.graph.nodes[0].values[2] = 0.75
      next.rightFX?.graph.nodes[0].values[2] = 0.75
      next.muted = true
      dsp.update(next)
      _ = render(dsp, .init(repeating: 0.6, count: frames))
      next.muted = false
      dsp.update(next)
      try check(render(dsp, silence) == silence,
        "Side FX · no outgoing or incoming echoes on unmute \(frames) frames into a crossfade")
    }
  }

  private static func staleSource() throws {
    let session = LoopSession3(testPresetURL: .temporaryDirectory.appending(path: UUID().uuidString))
    session.pane = .playback
    let app = (id: "test.playback.graph", name: "Fixture")
    let desk = session.playback
    desk.populate([app], favorites: [app])
    guard let rack = desk.selected else { throw Failure.invalid }
    let edit = PlaybackGraphEdit3(rack, in: session)
    guard edit.available(in: session) else { throw Failure.invalid }
    desk.populate([], favorites: [app])
    let lost = !edit.apply(legacy().editableGraph, bypassed: false, in: session)
    desk.populate([])
    desk.populate([app])
    try check(lost && !edit.available(in: session) && desk.selected !== rack && !rack.canUndo,
      "G6 · an editor cannot follow a vanished player or a replacement row")
  }
}
#endif
