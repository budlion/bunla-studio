#if os(macOS)
import CoreAudio
import Foundation

/// No Core Audio objects, process taps, audio units, or system settings.
@main enum PlaybackBusCheck3 {
  private final class Output {
    let mixer: PlaybackBusMixer3
    let buffers: UnsafeMutableAudioBufferListPointer
    let channels, frames: Int
    let rate: Double
    private let storage: UnsafeMutablePointer<Float>

    init(rate: Double = 48_000, channels: Int = 6, frames: Int = 128) {
      self.frames = frames
      self.channels = channels
      self.rate = rate
      mixer = PlaybackBusMixer3(channels: channels, rate: rate)
      storage = .allocate(capacity: frames * channels)
      storage.initialize(repeating: .nan, count: frames * channels)
      buffers = AudioBufferList.allocate(maximumBuffers: channels)
      buffers.unsafeMutablePointer.pointee.mNumberBuffers = UInt32(channels)
      for i in 0..<channels {
        buffers[i] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(frames * 4),
          mData: storage + frames * i)
      }
    }

    deinit {
      storage.deallocate()
      free(buffers.unsafeMutablePointer)
    }

    func connect(_ pairs: [Int], rate inputRate: Double = 48_000, gate: PlaybackBusGate3 = PlaybackBusGate3(),
                 limited: Bool = true) -> PlaybackBusPipe3 {
      let pipe = PlaybackBusPipe3(gate: gate, pairs: pairs, inputRate: inputRate, outputRate: rate)
      let gains = Dictionary(uniqueKeysWithValues: pairs.map { ($0, SIMD2<Float>(repeating: 1)) })
      precondition(mixer.attach(pipe, trims: gains, limiter: limited))
      return pipe
    }

    func render() {
      storage.update(repeating: .nan, count: frames * channels)
      precondition(mixer.fill(buffers.unsafeMutablePointer, frames: frames) == noErr)
    }

    func verify(_ channel: Int, _ expected: Float, tolerance: Float = 0.00001) {
      for i in 0..<frames {
        let sample = storage[channel * frames + i]
        precondition(sample.isFinite && abs(sample - expected) <= tolerance,
          "Expected \(expected) on channel \(channel), frame \(i), received \(sample)")
      }
    }
  }

  private static func feed(_ pipe: PlaybackBusPipe3, _ left: Float, _ right: Float, frames: Int = 128) {
    var l = [Float](repeating: left, count: frames), r = [Float](repeating: right, count: frames)
    l.withUnsafeMutableBufferPointer { a in
      r.withUnsafeMutableBufferPointer { b in
        precondition(pipe.fifo.push(a, b, generation: pipe.gate.generation()!))
      }
    }
  }

  private static func sum() {
    let destination = Output()
    let a = destination.connect([0, 1]), b = destination.connect([0])
    // Two individually legal apps exceed full scale together. Only one pair
    // should receive the linked ceiling; the second hears an untouched copy.
    for _ in 0..<4 {
      feed(a, 0.8, -0.4)
      feed(b, 0.8, -0.4)
      destination.render()
    }
    destination.verify(0, 0.89125094)
    destination.verify(1, -0.44562547)
    destination.verify(2, 0.8)
    destination.verify(3, -0.4)
    destination.verify(4, 0)
    destination.verify(5, 0)
    print("PASS Shared pair sums before linked limiting and leaves independent pairs untouched")
    destination.mixer.detach(a)
    destination.render()
    destination.verify(2, 0)
    destination.verify(3, 0)
    destination.mixer.detach(b)
    destination.render()
    for i in 0..<6 { destination.verify(i, 0) }
    print("PASS Detach removes every copy and clears unassigned output planes")

    let cancellation = Output()
    let hot = cancellation.connect([0]), inverse = cancellation.connect([0])
    for _ in 0..<4 {
      feed(hot, 1.75, -1.25)
      feed(inverse, -1.5, 1.25)
      cancellation.render()
    }
    cancellation.verify(0, 0.25)
    cancellation.verify(1, 0)
    print("PASS Opposite-polarity contributions cancel above unity without pre-sum clipping")
  }

  private static func controls() {
    let output = Output()
    let a = output.connect([0, 2], limited: false)
    output.mixer.setTrim(2, SIMD2(0.25, 0.125))
    for _ in 0..<7 {
      feed(a, 1.5, -0.75)
      output.render()
    }
    output.verify(0, 1)
    output.verify(1, -0.5)
    output.verify(4, 0.375)
    output.verify(5, -0.09375)
    output.mixer.setLimiter(true)
    output.render()
    output.verify(0, 0.89125094)
    output.verify(1, -0.44562547)
    print("PASS Device trim precedes the final ceiling and limiter toggling keeps the safety guard")
  }

  private static func gates() {
    let output = Output()
    let pipe = output.connect([0])
    for _ in 0..<6 { feed(pipe, 0.75, -0.5) }
    output.render()
    output.verify(0, 0.75)
    let before = mach_absolute_time()
    pipe.gate.setMuted(true)
    output.render()
    output.verify(0, 0)
    pipe.gate.setMuted(false)
    precondition(pipe.gate.generation(at: before - 1) == nil)
    // The first fresh publication can arrive before a read during mute.
    feed(pipe, -0.125, 0.25)
    output.render()
    output.verify(0, 0)
    for _ in 0..<3 { feed(pipe, -0.125, 0.25); output.render() }
    output.verify(0, -0.125)
    output.verify(1, 0.25)
    pipe.gate.retire()
    output.render()
    output.verify(0, 0)
    output.verify(1, 0)
    precondition(!pipe.gate.activate() && pipe.gate.generation() == nil)
    print("PASS Mute, activation and timestamp gates reject buffered audio and stale conversion history")
  }

  private static func clocks() {
    let first = Output(rate: 44_100, frames: 147)
    let second = Output(rate: 48_000, frames: 160)
    let gate = PlaybackBusGate3()
    let a = first.connect([0], rate: 44_100, gate: gate)
    let b = second.connect([1], rate: 44_100, gate: gate)
    for tick in 0..<600 {
      feed(a, 0.625, -0.125, frames: 147)
      feed(b, 0.625, -0.125, frames: 147)
      first.render()
      second.render()
      if tick > 5 {
        first.verify(0, 0.625)
        first.verify(1, -0.125)
        second.verify(0, 0)
        second.verify(2, 0.625)
        second.verify(3, -0.125)
      }
    }
    gate.setMuted(true)
    first.render()
    second.render()
    first.verify(0, 0)
    second.verify(2, 0)
    print("PASS One source supplies simultaneous 44.1/48 kHz clocks with a shared mute gate")
  }

  private static func limits() {
    let output = Output()
    let gains: [Int: SIMD2<Float>] = [0: .init(repeating: 1)]
    for pairs in [[], [0,0], [-1], [3], [Int.max]] {
      let pipe = PlaybackBusPipe3(gate: .init(), pairs: pairs, inputRate: 48_000, outputRate: 48_000)
      precondition(!output.mixer.attach(pipe, trims: gains, limiter: true))
    }
    precondition(output.mixer.fill(output.buffers.unsafeMutablePointer, frames: 8193) == kAudio_ParamError)
    let input = output.connect([0])
    precondition(!output.mixer.attach(input, trims: gains, limiter: true))
    for _ in 1..<PlaybackBusMixer3.maximumApps { _ = output.connect([0]) }
    let extra = PlaybackBusPipe3(gate: .init(), pairs: [0], inputRate: 48_000, outputRate: 48_000)
    precondition(!output.mixer.attach(extra, trims: gains, limiter: true))
    for _ in 0..<3 { feed(input, .infinity, .nan); output.render() }
    output.verify(0, 0)
    output.verify(1, 0)
    print("PASS Reject malformed pairs, duplicate or excess members and oversized callbacks, sanitize nonfinite samples")
  }

  static func main() {
    sum()
    controls()
    gates()
    clocks()
    limits()
  }
}
#endif
