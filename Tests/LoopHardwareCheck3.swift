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

    private static func applicationInput(_ check: (Bool, String) throws -> Void) throws {
      for packed in [false, true] {
        let rate = packed ? 44100.0 : 48000.0
        let channels = [LoopSource3.application("fixture.player", 0), .application("fixture.player", 1)]
        var graph = LoopGraph3()
        let bus = graph.buses[0].id
        graph.cables = [LoopCable3(source: channels[0], bus: bus, pan: -1),
          LoopCable3(source: channels[1], bus: bus, pan: 1)]
        let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 400000,
          clock: { start + AVAudioTime.hostTime(forSeconds: 0.25) })
        mixer.begin(at: start)
        let signal = LoopFault3 { _ in }
        let stream = try LoopInputStream3(sources: channels, nativeCount: 2, rate: rate, mixer: mixer, signal: signal)
        let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: 2,
          interleaved: packed)!
        let frames = Int(rate / 5)
        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: UInt32(frames))!
        buffer.frameLength = UInt32(frames)
        for i in 0..<frames {
          buffer.floatChannelData![0][i * buffer.stride] = 0.25
          buffer.floatChannelData![packed ? 0 : 1][i * buffer.stride + (packed ? 1 : 0)] = -0.5
        }
        stream.receiveTap(timestamp(0), buffers: buffer.audioBufferList)
        stream.finish()
        guard let wav = try mixer.close().first?.wav else { throw Failure.invalid }
        let stereo = wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
        try check(!signal.cancelled && stereo.count == 24000 && (400..<9000).allSatisfy { i in
          abs(Int(stereo[i * 2]) - 8192) < 10 && abs(Int(stereo[i * 2 + 1]) + 16384) < 10
        }, "App-only capture preserves both channels across slot boundaries at \(Int(rate)) Hz")
        signal.cancel()
      }
    }

    private static func timestamp(_ seconds: Double) -> AudioTimeStamp {
      var value = AudioTimeStamp()
      value.mFlags = .hostTimeValid
      value.mHostTime = start + AVAudioTime.hostTime(forSeconds: seconds)
      return value
    }

    /// Two different clocks, both with an IN 2. The second interface arrives
    /// 25 ms late. Fan out its signal to the stereo mix and a separate stem.
    private static func simultaneousInputs(_ check: (Bool, String) throws -> Void) throws {
      let a = AudioPort3(id: "fixture.main", name: "Main", channels: 6, sampleRate: 44100)
      let b = AudioPort3(id: "fixture.usb", name: "USB", channels: 2, sampleRate: 96000)
      let mix = LoopBus3(name: "Mix"), stem = LoopBus3(name: "Second interface")
      var patch = LoopPatch3()
      patch.graph.device = a.id
      patch.graph.buses = [mix, stem]
      let original = patch.graph.inputSource(device: a.id, channel: 1)
      let second = patch.graph.inputSource(device: b.id, channel: 1)
      patch.connect(original, to: mix.id)
      patch.connect(second, to: mix.id)
      patch.connect(second, to: stem.id)
      for i in patch.graph.cables.indices { patch.graph.cables[i].pan = i == 1 ? 1 : -1 }
      patch.graph.setMix(.init(gainDB: -6.020599913), for: second)
      try patch.ready(inputs: [b, a], outputs: [], available: [])
      let graph = patch.graph
      let decoded = try JSONDecoder().decode(LoopPatch3.self, from: JSONEncoder().encode(patch))
      let legacy = try JSONDecoder().decode(LoopSource3.self, from: Data(#"{"input":{"_0":1}}"#.utf8))
      try check(decoded == patch && original == legacy && second == .interface(b.id, 1)
        && graph.hardwareInputs == [a.id: [original], b.id: [second]],
        "Legacy channel identity and two same-numbered inputs survive preset round trip and fan-out")
      var bad = patch
      bad.connect(.interface(a.id, 1), to: mix.id)
      try check((try? bad.validate()) == nil, "A second spelling of a primary input is rejected")
      let short = AudioPort3(id: b.id, name: b.name, channels: 1)
      try check((try? patch.ready(inputs: [a], outputs: [], available: [])) == nil
        && (try? patch.ready(inputs: [a, short], outputs: [], available: [])) == nil,
        "A missing or shortened secondary interface cannot borrow the primary's channels")
      bad = patch
      bad.graph.output = b.id
      bad.graph.buses[0].monitor = true
      try check((try? bad.ready(inputs: [a, b], outputs: [b], available: [])) == nil,
        "A monitor cannot return through a second connected interface")
      let send = LoopPublish3(bus: mix.id, excluding: "fixture.call")
      try send.validate(patch, inputs: [a, b])
      var loop = b
      loop.labels = ["Mic", "Loopback L"]
      bad = patch
      bad.connect(.interface(VirtualBus3.uid, 0), to: stem.id)
      try check((try? send.validate(patch, inputs: [a, loop])) == nil
        && (try? send.validate(bad, inputs: [a, b])) == nil,
        "Secondary hardware and virtual returns cannot feed back into the shared mix")

      let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 400000,
        clock: { start + AVAudioTime.hostTime(forSeconds: 0.25) })
      mixer.begin(at: start)
      let fault = DispatchSemaphore(value: 0)
      let signal = LoopFault3 { _ in fault.signal() }
      let firstStream = try LoopInputStream3(sources: graph.hardwareInputs[a.id]!, nativeCount: a.channels,
        rate: a.sampleRate, mixer: mixer, signal: signal)
      let secondStream = try LoopInputStream3(sources: graph.hardwareInputs[b.id]!, nativeCount: b.channels,
        rate: b.sampleRate, mixer: mixer, signal: signal)
      let main = source(a.channels, rate: 44100, frames: 8820)
      let usb = source(b.channels, rate: 96000, frames: 19200)
      usb.floatChannelData![1].update(repeating: -0.75, count: 19200)
      try check(secondStream.receive(timestamp(0.025), frames: 19200, buffers: usb.audioBufferList) == noErr
        && firstStream.receive(timestamp(0), frames: 8820, buffers: main.audioBufferList) == noErr,
        "Two independent rate converters accept synthetic inputs out of callback order")
      firstStream.finish()
      secondStream.finish()
      let takes = try mixer.close()
      guard takes.count == 2 else { throw Failure.invalid }
      let pair = takes[0].wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
      let solo = takes[1].wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
      try check(pair.count == 24000 && solo.count == pair.count && (0..<12000).allSatisfy { i in
        guard pair[2*i+1] == solo[2*i], solo[2*i+1] == 0 else { return false }
        if (128..<9472).contains(i) && abs(Int(pair[2*i]) - 8192) > 30 { return false }
        if (1328..<10672).contains(i) && abs(Int(pair[2*i+1]) + 12288) > 30 { return false }
        return (i >= 1200 || pair[2*i+1] == 0) && (i < 9728 || pair[2*i] == 0)
      } && fault.wait(timeout: .now()) == .timedOut,
        "44.1 and 96 kHz IN 2 stay isolated and host-aligned at 48 kHz with independent trims")
    }

    /// A device can request consecutive buffers before the host clock advances.
    private static func monitorClock(_ check: (Bool, String) throws -> Void) throws {
      final class Clock: @unchecked Sendable { var frame = 3840 }
      let clock = Clock()
      let bus = LoopBus3(name: "Cue", monitor: true, record: false)
      let graph = LoopGraph3(buses: [bus], cables: [
        LoopCable3(source: .input(0), bus: bus.id, pan: -1)
      ])
      let mix = try LoopMixer3(graph: graph, seconds: 1, bytes: 0, publishedBus: bus.id,
        clock: { timestamp(Double(clock.frame) / 48000).mHostTime })
      mix.begin(at: start)
      let ramp = (1...3840).map { Float($0) / 8192 }
      ramp.withUnsafeBufferPointer { mix.push(.input(0), host: start, samples: $0) }
      var left = [Float](repeating: .nan, count: 480), right = left
      func pull(_ shared: Bool) -> [Float] {
        left.withUnsafeMutableBufferPointer { l in
          right.withUnsafeMutableBufferPointer { r in
            if shared { mix.publish(left: l, right: r) } else { mix.listen(left: l, right: r) }
          }
        }
        return left
      }
      let first = Array(ramp.prefix(960))
      try check(pull(false) + pull(false) == first && pull(true) + pull(true) == first,
        "Adjacent pulls stay contiguous with independent monitor and send cursors")
      var silent = true
      for _ in 0..<16 {
        for shared in [false, true] {
          if pull(shared).contains(where: { $0 != 0 }) { silent = false }
        }
      }
      clock.frame += 480
      let next = Array(ramp[960..<1440])
      try check(pull(false) == next && pull(true) == next,
        "Monitor and shared send resume at the next frame after a stalled clock")
      try check(silent, "Excess pulls wait for host time without replaying stale audio")
      clock.frame += 479
      let early = pull(false)
      clock.frame += 481
      try check(early == Array(ramp[1440..<1919]) + [0] && pull(false) == Array(ramp[1919..<2399]),
        "A one-frame overrun pads only the missing sample and preserves the next buffer")
    }

    static func run(_ check: (Bool, String) throws -> Void) throws {
      try applicationInput(check)
      try simultaneousInputs(check)
      try monitorClock(check)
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
        try check(input.receive(timestamp(0.24), frames: Int(block.frameLength), buffers: block.audioBufferList)
          == kAudio_ParamError, "CR8 · a late \(rate) Hz callback cannot enqueue after the stream is sealed")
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
