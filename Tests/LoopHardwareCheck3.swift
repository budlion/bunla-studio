#if os(macOS)
  import AVFoundation

  /// Generated planar PCM only. No device enumeration, prompts or audio engines.
  struct LoopHardwareCheck3 {
    private static let start = AVAudioTime.hostTime(forSeconds: 100)
    private static func source(_ count: Int, rate: Int, frames: Int) -> AVAudioPCMBuffer {
      let layout = AVAudioChannelLayout(
        layoutTag: kAudioChannelLayoutTag_DiscreteInOrder | UInt32(count))!
      let format = AVAudioFormat(standardFormatWithSampleRate: Double(rate), channelLayout: layout)
      let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: UInt32(frames))!
      buffer.frameLength = UInt32(frames)
      for plane in 0..<count {
        let value: Float = plane == 1 ? 0.25 : plane == 5 ? -0.5 : 0.85
        buffer.floatChannelData![plane].update(repeating: value, count: frames)
      }
      return buffer
    }

    private static func timestamp(_ seconds: Double) -> AudioTimeStamp {
      var value = AudioTimeStamp()
      value.mFlags = .hostTimeValid
      value.mHostTime = start + AVAudioTime.hostTime(forSeconds: seconds)
      return value
    }

    static func run(_ check: (Bool, String) throws -> Void) throws {
      let bus = LoopBus3(name: "Test")
      var graph = LoopGraph3(buses: [bus], cables: [
        LoopCable3(source: .input(1), bus: bus.id, pan: -1),
        LoopCable3(source: .input(5), bus: bus.id, pan: 1),
      ])
      let fault = DispatchSemaphore(value: 0)
      for rate in [44100, 48000, 96000] {
        let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 200000,
          clock: { start + AVAudioTime.hostTime(forSeconds: 0.25) })
        mixer.begin(at: start)
        let signal = LoopFault3 { _ in fault.signal() }
        let input = try LoopInputStream3(channels: [1, 5], nativeCount: 6,
          rate: Double(rate), mixer: mixer, signal: signal)
        let block = source(6, rate: rate, frames: 1571)
        var index = 0
        while index < rate / 5 {
          let n = min(1571, rate / 5 - index)
          block.frameLength = UInt32(n)
          let host = timestamp(0.025 + Double(index) / Double(rate))
          guard input.receive(host, frames: n, buffers: block.audioBufferList) == noErr
          else { throw OpusError("Hardware test failed to enqueue a synthetic buffer.") }
          index += n
        }
        input.finish()
        let takes = try mixer.close()
        try check(takes.count == 1 && takes[0].wav.count == 44 + 12000 * 4,
          "\(rate) Hz hardware input yields a 48 kHz stereo WAV")
        let pcm = takes[0].wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
        try check(pcm.prefix(2400).allSatisfy { $0 == 0 } && pcm.suffix(2300).allSatisfy { $0 == 0 },
          "\(rate) Hz hardware preserves the 25 ms start and end gaps")
        let correct = (1248..<10752).allSatisfy { i in
          abs(Int(pcm[2 * i]) - 8192) < 30 && abs(Int(pcm[2 * i + 1]) + 16384) < 30
        }
        try check(correct, "\(rate) Hz IN 2 and IN 6 stay isolated through uneven blocks and converter drain")
        try check(fault.wait(timeout: .now()) == .timedOut, "\(rate) Hz conversion did not interrupt")
      }
      // A discontinuity must not relocate previously buffered samples into the gap.
      let gapMixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 200000,
        clock: { start + AVAudioTime.hostTime(forSeconds: 0.25) })
      gapMixer.begin(at: start)
      let gapSignal = LoopFault3 { _ in fault.signal() }
      let gapInput = try LoopInputStream3(channels: [1], nativeCount: 6, rate: 44100,
        mixer: gapMixer, signal: gapSignal)
      let packet = source(6, rate: 44100, frames: 2205)
      for offset in [0.0, 0.1] {
        guard gapInput.receive(timestamp(offset), frames: 2205,
          buffers: packet.audioBufferList) == noErr else { throw Failure.invalid }
      }
      gapInput.finish()
      let gap = try gapMixer.close()[0].wav.dropFirst(44).withUnsafeBytes {
        Array($0.bindMemory(to: Int16.self))
      }
      try check(gap[4700] > 8000 && gap[9800] > 8000 && gap[4900..<9600].allSatisfy { $0 == 0 },
        "A hardware gap preserves the isolated 44.1 kHz source on each side of the silence")
      let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 200000)
      let signal = LoopFault3 { _ in fault.signal() }
      let stream = try LoopInputStream3(channels: [1, 5], nativeCount: 6, rate: 48000,
        mixer: mixer, signal: signal)
      let wrong = source(4, rate: 48000, frames: 512)
      let invalid = stream.receive(timestamp(0), frames: 512, buffers: wrong.audioBufferList)
      try check(invalid == kAudio_ParamError && fault.wait(timeout: .now() + 2) == .success,
        "A changed interface layout interrupts the take")
      let restored = source(6, rate: 48000, frames: 512)
      try check(stream.receive(timestamp(0.1), frames: 512, buffers: restored.audioBufferList)
        == kAudio_ParamError, "A failed input cannot resume under the same session")
      signal.report()
      try check(fault.wait(timeout: .now() + 0.05) == .timedOut, "A route fault fires once")
      stream.finish()

      graph.cables = [LoopCable3(source: .application("test", 0), bus: bus.id, pan: -1)]
      var monitored = graph
      monitored.buses[0].monitor = true
      let cue = try LoopMixer3(graph: monitored, seconds: 1, bytes: 200000,
        clock: { start + AVAudioTime.hostTime(forSeconds: 0.08) })
      cue.begin(at: start)
      let samples = [Float](repeating: 0.25, count: 1024)
      samples.withUnsafeBufferPointer { cue.push(.application("test", 0), host: start, samples: $0) }
      let cueSignal = LoopFault3 { _ in fault.signal() }
      let output = source(2, rate: 48000, frames: 128)
      func listen() -> Bool {
        LoopHardware3.monitor(output.mutableAudioBufferList, frames: 128, mixer: cue,
          signal: cueSignal) == noErr
      }
      try check(listen() && output.floatChannelData![0][0] == 0.25 && output.floatChannelData![1][0] == 0,
        "An app-only cue renders the monitor bus to planar stereo without a microphone")
      cueSignal.cancel()
      try check(listen() && output.floatChannelData![0][0] == 0 && output.floatChannelData![1][0] == 0,
        "A stopped monitor silences pending output callbacks")
      let appMixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 200000)
      let adapter = LoopHardware3()
      try adapter.start(graph, mixer: appMixer) { _ in fault.signal() }
      adapter.stop()
      adapter.stop()
      try check(fault.wait(timeout: .now()) == .timedOut, "An unmonitored app-only graph skips hardware")
    }
  }
#endif
