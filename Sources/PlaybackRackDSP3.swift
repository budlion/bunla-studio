#if os(macOS)
import Foundation
import Accelerate
import os

/// Post-fader monitoring. The render callback only attempts a bounded ring
/// write. Dropping a display block must never interrupt audio.
final class PlaybackMeter3: @unchecked Sendable {
  static let bandCount = 32
  private struct Window: Sendable {
    var rate = 48_000.0
    var cursor = 0
    var peak = SIMD2<Float>.zero
    var stamp: UInt64 = 0
    var samples = [SIMD2<Float>](repeating: .zero, count: 2048)
  }
  private let ring = OSAllocatedUnfairLock(initialState: Window())
  @MainActor private var analyzer: Analyzer?

  fileprivate func configure(_ rate: Double) {
    let count = rate <= 48_000 ? 2048 : (rate <= 96_000 ? 4096 : 8192)
    let window = Window(rate: rate, samples: .init(repeating: .zero, count: count))
    ring.withLock { $0 = window }
  }

  fileprivate func capture(_ left: UnsafeMutableBufferPointer<Float>, _ right: UnsafeMutableBufferPointer<Float>) {
    guard !left.isEmpty else { return }
    ring.withLockIfAvailableUnchecked { window in
      let now = DispatchTime.now().uptimeNanoseconds
      let elapsed = max(Double(now - window.stamp) * 1e-9, Double(left.count) / window.rate)
      // Instant attack, 72 dB/s release. Reset stale data when callbacks resume.
      let decay = Float(exp(-8.29 * elapsed))
      var peak = window.peak * decay
      let mask = window.samples.count - 1
      if elapsed > 0.25 && window.stamp != 0 {
        window.samples.withUnsafeMutableBufferPointer { $0.update(repeating: .zero) }
      }
      for i in left.indices {
        let l = left[i], r = right[i]
        peak.x = max(peak.x, abs(l))
        peak.y = max(peak.y, abs(r))
        window.samples[window.cursor] = SIMD2(l, r)
        window.cursor = (window.cursor + 1) & mask
      }
      window.peak = peak
      window.stamp = now
    }
  }

  /// Linear stereo peaks. Only the master display needs the spectrum.
  @MainActor func read(includeSpectrum: Bool = true) -> (left: Double, right: Double, bands: [Double]) {
    let (peak, age, rate, samples) = ring.withLock { window in
      let age = Double(DispatchTime.now().uptimeNanoseconds - window.stamp) * 1e-9
      var samples = [SIMD2<Float>]()
      if includeSpectrum && window.stamp > 0 && age < 0.5 {
        // Copy the snapshot, never the producer's array storage. An outstanding
        // copy-on-write reference would allocate on the next audio callback.
        samples.reserveCapacity(window.samples.count)
        window.samples.withUnsafeBufferPointer { buffer in
          samples.append(contentsOf: buffer[window.cursor...])
          samples.append(contentsOf: buffer[..<window.cursor])
        }
      }
      return (window.peak, age, window.rate, samples)
    }
    // Silence if a route stalls before sending a last zero block.
    let scale = max(0, min(1, (0.5 - age) / 0.4))
    var bands = [Double]()
    if includeSpectrum {
      bands = .init(repeating: 0, count: Self.bandCount)
      if !samples.isEmpty {
        if analyzer?.rate != rate { analyzer = Analyzer(rate: rate, count: samples.count) }
        analyzer?.measure(samples, scale: scale, bands: &bands)
      }
    }
    return (Double(peak.x) * scale, Double(peak.y) * scale, bands)
  }

  /// A single complex FFT handles both channels. Combining positive and
  /// negative frequency power preserves anti-phase signals and hard pans.
  private final class Analyzer {
    let rate: Double
    private let plan: FFTSetup
    private let logSize: vDSP_Length
    private var real, imag: [Float]
    private let hann: [Float]
    private let ranges: [Range<Int>]

    init?(rate: Double, count: Int) {
      self.rate = rate
      logSize = vDSP_Length(count.trailingZeroBitCount)
      guard let setup = vDSP_create_fftsetup(logSize, FFTRadix(kFFTRadix2)) else { return nil }
      plan = setup
      real = .init(repeating: 0, count: count)
      imag = .init(repeating: 0, count: count)
      hann = vDSP.window(ofType: Float.self, usingSequence: .hanningDenormalized, count: count, isHalfWindow: false)
      // 25 Hz…16 kHz on a logarithmic axis. Narrow bass bands can share a bin.
      let edges = (0...bandCount).map { i -> Int in
        let hz = 25 * pow(640, Double(i) / Double(bandCount))
        return max(1, Int((hz * Double(count) / rate).rounded()))
      }
      ranges = zip(edges, edges.dropFirst()).map { $0..<max($0 + 1, $1) }
    }
    deinit { vDSP_destroy_fftsetup(plan) }

    func measure(_ samples: [SIMD2<Float>], scale: Double, bands: inout [Double]) {
      let n = samples.count
      for i in samples.indices {
        real[i] = samples[i].x * hann[i]
        imag[i] = samples[i].y * hann[i]
      }
      real.withUnsafeMutableBufferPointer { l in
        imag.withUnsafeMutableBufferPointer { r in
          var z = DSPSplitComplex(realp: l.baseAddress!, imagp: r.baseAddress!)
          vDSP_fft_zip(plan, &z, 1, logSize, FFTDirection(kFFTDirection_Forward))
        }
      }
      func power(_ i: Int) -> Float { real[i] * real[i] + imag[i] * imag[i] }
      for (index, bins) in ranges.enumerated() {
        var peak: Float = 0
        for i in bins { peak = max(peak, power(i) + power(n - i)) }
        let db = 10 * log10(max(1e-12, Double(peak) * 4 / Double(n * n)))
        bands[index] = scale * min(1, max(0, 1 + db / 72))
      }
    }
  }
}

/// One serial render callback per playback route. The control thread prepares
/// all coefficients and posts a fixed-size, reference-free snapshot. The render
/// thread never waits for the writer and keeps the last plan on contention.
final class PlaybackRackDSP3: @unchecked Sendable {
  private struct Chain: Sendable {
    let tone: PlaybackProfile3.EQ?
    let dynamics: PlaybackProfile3.Compressor?
    let eqFirst: Bool
    var filter: Equalizer3?
    var envelope = 0.0
    var ceiling = 1.0
    let threshold, slope, attack, release, recovery: Double

    init(_ profile: PlaybackProfile3, rate: Double) {
      let e = profile.eq, c = profile.compressor
      tone = !profile.bypassed && !e.bypassed && profile.inserts.contains(.eq) ? e : nil
      dynamics = !profile.bypassed && !c.bypassed && profile.inserts.contains(.compressor) ? c : nil
      eqFirst = profile.inserts.first == .eq
      filter = tone.map { Equalizer3($0.lowDB, $0.midDB, $0.highDB, sampleRate: rate) }
      threshold = pow(10, c.thresholdDB / 20)
      slope = 1 / c.ratio - 1
      attack = 1 - exp(-1000 / (c.attackMS * rate))
      release = 1 - exp(-1000 / (c.releaseMS * rate))
      recovery = 1 - exp(-1 / (0.05 * rate))
    }

    func matches(_ other: Chain) -> Bool {
      tone == other.tone && dynamics == other.dynamics && eqFirst == other.eqFirst
    }

    @inline(__always) mutating func run(_ input: SIMD2<Double>, gain: SIMD2<Double>, limit: Double) -> SIMD2<Double> {
      var pair = input
      if eqFirst, let result = filter?.run(pair.x, pair.y) { pair = result }
      if dynamics != nil {
        let peak = max(abs(pair.x), abs(pair.y))
        envelope += (peak - envelope) * (peak > envelope ? attack : release)
        if envelope > threshold && slope < 0 { pair *= pow(envelope / threshold, slope) }
      }
      if !eqFirst, let result = filter?.run(pair.x, pair.y) { pair = result }
      pair *= gain
      // The optional −1 dBFS ceiling is per route, before the device mixes
      // other clients. Disabling it keeps the existing 0 dBFS safety guard.
      let peak = max(abs(pair.x), abs(pair.y))
      ceiling = min(peak > limit ? limit / peak : 1, ceiling + (1 - ceiling) * recovery)
      return pair * ceiling
    }
  }

  private struct Plan: Sendable {
    let chain: Chain
    let gain: SIMD2<Double>
    let limit: Double
    init(_ profile: PlaybackProfile3, rate: Double, limiter: Bool) {
      chain = Chain(profile, rate: rate)
      // Stereo balance, with no boost or crossfeed. Center is exactly unity.
      let balance = SIMD2(1 - max(0, profile.pan), 1 + min(0, profile.pan))
      gain = profile.muted ? .zero : balance * profile.gain
      limit = limiter ? pow(10.0, -1.0 / 20.0) : 1
    }
  }

  private let rate: Double
  private let supported: Bool
  private let pending = OSAllocatedUnfairLock<Plan?>(initialState: nil)
  private var current, previous: Chain
  private var queued: Chain?
  private let ramp, fade: Int
  private var remainingGain = 0, remainingFade = 0
  private var gain, target: SIMD2<Double>
  private var limit: Double
  let meter: PlaybackMeter3

  init(sampleRate: Double, profile: PlaybackProfile3, limiter: Bool = false, meter: PlaybackMeter3 = PlaybackMeter3()) {
    let safe = (32_000...192_000).contains(sampleRate) && profile.valid
    supported = safe
    rate = safe ? sampleRate : 48_000
    let plan = Plan(safe ? profile : PlaybackProfile3(muted: true), rate: rate, limiter: limiter)
    self.meter = meter
    meter.configure(rate)
    limit = plan.limit
    current = plan.chain
    previous = plan.chain
    target = plan.gain
    gain = target
    ramp = Int((rate * 0.008).rounded())
    fade = Int((rate * 0.012).rounded())
  }

  func update(_ profile: PlaybackProfile3, limiter: Bool = false) {
    guard supported, profile.valid else { return }
    let plan = Plan(profile, rate: rate, limiter: limiter)
    pending.withLock { $0 = plan }
  }

  private func receive() {
    // Coalesce inserts until the crossfade ends. Mute always starts on the next block.
    if let change = pending.withLockIfAvailable({ value -> Plan? in
      defer { value = nil }
      return value
    }) ?? nil {
      limit = change.limit
      if change.gain != target {
        target = change.gain
        remainingGain = ramp
      }
      queued = change.chain
    }
    guard remainingFade == 0, let next = queued else { return }
    queued = nil
    if !current.matches(next) {
      previous = current
      current = next
      if previous.tone == current.tone { current.filter = previous.filter }
      if previous.dynamics != nil { current.envelope = previous.envelope }
      remainingFade = fade
    }
  }

  func process(_ left: UnsafeMutableBufferPointer<Float>, _ right: UnsafeMutableBufferPointer<Float>) {
    guard left.count == right.count else {
      left.update(repeating: 0)
      right.update(repeating: 0)
      return
    }
    receive()
    for i in left.indices {
      if remainingGain > 0 {
        gain += (target - gain) / Double(remainingGain)
        remainingGain -= 1
      }
      let pair = SIMD2(Double(left[i].isFinite ? left[i] : 0), Double(right[i].isFinite ? right[i] : 0))
      var out = current.run(pair, gain: gain, limit: limit)
      if remainingFade > 0 {
        let dry = previous.run(pair, gain: gain, limit: limit)
        out += (dry - out) * (Double(remainingFade) / Double(fade))
        remainingFade -= 1
      }
      left[i] = Float(out.x)
      right[i] = Float(out.y)
    }
    meter.capture(left, right)
  }
}
#endif
