#if os(macOS)
import AVFoundation
import os

/// Selection in the virtual send confirmation. Changing a route can change a
/// muted player into an independent, full-level source without changing its ID.
struct AudioShareReview3: Equatable {
  let patch: LoopPatch3
  let owners: [String: UUID]
  let passing: Set<String>
}

/// Immutable ownership decision for one Start. Never rediscover a routed
/// player through a recording tap or through ScreenCaptureKit.
struct AudioCapturePlan3: Sendable {
  let feeds: [String: PlaybackFeed3]
  let independent: Set<String>

  func inputs(playing: Set<String>) -> (taps: [String], scoped: [String]) {
    (independent.intersection(playing).sorted(), independent.subtracting(playing).sorted())
  }

  func prepare(_ mixer: LoopMixer3, failed: @escaping AppPlayback3.Failure) throws -> [PlaybackLink3] {
    try feeds.map { id, feed in
      let signal = LoopFault3(failed)
      let stream = try LoopInputStream3(sources: [.application(id, 0), .application(id, 1)],
        nativeCount: 2, rate: feed.rate, mixer: mixer, signal: signal)
      return PlaybackLink3(feed: feed, stream: stream, signal: signal)
    }
  }
}

struct PlaybackLink3: Sendable {
  let feed: PlaybackFeed3
  let stream: LoopInputStream3
  let signal: LoopFault3

  @MainActor func detach() {
    feed.detach(stream)
    signal.cancel()
  }
}

/// One feed per playback connection, one subscription per take. Only the
/// main actor mutates subscriptions. HAL may copy a slice or skip it, never
/// wait for a transition. All bus fan-out happens in the existing mixer.
final class PlaybackFeed3: Sendable {
  private struct State: Sendable {
    var rate = 0.0
    var stream: LoopInputStream3?
    var muted = false
    var generation: UInt64 = 0
    var floor: UInt64 = 0
  }

  private let state = OSAllocatedUnfairLock(initialState: State())
  var rate: Double { state.withLock { $0.rate } }

  /// Called once on the serial playback control queue before HAL starts.
  func configure(_ rate: Double) {
    state.withLock { $0.rate = rate }
  }

  @MainActor func attach(_ stream: LoopInputStream3) throws {
    let generation = try state.withLock { state -> UInt64 in
      guard state.stream == nil, state.rate > 0 else { throw Failure.invalid }
      return state.generation
    }
    stream.gate(generation)
    state.withLock { $0.stream = stream }
  }

  /// Acquiring the producer lock proves the previous copy has returned.
  @MainActor func detach(_ stream: LoopInputStream3) {
    state.withLock { if $0.stream === stream { $0.stream = nil } }
  }

  @MainActor func setMuted(_ muted: Bool) {
    let change = state.withLock { state -> (LoopInputStream3, UInt64)? in
      guard state.muted != muted else { return nil }
      state.muted = muted
      state.floor = mach_absolute_time()
      state.generation &+= 1
      guard let stream = state.stream else { return nil }
      state.stream = nil
      return (stream, state.generation)
    }
    guard let (stream, generation) = change else { return }
    // The mixer can be sealing frames. Never take its lock on HAL.
    stream.gate(generation)
    state.withLock { $0.stream = stream }
  }

  func offer(_ time: AudioTimeStamp, left: UnsafeMutableBufferPointer<Float>,
    right: UnsafeMutableBufferPointer<Float>
  ) {
    _ = state.withLockIfAvailableUnchecked { state in
      guard let stream = state.stream, time.mHostTime >= state.floor else { return }
      stream.receivePlayback(time, left: left, right: right,
        generation: state.generation, muted: state.muted)
    }
  }
}
#endif
