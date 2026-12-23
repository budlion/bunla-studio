#if os(macOS)
import AVFoundation

/// Offline host timestamps. No microphone, installed applications or system audio.
enum LoopMixerCheck3 {
  private static func stamp(_ frame: Int) -> UInt64 {
    AVAudioTime.hostTime(forSeconds: 12 + Double(frame) / 48000)
  }
  private final class Clock: @unchecked Sendable {
    var frame = 0
    func now() -> UInt64 { stamp(frame) }
  }
  private static func push(_ mixer: LoopMixer3, _ source: LoopSource3, _ frame: Int, _ samples: [Float]) {
    samples.withUnsafeBufferPointer { mixer.push(source, host: stamp(frame), samples: $0) }
  }
  private static func value(_ file: Data, _ frame: Int, _ channel: Int) -> Float {
    let i = 44 + 4 * frame + channel * 2
    guard file.count >= i + 2 else { return .nan }
    return Float(Int16(bitPattern: UInt16(file[i]) | UInt16(file[i+1]) << 8)) / 32767
  }
  private static func monitor(_ mixer: LoopMixer3, _ count: Int) -> ([Float], [Float]) {
    var left = [Float](repeating: .nan, count: count), right = left
    left.withUnsafeMutableBufferPointer { l in
      right.withUnsafeMutableBufferPointer { r in mixer.listen(left: l, right: r) }
    }
    return (left, right)
  }

  private static func virtualFeed(_ check: (Bool, String) throws -> Void) throws {
    let clock = Clock(), mic = LoopSource3.input(0), track = LoopSource3.application("test.lesson", 1)
    let call = LoopBus3(name: "Call", record: false)
    let reference = LoopBus3(name: "Cue", monitor: true, record: false)
    var graph = LoopGraph3()
    graph.buses = [call, reference]
    graph.cables = [
      LoopCable3(source: mic, bus: call.id, pan: -1),
      LoopCable3(source: track, bus: call.id, pan: 1),
      LoopCable3(source: track, bus: reference.id, pan: -1)
    ]
    let mix = try LoopMixer3(graph: graph, seconds: 1, bytes: 0, publishedBus: call.id, clock: { clock.now() })
    func receive() -> [Float] {
      var l = [Float](repeating: .nan, count: 2), r = l
      l.withUnsafeMutableBufferPointer { left in
        r.withUnsafeMutableBufferPointer { right in mix.publish(left: left, right: right) }
      }
      return l + r
    }
    try check(receive() == [0,0,0,0], "No shared audio before explicit start")
    mix.begin(at: stamp(0))
    push(mix, mic, 0, [0.125,0.25])
    push(mix, track, 0, [-0.25,-0.5])
    clock.frame = 3840
    let local = monitor(mix, 2)
    try check(local.0 == [-0.25,-0.5] && local.1 == [0,0] && receive() == [0.125,0.25,-0.25,-0.5],
      "Virtual feed has an independent stereo cursor and excludes the monitor")
    push(mix, mic, 2, [0.4,0.3])
    graph.buses[0].muted = true
    mix.update(graph)
    try check(receive() == [0,0,0,0], "Virtual feed honors bus mute")
    graph.buses[0].muted = false
    mix.update(graph)
    push(mix, mic, 4, [0.4,0.3])
    clock.frame = 5000
    mix.stopReceiving()
    try check(receive() == [0,0,0,0], "Stop immediately silences a pending virtual feed")
    let takes = try mix.close()
    try check(takes.isEmpty, "Publishing without a recording creates no WAV")
    graph.buses.removeLast()
    graph.cables.removeLast()
    let only = try LoopMixer3(graph: graph, seconds: 900, bytes: 0, publishedBus: call.id, clock: { clock.now() })
    only.begin(at: stamp(0))
    clock.frame = 901 * 48000
    try check(!only.status().full && (try? LoopMixer3(graph: graph, seconds: 900, bytes: 0, publishedBus: UUID())) == nil,
      "Virtual-only streaming stays live past the recording limit and rejects unknown buses")
  }

  private static func continuousMonitoring(_ check: (Bool, String) throws -> Void) throws {
    let clock = Clock(), input = LoopSource3.input(0)
    let bus = LoopBus3(name: "Headphones", monitor: true, record: false)
    let graph = LoopGraph3(buses: [bus], cables: [LoopCable3(source: input, bus: bus.id, pan: -1)])
    let mixer = try LoopMixer3(graph: graph, seconds: 900, bytes: 0, clock: { clock.now() })
    mixer.begin(at: stamp(0))
    push(mixer, input, 0, [0.25])
    clock.frame = 3840
    try check(monitor(mixer, 1).0 == [0.25], "Monitor-only playback starts without WAV capacity")
    let late = 901 * 48000
    push(mixer, input, late, [-0.5, 0.75])
    clock.frame = late + 3840
    let state = mixer.status()
    try check(!state.full && state.elapsed > 901 && monitor(mixer, 1).0 == [-0.5],
      "At 901 seconds monitor-only playback delivers fresh samples and has no recording limit")
    mixer.stopReceiving()
    let muted = monitor(mixer, 1).0
    let files = try mixer.close()
    try check(muted == [0] && files.isEmpty, "Stop cuts monitoring immediately without a WAV")
    let brief = try LoopMixer3(graph: graph, seconds: 900, bytes: 0, clock: { clock.now() })
    brief.begin(at: stamp(clock.frame))
    brief.stopReceiving()
    try check((try? brief.close())?.isEmpty == true, "Immediate monitor-only Stop needs no minimum take length")
  }

  private static func limits(_ check: (Bool, String) throws -> Void) throws {
    let budget = 96 * 1024 * 1024
    for count in [1, 4, 8] {
      let frames = (budget / count - 44) / 4
      try check(LoopMixer3.recordingFrames(armed: count, seconds: 900, bytes: budget * 2) == frames
        && LoopMixer3.recordingDuration(armed: count, seconds: 900, bytes: budget) == Double(frames) / 48000,
        "\(count) armed buses share 96 MiB, accounting for each stereo WAV header and whole frames")
    }
    let bytes = 4 * (44 + 4800 * 4)
    try check(LoopMixer3.recordingDuration(armed: 4, seconds: 900, bytes: bytes) == 0.1
      && LoopMixer3.recordingDuration(armed: 4, seconds: 900, bytes: bytes - 1) == 0
      && LoopMixer3.recordingDuration(armed: 1, seconds: 0.25, bytes: budget) == 0.25
      && LoopMixer3.recordingDuration(armed: 0, seconds: 0, bytes: 0) == nil,
      "The tighter timeline or project budget wins and an unarmed patch has no countdown")
    let clock = Clock(), bus = LoopBus3(name: "Call")
    let graph = LoopGraph3(buses: [bus], cables: [LoopCable3(source: .input(0), bus: bus.id, pan: -1)])
    let mix = try LoopMixer3(graph: graph, seconds: 900, bytes: bytes / 4, publishedBus: bus.id, clock: { clock.now() })
    mix.begin(at: stamp(0))
    push(mix, .input(0), 0, [Float](repeating: 0.25, count: 4800))
    func receive() -> [Float] {
      var left: [Float] = [.nan, .nan], right = left
      left.withUnsafeMutableBufferPointer { l in
        right.withUnsafeMutableBufferPointer { r in mix.publish(left: l, right: r) }
      }
      return left
    }
    clock.frame = 4799
    try check(receive() == [0.25, 0] && !mix.status().full, "A shared block straddling the deadline ends on the last frame")
    clock.frame = 4800
    try check(receive() == [0, 0] && mix.status().full, "Capacity silences the virtual send before the next UI poll")
    mix.stopReceiving()
    clock.frame += 96000
    let files = try mix.close()
    try check(files.count == 1 && files.first?.wav.count == bytes / 4 && receive() == [0, 0],
      "The sealed take respects its exact byte limit and cannot resume a share")
  }

  private static func inputMeters(_ check: (Bool, String) throws -> Void) throws {
    let clock = Clock(), bus = LoopBus3(name: "Cue", monitor: true, record: false)
    let guitar = LoopSource3.input(1), keys = LoopSource3.interface("second", 1)
    let graph = LoopGraph3(buses: [bus], cables: [
      LoopCable3(source: guitar, bus: bus.id, muted: true), LoopCable3(source: keys, bus: bus.id),
      LoopCable3(source: .system(0), bus: bus.id)
    ])
    let mix = try LoopMixer3(graph: graph, seconds: 900, bytes: 0, clock: { clock.now() })
    mix.begin(at: stamp(0))
    try check(mix.status().inputs == [guitar: .waiting, keys: .waiting], "Only connected hardware inputs get a meter")
    push(mix, guitar, 0, [0, -0.5])
    push(mix, keys, 0, [0, 0])
    clock.frame = 1200
    try check(mix.status().inputs == [guitar: .peak(-6), keys: .silent],
      "Same-numbered channels on two devices show independent pre-mute dBFS and silent samples")
    clock.frame = 25000
    push(mix, keys, 24998, [0, 0])
    try check(mix.status().inputs == [guitar: .stalled, keys: .silent],
      "No frames for half a second differs from a healthy stream of zeros")
    push(mix, guitar, 25000, [0.25])
    clock.frame += 1
    try check(mix.status().inputs[guitar] == .peak(-12), "A returning stream replaces the stale peak")
  }

  static func run(_ check: (Bool, String) throws -> Void) throws {
    try continuousMonitoring(check)
    try limits(check)
    try inputMeters(check)
    try virtualFeed(check)
    let mic = LoopSource3.input(0), app = LoopSource3.application("test.music", 1)
    let a = LoopBus3(name: "Print", monitor: true)
    let b = LoopBus3(name: "Reference")
    let muted = LoopBus3(name: "Off", muted: true, monitor: true)
    let cue = LoopBus3(name: "Cue", monitor: true, record: false)
    let clock = Clock()
    var graph = LoopGraph3()
    graph.buses = [a, b, muted, cue]
    graph.cables = [
      LoopCable3(source: mic, bus: a.id, pan: -1),
      LoopCable3(source: app, bus: a.id, pan: 1),
      LoopCable3(source: app, bus: b.id, gainDB: -6.020599913, pan: -1),
      LoopCable3(source: mic, bus: muted.id, pan: 1),
      LoopCable3(source: mic, bus: cue.id, pan: 1)
    ]
    let mixer = try LoopMixer3(graph: graph, seconds: 2, bytes: 2000000, clock: { clock.now() })
    push(mixer, mic, 0, [0.75])
    try check((try? mixer.close()) == nil && monitor(mixer, 3).0 == [0,0,0],
      "no recording or monitor before an explicit begin")
    mixer.begin(at: stamp(0))
    mixer.begin(at: stamp(100))
    push(mixer, app, 1000, [0.4, .nan, .infinity, -0.4])
    push(mixer, mic, -2, [1, 1, 0.25, 0.5])
    push(mixer, mic, 0, [0.5, 0.5])
    push(mixer, mic, 1000, [0.25, 0, 0, -0.25])
    push(mixer, .system(0), 1002, [1])
    clock.frame = 3840
    let first = monitor(mixer, 1004)
    try check(first.0[0] == 0.25 && first.1[0] == 0.25 && first.0[1000] == 0.25
      && abs(first.1[1000] - 0.65) < 1e-5 && first.1[1001] == 0,
      "delayed stereo monitor uses only enabled returns and rejects invalid samples")
    clock.frame = 4800
    let status = mixer.status()
    try check(status.levels.count == 4 && status.levels[0] == 0.5 && status.levels[2] == 0
      && abs(status.levels[1] - 0.2) < 1e-5 && status.levels[3] == 0.5 && !status.full,
      "meters measure actual bus sums in graph order")
    mixer.stopReceiving()
    push(mixer, mic, 4800, [0.9, 0.9])
    clock.frame = 9600
    try check(monitor(mixer, 10).0.allSatisfy { $0 == 0 }, "Stop silences monitoring during adapter shutdown")
    let take = try mixer.close()
    try check(take.map { $0.bus.id } == [a.id, b.id] && take.allSatisfy {
      $0.wav.count == 44 + 4800 * 4 && $0.duration == 0.1
        && $0.wav.prefix(44) == Bounce3.wavHeader(frames: 4800, rate: 48000, bits: 16)
    }, "one common timeline and WAV header, muted and monitor-only buses excluded")
    if take.count == 2 {
      let file = take[0].wav
      try check(abs(value(file, 0, 0) - 0.25) < 0.0001 && value(file, 0, 1) == 0
        && value(file, 999, 1) == 0 && abs(value(file, 1000, 1) - 0.4) < 0.0001
        && value(file, 1002, 1) == 0 && abs(value(take[1].wav, 1003, 0) + 0.2) < 0.0001
        && value(file, 4799, 0) == 0,
        "source skew, pre-roll trimming, duplicate suppression, channel order and trailing silence")
    }
    try check((try? mixer.close()) == nil && monitor(mixer, 2).1 == [0, 0],
      "closing is terminal and stops all monitor samples")
    graph.buses = [a]
    graph.cables = [LoopCable3(source: mic, bus: a.id, pan: -1)]
    let budget = 44 + 4800 * 4
    try check((try? LoopMixer3(graph: graph, seconds: 1, bytes: budget - 1)) == nil
      && (try? LoopMixer3(graph: graph, seconds: .nan, bytes: budget)) == nil,
      "minimum space includes the WAV header and duration must be finite")
    let live = try LoopMixer3(graph: graph, seconds: 1, bytes: budget, clock: { clock.now() })
    clock.frame = 0
    live.begin(at: stamp(0))
    let block = [Float](repeating: 0.5, count: 480)
    push(live, mic, 0, block)
    graph.cables[0].pan = 1
    graph.cables[0].gainDB = -6.020599913
    graph.buses[0].gainDB = -6.020599913
    live.update(graph)
    push(live, mic, 480, block)
    graph.buses[0].muted = true
    live.update(graph)
    push(live, mic, 960, block)
    graph.buses[0].muted = false
    graph.cables[0].muted = true
    live.update(graph)
    push(live, mic, 1440, block)
    graph.cables[0].muted = false
    clock.frame = 1920
    live.update(graph)
    graph.cables = [LoopCable3(source: app, bus: a.id)]
    live.update(graph)
    push(live, mic, 1920, block)
    clock.frame = 48000
    try check(live.status().full && live.status().elapsed == 0.1,
      "recording ends exactly at the byte ceiling")
    let updated = try live.close()
    try check(updated.first?.wav.count == budget, "live changes keep one continuous WAV")
    if let file = updated.first?.wav {
      try check(abs(value(file, 100, 0) - 0.5) < 0.0001 && abs(value(file, 950, 1) - 0.125) < 0.0001
        && value(file, 1000, 1) == 0 && value(file, 1500, 1) == 0
        && abs(value(file, 2320, 1) - 0.125) < 0.0001,
        "gain, pan and mutes affect future audio only and live rewiring is ignored")
    }
    graph.buses[0].record = false
    let monitorOnly = try LoopMixer3(graph: graph, seconds: 1, bytes: 0, clock: { clock.now() })
    monitorOnly.begin(at: stamp(0))
    push(monitorOnly, app, 0, block)
    let noFiles = try monitorOnly.close()
    try check(noFiles.isEmpty, "monitor-only session needs no recording budget")
    try sourceMix(check)
    try stress(check)
  }

  private static func sourceMix(_ check: (Bool, String) throws -> Void) throws {
    let clock = Clock()
    let a = LoopBus3(name: "Main"), b = LoopBus3(name: "Stem")
    let l = LoopSource3.application("test.piano", 0)
    let r = LoopSource3.application("test.piano", 1)
    var graph = LoopGraph3(buses: [a, b], cables: [
      LoopCable3(source: l, bus: a.id, pan: -1),
      LoopCable3(source: r, bus: a.id, pan: 1),
      LoopCable3(source: l, bus: b.id, gainDB: -6.020599913, pan: -1),
      LoopCable3(source: r, bus: b.id, pan: 1, muted: true),
      LoopCable3(source: .input(2), bus: b.id, pan: 1),
    ])
    let mix = try LoopMixer3(graph: graph, seconds: 1, bytes: 400000, clock: { clock.now() })
    mix.begin(at: stamp(0))
    for pass in 0..<4 {
      switch pass {
      case 1: graph.setMix(LoopSourceMix3(gainDB: -6.020599913), for: l)
      case 2: graph.setMix(LoopSourceMix3(muted: true), for: r)
      case 3: graph.setMix(LoopSourceMix3(), for: l)
      default: break
      }
      mix.update(graph)
      push(mix, l, pass * 1200, [Float](repeating: 0.5, count: 1200))
      push(mix, r, pass * 1200, [Float](repeating: -0.25, count: 1200))
      push(mix, .input(2), pass * 1200, [Float](repeating: 0.125, count: 1200))
    }
    clock.frame = 4800
    let stems = try mix.close()
    guard stems.count == 2 else { throw Failure.invalid }
    let expected: [Float] = [0.5, 0.25, 0, 0.5]
    for (pass, signal) in expected.enumerated() {
      let frame = pass * 1200 + 640
      try check(abs(value(stems[0].wav, frame, 0) - signal) < 0.0001
        && abs(value(stems[0].wav, frame, 1) + signal / 2) < 0.0001
        && abs(value(stems[1].wav, frame, 0) - signal / 2) < 0.0001
        && abs(value(stems[1].wav, frame, 1) - 0.125) < 0.0001,
        "Source pass \(pass) affects all buses, preserves trims and isolates the other input")
    }
    graph.setMix(LoopSourceMix3(muted: true), for: .system(1))
    try check(graph.mix(for: .system(0)).muted && !graph.mix(for: .input(0)).muted
      && !graph.mix(for: l).muted, "System stereo mute is isolated from apps and hardware")
  }

  /// Sixteen input channels feeding all eight buses. Cross the circular
  /// history boundary, then verify both the committed prefix and pending tail.
  private static func stress(_ check: (Bool, String) throws -> Void) throws {
    var graph = LoopGraph3()
    graph.buses = (0..<8).map { LoopBus3(name: "Bus \($0)", monitor: true) }
    for ch in 0..<16 {
      for bus in graph.buses {
        graph.cables.append(LoopCable3(source: .input(ch), bus: bus.id, pan: ch < 8 ? -1 : 1))
      }
    }
    let clock = Clock()
    let mix = try LoopMixer3(graph: graph, seconds: 2, bytes: 4000000, clock: { clock.now() })
    mix.begin(at: stamp(0))
    let block = [Float](repeating: 0.25, count: 512)
    for base in stride(from: 0, to: 96000, by: 512) {
      DispatchQueue.concurrentPerform(iterations: 16) { channel in
        push(mix, .input(channel), base, block)
      }
      clock.frame = base + 512
      if base % 4096 == 0 { _ = mix.status() }
    }
    let cue = monitor(mix, 512)
    try check(cue.0.allSatisfy { $0 > 0.9 && $0 < 1 } && cue.0 == cue.1,
      "linked monitor limiter keeps stereo balance with 128 concurrent routes")
    let files = try mix.close()
    try check(files.count == 8 && files.allSatisfy { file in
      [0, 30000, 65535, 65536, 95999].allSatisfy { frame in
        let left = value(file.wav, frame, 0)
        return left > 0.9 && left < 1 && left == value(file.wav, frame, 1)
      }
    }, "eight simultaneous recorded buses survive history wrap and summed peaks")
  }
}
#endif
