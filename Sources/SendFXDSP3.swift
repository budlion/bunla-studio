#if os(macOS)
import Foundation

extension FXGraphDSP3 {
  convenience init(_ graph: FXGraph3, rate: Double, send: Bool) {
    self.init(graph, rate: rate) { node in
      guard send && (node.kind == .eq || node.kind == .compressor) else { return nil }
      return SendFXDSP3(SendFXDSP3.legacy(node))
    }
  }
}

extension SendFXDSP3: FXLegacyStage3 {
  // Preserve the original send crossovers and compressor envelope at 48 kHz.
  fileprivate static func legacy(_ node: FXGraph3.Node) -> Plan {
    let v = node.values
    let fx = node.kind == .eq
      ? SendFX3(order: [.eq], low: v[0], mid: v[1], high: v[2])
      : SendFX3(order: [.compressor], threshold: v[0], ratio: v[1], attack: v[2], release: v[3])
    return Plan(fx)
  }

  func configure(_ node: FXGraph3.Node) { update(Self.legacy(node)) }
}

/// One processor per insert. Only the common insert is shared by linked wires.
/// Allocate the graph before the take. A live edit never replaces its kernels.
final class SendFXInsert3 {
  enum Plan {
    case rack(SendFXDSP3.Plan)
    case graph(FXGraph3, bypass: Bool)

    init(_ fx: SendFX3) {
      if let graph = fx.graph { self = .graph(graph, bypass: fx.bypass) }
      else { self = .rack(SendFXDSP3.Plan(fx)) }
    }

    init(_ side: FXSide3) {
      self = .graph(side.graph, bypass: side.bypassed)
    }
  }

  private let rack: SendFXDSP3?
  private let engine: FXGraphDSP3?
  private var settings: FXGraph3?
  private var wet = 240
  private var bypass = false

  init(_ plan: Plan) {
    switch plan {
    case .rack(let controls):
      rack = SendFXDSP3(controls)
      engine = nil
    case .graph(let graph, let off):
      rack = nil
      engine = FXGraphDSP3(graph, rate: 48_000, send: true)
      settings = graph
      bypass = off
      wet = off ? 0 : 240
    }
  }

  // LoopMixer validates topology for the whole patch before taking its lock.
  func update(_ plan: Plan) {
    switch plan {
    case .rack(let controls): rack?.update(controls)
    case .graph(let graph, let off):
      if settings != graph {
        engine?.update(graph)
        settings = graph
      }
      bypass = off
    }
  }

  func reset() {
    rack?.reset()
    engine?.reset()
    wet = bypass ? 0 : 240
  }

  /// A stereo kernel receives only this wire's mono source. Keep the
  /// corresponding tap even for a lone right wire or a reversed pan.
  @inline(__always) func processSide(_ input: Float, right: Bool) -> Float {
    let pair = process(SIMD2(repeating: input))
    return right ? pair.y : pair.x
  }

  func process(_ input: SIMD2<Float>) -> SIMD2<Float> {
    if let rack { return rack.process(input) }
    guard let engine else { return input }
    // Five milliseconds in either direction. Drain the mix to dry before
    // dropping state so a later enable cannot replay a bypassed tail.
    if bypass {
      if wet == 0 { return input }
      wet -= 1
      if wet == 0 { engine.reset(); return input }
    } else if wet < 240 { wet += 1 }
    let pair = engine.process(SIMD2<Double>(input))
    guard pair.x.isFinite, pair.y.isFinite else { engine.reset(); return input }
    let value = SIMD2<Float>(Float(min(64, max(-64, pair.x))), Float(min(64, max(-64, pair.y))))
    return wet == 240 ? value : input + (value - input) * (Float(wet) / 240)
  }
}

/// Per-send insert chain (3-band EQ + peak-linked compressor) for one aligned stereo
/// stream at 48 kHz. Pure math: no I/O, no locks and no allocations in `process`.
/// The caller serializes `update`/`reset`/`process`; `Plan` is built off the lock.
final class SendFXDSP3 {
  /// Precomputed targets. Slots: 0-2 low/mid/high gain deltas (linear gain - 1),
  /// 3 threshold (natural-log amplitude), 4 slope (1 - 1/ratio), 5 attack coefficient,
  /// 6 release coefficient, 7 master mix. A stage missing from `order` counts as off.
  struct Plan: Equatable {
    fileprivate var v = SIMD8<Float>(0, 0, 0, 0, 0, 1, 1, 1)
    fileprivate var compFirst = false

    init(_ fx: SendFX3) {
      func clamp(_ x: Double, _ lo: Double, _ hi: Double, _ fallback: Double) -> Double {
        x.isFinite ? min(max(x, lo), hi) : fallback
      }
      func delta(_ db: Double) -> Float { Float(pow(10.0, clamp(db, -12, 12, 0) / 20) - 1) }
      func coef(_ ms: Double) -> Float { Float(1 - exp(-1 / (ms * 48.0))) }
      let eqAt = fx.order.firstIndex(of: .eq)
      let compAt = fx.order.firstIndex(of: .compressor)
      if eqAt != nil && !fx.eqOff {
        v[0] = delta(fx.low)
        v[1] = delta(fx.mid)
        v[2] = delta(fx.high)
      }
      // dB -> natural-log amplitude: ln(10) / 20.
      v[3] = Float(clamp(fx.threshold, -60, 0, -18) * 0.115129254649702)
      if compAt != nil && !fx.compOff { v[4] = Float(1 - 1 / clamp(fx.ratio, 1, 12, 1)) }
      v[5] = coef(clamp(fx.attack, 1, 100, 10))
      v[6] = coef(clamp(fx.release, 20, 800, 120))
      v[7] = fx.bypass ? 0 : 1
      if let eqAt, let compAt { compFirst = compAt < eqAt }
    }
  }

  // Instance constants (not lazy statics) so the audio path never hits a once-guard.
  private let ramp: Float = 240
  private let g1 = SendFXDSP3.onePole(250)
  private let g2 = SendFXDSP3.onePole(4000)

  private var cur: SIMD8<Float>
  private var tgt: SIMD8<Float>
  private var step = SIMD8<Float>()
  private var left = 0
  private var compFirst: Bool
  private var wantCompFirst: Bool
  private var eqOn = false
  private var compOn = false
  private var idle = true
  private var z1 = SIMD2<Float>()
  private var z2 = SIMD2<Float>()
  private var env: Float = 0

  /// Initial values apply instantly.
  init(_ plan: Plan) {
    cur = plan.v
    tgt = plan.v
    compFirst = plan.compFirst
    wantCompFirst = plan.compFirst
    settle()
  }

  /// Starts a ~240 sample ramp toward the new plan. Re-sending the same plan is a no-op,
  /// so a per-block refresh does not restart a ramp that is already running.
  func update(_ plan: Plan) {
    guard plan.v != tgt || plan.compFirst != wantCompFirst else { return }
    tgt = plan.v
    wantCompFirst = plan.compFirst
    if cur[7] == 0 {
      // Fully bypassed: everything but the master mix is inaudible and may jump.
      cur = tgt
      cur[7] = 0
    } else if cur[4] == 0 {
      // Compressor is transparent: its inaudible parameters may jump.
      cur[3] = tgt[3]
      cur[5] = tgt[5]
      cur[6] = tgt[6]
    }
    settle()
    if idle || cur == tgt {
      cur = tgt
      left = 0
    } else {
      left = Int(ramp)
      step = (tgt - cur) / ramp
    }
  }

  /// Clears filters and envelopes immediately and lands pending ramps and stage order.
  /// The caller gates the audio around this call.
  func reset() {
    cur = tgt
    left = 0
    compFirst = wantCompFirst
    clear()
    settle()
  }

  func process(_ x: SIMD2<Float>) -> SIMD2<Float> {
    guard x.x.isFinite && x.y.isFinite else {
      clear()
      return .zero
    }
    if left > 0 {
      left -= 1
      if left == 0 {
        cur = tgt
        settle()
      } else {
        cur += step
      }
    }
    if idle { return x }
    var y = x
    if compFirst {
      if compOn { y = comp(y) }
      if eqOn { y = eq(y) }
    } else {
      if eqOn { y = eq(y) }
      if compOn { y = comp(y) }
    }
    let out = x + (y - x) * cur[7]
    guard out.x.isFinite && out.y.isFinite else {
      clear()
      return x
    }
    return out
  }

  /// Two one-pole (TPT) crossovers; with zero deltas the bands sum back to the input exactly.
  @inline(__always) private func eq(_ x: SIMD2<Float>) -> SIMD2<Float> {
    let v1 = (x - z1) * g1
    let lo = v1 + z1
    z1 = lo + v1
    let v2 = (x - z2) * g2
    let lp = v2 + z2
    z2 = lp + v2
    // Flush decaying state before it reaches the denormal range.
    z1.replace(with: SIMD2<Float>(), where: z1 * z1 .< 1e-30)
    z2.replace(with: SIMD2<Float>(), where: z2 * z2 .< 1e-30)
    return x + lo * cur[0] + (lp - lo) * cur[1] + (x - lp) * cur[2]
  }

  /// Feed-forward hard-knee compressor; one peak envelope drives both channels.
  @inline(__always) private func comp(_ x: SIMD2<Float>) -> SIMD2<Float> {
    let peak = max(abs(x.x), abs(x.y))
    let e = env + (peak > env ? cur[5] : cur[6]) * (peak - env)
    env = e > 1e-15 ? e : 0
    // Below the lowest possible threshold (-60 dB): skip the log/exp entirely.
    guard env > 0.0009 else { return x }
    let over = log(env) - cur[3]
    return over > 0 ? x * exp(-cur[4] * over) : x
  }

  private func clear() {
    z1 = .zero
    z2 = .zero
    env = 0
  }

  /// Recomputes the fast-path flags, clears the state of inaudible stages and adopts a
  /// pending stage order only while swapping is transparent (a stage or the mix is at zero).
  private func settle() {
    let eqNow = cur[0] != 0 || cur[1] != 0 || cur[2] != 0
    if !(eqNow && cur[4] != 0 && cur[7] != 0) { compFirst = wantCompFirst }
    let live = cur[7] != 0 || tgt[7] != 0
    eqOn = live && (eqNow || tgt[0] != 0 || tgt[1] != 0 || tgt[2] != 0)
    compOn = live && (cur[4] != 0 || tgt[4] != 0)
    if !eqOn {
      z1 = .zero
      z2 = .zero
    }
    if !compOn { env = 0 }
    idle = !eqOn && !compOn
  }

  private static func onePole(_ hz: Double) -> Float {
    let g = tan(Double.pi * hz / 48000)
    return Float(g / (1 + g))
  }
}
#endif
