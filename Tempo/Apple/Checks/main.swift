import CoreMIDI
import Foundation

// Offline only. No MIDI client, AVAudioEngine, input or output devices.
private func checkPedals() {
    let messages: [UInt32] = [
        0x20b0407f, 0x20b04000, 0x20b14240, 0x20b1433f, 0x20b2507f,
        0x20933c7f, 0x20833c40, 0x20933d00, 0x20933e01, 0x20933f01,
        0x20934001, 0x20b0077f  // unrelated key and CC should be ignored
    ]
    var events = MIDIEventList()
    var decoded = [String]()
    withUnsafeMutablePointer(to: &events) { list in
        let packet = MIDIEventListInit(list, ._1_0)
        let written = MIDIEventListAdd(list, MemoryLayout<MIDIEventList>.size, packet, 0,
                                       messages.count, messages)
        precondition(written.pointee.wordCount == messages.count)
        tempo_pedals(list) { channel, slot, pressed in
            decoded.append("\(channel):\(slot)\(pressed ? "+" : "-")")
        }
    }
    precondition(decoded == ["0:0+", "0:0-", "1:1+", "1:2-", "2:3+",
                             "3:4+", "3:4-", "3:5-", "3:6+", "3:7+"])
}

private func checkPreview(_ pattern: Pattern, rate: Double) throws {
    var config = try pattern.configuration()
    guard let clock = bt_create(rate) else { fatalError("Failed to create DSP") }
    defer { bt_destroy(clock) }
    precondition(bt_start(clock, &config))
    let expected = Double(pattern.length) * 60 / Double(pattern.bpm)
    var samples = [Float](repeating: 0, count: 257)
    for _ in 0...Int(expected * rate / 257) + 1 {
        bt_render(clock, &samples, 257)
        if bt_status(clock).finished { break }
    }
    let status = bt_status(clock)
    precondition(status.finished && status.revision == pattern.revision)
    precondition(abs(status.seconds * rate - (expected * rate).rounded()) < 0.001)
}

private func checkTransport() {
    var watch = RenderWatch(now: 1)
    precondition(!watch.stalled(seconds: 0, now: 1.1))
    precondition(!watch.stalled(seconds: 0.5, now: 7))
    precondition(watch.stalled(seconds: 0.5, now: 10))
    precondition(!watch.stalled(seconds: 0.8, now: 11))
    var latch = PedalLatch()
    func accept(_ pressed: Bool, _ time: UInt64) -> Bool {
        latch.accept(source: 7, channel: 1, slot: 0, pressed: pressed, received: time)
    }
    latch.silence(at: 100)
    precondition(!accept(true, 99) && !accept(true, 110))
    precondition(!accept(false, 120) && accept(true, 121) && !accept(true, 122))
    latch.disconnect(7)
    precondition(accept(true, 123))
    for phase in [HostPhase.background, .inactive] {
        precondition(phase.route("toggle", playing: true) == .stop)
        precondition(phase.route("toggle", playing: false) == .ignore)
        precondition(phase.route("tap", playing: true) == .ignore)
    }
    precondition(HostPhase.active.route("toggle", playing: false) == .forward)
    precondition(localText("中", "en", languages: ["zh-Hans-CN", "en"]) == "中")
    precondition(localText("中", "en", languages: ["de-DE", "en-US", "zh"]) == "en")
    precondition(localText("中", "en", languages: ["fr"]) == "中")
}

private func checkCustomMeter() throws {
    func meter(length: Int32 = 32, count: Int = 128) -> Pattern {
        let pulses = (0..<count).map { i in
            Pattern.Pulse(phase: Double(i) / 4, index: Int32(i / 4), kind: i % 4 == 0 ? 2 : 3)
        }
        return Pattern(bpm: 120, length: length, voice: 0, rampEvery: 0, rampStep: 1, rampTarget: 120,
                       playBars: 1, quietBars: 0, revision: 99, volume: 0.5, accentGain: 1,
                       normalGain: 1, subGain: 1, preview: true, pulses: pulses)
    }
    let maximum = meter()
    let config = try maximum.configuration()
    precondition(config.count == 128 && config.pulses.127.index == 31 && config.pulses.127.phase == 31.75)
    precondition((try? meter(count: 129).configuration()) == nil)
    precondition((try? meter(length: 33).configuration()) == nil)
    for rate in [44_100.0, 48_000.0] {
        try checkPreview(maximum, rate: rate)
        try checkPreview(meter(length: 1, count: 4), rate: rate)
    }
    print("PASS: 1 and 32 beat previews, 128 pulse limit")
}

private func checkQueue() {
    var buffer = DeferredEvents()
    func tick(_ seconds: Double, _ bpm: Int32, _ revision: Int32 = 1) {
        buffer.enqueue(["type": "tick", "seconds": seconds, "bpm": bpm, "revision": revision])
    }
    buffer.enqueue(["type": "ready"])
    buffer.enqueue(["type": "command", "command": "toggle"])
    tick(0.01, 96)
    tick(10.5, 96)
    tick(12, 96, 2)
    tick(22, 100, 2)
    tick(59, 100, 2)
    buffer.enqueue(["type": "stopped", "reason": "interrupted", "seconds": 60.2])
    let events = buffer.drain()
    precondition(events.compactMap { $0["seconds"] as? Double } == [0.01, 12, 22, 59, 60.2])
    precondition(events.count == 6 && events.last?["reason"] as? String == "interrupted")
    precondition(buffer.drain().isEmpty)
    for speed in 40...208 { tick(Double(speed), Int32(speed)) }
    precondition(buffer.drain().count == 169)
}

private func checkBackup(_ input: [String: Any], directory: URL) throws {
    let file = directory.appending(path: "backup/practice.json")
    let backup = PracticeBackup(file: file)
    let start = input["start"] as! [String: Any]
    let id = start["id"] as! String
    var warnings = 0
    backup.warning = { _ in warnings += 1 }
    func status(_ seconds: Double, _ bpm: Int32 = 96, _ revision: Int32 = 1) -> BTStatus {
        BTStatus(bar: 0, index: 0, bpm: bpm, revision: revision,
                 seconds: seconds, quiet: true, finished: false)
    }
    func afterRelaunch() -> [String: Any]? { PracticeBackup(file: file).recovery() }
    backup.start(start, preview: true)
    backup.finish(status(90))
    backup.start(nil, preview: false)
    backup.finish(status(90))
    backup.start(start, preview: false)
    backup.finish(status(59.999))
    precondition(!FileManager.default.fileExists(atPath: file.path))

    backup.start(start, preview: false)
    backup.sample(status(0.01))
    backup.update(input["update"], revision: 2, adjust: false)
    backup.update(input["adjust"], revision: 1, adjust: true)
    backup.changeSkin(5)
    backup.sample(status(60))
    // Read as a new process, without finish, to simulate a hard exit.
    let first = afterRelaunch()!
    precondition(first["seconds"] as? Int == 60)
    precondition((first["settings"] as? [String: Any])?["m"] as? Int == 2)
    backup.settle(id)
    precondition(afterRelaunch()?["id"] as? String == id)
    backup.sample(status(61, 120, 2))
    backup.sample(status(69, 132, 2))
    precondition(afterRelaunch()?["seconds"] as? Int == 60)
    backup.sample(status(70, 132, 2))
    precondition(afterRelaunch()?["seconds"] as? Int == 70)
    backup.finish(status(73.9, 132, 2))
    let result = backup.recovery()!
    let settings = result["settings"] as! [String: Any]
    precondition(result["seconds"] as? Int == 73 && result["day"] as? String == start["day"] as? String)
    precondition(settings["volume"] as? Double == 0.25 && settings["m"] as? Int == 4)
    precondition(settings["gains"] as? [Double] == [1, 0.5, 0.2])
    precondition(warnings == 0)
    try JSONSerialization.data(withJSONObject: result).write(to: directory.appending(path: "roundtrip.json"))

    backup.settle("stale")
    var next = start
    next["id"] = "different"
    backup.start(next, preview: false)
    backup.finish(status(90))
    precondition(warnings == 1 && afterRelaunch()?["id"] as? String == id)
    backup.settle(id)
    backup.settle(id)
    precondition(afterRelaunch() == nil)
    let invalid = Data("damaged".utf8)
    try invalid.write(to: file)
    backup.start(next, preview: false)
    backup.finish(status(100))
    let preserved = try Data(contentsOf: file)
    precondition(afterRelaunch() == nil && preserved == invalid)
}

checkPedals()
try checkCustomMeter()
checkTransport()
checkQueue()
let input = FileHandle.standardInput.readDataToEndOfFile()
let fixtures = try JSONSerialization.jsonObject(with: input) as! [String: Any]
try checkBackup(fixtures, directory: URL(fileURLWithPath: CommandLine.arguments[1]))
print("PASS: recovery, threshold, pending change, stale acknowledgement, interruption, MIDI latch, locale")
let patterns = try JSONDecoder().decode([Pattern].self, from: JSONSerialization.data(withJSONObject: fixtures["cases"]!))
precondition(!patterns.isEmpty)
for pattern in patterns {
    try checkPreview(pattern, rate: 44_100)
    try checkPreview(pattern, rate: 48_000)
}
print("PASS: CoreMIDI events and \(patterns.count) Web-to-Apple patterns at 44.1 and 48 kHz")
