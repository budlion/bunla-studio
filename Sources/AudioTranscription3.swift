import Accelerate
import Foundation

/// Offline, single-voice pitch tracking. All times are relative to the first input
/// sample. Beat mapping and any intentional quantization belong to the caller.
enum AudioTranscription3 {
  struct Event: Sendable, Equatable {
    let start, duration: Double
    let pitch, velocity: Int
    /// Periodicity and pitch stability, not a calibrated probability.
    let confidence: Double
    var end: Double { start + duration }
  }

  private struct Frame {
    var rms = 0.0
    var pitch = 0.0
    var clarity = 0.0
    var attack = false
  }

  /// Pass normalized mono PCM on a worker thread. Refuse invalid or overlong
  /// input rather than returning what looks like a complete transcription.
  static func analyze(_ samples: [Float], sampleRate: Double,
    range: ClosedRange<Int> = 28...100, maxNotes: Int = 16384) -> [Event]
  {
    guard (8000...384000).contains(sampleRate), maxNotes > 0,
      (0...127).contains(range.lowerBound), (0...127).contains(range.upperBound),
      Double(samples.count) >= sampleRate * 0.05, Double(samples.count) <= sampleRate * 900,
      !Task.isCancelled else { return [] }
    for i in samples.indices {
      if i % 65536 == 0 && Task.isCancelled { return [] }
      guard samples[i].isFinite, abs(samples[i]) <= 64 else { return [] }
    }

    let factor = max(1, Int((sampleRate / 12000).rounded()))
    let hz = sampleRate / Double(factor)
    let hop = Int((hz * 0.01).rounded())
    let period = Double(hop) / hz
    let duration = Double(samples.count) / sampleRate
    let pcm = filtered(samples, hz: hz, factor: factor)
    guard !pcm.isEmpty else { return [] }
    var frames = [Frame](repeating: Frame(), count: (pcm.count + hop - 1) / hop)
    pcm.withUnsafeBufferPointer { buffer in
      for i in frames.indices {
        let n = min(hop, pcm.count - i * hop)
        var energy: Float = 0
        vDSP_svesq(buffer.baseAddress! + i * hop, 1, &energy, vDSP_Length(n))
        frames[i].rms = sqrt(Double(energy) / Double(n))
      }
    }
    let levels = frames.map(\.rms).sorted()
    // A percentile reference keeps one clipped pick from gating out a quiet take.
    let reference = max(levels[levels.count * 95 / 100], levels.last! * 0.1)
    let gate = max(0.00035, reference * 0.008, min(reference * 0.07, levels[levels.count / 8] * 1.8))
    guard levels.last! > gate else { return [] }

    // Search beyond the requested range before rejecting notes. Otherwise a
    // high note can be mistaken for its octave below by the range filter.
    let low = max(25, 440 * pow(2, (Double(range.lowerBound) - 71) / 12))
    let lag = Int(ceil(hz / low))
    let window = min(pcm.count, max(hop * 5, lag * 2))
    var track = Tracker(limit: min(window / 2, lag), hz: hz)
    pcm.withUnsafeBufferPointer { buffer in
      for i in frames.indices {
        if i % 100 == 0 && Task.isCancelled { return }
        guard frames[i].rms >= gate else { continue }
        let left = min(pcm.count - window, max(0, i * hop + (hop - window) / 2))
        if let (pitch, quality) = track.detect(buffer.baseAddress! + left, count: window),
          range.contains(Int(pitch.rounded()))
        {
          frames[i].pitch = pitch
          frames[i].clarity = quality
        }
      }
    }
    guard !Task.isCancelled else { return [] }
    // A renewed attack (even at the same pitch) must lift two consecutive
    // blocks above the preceding envelope. Ignore isolated clicks and tremor.
    for i in 2..<(frames.count - 1) {
      let before = max(gate, frames[i-2].rms, frames[i-1].rms)
      let after = min(frames[i].rms, frames[i+1].rms)
      frames[i].attack = after > before * 1.9
    }
    return segment(frames, gate: gate, period: period, duration: duration,
      limit: min(16384, maxNotes))
  }

  /// Decimate with a windowed-sinc anti-alias filter before computing lag
  /// differences. Remove DC and low-frequency handling noise at the new rate.
  private static func filtered(_ input: [Float], hz: Double, factor: Int) -> [Float] {
    let cutoff = min(0.41, 2650 / hz) / Double(factor)
    let radius = factor * 6
    let kernel = (-radius...radius).map { i -> Float in
      if i == 0 { return Float(2 * cutoff) }
      let a = Double.pi * Double(i)
      return Float((0.5 + 0.5 * cos(a / Double(radius))) * sin(2 * cutoff * a) / a)
    }
    let n = (input.count - kernel.count) / factor + 1
    var pcm = [Float](repeating: 0, count: n)
    vDSP_desamp(input, vDSP_Stride(factor), kernel, &pcm, vDSP_Length(n), vDSP_Length(kernel.count))
    let alpha = Float(exp(-2 * .pi * 23 / hz))
    var dc = pcm[0]
    for i in pcm.indices {
      if i % 65536 == 0 && Task.isCancelled { return [] }
      dc += (1 - alpha) * (pcm[i] - dc)
      pcm[i] -= dc
    }
    return pcm
  }

  private struct Tracker {
    let limit: Int
    let hz: Double
    var curve: [Float]

    init(limit: Int, hz: Double) {
      self.limit = limit
      self.hz = hz
      curve = [Float](repeating: 0, count: limit + 1)
    }

    /// Normalized square difference, expressed as correlation so that 1 is
    /// a perfect repeat. The denominator tracks the actual overlapping audio.
    mutating func detect(_ x: UnsafePointer<Float>, count: Int) -> (Double, Double)? {
      var energy: Float = 0
      vDSP_svesq(x, 1, &energy, vDSP_Length(count))
      var norm = energy * 2
      var highest = 0.0
      var first = 0
      for lag in 1...limit {
        norm -= x[lag-1] * x[lag-1] + x[count-lag] * x[count-lag]
        var dot: Float = 0
        vDSP_dotpr(x, 1, x + lag, 1, &dot, vDSP_Length(count - lag))
        let value = 2 * dot / max(1e-12, norm)
        curve[lag] = value
        if first == 0 {
          if value < 0 { first = lag + 1 }
        }
      }
      guard first > 0, first < limit else { return nil }
      var selected = 0.0, quality = 0.0
      // The shortest convincing period wins. A weak fundamental underneath
      // a loud second harmonic still has a stronger peak one octave down.
      for i in first..<limit {
        let a = curve[i-1], b = curve[i], c = curve[i+1]
        guard b > a, b >= c, b > 0.55 else { continue }
        // A period landing halfway between samples depresses the raw peak.
        // Interpolate its height too, or an exact double period can win.
        let angle = acos(max(-1, min(1, Double(a + c) / (2 * Double(b)))))
        guard angle > 0 && angle < .pi else { continue }
        let phase = atan2(Double(c - a), 2 * Double(b) * sin(angle))
        let peak = min(1, Double(b) / cos(phase))
        if peak > highest {
          highest = peak
          if quality < peak * 0.935 {
            selected = Double(i) + phase / angle
            quality = peak
          }
        }
      }
      guard quality >= 0.72 else { return nil }
      return (69 + 12 * log2(hz / (440 * selected)), quality)
    }
  }

  private static func segment(_ frames: [Frame], gate: Double, period: Double,
    duration: Double, limit: Int) -> [Event]
  {
    var events = [Event]()
    var i = 0
    while i < frames.count {
      guard frames[i].clarity > 0 else { i += 1; continue }
      let first = i
      var last = i, count = 0, quiet = 0, tails = 0
      var center = frames[i].pitch, clarity = 0.0, variation = 0.0, peak = 0.0
      while i < frames.count {
        let frame = frames[i]
        if frame.attack && count >= 5 { break }
        quiet = frame.rms < gate ? quiet + 1 : 0
        if quiet >= 2 || i - last > 6 { break }
        // Strings sometimes ring longer at their second or third partial
        // than at the fundamental. Preserve a decaying, uninterrupted note
        // through such jumps only after its initial pitch is well established.
        let interval = abs(frame.pitch - center)
        if count >= 10 && frame.clarity > 0 && frame.rms < peak * 0.43
          && [12.0, 19.02, 24.0, 27.86].contains(where: { abs($0 - interval) < 0.52 }) {
          last = i
          tails += 1
        } else if frame.clarity > 0 && interval < 0.79 {
          last = i
          count += 1
          let delta = frame.pitch - center
          center += delta / Double(count)
          variation += delta * (frame.pitch - center)
          clarity += frame.clarity
          peak = max(peak, frame.rms)
        }
        i += 1
      }
      i = last + 1
      guard count >= 5, (count + tails) * 2 >= last - first + 1 else { continue }
      // Recover a short unpitched pick transient while keeping rests intact.
      var attack = first
      while attack > max(0, first - 3) && frames[attack-1].rms >= gate && !frames[attack].attack {
        attack -= 1
      }
      let start = max(events.last?.end ?? 0, Double(attack) * period)
      let end = min(duration, Double(last + 1) * period)
      let strength = 108 + 30 * log10(max(1e-6, peak) / 0.3)
      let spread = sqrt(max(0, variation / Double(count)))
      let confidence = clarity / Double(count) * (1 - 0.45 * min(1, spread))
      guard confidence >= 0.73, count >= 10 || confidence >= 0.78 else { continue }
      guard events.count < limit else { return [] }
      events.append(Event(start: start, duration: end - start, pitch: Int(center.rounded()),
        velocity: max(1, min(127, Int(strength.rounded()))), confidence: confidence))
    }
    return events
  }
}
