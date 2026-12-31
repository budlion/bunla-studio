import AVFoundation
import Foundation
#if os(macOS)
import CoreAudio
#else
import UIKit
#endif

private enum TransportFailure: Error {
    case badPattern, noOutput, refused
}

// Decode the same wire format used by the independent browser clock.
struct Pattern: Decodable {
    struct Pulse: Decodable {
        let phase: Double
        let index, kind: Int32
    }
    let bpm, length, voice, rampEvery, rampStep, rampTarget, playBars, quietBars, revision: Int32
    let volume, accentGain, normalGain, subGain: Double
    let preview: Bool
    let pulses: [Pulse]

    func configuration() throws -> BTConfig {
        guard (1...Int(BT_MAX_PULSES)).contains(pulses.count), pulses.first?.phase == 0,
              (1...BT_MAX_BEATS).contains(length), (40...208).contains(bpm), (0...3).contains(voice)
        else { throw TransportFailure.badPattern }
        var c = BTConfig()
        c.bpm = bpm
        c.length = length
        c.voice = voice
        c.rampEvery = rampEvery
        c.rampStep = rampStep
        c.rampTarget = rampTarget
        c.playBars = playBars
        c.quietBars = quietBars
        c.revision = revision
        c.volume = volume
        c.accentGain = accentGain
        c.normalGain = normalGain
        c.subGain = subGain
        c.preview = preview
        c.count = Int32(pulses.count)
        try withUnsafeMutableBytes(of: &c.pulses) { bytes in
            var last = -1.0
            for (i, pulse) in pulses.enumerated() {
                guard pulse.phase > last, pulse.phase < Double(length),
                      (0..<BT_MAX_BEATS).contains(pulse.index), (0...3).contains(pulse.kind)
                else { throw TransportFailure.badPattern }
                let entry = BTPulse(phase: pulse.phase, index: pulse.index, kind: pulse.kind)
                bytes.storeBytes(of: entry, toByteOffset: i * MemoryLayout<BTPulse>.stride, as: BTPulse.self)
                last = pulse.phase
            }
        }
        return c
    }
}

// The source closure retains this object independently of the UI transport.
// Even an in-flight callback during engine teardown owns a valid DSP handle.
private final class ClockStorage: @unchecked Sendable {
    let raw: OpaquePointer

    init(rate: Double, config: inout BTConfig) throws {
        guard let pointer = bt_create(rate) else { throw TransportFailure.noOutput }
        guard bt_start(pointer, &config) else {
            bt_destroy(pointer)
            throw TransportFailure.badPattern
        }
        raw = pointer
    }

    func source(format: AVAudioFormat) -> AVAudioSourceNode {
        AVAudioSourceNode(format: format) { [self] _, _, frames, audio in
            let list = UnsafeMutableAudioBufferListPointer(audio)
            guard list.count == 1, let samples = list[0].mData else { return kAudio_ParamError }
            bt_render(raw, samples.assumingMemoryBound(to: Float.self), Int32(frames))
            return noErr
        }
    }

    deinit { bt_destroy(raw) }
}

// Compare successive render counters to catch an engine that stopped
// producing buffers without delivering a route or interruption notification.
struct RenderWatch {
    private var last = 0.0
    private var changed: TimeInterval

    init(now: TimeInterval) { changed = now }

    mutating func stalled(seconds: Double, now: TimeInterval) -> Bool {
        if last != seconds {
            last = seconds
            changed = now
        }
        return now - changed >= 3
    }
}

@MainActor
final class AudioTransport {
    var send: ([String: Any]) -> Void = { _ in }
    let backup = PracticeBackup(file: URL.applicationSupportDirectory
        .appending(path: "BunlaTempo/practice-v1.json"))
    var playing: Bool { storage != nil }
    private var engine: AVAudioEngine?
    private var storage: ClockStorage?
    private var pulse: Timer?
    private var last: BTStatus?
    private var watch: RenderWatch?
    private var background = false
    private var observers: [NSObjectProtocol] = []
    #if os(macOS)
    private var deviceListener: AudioObjectPropertyListenerBlock?
    private var outputAddress = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyDefaultOutputDevice,
        mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    #else
    private var sessionActive = false
    #endif

    private func begin(config: inout BTConfig) throws {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try session.setActive(true)
        sessionActive = true
        #endif
        let engine = AVAudioEngine()
        let hardware = engine.outputNode.inputFormat(forBus: 0)
        guard hardware.sampleRate > 0, hardware.channelCount > 0,
              let mono = AVAudioFormat(standardFormatWithSampleRate: hardware.sampleRate, channels: 1)
        else { throw TransportFailure.noOutput }
        let handle = try ClockStorage(rate: hardware.sampleRate, config: &config)
        let node = handle.source(format: mono)
        engine.attach(node)
        #if compiler(>=6.4)
        if #available(macOS 27, iOS 27, *) {
            try engine.connectNode(node, to: engine.mainMixerNode, format: mono)
        } else {
            engine.connect(node, to: engine.mainMixerNode, format: mono)
        }
        #else
        engine.connect(node, to: engine.mainMixerNode, format: mono)
        #endif
        self.storage = handle
        self.engine = engine
        observeChanges(for: engine)
        try engine.start()
        watch = RenderWatch(now: ProcessInfo.processInfo.systemUptime)
        startPolling()
    }

    private func startPolling() {
        pulse?.invalidate()
        // The render callback owns the clock. No lamp animation is visible
        // while locked; keep tracking elapsed time and applied BPM changes.
        let timer = Timer(timeInterval: background ? 0.1 : 1 / 60, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.poll() }
        }
        pulse = timer
        RunLoop.main.add(timer, forMode: .common)
    }

    func setBackground(_ value: Bool) {
        guard value != background else { return }
        background = value
        poll(force: true)
        if playing { startPolling() }
    }

    func command(_ action: String, payload: Any?, practice: Any? = nil) {
        do {
            guard let payload, JSONSerialization.isValidJSONObject(payload) else {
                throw TransportFailure.badPattern
            }
            let data = try JSONSerialization.data(withJSONObject: payload)
            var config = try JSONDecoder().decode(Pattern.self, from: data).configuration()
            if action == "start" {
                guard !playing else { return }
                try begin(config: &config)
                backup.start(practice, preview: config.preview)
            } else if let handle = storage {
                // A previous revision may already be audible between polls.
                if action == "update" { backup.sample(bt_status(handle.raw)) }
                let ok = action == "adjust" ? bt_adjust(handle.raw, &config) : bt_update(handle.raw, &config)
                if !ok { throw TransportFailure.refused }
                backup.update(practice, revision: config.revision, adjust: action == "adjust")
            }
        } catch {
            let pattern = error is DecodingError || (error is TransportFailure &&
                                                     (error as? TransportFailure) != .noOutput)
            stop("error", message: pattern
                ? localText("节拍设置未生效，请检查参数后重试。", "Check the beat settings and try again.")
                : localText("无法启动音频，请检查输出设备后重试。", "Can’t start audio. Check your output device and try again."))
        }
    }

    private func poll(force: Bool = false) {
        guard let handle = storage else { return }
        let status = bt_status(handle.raw)
        if status.finished {
            stop("preview")
            return
        }
        guard engine?.isRunning == true,
              watch?.stalled(seconds: status.seconds, now: ProcessInfo.processInfo.systemUptime) != true else {
            stop("interrupted")
            return
        }
        backup.sample(status, force: force)
        publish(status, force: force)
    }

    private func publish(_ status: BTStatus, force: Bool) {
        guard status.seconds > 0, status.bpm > 0, last?.seconds != status.seconds,
              force || last?.bar != status.bar || last?.index != status.index ||
                  last?.revision != status.revision || last?.bpm != status.bpm else { return }
        last = status
        send(["type": "tick", "bar": status.bar, "index": status.index, "bpm": status.bpm,
              "seconds": status.seconds, "quiet": status.quiet, "revision": status.revision])
    }

    private func observeChanges(for running: AVAudioEngine) {
        let center = NotificationCenter.default
        func observe(_ name: Notification.Name, object: Any? = nil,
                     shouldStop: @escaping (Notification) -> Bool = { _ in true }) {
            observers.append(center.addObserver(forName: name, object: object, queue: nil) {
                [weak self, weak running] note in
                guard shouldStop(note) else { return }
                // Never stop a newly started session for an old queued notification.
                DispatchQueue.main.async {
                    guard let self, let running, self.engine === running else { return }
                    self.stop("interrupted")
                }
            })
        }
        observe(.AVAudioEngineConfigurationChange, object: running)
        #if os(iOS)
        observe(AVAudioSession.interruptionNotification) { note in
            note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue
        }
        observe(AVAudioSession.routeChangeNotification) { note in
            let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            return raw == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue ||
                   raw == AVAudioSession.RouteChangeReason.noSuitableRouteForCategory.rawValue
        }
        observe(AVAudioSession.mediaServicesWereResetNotification)
        observe(AVAudioSession.mediaServicesWereLostNotification)
        #else
        let listener: AudioObjectPropertyListenerBlock = { [weak self, weak running] _, _ in
            DispatchQueue.main.async {
                guard let self, let running, self.engine === running else { return }
                self.stop("interrupted")
            }
        }
        if AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject),
                                                &outputAddress, .main, listener) == noErr {
            deviceListener = listener
        }
        #endif
    }

    func stop(_ reason: String, message: String? = nil) {
        guard playing || reason == "error" else { return }
        pulse?.invalidate()
        pulse = nil
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers.removeAll()
        #if os(macOS)
        if let listener = deviceListener {
            AudioObjectRemovePropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject),
                                                   &outputAddress, .main, listener)
            deviceListener = nil
        }
        #endif
        engine?.stop()
        let final = storage.map { bt_status($0.raw) }
        backup.finish(final)
        if let final, !final.finished { publish(final, force: false) }
        engine = nil
        storage = nil
        last = nil
        watch = nil
        #if os(iOS)
        if sessionActive {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            sessionActive = false
        }
        #endif
        var event: [String: Any] = ["type": "stopped", "reason": reason, "seconds": final?.seconds ?? 0]
        if let message { event["message"] = message }
        send(event)
    }
}
