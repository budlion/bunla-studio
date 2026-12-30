import Foundation

func localText(_ zh: String, _ en: String, languages: [String] = Locale.preferredLanguages) -> String {
    for language in languages {
        switch language.lowercased().split(separator: "-").first {
        case "zh": return zh
        case "en": return en
        default: continue
        }
    }
    return zh
}

// WebKit can be suspended while AVAudioEngine is still rendering. Keep one
// eligible, uncommitted take in the app container. Web owns the journal and
// explicitly acknowledges the same ID after a successful save or discard.
final class PracticeBackup {
    private struct Settings: Codable {
        struct Ramp: Codable { let every, step, target: Int }
        struct Gap: Codable { let on, off: Int }
        let m, d, v: Int
        var bpm, skin: Int
        let beat: [String]
        let pattern: String
        var volume: Double
        var gains: [Double]
        let ramp: Ramp
        let gap: Gap
    }

    private struct Metadata: Decodable {
        let id: String?
        let start: Int64?
        let day: String?
        let offset: Int?
        let settings: Settings
        let unit: String

        static func decode(_ payload: Any?) -> Metadata? {
            guard let payload, JSONSerialization.isValidJSONObject(payload),
                  let data = try? JSONSerialization.data(withJSONObject: payload),
                  let value = try? JSONDecoder().decode(Self.self, from: data),
                  !value.unit.isEmpty else { return nil }
            return value
        }
    }

    private struct Segment: Codable {
        let at: Double
        let bpm: Int
        let unit: String
    }

    private struct Record: Codable {
        let id: String
        let start: Int64
        let day: String
        let offset: Int
        var settings: Settings
        var seconds = 0
        var segments: [Segment] = []
    }

    private final class Take {
        var record: Record
        var unit: String
        var nextWrite = 60
        var pending: (revision: Int32, settings: Settings, unit: String)?
        init(_ record: Record, unit: String) {
            self.record = record
            self.unit = unit
        }
    }

    private let file: URL
    private var active: Take?
    private var warned = false
    var warning: (String) -> Void = { _ in }

    init(file: URL) { self.file = file }

    private func warnOnce() {
        guard !warned else { return }
        warned = true
        warning(localText("无法更新练习备份，请检查本机存储空间。",
                          "Can’t update the practice backup. Check the available storage."))
    }

    func recovery() -> [String: Any]? {
        guard active == nil, FileManager.default.fileExists(atPath: file.path) else { return nil }
        do {
            let data = try Data(contentsOf: file)
            let record = try JSONDecoder().decode(Record.self, from: data)
            guard !record.id.isEmpty, record.seconds >= 60, !record.segments.isEmpty else {
                warnOnce()
                return nil
            }
            return try JSONSerialization.jsonObject(with: data) as? [String: Any]
        } catch {
            warnOnce()
            return nil
        }
    }

    func settle(_ id: String) {
        guard active == nil, recovery()?["id"] as? String == id else { return }
        do { try FileManager.default.removeItem(at: file) }
        catch { warnOnce() }
    }

    func start(_ payload: Any?, preview: Bool) {
        guard !preview, active == nil, let payload else { return }
        warned = false
        guard !FileManager.default.fileExists(atPath: file.path),
              let meta = Metadata.decode(payload), let id = meta.id, !id.isEmpty,
              let start = meta.start, let day = meta.day, let offset = meta.offset else {
            warnOnce()
            return
        }
        active = Take(Record(id: id, start: start, day: day, offset: offset,
                             settings: meta.settings), unit: meta.unit)
    }

    func update(_ payload: Any?, revision: Int32, adjust: Bool) {
        guard let active, let meta = Metadata.decode(payload) else { return }
        if adjust {
            active.record.settings.volume = meta.settings.volume
            active.record.settings.gains = meta.settings.gains
            active.pending?.settings.volume = meta.settings.volume
            active.pending?.settings.gains = meta.settings.gains
            changeSkin(meta.settings.skin)
        } else {
            active.pending = (revision, meta.settings, meta.unit)
        }
    }

    func changeSkin(_ skin: Int) {
        guard (0...5).contains(skin) else { return }
        active?.record.settings.skin = skin
        active?.pending?.settings.skin = skin
    }

    // Called only by the main-thread status reader. Derive time and speed
    // from completed render buffers, including quiet bars, never wall time.
    func sample(_ status: BTStatus, force: Bool = false) {
        guard let active, status.seconds > 0, status.bpm > 0 else { return }
        if let pending = active.pending, status.revision == pending.revision {
            active.record.settings = pending.settings
            active.unit = pending.unit
            active.pending = nil
        }
        let bpm = Int(status.bpm)
        let previous = active.record.segments.last
        if previous?.bpm != bpm || previous?.unit != active.unit {
            active.record.segments.append(Segment(at: previous == nil ? 0 : status.seconds,
                                                   bpm: bpm, unit: active.unit))
            active.record.settings.bpm = bpm
        }
        let seconds = Int(status.seconds)
        guard seconds >= 60, force || seconds >= active.nextWrite else { return }
        active.record.settings.bpm = bpm
        active.record.seconds = seconds
        active.nextWrite = seconds + 10
        do {
            var directory = file.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            var flags = URLResourceValues()
            flags.isExcludedFromBackup = true
            try directory.setResourceValues(flags)
            var options: Data.WritingOptions = .atomic
            #if os(iOS)
            options.insert(.completeFileProtectionUntilFirstUserAuthentication)
            #endif
            try JSONEncoder().encode(active.record).write(to: file, options: options)
        } catch { warnOnce() }
    }

    func finish(_ status: BTStatus?) {
        if let status { sample(status, force: true) }
        active = nil
    }
}
