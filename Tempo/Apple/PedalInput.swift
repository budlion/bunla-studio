import CoreMIDI
import Foundation

struct PedalLatch {
    private var down = Set<UInt64>()
    private var discardThrough: UInt64 = 0

    mutating func silence(at time: UInt64) { discardThrough = time }
    mutating func disconnect(_ source: MIDIEndpointRef) {
        down = down.filter { $0 >> 16 != UInt64(source) }
    }
    mutating func accept(source: MIDIEndpointRef, channel: UInt8, slot: UInt8,
                         pressed: Bool, received: UInt64) -> Bool {
        let key = UInt64(source) << 16 | UInt64(channel) << 8 | UInt64(slot)
        guard pressed else { down.remove(key); return false }
        // Retain queued presses as held until release, but never let a
        // press from before a stop or foreground change restart the clock.
        return down.insert(key).inserted && received > discardThrough
    }
}

// Connected sources only. No Bluetooth discovery, virtual MIDI port or output.
// Keyboard-mode foot switches use the same key handlers as the web build.
@MainActor
final class PedalInput {
    var send: ([String: Any]) -> Void = { _ in }
    private var client: MIDIClientRef = 0
    private var port: MIDIPortRef = 0
    private var sources = Set<MIDIEndpointRef>()
    private var latch = PedalLatch()
    private var generation: UInt64 = 0
    private let actions = ["toggle", "down", "up", "tap"]

    func setEnabled(_ enabled: Bool) {
        guard enabled else {
            close()
            send(["type": "midi", "message": localText("MIDI 已关闭", "MIDI is off")])
            return
        }
        if port != 0 { refresh(); return }
        let token = generation
        let result = MIDIClientCreateWithBlock("Bunla Tempo" as CFString, &client) { [weak self] notification in
            switch notification.pointee.messageID {
            case .msgSetupChanged, .msgObjectAdded, .msgObjectRemoved:
                DispatchQueue.main.async {
                    guard let self, token == self.generation else { return }
                    self.refresh()
                }
            default: break
            }
        }
        guard result == noErr else { fail(); return }
        let status = MIDIInputPortCreateWithProtocol(client, "Pedals" as CFString, ._1_0, &port) {
            [weak self] list, context in
            let source = MIDIEndpointRef(truncatingIfNeeded: UInt(bitPattern: context))
            let received = DispatchTime.now().uptimeNanoseconds
            tempo_pedals(list) { channel, slot, pressed in
                DispatchQueue.main.async {
                    guard let self, token == self.generation, self.sources.contains(source) else { return }
                    guard self.latch.accept(source: source, channel: channel, slot: slot,
                                            pressed: pressed, received: received) else { return }
                    self.send(["type": "command", "command": self.actions[Int(slot % 4)]])
                }
            }
        }
        guard status == noErr else { fail(); return }
        refresh()
    }

    private func refresh() {
        guard port != 0 else { return }
        let available = Set((0..<MIDIGetNumberOfSources()).map(MIDIGetSource).filter { $0 != 0 })
        for removed in sources.subtracting(available) {
            MIDIPortDisconnectSource(port, removed)
            sources.remove(removed)
            latch.disconnect(removed)
        }
        for source in available.subtracting(sources) {
            let context = UnsafeMutableRawPointer(bitPattern: UInt(source))
            if MIDIPortConnectSource(port, source, context) == noErr { sources.insert(source) }
        }
        let message = sources.isEmpty
            ? localText("等待连接 MIDI 踏板", "Waiting for a MIDI pedal")
            : localText("已连接 \(sources.count) 个 MIDI 输入",
                        sources.count == 1 ? "1 MIDI input connected" : "\(sources.count) MIDI inputs connected")
        send(["type": "midi", "message": message])
    }

    private func fail() {
        close()
        send(["type": "midi", "message": localText("无法打开 MIDI 输入，请重试。", "Can’t open MIDI input. Try again.")])
    }

    func discardQueuedPresses() { latch.silence(at: DispatchTime.now().uptimeNanoseconds) }

    func close() {
        generation &+= 1
        sources.removeAll()
        latch = PedalLatch()
        if port != 0 { MIDIPortDispose(port); port = 0 }
        if client != 0 { MIDIClientDispose(client); client = 0 }
    }
}
