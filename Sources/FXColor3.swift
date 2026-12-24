#if os(macOS)
import Foundation

/// Linked dynamics and independent left/right filter memories. Coefficients
/// use the host rate. All state is private to this instance of the effect.
final class FXColor3 {
  private let kind: FXGraph3.Kind
  private let rate: Double
  private let dcPole, openRate: Double
  private var low = SIMD2<Double>.zero, band = SIMD2<Double>.zero
  private var dc = SIMD2<Double>.zero
  private var phase = 0.0, gain = 0.0
  private var hold = 0

  init(kind: FXGraph3.Kind, rate: Double) {
    self.kind = kind
    self.rate = rate
    dcPole = 1 - exp(-2 * .pi * 16 / rate)
    openRate = 1 - exp(-1000 / rate)
  }

  func reset() {
    low = .zero
    band = .zero
    dc = .zero
    phase = 0
    gain = 0
    hold = 0
  }

  private func cycle(_ frequency: Double) -> Double {
    phase += frequency / rate
    if phase >= 1 { phase -= 1 }
    return sin(phase * 2 * .pi)
  }

  func process(_ x: SIMD2<Double>, _ p: SIMD4<Double>) -> SIMD2<Double> {
    switch kind {
    case .gate:
      let threshold = pow(10.0, (-72 + 54 * p.x) / 20)
      if max(abs(x.x), abs(x.y)) >= threshold {
        hold = Int(0.15 * rate * p.y) + 1
      }
      if hold > 0 {
        gain += (1 - gain) * openRate
        hold -= 1
      } else {
        gain *= exp(-1000 / ((20 + 550 * p.z) * rate))
      }
      return x * gain
    case .tremolo:
      let wave = cycle(0.5 + 11 * p.x)
      let shaped = wave + (tanh(8 * wave) - wave) * p.z
      return x * (1 - p.y * 0.5 * (1 - shaped))
    case .wah:
      // Trapezoidal state variable bandpass, bounded resonance.
      let sweep = cycle(0.08 + 4 * p.x * p.x)
      let hz = 360 + 2600 * p.y * (0.5 + 0.5 * sweep)
      let g = tan(.pi * hz / rate)
      let damping = 1.5 - 1.26 * p.z
      let v = (band + g * (x - low)) / (1 + g * (g + damping))
      let lp = low + g * v
      band = 2 * v - band
      low = 2 * lp - low
      return x * 0.24 + v * 0.76
    case .overdrive, .distortion, .fuzz, .amp:
      let v: SIMD2<Double>
      let cutoff: Double
      switch kind {
      case .overdrive:
        let y = x * (1 + 15 * p.x)
        v = y / (1 + SIMD2(abs(y.x), abs(y.y)))
        cutoff = 900 + 9500 * p.y
      case .distortion:
        let y = x * (1 + 45 * p.x)
        v = y.clamped(lowerBound: SIMD2(repeating: -0.78), upperBound: SIMD2(repeating: 0.78))
        cutoff = 700 + 9300 * p.y
      case .fuzz:
        let bias = (p.y - 0.5) * 1.4
        let y = x * (3 + 85 * p.x) + bias
        v = SIMD2(tanh(y.x), tanh(y.y)) - tanh(bias)
        cutoff = 5800
      default:
        let y = x * (1 + p.x * 9)
        v = SIMD2(tanh(y.x), tanh(y.y))
        cutoff = 7600 - 5600 * p.y
      }
      dc += (v - dc) * dcPole
      low += (v - dc - low) * (1 - exp(-2 * .pi * cutoff / rate))
      return low * p.z
    default: return x
    }
  }
}
#endif
