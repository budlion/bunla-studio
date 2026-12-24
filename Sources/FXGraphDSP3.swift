#if os(macOS)
import Foundation

/// A compiled, single-renderer graph. Each edge reads a result already computed for
/// this frame. Fan-out never advances a shared detector or delay more than once.
/// Owners serialize control changes with rendering or replace the entire instance.
final class FXGraphDSP3: @unchecked Sendable {
  private typealias Frame = SIMD2<Double>
  private typealias Node = FXGraph3.Node
  private let steps: [Step]
  private let output: Int
  private let frames: UnsafeMutableBufferPointer<Frame>
  private let source: FXGraph3

  init(_ graph: FXGraph3, rate: Double, send: Bool = false) {
    source = graph
    var slots = [0: 0], plan = [Step]()
    if let order = graph.ordered, (32_000...192_000).contains(rate) {
      for node in order {
        plan.append(Step(node, rate: rate, send: send, a: slots[node.a]!, b: slots[node.b] ?? 0))
        slots[node.id] = plan.count
      }
    }
    steps = plan
    frames = .allocate(capacity: plan.count + 1)
    frames.initialize(repeating: .zero)
    output = slots[graph.output] ?? 0
  }

  deinit {
    frames.deinitialize()
    frames.deallocate()
  }

  func reset() {
    for step in steps { step.reset() }
  }

  func update(_ graph: FXGraph3) {
    guard graph.valid, source.sameTopology(as: graph) else { return }
    for step in steps {
      if let node = graph.nodes.first(where: { $0.id == step.id }) { step.configure(node) }
    }
  }

  @inline(__always) func process(_ pair: SIMD2<Double>) -> SIMD2<Double> {
    frames[0] = pair.x.isFinite && pair.y.isFinite ? pair : .zero
    for i in steps.indices {
      let step = steps[i]
      let result = step.run(frames[step.a], frames[step.b])
      frames[i + 1] = result.x.isFinite && result.y.isFinite ? result : .zero
    }
    return frames[output]
  }

  private final class Step {
    let id, a, b: Int
    let kind: FXGraph3.Kind
    let rate: Double
    let color: FXColor3?
    let time: FXTime3?
    let sendStage: SendFXDSP3?
    private var equalizer: Equalizer3?, initialEQ: Equalizer3?
    private var envelope = 0.0
    private var values = SIMD4<Double>.zero, target = SIMD4<Double>.zero
    private var wet = 1.0, destination = 1.0
    private var remaining = 0
    private let ramp: Int

    init(_ node: Node, rate: Double, send: Bool, a: Int, b: Int) {
      id = node.id
      kind = node.kind
      self.a = a
      self.b = b
      self.rate = rate
      ramp = Int(rate * 0.005)
      switch kind {
      case .delay, .reverb, .chorus, .flanger:
        time = FXTime3(kind: kind, rate: rate)
        color = nil
      case .eq, .compressor, .blend:
        time = nil
        color = nil
      default:
        time = nil
        color = FXColor3(kind: kind, rate: rate)
      }
      if send && (kind == .eq || kind == .compressor) {
        sendStage = SendFXDSP3(Self.legacy(node))
      } else {
        sendStage = nil
      }
      configure(node)
      reset()
    }

    // Preserve the original send crossovers and compressor envelope at 48 kHz.
    private static func legacy(_ node: Node) -> SendFXDSP3.Plan {
      let v = node.values
      let fx = node.kind == .eq
        ? SendFX3(order: [.eq], low: v[0], mid: v[1], high: v[2])
        : SendFX3(order: [.compressor], threshold: v[0], ratio: v[1], attack: v[2], release: v[3])
      return .init(fx)
    }

    func configure(_ node: Node) {
      var next = SIMD4<Double>.zero
      for i in node.values.indices { next[i] = node.values[i] }
      if let sendStage {
        sendStage.update(Self.legacy(node))
      } else if kind == .eq && (initialEQ == nil || target != next) {
        initialEQ = Equalizer3(next.x, next.y, next.z, sampleRate: rate)
        equalizer = initialEQ
      } else if kind == .compressor {
        next = SIMD4(pow(10, next.x / 20), 1 / next.y - 1,
          1 - exp(-1000 / (next.z * rate)), 1 - exp(-1000 / (next.w * rate)))
      }
      let mix = node.bypassed ? 0.0 : 1.0
      guard next != target || mix != destination else { return }
      target = next
      destination = mix
      remaining = ramp
    }

    func reset() {
      wet = destination
      values = target
      remaining = 0
      envelope = 0
      equalizer = initialEQ
      time?.reset()
      color?.reset()
      sendStage?.reset()
    }

    @inline(__always) func run(_ x: Frame, _ second: Frame) -> Frame {
      if remaining > 0 {
        values += (target - values) / Double(remaining)
        wet += (destination - wet) / Double(remaining)
        remaining -= 1
        if remaining == 0 && wet == 0 { reset() }
      }
      if wet == 0 { return x }
      let y: Frame
      if let sendStage {
        y = Frame(sendStage.process(SIMD2<Float>(x)))
      } else if let time {
        y = time.process(x, values)
      } else if let color {
        y = color.process(x, values)
      } else if kind == .blend {
        y = x + (second - x) * values.x
      } else if kind == .compressor {
        let peak = max(abs(x.x), abs(x.y))
        envelope += (peak - envelope) * (peak > envelope ? values.z : values.w)
        y = envelope > values.x && values.y < 0 ? x * pow(envelope / values.x, values.y) : x
      } else {
        y = equalizer?.run(x.x, x.y) ?? x
      }
      return wet == 1 ? y : x + (y - x) * wet
    }
  }
}
#endif
