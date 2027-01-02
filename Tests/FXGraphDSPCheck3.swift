#if os(macOS)
import Foundation

/// Synthetic stereo frames only. No device, playback session, files or audio callbacks.
enum FXGraphDSPCheck3 {
  private typealias Pair = SIMD2<Double>
  private typealias Graph = FXGraph3
  private typealias Check = (Bool, String) throws -> Void

  static func run(_ check: (Bool, String) throws -> Void) throws {
    try legacySend(check)
    try playbackSides(check)
    for rate in [44_100.0, 48_000, 192_000] {
      try parallel(rate, check)
      try echo(rate, check)
      try impulse(rate, check)
    }
    try updates(check)
  }

  private static func playbackSides(_ check: Check) throws {
    let input = (0..<512).map { probe($0) * 0.35 }
    func eq(_ db: Double) -> Graph {
      Graph(nodes: [.init(id: 1, kind: .eq, a: 0, values: [db, -2, -4])], output: 1)
    }
    let left = eq(-5), right = eq(-8)
    let shared = Graph(nodes: [.init(id: 1, kind: .compressor, a: 0, values: [-34, 4, 1, 80])], output: 1)
    for rate in [44100.0, 48000.0] {
      let dryL = input.map { Float($0.x) }, dryR = input.map { Float($0.y) }
      func runRack(_ profile: PlaybackProfile3) -> ([Float], [Float]) {
        let rack = PlaybackRackDSP3(sampleRate: rate, profile: profile)
        var outL = dryL, outR = dryR
        outL.withUnsafeMutableBufferPointer { lBuf in
          outR.withUnsafeMutableBufferPointer { rBuf in rack.process(lBuf, rBuf) }
        }
        return (outL, outR)
      }
      var profile = PlaybackProfile3()
      profile.leftFX = FXSide3(graph: left)
      let (wetL, straightR) = runRack(profile)
      try check(straightR == dryR && wetL != dryL, "Left FX · right is sample-exact at \(rate)")
      profile.leftFX?.bypassed = true
      profile.rightFX = FXSide3(graph: right)
      let (straightL, wetR) = runRack(profile)
      try check(straightL == dryL && wetR != dryR, "Right FX · left bypass is sample-exact at \(rate)")
      profile.leftFX?.bypassed = false
      profile.graph = shared
      let (outL, outR) = runRack(profile)
      let refL = FXGraphDSP3(left, rate: rate), refR = FXGraphDSP3(right, rate: rate)
      let refShared = FXGraphDSP3(shared, rate: rate)
      let matches = input.indices.allSatisfy { i in
        let l = refL.process(Pair(repeating: Double(dryL[i]))).x
        let r = refR.process(Pair(repeating: Double(dryR[i]))).y
        return peak(refShared.process(Pair(l, r)) - Pair(Double(outL[i]), Double(outR[i]))) < 1e-5
      }
      try check(matches && wetL != outL && wetR != outR, "Independent boards precede one stereo pass at \(rate)")
    }
  }

  private static func peak(_ pair: Pair) -> Double {
    guard pair.x.isFinite, pair.y.isFinite else { return .infinity }
    return max(abs(pair.x), abs(pair.y))
  }

  private static func probe(_ i: Int) -> Pair {
    // An impulse, a quiet interval, then asymmetric steps with opposite polarity.
    if i == 0 { return Pair(0.75, -0.125) }
    if i < 32 { return .zero }
    if i < 256 { return Pair(0.0001, -0.0002) }
    return Pair(i % 61 < 23 ? 0.12 : -0.41, i % 43 < 19 ? -0.29 : 0.08)
  }

  private static func legacySend(_ check: Check) throws {
    for first in [SendStage3.eq, .compressor] {
      let order: [SendStage3] = [first, first == .eq ? .compressor : .eq]
      for flags in 0...3 {
        let fx = SendFX3(order: order, eqOff: flags & 1 != 0, compOff: flags & 2 != 0,
          low: 4, mid: -2, high: 1, threshold: -28, ratio: 5, attack: 2, release: 200)
        let legacy = SendFXDSP3(.init(fx))
        let migrated = FXGraphDSP3(fx.editorGraph, rate: 48_000, send: true)
        var difference = 0.0
        for i in 0..<4096 {
          let sample = SIMD2<Float>(probe(i))
          difference = max(difference, peak(migrated.process(Pair(sample)) - Pair(legacy.process(sample))))
        }
        try check(difference < 2e-6,
          "G1 · stereo send vs \(first.rawValue)-first rack, bypass bits \(flags), error \(difference)")
      }
    }
  }

  private static func parallel(_ rate: Double, _ check: Check) throws {
    for fraction in [0.0, 0.35, 1] {
      let graph = Graph(nodes: [
        .init(id: 2, kind: .blend, a: 0, b: 1, values: [fraction]),
        .init(id: 1, kind: .eq, a: 0, values: [0, 0, 0])
      ], output: 2)
      let dsp = FXGraphDSP3(graph, rate: rate)
      let exact = (0..<512).allSatisfy { dsp.process(probe($0)) == probe($0) }
      try check(exact, "G3 · neutral Blend \(fraction) preserves every stereo frame at \(Int(rate)) Hz")
    }

    // A stateful splitter feeds both routes. Compare each sample with three isolated
    // filters advanced exactly once, including their differing phase responses.
    let graph = Graph(nodes: [
      .init(id: 4, kind: .blend, a: 2, b: 3, values: [0.35]),
      .init(id: 3, kind: .eq, a: 1, values: [-6, 5, 3]),
      .init(id: 2, kind: .eq, a: 1, values: [4, -2, 0]),
      .init(id: 1, kind: .eq, a: 0, values: [2, 3, -4])
    ], output: 4)
    let dsp = FXGraphDSP3(graph, rate: rate)
    var upstream = Equalizer3(2, 3, -4, sampleRate: rate)
    var a = Equalizer3(4, -2, 0, sampleRate: rate)
    var b = Equalizer3(-6, 5, 3, sampleRate: rate)
    var error = 0.0
    for i in 0..<4096 {
      if i == 1123 { dsp.update(graph) }
      let x = probe(i)
      let split = upstream.run(x.x, x.y)
      let expected = a.run(split.x, split.y) * 0.65 + b.run(split.x, split.y) * 0.35
      error = max(error, peak(dsp.process(x) - expected))
    }
    try check(error < 1e-10, "G3 · shared input and independent EQ histories at \(Int(rate)) Hz, error \(error)")
  }

  private static func echo(_ rate: Double, _ check: Check) throws {
    let graph = Graph(nodes: [
      .init(id: 1, kind: .delay, a: 0, values: [0, 0, 1]),
      .init(id: 2, kind: .blend, a: 0, b: 1, values: [0.35])
    ], output: 2)
    let dsp = FXGraphDSP3(graph, rate: rate)
    let first = dsp.process(probe(0))
    let tap = Int(rate * 0.04)
    var error = peak(first - probe(0) * 0.65)
    for frame in 1...tap * 2 {
      let expected = frame == tap ? probe(0) * 0.35 : .zero
      error = max(error, peak(dsp.process(.zero) - expected))
    }
    try check(error < 1e-6, "G3 · immediate dry attack and a single weighted 40 ms echo at \(Int(rate)) Hz")
  }

  private static func impulse(_ rate: Double, _ check: Check) throws {
    for kind in Graph.Kind.allCases where kind != .blend {
      var knobs = kind.defaults
      if kind == .eq { knobs = [4, 2, -3] }
      if kind == .gate { knobs = [1, 0, 0] }
      if kind == .delay { knobs = [0, 0.5, 0.6] }
      var graph = Graph(nodes: [.init(id: 1, kind: kind, a: 0, values: knobs)], output: 1)
      let dsp = FXGraphDSP3(graph, rate: rate)
      let length = Int(rate * 0.10)
      var response = [Pair]()
      response.reserveCapacity(length)
      var level = 0.0, change = 0.0
      for i in 0..<length {
        let input = i < length / 4 ? probe(i) : .zero
        let output = dsp.process(input)
        level = max(level, peak(output))
        change = max(change, peak(output - input))
        response.append(output)
      }
      let name = "\(kind.rawValue) at \(Int(rate)) Hz"
      try check(level > 1e-8 && level < 16 && change > 1e-8, "G6 · \(name) processes a bounded stereo signal")
      // Prime state immediately before reset, including short-lived filter memories.
      for _ in 0..<37 { _ = dsp.process(Pair(0.2, -0.5)) }
      dsp.reset()
      let repeats = response.indices.allSatisfy { i in
        peak(dsp.process(i < length / 4 ? probe(i) : .zero) - response[i]) < 1e-10
      }
      graph.nodes[0].bypassed = true
      dsp.update(graph)
      dsp.reset()
      try check(repeats && dsp.process(probe(0)) == probe(0), "G6 · \(name) resets its history and obeys bypass")
    }
  }

  private static func updates(_ check: Check) throws {
    var graph = Graph(nodes: [
      .init(id: 1, kind: .compressor, a: 0, values: [-36, 8, 1, 120]),
      .init(id: 2, kind: .blend, a: 0, b: 1, values: [0])
    ], output: 2)
    let dsp = FXGraphDSP3(graph, rate: 48_000)
    let input = Pair(0.5, -0.125)
    for _ in 0..<2048 { _ = dsp.process(input) }
    graph.nodes[1].values = [1]
    dsp.update(graph)
    var previous = input, step = 0.0
    for _ in 0..<512 {
      let next = dsp.process(input)
      step = max(step, peak(next - previous))
      previous = next
    }
    try check(step < 0.004 && previous.x > 0 && previous.x < 0.1 && previous.y == -previous.x / 4,
      "G3 · live Blend moves smoothly to the linked compressor")
    var wrong = graph
    wrong.nodes[1].values = [.nan]
    dsp.update(wrong)
    dsp.update(Graph())
    try check(peak(dsp.process(input) - previous) < 1e-7 && dsp.process(Pair(.infinity, .nan)) == .zero,
      "G4 · malformed controls or topology changes cannot replace the active plan")
  }
}
#endif
