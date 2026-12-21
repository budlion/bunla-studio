#if os(macOS)
import Foundation
import os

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

    @inline(__always) mutating func run(_ input: SIMD2<Double>, gain: Double) -> SIMD2<Double> {
      var pair = input
      if eqFirst, let result = filter?.run(pair.x, pair.y) { pair = result }
      if dynamics != nil {
        let peak = max(abs(pair.x), abs(pair.y))
        envelope += (peak - envelope) * (peak > envelope ? attack : release)
        if envelope > threshold && slope < 0 { pair *= pow(envelope / threshold, slope) }
      }
      if !eqFirst, let result = filter?.run(pair.x, pair.y) { pair = result }
      pair *= gain
      // Linked sample-peak guard. Preserve the stereo image with no lookahead.
      let peak = max(abs(pair.x), abs(pair.y))
      ceiling = min(peak > 1 ? 1 / peak : 1, ceiling + (1 - ceiling) * recovery)
      return pair * ceiling
    }
  }

  private struct Plan: Sendable {
    let chain: Chain
    let gain: Double
    init(_ profile: PlaybackProfile3, rate: Double) {
      chain = Chain(profile, rate: rate)
      gain = profile.muted ? 0 : profile.gain
    }
  }

  private let rate: Double
  private let supported: Bool
  private let pending = OSAllocatedUnfairLock<Plan?>(initialState: nil)
  private var current, previous: Chain
  private var queued: Chain?
  private let ramp, fade: Int
  private var remainingGain = 0, remainingFade = 0
  private var gain, target: Double

  init(sampleRate: Double, profile: PlaybackProfile3) {
    let safe = (32_000...192_000).contains(sampleRate) && profile.valid
    supported = safe
    rate = safe ? sampleRate : 48_000
    let plan = Plan(safe ? profile : PlaybackProfile3(muted: true), rate: rate)
    current = plan.chain
    previous = plan.chain
    target = plan.gain
    gain = target
    ramp = Int((rate * 0.008).rounded())
    fade = Int((rate * 0.012).rounded())
  }

  func update(_ profile: PlaybackProfile3) {
    guard supported, profile.valid else { return }
    let plan = Plan(profile, rate: rate)
    pending.withLock { $0 = plan }
  }

  private func receive() {
    // Coalesce inserts until the crossfade ends. Mute always starts on the next block.
    if let change = pending.withLockIfAvailable({ value -> Plan? in
      defer { value = nil }
      return value
    }) ?? nil {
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
      var out = current.run(pair, gain: gain)
      if remainingFade > 0 {
        let dry = previous.run(pair, gain: gain)
        out += (dry - out) * (Double(remainingFade) / Double(fade))
        remainingFade -= 1
      }
      left[i] = Float(out.x)
      right[i] = Float(out.y)
    }
  }
}
#endif
