#if os(macOS)
import Darwin
import os

/// One serial tap producer and one serial output consumer. The two small locks
/// publish cursors only. A failed try-lock delays publication by a callback.
/// Neither side touches the other side's uncommitted storage.
final class IsolatedPlaybackBuffer3: @unchecked Sendable {
  private struct Head: Sendable {
    var end = 0
    var block = 0
    var generation: UInt64 = 0
    var floor = 0
  }

  private let head = OSAllocatedUnfairLock(initialState: Head())
  private let tail = OSAllocatedUnfairLock(initialState: 0)
  private let data: UnsafeMutablePointer<SIMD2<Float>>
  private let mask: Int
  private let ratio, outputRate: Double
  private let radius: Int
  private let table: [Float]
  private static let phases = 512

  // Producer-owned.
  private var written = 0
  private var freeBefore = 0
  private var generation: UInt64 = 0
  private var floor = 0
  // Consumer-owned.
  private var seen = Head()
  private var read = 0
  private var historyStart = 0
  private var phase = 0.0
  private var running = false
  private var idle = 0.0
  private var deviation = 0.0

  init(inputRate: Double, outputRate: Double) {
    precondition((32_000...192_000).contains(inputRate) && (32_000...192_000).contains(outputRate))
    let step = inputRate / outputRate
    ratio = step
    self.outputRate = outputRate
    var capacity = 32768
    // Startup needs up to 2.5 quanta plus another whole transfer, history
    // and filter lookahead when the output clock is slower than the tap.
    while Double(capacity) < 3.5 * max(8192 * step, 8192) + 256 { capacity *= 2 }
    mask = capacity - 1
    data = .allocate(capacity: capacity)
    data.initialize(repeating: .zero, count: capacity)

    // Windowed sinc, normalized for DC. Extend the kernel when downsampling.
    // Generate it once on the control queue, never inside either callback.
    let half = Int(ceil(12 * max(1, step)))
    radius = half
    let cutoff = step > 1 ? 0.94 / step : 1
    var coefficients = [Float]()
    coefficients.reserveCapacity((Self.phases + 1) * half * 2)
    for bin in 0...Self.phases {
      let first = coefficients.count
      var sum = 0.0
      for k in (1 - half)...half {
        let x = Double(k) - Double(bin) / Double(Self.phases)
        let sinc = x == 0 ? cutoff : sin(Double.pi * x * cutoff) / (Double.pi * x)
        let value = sinc * (0.5 + 0.5 * cos(Double.pi * x / Double(half)))
        coefficients.append(Float(value))
        sum += value
      }
      for i in first..<coefficients.count { coefficients[i] /= Float(sum) }
    }
    table = coefficients
  }

  deinit {
    data.deinitialize(count: mask + 1)
    data.deallocate()
  }

  /// Overflow is terminal. The owner must retire this route on false.
  func push(_ l: UnsafeMutableBufferPointer<Float>, _ r: UnsafeMutableBufferPointer<Float>,
            generation: UInt64 = 0) -> Bool {
    guard l.count == r.count, (1...8192).contains(l.count) else { return false }
    if let cursor = tail.withLockIfAvailable({ $0 }) { freeBefore = cursor }
    guard written - freeBefore + l.count <= mask + 1 else { return false }
    if generation != self.generation {
      self.generation = generation
      floor = written
    }
    for i in l.indices {
      data[(written + i) & mask] = SIMD2(l[i].isFinite ? l[i] : 0, r[i].isFinite ? r[i] : 0)
    }
    written += l.count
    let publication = Head(end: written, block: l.count, generation: generation, floor: floor)
    _ = head.withLockIfAvailable { $0 = publication }
    return true
  }

  /// Startup or a lost input produces a silent block. Re-prime with new data.
  func pull(_ l: UnsafeMutableBufferPointer<Float>, _ r: UnsafeMutableBufferPointer<Float>,
            generation: UInt64 = 0) -> Bool {
    guard l.count == r.count, (1...8192).contains(l.count) else { return false }
    let nominal = Double(l.count) * ratio
    let last = seen.end
    if let latest = head.withLockIfAvailable({ $0 }) { seen = latest }
    // Neither an old queue nor its interpolation history may replay across
    // a mute edge. The writer publishes the new floor along with its cursor.
    if seen.generation != generation || historyStart < seen.floor {
      read = seen.generation == generation ? seen.floor : seen.end
      historyStart = read
      running = false
      phase = 0
      deviation = 0
      idle = 0
      _ = tail.withLockIfAvailable { $0 = read }
      if seen.generation != generation {
        l.update(repeating: 0)
        r.update(repeating: 0)
        return true
      }
    }
    idle = last == seen.end ? idle + nominal : 0
    let available = Double(seen.end - read)
    let quantum = max(nominal, Double(seen.block))
    // Keep room for one complete callback arriving late plus the filter lookahead.
    let target = (nominal + quantum * 1.5 + Double(radius)).rounded()
    // Smooth scheduling jitter over 100 ms. Bound pitch correction to 0.2%.
    // A whole input callback can arrive at once, even at equal clock speeds.
    let deadband = max(2, quantum * 0.5)
    let smoothing = min(1, Double(l.count) / (0.1 * outputRate))
    let error = available - target
    let next = deviation + (error - deviation) * smoothing
    let offset = next - min(deadband, max(-deadband, next))
    let step = ratio * (1 + min(0.002, max(-0.002, offset / quantum * 0.008)))
    let needed = (phase + Double(l.count - 1) * step).rounded(.down) + Double(radius + 1)
    if (!running && available < target) || available < needed {
      l.update(repeating: 0)
      r.update(repeating: 0)
      if running || idle >= 2 * quantum {
        read = seen.end
        historyStart = read
        deviation = 0
        phase = 0
        running = false
      }
      _ = tail.withLockIfAvailable { $0 = max(historyStart, read - radius) }
      return true
    }
    running = true
    deviation = next
    for i in l.indices {
      let position = phase + Double(i) * step
      let base = read + Int(position)
      let fraction = position - Double(Int(position))
      let bin = Int(fraction * Double(Self.phases) + 0.5)
      let pair: SIMD2<Float>
      if bin == 0 && ratio <= 1 {
        pair = data[base & mask]
      } else {
        var sum = SIMD2<Float>.zero
        let first = bin * radius * 2
        for k in 0..<(radius * 2) {
          let frame = max(historyStart, base + 1 - radius + k)
          sum += data[frame & mask] * table[first + k]
        }
        pair = sum
      }
      l[i] = pair.x
      r[i] = pair.y
    }
    let advanced = phase + step * Double(l.count)
    read += Int(advanced)
    phase = advanced - Double(Int(advanced))
    _ = tail.withLockIfAvailable { $0 = max(historyStart, read - radius) }
    return true
  }
}
#endif
