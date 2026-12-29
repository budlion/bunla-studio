#if os(macOS)
import CoreAudio
import Foundation
import os

/// Allocated on the playback control queue. Each callback has its own planes.
final class PlaybackBusPlanes3: @unchecked Sendable {
  static let capacity = 8192
  let left = UnsafeMutablePointer<Float>.allocate(capacity: capacity)
  let right = UnsafeMutablePointer<Float>.allocate(capacity: capacity)
  deinit { left.deallocate(); right.deallocate() }

  func planes(_ count: Int) -> (UnsafeMutableBufferPointer<Float>, UnsafeMutableBufferPointer<Float>) {
    (.init(start: left, count: count), .init(start: right, count: count))
  }
}

/// One gate per app, shared by every copy. The consumer also checks the
/// generation, so a paused source cannot leave audible data after a mute.
final class PlaybackBusGate3: Sendable {
  private struct State: Sendable {
    var active: Bool
    var retired = false
    var muted = false
    var floor: UInt64 = 0
    var generation: UInt64 = 0
    var readers = [Reader]()

    mutating func advance() {
      floor = mach_absolute_time()
      generation &+= 1
      let next = active && !muted ? generation : nil
      for reader in readers { reader.value.withLock { $0 = next } }
    }
  }

  // Independent physical clocks can fire simultaneously. They must never
  // contend with each other or the producer for the mute snapshot.
  struct Reader: Sendable {
    fileprivate let value: OSAllocatedUnfairLock<UInt64?>
    func generation() -> UInt64? { value.withLockIfAvailable { $0 } ?? nil }
  }

  func reader() -> Reader {
    state.withLock {
      let reader = Reader(value: OSAllocatedUnfairLock(initialState: $0.active && !$0.muted ? $0.generation : nil))
      $0.readers.append(reader)
      return reader
    }
  }
  private let state: OSAllocatedUnfairLock<State>

  init(active: Bool = true) {
    state = OSAllocatedUnfairLock(initialState: State(active: active))
  }

  func activate() -> Bool {
    state.withLock {
      guard !$0.retired else { return false }
      $0.active = true
      $0.advance()
      return true
    }
  }

  // A fault can beat the start completion on the main actor. A late
  // completion must never reopen a failed or explicitly cancelled route.
  func retire() {
    state.withLock {
      guard !$0.retired else { return }
      $0.retired = true
      $0.active = false
      $0.advance()
    }
  }

  func setMuted(_ muted: Bool) {
    state.withLock {
      guard muted != $0.muted else { return }
      $0.muted = muted
      $0.advance()
    }
  }

  func generation(at time: UInt64 = .max) -> UInt64? {
    state.withLockIfAvailable { $0.active && !$0.muted && time >= $0.floor ? $0.generation : nil } ?? nil
  }
}

/// One tap producer and one physical clock. If an app feeds two pairs of the
/// same device they share this single read, including its conversion phase.
final class PlaybackBusPipe3: Sendable {
  let gate: PlaybackBusGate3
  let reader: PlaybackBusGate3.Reader
  let fifo: IsolatedPlaybackBuffer3
  let pairs: [Int]

  init(gate: PlaybackBusGate3, pairs: [Int], inputRate: Double, outputRate: Double) {
    self.gate = gate
    reader = gate.reader()
    self.pairs = pairs
    fifo = IsolatedPlaybackBuffer3(inputRate: inputRate, outputRate: outputRate)
  }
}

/// One renderer per physical output, one linked stereo envelope per pair.
/// Membership changes only on the control queue. The callback never waits,
/// allocates sample storage, traverses a dictionary, or releases an old route.
final class PlaybackBusMixer3: @unchecked Sendable {
  static let maximumApps = 8
  static let maximumDestinations = 4
  private final class Pair {
    let index: Int
    var trim, target: SIMD2<Float>
    var remaining = 0
    var envelope: Float = 1
    init(index: Int, trim: SIMD2<Float>) {
      self.index = index
      self.trim = trim
      target = trim
    }
  }
  private let lock = OSAllocatedUnfairLock()
  private var inputs = [PlaybackBusPipe3]()
  private var pairs = [Pair]()
  private var ceiling: Float = 1
  private let channels, ramp: Int
  private let scratch = PlaybackBusPlanes3()
  private let recovery: Float

  init(channels: Int, rate: Double) {
    self.channels = channels
    ramp = Int(rate * 0.008)
    recovery = Float(1 - exp(-1 / (rate * 0.05)))
  }

  func attach(_ pipe: PlaybackBusPipe3, trims: [Int: SIMD2<Float>], limiter: Bool) -> Bool {
    lock.withLock {
      guard inputs.count < Self.maximumApps, !inputs.contains(where: { $0 === pipe }),
        (1...Self.maximumDestinations).contains(pipe.pairs.count),
        Set(pipe.pairs).count == pipe.pairs.count,
        pipe.pairs.allSatisfy({ (0..<48).contains($0) && $0 * 2 + 1 < channels && trims[$0] != nil })
      else { return false }
      for index in pipe.pairs where !pairs.contains(where: { $0.index == index }) {
        pairs.append(Pair(index: index, trim: trims[index]!))
      }
      inputs.append(pipe)
      ceiling = limiter ? 0.89125094 : 1
      return true
    }
  }

  /// After this returns no in-flight callback still holds a detached pipe.
  func detach(_ pipe: PlaybackBusPipe3) {
    lock.withLock {
      inputs.removeAll { $0 === pipe }
      pairs.removeAll { pair in !inputs.contains { $0.pairs.contains(pair.index) } }
    }
  }

  func setLimiter(_ enabled: Bool) {
    lock.withLock { ceiling = enabled ? 0.89125094 : 1 }
  }

  func setTrim(_ index: Int, _ target: SIMD2<Float>) {
    lock.withLock {
      guard let pair = pairs.first(where: { $0.index == index }), pair.target != target else { return }
      pair.target = target
      pair.remaining = ramp
    }
  }

  func fill(_ data: UnsafeMutablePointer<AudioBufferList>, frames: Int) -> OSStatus {
    let buffers = UnsafeMutableAudioBufferListPointer(data)
    guard (1...PlaybackBusPlanes3.capacity).contains(frames), buffers.count == channels else {
      return kAudio_ParamError
    }
    for i in 0..<channels {
      let plane = buffers[i]
      guard plane.mNumberChannels == 1, plane.mDataByteSize >= frames * 4,
            let p = plane.mData, Int(bitPattern: p) % 4 == 0 else { return kAudio_ParamError }
      memset(p, 0, frames * 4)
    }
    guard lock.lockIfAvailable() else { return noErr }
    defer { lock.unlock() }
    let (l, r) = scratch.planes(frames)
    for pipe in inputs {
      guard let generation = pipe.reader.generation() else { continue }
      guard pipe.fifo.pull(l, r, generation: generation) else { return kAudio_ParamError }
      for index in pipe.pairs {
        let a = buffers[2 * index].mData!.assumingMemoryBound(to: Float.self)
        let b = buffers[2 * index + 1].mData!.assumingMemoryBound(to: Float.self)
        guard a != b else { return kAudio_ParamError }
        for i in 0..<frames {
          a[i] += l[i]
          b[i] += r[i]
        }
      }
    }
    // Trim and limit *once* on the complete physical sum, after resampling.
    // Keep the stereo image and the 0 dBFS safety guard when Limiter is off.
    for pair in pairs {
      let a = buffers[2 * pair.index].mData!.assumingMemoryBound(to: Float.self)
      let b = buffers[2 * pair.index + 1].mData!.assumingMemoryBound(to: Float.self)
      for i in 0..<frames {
        if pair.remaining > 0 {
          pair.trim += (pair.target - pair.trim) / Float(pair.remaining)
          pair.remaining -= 1
        }
        let x = a[i] * pair.trim.x, y = b[i] * pair.trim.y
        guard x.isFinite, y.isFinite else { a[i] = 0; b[i] = 0; continue }
        let peak = max(abs(x), abs(y))
        let recovered = pair.envelope + (1 - pair.envelope) * recovery
        pair.envelope = min(peak > ceiling ? ceiling / peak : 1, recovered)
        a[i] = x * pair.envelope
        b[i] = y * pair.envelope
      }
    }
    return noErr
  }
}
#endif
