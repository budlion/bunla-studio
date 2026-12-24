#if os(macOS)
import Foundation

/// Time-based stereo effects for one graph node: delay, reverb, chorus and flanger.
/// Any other kind passes audio through untouched and owns no ring memory.
///
/// Create on the control thread. `process` and `reset` never allocate, lock or block;
/// call both from the audio thread, since they are not synchronized with each other.
final class FXTime3 {
  private let kind: FXGraph3.Kind
  private let rate: Double
  /// Ring geometry: `frames` time slots, each holding `lanes` stereo samples.
  private let frames: Int
  private let lanes: Int
  private let ring: UnsafeMutablePointer<SIMD2<Float>>
  /// Reverb line lengths and diffusion tap positions in slots, plus per-line decay exponents.
  private let span: SIMD4<Int>
  private let early: SIMD4<Int>
  private let fade: SIMD4<Double>
  private let slew: Double  // Delay-time glide coefficient (about 50 ms).

  private var head = 0  // Slot currently being written.
  private var valid = 0  // Slots written since the last reset, saturating at `frames`.
  private var glide = 0.0  // Smoothed delay time in slots.
  private var phase = 0.0  // LFO phase in turns.
  private var dampLeft = SIMD4<Double>.zero  // Reverb damping filter states.
  private var dampRight = SIMD4<Double>.zero

  /// Allocates exactly the history the kind needs; `rate` is clamped to 32...192 kHz.
  init(kind: FXGraph3.Kind, rate: Double) {
    let rate = min(192_000, max(32_000, rate))
    // Reverb line lengths in seconds, detuned so their echoes never coincide.
    let lines = SIMD4<Double>(0.0297, 0.0371, 0.0411, 0.0437)
    var seconds = 0.0
    var width = 1
    switch kind {
    case .delay: seconds = 0.9
    case .reverb: (seconds, width) = (lines.max(), 4)
    case .chorus: seconds = 0.024
    case .flanger: seconds = 0.006
    default: break
    }
    self.kind = kind
    self.rate = rate
    slew = 20 / rate
    span = SIMD4<Int>(lines * rate) | 1
    early = SIMD4<Int>(lines * SIMD4(0.41, 0.23, 0.67, 0.53) * rate) | 1
    fade = SIMD4<Double>(span) * (6.91 / rate)
    lanes = width
    frames = seconds > 0 ? Int(seconds * rate) + 4 : 0
    ring = .allocate(capacity: frames * lanes)
    // Zeroing here also pre-faults the pages, keeping page faults off the audio thread.
    ring.initialize(repeating: .zero, count: frames * lanes)
  }

  deinit { ring.deallocate() }

  /// Invalidates all history in O(1): old ring contents become unreachable, not cleared.
  func reset() {
    valid = 0  // Also makes the delay-time glide snap to its target on the next sample.
    phase = 0
    dampLeft = .zero
    dampRight = .zero
  }

  /// Processes one stereo frame. `p.x`, `p.y` and `p.z` are the kind's knobs; `p.w` is unused.
  func process(_ input: SIMD2<Double>, _ p: SIMD4<Double>) -> SIMD2<Double> {
    guard frames > 0 else { return input }
    // Mute non-finite or absurd input and clamp the knobs; both masks also absorb NaN.
    let x = SIMD2<Double>.zero.replacing(with: input, where: input * input .< 1e12)
    var k = SIMD4<Double>.zero.replacing(with: p, where: p .> 0)
    k.replace(with: 1, where: k .> 1)
    let wet: SIMD2<Double>
    switch kind {
    case .delay: wet = delay(x, k)
    case .reverb: wet = reverb(x, k)
    case .chorus: wet = sweep(x, k, flange: false)
    case .flanger: wet = sweep(x, k, flange: true)
    default: return input
    }
    return x + (wet - x) * k.z
  }

  // MARK: - Effects (each returns the wet signal)

  /// Stereo delay: 40...900 ms with tape-style glide, feedback up to 0.95.
  private func delay(_ x: SIMD2<Double>, _ k: SIMD4<Double>) -> SIMD2<Double> {
    let target = (0.04 + 0.86 * k.x) * rate
    glide = valid == 0 ? target : glide + (target - glide) * slew
    let wet = tap(glide)
    store(x + wet * (0.95 * k.y))
    advance()
    return wet
  }

  /// Diffuse reverb: four stereo lines in a lossless feedback matrix, two output taps per line.
  private func reverb(_ x: SIMD2<Double>, _ k: SIMD4<Double>) -> SIMD2<Double> {
    var left = SIMD4<Double>.zero
    var right = SIMD4<Double>.zero
    var wet = SIMD2<Double>.zero
    for i in 0..<4 {
      let late = slot(span[i], i)
      let sign = i % 2 == 0 ? 1.0 : -1.0
      (left[i], right[i]) = (late.x, late.y)
      wet += late + slot(early[i], i) * sign
    }
    // Tone: one-pole damping from 600 Hz to 18 kHz; this pole form is stable at any rate.
    let w = (600 + 17_400 * k.y * k.y) * 2 * Double.pi / rate
    let pole = w / (1 + w)
    dampLeft += (left - dampLeft) * pole
    dampRight += (right - dampRight) * pole
    // Decay: RT60 from 0.3 to 10 s. exp(-u) is approximated by a rational that stays below 1.
    let u = fade / (0.3 + 9.7 * k.x * k.x)
    let gain = 1 / (u * (u * 0.5 + 1) + 1)
    left = dampLeft * gain
    right = dampRight * gain
    // Householder reflection across lines, then an exact 3-4-5 rotation between channels
    // with alternating direction: orthogonal overall, so the loop can only lose energy.
    left -= 0.5 * left.sum()
    right -= 0.5 * right.sum()
    let spin = SIMD4<Double>(0.6, -0.6, 0.6, -0.6)
    (left, right) = (left * 0.8 - right * spin, right * 0.8 + left * spin)
    for i in 0..<4 { store(x + SIMD2(left[i], right[i]), i) }
    advance()
    return wet * 0.25
  }

  /// Chorus and flanger: quadrature LFOs sweep one short tap per channel.
  private func sweep(_ x: SIMD2<Double>, _ k: SIMD4<Double>, flange: Bool) -> SIMD2<Double> {
    let hz = 0.08 + 4 * k.x * k.x
    phase += hz / rate
    if phase >= 1 { phase -= 1 }
    let lfo = SIMD2(wave(phase), wave(phase + 0.25))
    // Flanger sweeps 0.5...5 ms. Chorus swings around 16 ms by up to 6 ms of depth,
    // narrowing at fast rates so the pitch wobble stays musical.
    let centre = flange ? 0.00275 : 0.016
    let swing = flange ? 0.00225 : 0.006 * k.y / (1 + 2 * hz)
    let delays: SIMD2<Double> = (centre + swing * lfo) * rate
    let wet = SIMD2(tap(delays.x).x, tap(delays.y).y)
    store(flange ? x + wet * (0.9 * k.y) : x)
    advance()
    return wet
  }

  /// Parabolic approximation of sin(2π · turns): cheap, smooth and bounded to ±1.
  private func wave(_ turns: Double) -> Double {
    let t = turns - turns.rounded()
    return 8 * t * (1 - 2 * abs(t))
  }

  // MARK: - Ring access

  /// Reads `lane` of the slot written `age` slots ago; history older than the last
  /// reset (or out of range) reads as silence.
  @inline(__always)
  private func slot(_ age: Int, _ lane: Int = 0) -> SIMD2<Double> {
    guard age > 0, age <= valid else { return .zero }
    let index = head - age
    return SIMD2<Double>(ring[(index < 0 ? index + frames : index) * lanes + lane])
  }

  /// Linearly interpolated read of lane 0 at a fractional age of at least one slot.
  @inline(__always)
  private func tap(_ age: Double) -> SIMD2<Double> {
    let whole = Int(age)
    let near = slot(whole)
    let far = slot(whole + 1)
    return near + (far - near) * (age - Double(whole))
  }

  /// Writes one lane of the current slot. Flushing tiny values keeps decaying tails
  /// out of the slow denormal range.
  @inline(__always)
  private func store(_ value: SIMD2<Double>, _ lane: Int = 0) {
    ring[head * lanes + lane] = SIMD2<Float>(value.replacing(with: SIMD2<Double>.zero, where: value * value .< 1e-38))
  }

  /// Completes the current slot and moves on to the next one.
  @inline(__always)
  private func advance() {
    head = head + 1 < frames ? head + 1 : 0
    valid = min(valid + 1, frames)
  }
}
#endif
