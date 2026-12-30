enum HostPhase {
    case active, inactive, background
    enum PedalRoute { case stop, forward, ignore }

    func route(_ command: String, playing: Bool) -> PedalRoute {
        if playing && (command == "toggle" || command == "stop") { return .stop }
        return self == .active ? .forward : .ignore
    }
}

// While WebKit is suspended, retain each tempo or pattern change for the
// journal and one final lamp position. Never queue commands for replay.
struct DeferredEvents {
    private var events = [[String: Any]]()
    private var latest: [String: Any]?
    private var midi: [String: Any]?
    private var warning: [String: Any]?

    mutating func enqueue(_ event: [String: Any]) {
        switch event["type"] as? String {
        case "tick":
            if latest?["bpm"] as? Int32 != event["bpm"] as? Int32 ||
               latest?["revision"] as? Int32 != event["revision"] as? Int32 {
                // A single automatic ramp covers at most 169 BPM values.
                if events.count < 172 { events.append(event) }
            }
            latest = event
        case "stopped":
            appendLatest()
            events.append(event)
        case "midi": midi = event
        case "warning": warning = event
        case "ready": events.append(event)
        default: break
        }
    }

    private mutating func appendLatest() {
        guard let latest else { return }
        if events.last?["seconds"] as? Double != latest["seconds"] as? Double ||
           events.last?["revision"] as? Int32 != latest["revision"] as? Int32 {
            events.append(latest)
        }
        self.latest = nil
    }

    mutating func drain() -> [[String: Any]] {
        appendLatest()
        if let midi { events.append(midi) }
        if let warning { events.append(warning) }
        defer { self = DeferredEvents() }
        return events
    }
}
