import AVFoundation
import Combine
import CoreMIDI

private final class SyntheticMIDI: MIDIInput3 {
  let list = CurrentValueSubject<[Port3], Never>([])
  var discover: (() throws -> [Port3])?
  let last = CurrentValueSubject<(UInt32, MIDIReceive3)?, Never>(nil)
  var changes: AnyPublisher<Void, Never> { list.dropFirst().map { _ in () }.eraseToAnyPublisher() }
  func sources() throws -> [Port3] { try discover?() ?? list.value }
  func open(_ source: UInt32, receive: @escaping MIDIReceive3) throws -> AnyObject {
    guard list.value.contains(where: { $0.id == source }) else { throw Failure.invalid }
    last.send((source, receive))
    return NSObject()
  }
}

// The default suite is offline. --hardware only enumerates devices. Optional --probe-midi NAME
// opens and closes one input without recording. --probe-output NAME checks a stopped engine.
@main struct Devices3Test {
  static func testMIDIPackets() {
    let words = [
      MIDI1UPNoteOn(0, 3, 60, 93), MIDI1UPProgramChange(0, 3, 1),
      MIDI1UPControlChange(0, 3, 64, 127), MIDI1UPPitchBend(0, 3, 17, 94),
      MIDI1UPNoteOff(0, 3, 60, 21),
    ]
    var data = MIDIEventList()
    withUnsafeMutablePointer(to: &data) { list in
      let packet = MIDIEventListInit(list, ._1_0)
      _ = MIDIEventListAdd(list, MemoryLayout<MIDIEventList>.size, packet, 123, words.count, words)
    }
    var decoded = [[Int]]()
    let receiver = MIDIReceiver3 { stamp, kind, channel, a, b in
      precondition(stamp == 123)
      decoded.append([kind, channel, a, b])
    }
    receiver.read(&data)
    precondition(
      decoded == [[9, 3, 60, 93], [11, 3, 64, 127], [14, 3, 12049, 0], [8, 3, 60, 21]],
      "Incorrect UMP decoding: \(decoded)")
    print("CoreMIDI UMP decode, timestamps, pitch bend and ordering validated")
  }

  static func testMIDIPedals() {
    let keys = Keyboard3()
    keys.monitor = false
    var part = Part3(name: "Pedals", instrument: 0)
    let map = BeatClock3([Bar3()])
    keys.begin(map, 0) { part = $0 }
    let start = mach_absolute_time()
    let tick = AVAudioTime.hostTime(forSeconds: 0.002)
    for ch in [0, 15] {
      keys.event(start, 9, ch, 60, 90)
      keys.event(start, 11, ch, 64, 64)
    }
    usleep(6500)
    keys.event(start + tick, 11, 0, 120, 0)
    precondition(keys.pedal) // Channel 16 still holds its pedal and middle C.
    keys.event(start + 2 * tick, 11, 15, 121, 0)
    precondition(!keys.pedal)
    keys.event(start + 2 * tick, 11, 15, 64, 63)
    precondition(!keys.pedal)
    keys.event(start + 3 * tick, 11, 15, 123, 0)
    keys.stop()
    let durations = part.notes.map { map.seconds($0.start + $0.duration) - map.seconds($0.start) }.sorted()
    precondition(durations.count == 2 && abs(durations[0] - 0.002) < 1e-6
      && abs(durations[1] - 0.006) < 1e-6)
    precondition(part.curves["sustain"]?.last?.value == 0)
    print("Channel-specific CC64, CC120, CC121 and CC123 validated")
  }

  static func testStageMIDIChoice() {
    let suite = "bunla.tests.stage-midi." + UUID().uuidString
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    func reopen() -> StageMIDIChoice3 {
      StageMIDIChoice3.load(from: UserDefaults(suiteName: suite)!)
    }
    let piano = Port3(id: 16, name: "KL Essential mk3 MIDI", hardware: true, uniqueID: -303)
    let controls = ["DINTHRU", "MCU/HUI", "ALV", "DAW"].enumerated().map {
      Port3(id: UInt32($0.offset + 1), name: "KL Essential mk3 " + $0.element, hardware: true)
    }
    let other = Port3(id: 40, name: "Second keyboard", hardware: true)
    let excluded = controls + [Port3(id: 9, name: "Virtual MIDI")]
    var choice = reopen()
    precondition(choice.automatic && choice.channel == 0)
    precondition(choice.choose(excluded) == nil)
    precondition(choice.choose(excluded + [piano, other]) == piano)
    // Merely discovering a candidate must not pin it if opening the port fails.
    precondition(choice.choose([other, piano]) == other)
    choice.remember(piano, channel: 16)
    choice.save(to: defaults)

    choice = reopen()
    precondition(choice.automatic && choice.channel == 16)
    precondition(choice.choose([other]) == nil, "Do not switch keyboards on unplug")
    precondition(choice.choose([Port3(id: 33, name: piano.name)]) == nil)
    // The OS can recycle an endpoint reference for another unit of the same model.
    let twin = Port3(id: piano.id, name: piano.name, hardware: true, uniqueID: 812)
    let replug = Port3(id: 44, name: piano.name, hardware: true, uniqueID: piano.uniqueID)
    precondition(choice.choose([other, twin, replug]) == replug)
    let renumbered = Port3(id: 45, name: piano.name, hardware: true, uniqueID: 814)
    precondition(choice.choose([other, renumbered]) == renumbered)
    precondition(choice.choose([twin, renumbered]) == nil)

    choice.automatic = false
    choice.save(to: defaults)
    choice = reopen()
    precondition(!choice.automatic && choice.choose([replug]) == nil)
    choice.remember(other, channel: 3)
    choice.save(to: defaults)
    choice = reopen()
    let moved = Port3(id: 51, name: other.name, hardware: true)
    precondition(choice.automatic && choice.channel == 3)
    precondition(choice.choose([piano, moved]) == moved)
    precondition(choice.choose([moved, other]) == nil, "A name alone cannot distinguish identical ports")
    // An explicitly connected virtual instrument is still a valid saved choice.
    let virtual = Port3(id: 61, name: "Virtual MIDI", uniqueID: 901)
    choice.remember(virtual, channel: 0)
    choice.save(to: defaults)
    choice = reopen()
    precondition(choice.channel == 0 && choice.choose([piano, virtual]) == virtual)
    print("First hardware keyboard, KeyLab ports, saved channel, replug, manual disconnect and reconnection validated")
  }

  static func testMIDIDiscovery() {
    let input = SyntheticMIDI()
    let keys = Keyboard3(input: input)
    let piano = Port3(id: 16, name: "KL Essential mk3 MIDI", hardware: true)
    let replug = Port3(id: 44, name: piano.name, hardware: true)
    var calls = 0
    input.discover = {
      calls += 1
      // A cold USB attach can complete after the notification that prompted the scan.
      return calls == 1 ? [] : [piano]
    }
    keys.scan()
    let until = Date().addingTimeInterval(1.6)
    while keys.ports.isEmpty && Date() < until {
      RunLoop.main.run(until: Date().addingTimeInterval(0.01))
    }
    precondition(keys.ports == [piano], "Lost a delayed USB MIDI source with no second notification")
    keys.shutdown()
    precondition(keys.ports.isEmpty && !keys.scanning)
    var preferred = StageMIDIChoice3()
    preferred.remember(piano, channel: 12)
    keys.stagePreference = preferred
    let spare = Port3(id: 78, name: "Spare keys", hardware: true)
    calls = 0
    input.discover = {
      calls += 1
      return calls == 1 ? [spare] : [spare, replug]
    }
    keys.scan()
    let attach = Date().addingTimeInterval(1.6)
    while keys.ports.count < 2 && Date() < attach {
      RunLoop.main.run(until: Date().addingTimeInterval(0.01))
    }
    precondition(preferred.choose(keys.ports) == replug)
    keys.shutdown()
    input.discover = { throw OpusError("MIDI unavailable") }
    keys.scan()
    let deadline = Date().addingTimeInterval(0.25)
    while keys.scanIssue == nil && Date() < deadline {
      RunLoop.main.run(until: Date().addingTimeInterval(0.005))
    }
    precondition(keys.scanIssue == "MIDI unavailable")
    keys.shutdown()
    input.discover = { [replug] }
    RunLoop.main.run(until: Date().addingTimeInterval(0.45))
    precondition(keys.ports.isEmpty && keys.scanIssue == nil && !keys.scanning)
    keys.scan()
    RunLoop.main.run(until: Date().addingTimeInterval(0.2))
    precondition(keys.ports == [replug] && !keys.scanning)
    keys.shutdown()
    print("Delayed USB discovery, scan failure, retry cancellation and recovery validated")
  }
  static func testMIDIConnections() throws {
    func waitFor(_ condition: () -> Bool) {
      let end = Date().addingTimeInterval(2)
      while !condition() && Date() < end {
        RunLoop.main.run(until: Date().addingTimeInterval(0.005))
      }
      precondition(condition(), "Timed out waiting for synthetic MIDI")
    }
    let input = SyntheticMIDI()
    let keys = Keyboard3(input: input)
    keys.monitor = false
    let first = Port3(id: 17, name: "Keyboard"), second = Port3(id: 32, name: "Interface")
    let piano = Part3(name: "Piano", instrument: 0)
    keys.scan()
    input.list.send([first, second])
    waitFor { keys.ports == [first, second] }
    keys.connect(0, piano, 1)
    keys.connect(first.id, piano, 17)
    precondition(!keys.connecting && !keys.connected && input.last.value == nil)
    keys.connect(first.id, piano, 0)
    keys.disconnect() // Cancel a pending open before its completion reaches the main queue.
    keys.connect(second.id, piano, 2)
    waitFor { keys.connected && !keys.connecting }
    guard let (source, send) = input.last.value else { throw Failure.invalid }
    precondition(source == second.id)
    let before = mach_absolute_time()
    usleep(1000)
    let map = BeatClock3([Bar3()])
    var takes = [Part3]()
    keys.begin(map, 0) { takes.append($0) }
    send(before, 11, 1, 11, 16)
    send(mach_absolute_time(), 9, 0, 62, 98) // Wrong channel
    send(mach_absolute_time(), 9, 1, 63, 128) // Malformed data
    send(mach_absolute_time(), 9, 1, 64, 80)
    send(mach_absolute_time(), 11, 1, 64, 64)
    send(mach_absolute_time(), 9, 1, 64, 0) // Note-off encoded as zero velocity
    send(mach_absolute_time(), 14, 1, 12288, 0)
    waitFor { keys.pedal && keys.count == 1 }
    send(mach_absolute_time(), 9, 1, 65, 99)
    keys.panic() // Even an already queued note must not revive after panic.
    precondition(keys.running && keys.connected && !keys.pedal)
    send(mach_absolute_time(), 9, 1, 67, 99)
    send(mach_absolute_time(), 11, 1, 64, 127)
    waitFor { keys.pedal && keys.count == 2 }
    input.list.send([first]) // Device removed during a sustained note
    waitFor { !keys.connected && keys.ports == [first] }
    precondition(takes.count == 1 && !keys.pedal && !keys.running)
    let take = takes[0]
    precondition(take.notes.map(\.pitch) == [64, 67] && take.notes.allSatisfy { $0.duration > 0 })
    precondition(take.curves["sustain"]?.last?.value == 0 && take.curves["expression"] == nil)
    precondition(take.curves["pitch"]?.last?.value == 1)
    var score = Opus()
    score.parts = [take]
    _ = try score.checked()
    input.list.send([first, second])
    waitFor { keys.ports.count == 2 }
    precondition(!keys.connected && !keys.connecting) // Never substitute a different device.
    var stage = [Int]()
    var disconnects = 0
    keys.onPerformance = { _, _, note, _ in stage.append(note) }
    keys.onDisconnect = { disconnects += 1 }
    keys.connect(first.id, piano, 16)
    waitFor { keys.connected }
    send(mach_absolute_time(), 9, 15, 63, 90) // Stale callback from the previous port
    let play = input.last.value!.1
    play(mach_absolute_time(), 9, 1, 69, 90)
    play(mach_absolute_time(), 9, 15, 72, 90)
    waitFor { !stage.isEmpty }
    precondition(stage == [72])
    let physical = Port3(id: first.id, name: first.name, hardware: true, uniqueID: 10)
    let renamed = Port3(id: first.id, name: "Renamed keyboard", hardware: true, uniqueID: 10)
    input.list.send([physical])
    waitFor { keys.ports == [physical] }
    input.list.send([renamed])
    waitFor { keys.ports == [renamed] }
    precondition(keys.connected && disconnects == 0)
    input.list.send([Port3(id: first.id, name: "Other device", hardware: true, uniqueID: 98)])
    waitFor { !keys.connected }
    keys.shutdown()
    precondition(disconnects == 1 && !keys.connected)
    print("MIDI selection, channel filter, cancellation, panic, unplug, reconnect and Stage isolation validated")
  }

  private static func interfaceCapture() throws {
    let frames = 4103  // Two complete WAV interleave blocks plus a partial block.
    func simulatedInput(_ count: Int) -> AVAudioPCMBuffer {
      let layout = AVAudioChannelLayout(
        layoutTag: kAudioChannelLayoutTag_DiscreteInOrder | UInt32(count))!
      let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channelLayout: layout)
      let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: UInt32(frames))!
      pcm.frameLength = pcm.frameCapacity
      for c in 0..<count {
        for i in 0..<frames {
          pcm.floatChannelData![c][i] = Float(c + 1) / 8 * (i.isMultiple(of: 2) ? 1 : -1)
        }
      }
      return pcm
    }
    func record(_ channels: [Int], _ stereo: Bool, _ count: Int) throws -> Tape3 {
      try Tape3(
        channels: channels, hz: 48000, duration: 1, bytes: 1_800_000, rig: nil,
        stereo: stereo, inputChannels: count)
    }
    precondition(AudioPort3.stereoPairs(1).isEmpty)
    precondition(AudioPort3.stereoPairs(5) == [[0, 1], [2, 3]])
    precondition(AudioPort3.stereoPairs(6) == [[0, 1], [2, 3], [4, 5]])
    for bad in [[], [-1], [4], [1, 1]] {
      precondition((try? record(bad, false, 4)) == nil)
    }
    for bad in [[0], [1, 2], [2, 1], [0, 2], [2, 3, 4]] {
      precondition((try? record(bad, true, 6)) == nil)
    }
    for count in [4, 6, 8] {
      let input = simulatedInput(count)
      let mono = (0..<count).map { [$0] }
      for channels in mono + AudioPort3.stereoPairs(count) {
        let tape = try record(channels, channels.count == 2, count)
        precondition(tape.push(input.audioBufferList, frames) == noErr)
        precondition(tape.status().1 == channels.map { Float($0 + 1) / 8 })
        let files = tape.close()
        precondition(files.count == 1)
        let file = files[0]
        precondition(file.count == 44 + frames * channels.count * 2)
        precondition(Int(file[22]) == channels.count && Int(file[32]) == channels.count * 2)
        file.dropFirst(44).withUnsafeBytes { raw in
          let samples = raw.bindMemory(to: Int16.self)
          for frame in 0..<frames {
            for (slot, c) in channels.enumerated() {
              let expected = Int16(input.floatChannelData![c][frame] * 32767)
              precondition(samples[frame * channels.count + slot] == expected)
            }
          }
        }
      }
    }
    // A configuration change invalidates even a pair whose indices still fit.
    let six = simulatedInput(6)
    let four = simulatedInput(4)
    let changed = try record([2, 3], true, 6)
    precondition(changed.push(six.audioBufferList, 64) == noErr)
    precondition(changed.push(four.audioBufferList, 64) == kAudio_ParamError)
    precondition(changed.interrupted && changed.push(six.audioBufferList, 64) == kAudio_ParamError)
    precondition(changed.close().first?.count == 44 + 64 * 4)
    let unplugged = try record([0], false, 4)
    unplugged.interrupt()
    precondition(unplugged.push(four.audioBufferList, 64) == kAudio_ParamError)
    precondition(unplugged.close().isEmpty)
    print("4/6/8-channel mono isolation, stereo pairs and input interruption passed")
  }

  // Opt in explicitly. The source is an empty Stage mixer and a zero-filled
  // Studio WAV. No hardware input, MIDI output or default-device changes.
  static func silentOutput(_ uid: String) throws {
    final class ResultBox: @unchecked Sendable {
      var result: Result<String, Error>?
    }
    let box = ResultBox()
    DispatchQueue.global().async {
      let result = Result<String, Error> {
        let engine = AVAudioEngine()
        let mix = Mixer()
        let start = ProcessInfo.processInfo.systemUptime
        try AudioPort3.route(engine, to: uid)
        try Audio.attachSource(engine, mix)
        try engine.start()
        defer { engine.stop() }
        let until = Date().addingTimeInterval(3)
        while mix.now < 256 && Date() < until { usleep(1000) }
        guard engine.isRunning && mix.now >= 256 else { throw Failure.invalid }
        let first = ProcessInfo.processInfo.systemUptime - start
        let initial = mix.now
        usleep(80000)
        guard mix.now > initial else { throw Failure.invalid }
        engine.stop()
        var bytes = Bounce3.wavHeader(frames: 22050, rate: 44100, bits: 16)
        bytes.append(Data(count: 22050 * 4))
        let player = try AVAudioPlayer(data: bytes)
        player.currentDevice = uid
        guard player.currentDevice == uid, player.play() else { throw Failure.invalid }
        defer { player.stop() }
        let end = Date().addingTimeInterval(2)
        while player.isPlaying && player.currentTime < 0.05 && Date() < end { usleep(1000) }
        guard player.currentDevice == uid, player.currentTime >= 0.05 else { throw Failure.invalid }
        return "PASS Stage empty mixer advanced, Studio silent playback advanced, first 256+ Stage frames in \(Int(first * 1000)) ms"
      }
      DispatchQueue.main.async { box.result = result }
    }
    let deadline = Date().addingTimeInterval(10)
    while box.result == nil && Date() < deadline {
      RunLoop.current.run(until: Date().addingTimeInterval(0.01))
    }
    guard let result = box.result else {
      fputs("Silent output check timed out.\n", stderr)
      exit(1)
    }
    print(try result.get())
  }

  static func checkDevices(_ arguments: [String]) throws {
    for i in arguments.indices where ["--probe-midi", "--probe-output", "--silent-output"].contains(arguments[i]) {
      guard arguments.indices.contains(i + 1) else { throw Failure.invalid }
      let name = arguments[i + 1]
      if arguments[i] == "--probe-midi" {
        let ports = Port3.midi().filter { $0.name == name }
        guard ports.count == 1 else { throw OpusError("Expected one MIDI source matching the name") }
        let input = Keyboard3()
        input.monitor = false
        defer { input.shutdown() }
        input.connect(ports[0].id, Part3(name: "Test", instrument: 0), 0)
        let deadline = Date().addingTimeInterval(7)
        while input.connecting && Date() < deadline {
          RunLoop.current.run(until: Date().addingTimeInterval(0.02))
        }
        guard input.connected, !input.running else { throw OpusError(input.label) }
        input.disconnect()
        precondition(!input.connected && !input.running)
        print("MIDI input connected and disconnected without monitoring or recording")
        fflush(stdout)
      } else {
        let ports = AudioPort3.list(outputs: true).filter { $0.name == name }
        guard ports.count == 1 else { throw OpusError("Expected one audio output matching the name") }
        if arguments[i] == "--silent-output" {
          try silentOutput(ports[0].id)
          continue
        }
        // A stalled HAL can block outputNode itself. Never hang a test session.
        final class Probe: @unchecked Sendable {
          var result: Result<Void, Error>?
        }
        let probe = Probe()
        DispatchQueue.global().async {
          let result = Result {
            let engine = AVAudioEngine()
            try AudioPort3.route(engine, to: ports[0].id)
            precondition(!engine.isRunning)
          }
          DispatchQueue.main.async { probe.result = result }
        }
        let deadline = Date().addingTimeInterval(8)
        while probe.result == nil && Date() < deadline {
          RunLoop.current.run(until: Date().addingTimeInterval(0.02))
        }
        guard let result = probe.result else {
          fputs("Output routing timed out. No playback was started.\n", stderr)
          exit(1)
        }
        try result.get()
        print("Output route verified on a stopped engine", ports[0].channels, "channels")
      }
    }
  }

  private static func instrumentCapture() throws {
    let mic = AudioTakePlan3(source: .mic, channels: [0], stereo: false)
    let guitar = AudioTakePlan3(source: .guitar, channels: [1], stereo: false)
    let pair = AudioTakePlan3(source: .multiple, channels: [0, 1], stereo: true)
    precondition(mic.supports(1) && guitar.supports(2) && !guitar.supports(1))
    precondition(pair.supports(2) && pair.trackCount == 1)
    for preset in [CaptureSource3.mic, .guitar] {
      precondition(preset.selecting(1, in: [0]) == [1])
      precondition(preset.selecting(1, in: [1]) == [1])
      for stereo in [false, true] {
        precondition(!AudioTakePlan3(source: preset, channels: [0, 1], stereo: stereo).supports(2))
      }
    }
    precondition(CaptureSource3.multiple.selecting(1, in: [0]) == [0, 1])

    // A quiet first channel and a pedal signal on IN 2 must never be folded together.
    let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4800)!
    pcm.frameLength = 4800
    for i in 0..<4800 {
      pcm.floatChannelData![0][i] = 0
      pcm.floatChannelData![1][i] = Float(sin(Double(i) * 0.025) * 0.4)
    }
    pcm.floatChannelData![1][0] = 1.2
    let silent = try Tape3(channels: mic.channels, hz: 48000, duration: 1, bytes: 1024, rig: nil)
    precondition(silent.push(pcm.audioBufferList, 4800) == noErr)
    precondition(silent.status().2 && silent.peakLevels == [0])
    precondition(silent.close()[0].count <= 1024)
    func signal(_ rig: GuitarRig?) throws -> Data {
      let tape = try Tape3(channels: guitar.channels, hz: 48000, duration: 0.1, bytes: 20000, rig: rig)
      precondition(tape.push(pcm.audioBufferList, 4800) == noErr)
      precondition(tape.peakLevels == [1])
      var monitor = [Float](repeating: 0, count: 256)
      monitor.withUnsafeMutableBufferPointer { tape.listen($0) }
      return tape.close()[0]
    }
    let raw = try signal(nil)
    let monitored = try signal(.parallel)
    precondition(raw == monitored && raw.count == 9644 && raw[22] == 1)
    var score = Opus()
    score.bars = [Bar3(n: 4, d: 4, bpm: 120, endBPM: 120)]
    score.parts[0].solo = true
    func take(_ files: [Data], _ at: Double) throws -> [Part3] {
      try guitar.parts(files, seconds: 0.1, score: score, at: at, name: "Guitar 1", rig: nil)
    }
    precondition((try? take([], 1)) == nil && (try? take([raw], 4)) == nil)
    let bounded = try take([raw], 3.9)[0].clips[0]
    precondition(abs(bounded.duration - 0.05) < 0.000001 && bounded.audio == raw)
    let track = try take([raw], 1)[0]
    precondition(track.name == "Guitar 1 · IN 2" && track.instrument == 4)
    precondition(track.solo && track.sendA == 0 && track.rig == GuitarRig())
    score.parts.append(track)
    let project = try Opus.read(JSONEncoder().encode(score))
    precondition(project.parts[1].clips[0].audio == raw)
    let bounce = try Render3.render(project)
    precondition(bounce.left.prefix(20000).allSatisfy { abs($0) < 0.0001 })
    precondition(bounce.left.dropFirst(22050).contains { abs($0) > 0.01 })
    let export = try bounce.wav(rate: 48000, bits: 24)
    precondition(export.count == 44 + 96000 * 6 && export[34] == 24)
    while score.parts.count < Opus.trackLimit { score.parts.append(Part3(name: "Track", instrument: 4)) }
    precondition((try? take([raw], 0)) == nil)
    print("Mono presets, signal peaks, raw take isolation, project bounds and audio export passed")
  }

  #if os(macOS)
    private static func leases() throws {
      let directory = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
      defer { try? FileManager.default.removeItem(at: directory) }
      func child(_ workspace: Bool) throws -> Int32 {
        let task = Process()
        task.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
        task.arguments = ["--capture-lease-probe", directory.path, workspace ? "workspace" : "capture"]
        try task.run()
        task.waitUntilExit()
        return task.terminationStatus
      }
      func checkContention(_ workspace: Bool) throws {
        let owner = try CaptureLease3(workspace: workspace, directory: directory)
        try withExtendedLifetime(owner) {
          let conflict = try child(workspace)
          let independent = try child(!workspace)
          precondition(conflict == 17 && independent == 0)
          do {
            _ = try CaptureLease3(workspace: workspace, english: false, directory: directory)
            preconditionFailure("A second owner acquired a busy audio lease.")
          } catch {
            precondition(error.localizedDescription.contains(workspace ? "音频路由" : "采集音频"))
          }
        }
      }
      for workspace in [false, true] {
        try checkContention(workspace)
        let retry = try child(workspace)
        precondition(retry == 0)
        _ = try CaptureLease3(workspace: workspace, directory: directory)
      }
      print("Audio and routing leases exclude other processes and local owners, then release for retry")
    }
  #endif

  static func systemManagedOutput() throws {
    let route = AudioPort3.OutputAccess.systemOnly
    precondition(route.devices.isEmpty, "A system route cannot offer input ports as outputs")
    let engine = AVAudioEngine()
    try route.route(engine, to: "")
    try AudioPort3.route(engine, to: "")
    do {
      try route.route(engine, to: "fixture.stale-device")
      preconditionFailure("A named output cannot silently fall back to system playback")
    } catch is OpusError {}
    precondition(!engine.isRunning)
    print("System output accepts the default only and keeps the test engine stopped")
  }

  static func main() throws {
    #if os(macOS)
      let args = CommandLine.arguments
      if args.count == 4, args[1] == "--capture-lease-probe" {
        do {
          _ = try CaptureLease3(workspace: args[3] == "workspace", english: true,
            directory: URL(fileURLWithPath: args[2]))
        } catch {
          exit(error.localizedDescription.contains("already open")
            || error.localizedDescription.contains("Another session") ? 17 : 18)
        }
        return
      }
      try leases()
    #endif
    try systemManagedOutput()
    try interfaceCapture()
    try instrumentCapture()
    let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    let tape = try Tape3(
      channels: [1, 0], hz: 48000, duration: 0.1, bytes: 1_800_000, rig: GuitarRig.parallel)
    let input = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4800)!
    input.frameLength = 4800
    for i in 0..<4800 {
      input.floatChannelData![0][i] = Float(sin(Double(i) * 0.1) * 0.25)
      input.floatChannelData![1][i] = Float(sin(Double(i) * 0.2) * 0.5)
    }
    let status = tape.push(input.audioBufferList, 4800)
    precondition(status == 0)
    var cue = [Float](repeating: 0, count: 256)
    cue.withUnsafeMutableBufferPointer { tape.listen($0) }
    precondition(cue.max()! > 0)
    let files = tape.close()
    precondition(files.count == 2)
    for (i, data) in files.enumerated() {
      precondition(data.count == 9644)
      let peak = data.dropFirst(44).withUnsafeBytes { $0.bindMemory(to: Int16.self).max()! }
      precondition(peak == (i == 0 ? 16383 : 8191))
      print("WAVE", i, data.count, "Peak", peak)
    }
    print("Monitor", cue.max()!, tape.status())
    let keys = Keyboard3()
    keys.monitor = false
    var part = Part3(name: "test", instrument: 0)
    let map = BeatClock3([Bar3(n: 4, d: 4, bpm: 120, endBPM: 120)])
    keys.begin(map, 0.5) { part = $0 }
    keys.event(mach_absolute_time(), 9, 0, 64, 98)
    usleep(3000)
    keys.event(mach_absolute_time(), 11, 0, 64, 127)
    keys.event(mach_absolute_time(), 8, 0, 64, 0)
    usleep(3000)
    keys.event(mach_absolute_time(), 11, 0, 64, 0)
    keys.event(mach_absolute_time(), 9, 0, 72, 120)
    keys.stop()
    precondition(
      part.notes.count == 2 && part.notes[0].velocity == 98 && part.notes[0].start >= 0.5)
    precondition(part.curves["sustain"]?.contains(where: { $0.value == 1 }) == true)
    var score = Opus()
    score.parts = [part]
    _ = try score.checked()
    print("MIDI input, velocity, pedal and final note validated")
    testMIDIPackets()
    testMIDIPedals()
    testStageMIDIChoice()
    testMIDIDiscovery()
    try testMIDIConnections()
    try checkDevices(CommandLine.arguments)
    if CommandLine.arguments.contains("--hardware") {
      print("MIDI sources", Port3.midi().count, "audio inputs", AudioPort3.list().map(\.channels))
    }
    if CommandLine.arguments.contains("--apple-au") {
      let list = Plugins3.list()
      precondition(list.contains(where: { $0.id == Plugins3.delayID }))
      var left = [Float](repeating: 0, count: 44101)
      var right = left
      left[50] = 0.8
      right[650] = 0.5
      let id = Plugins3.configuration(Plugins3.delayID, values: [0: 100, 1: 0.25, 2: 0, 3: 18000])
      let delayed = try Plugins3.processStereo(left, right, id: id)
      let room = try Plugins3.process(left, id: Plugins3.reverbID)
      let i = delayed.0.firstIndex(of: delayed.0.max()!)!
      let j = delayed.1.firstIndex(of: delayed.1.max()!)!
      precondition(abs(i - 11075) < 10 && j - i == 600)
      precondition(
        room.count == left.count && room.dropFirst(1000).contains(where: { abs($0) > 0.000001 }))
      print("AU count", list.count, "stereo delay peaks", i, j, "reverb tail validated")
    }
  }
}
