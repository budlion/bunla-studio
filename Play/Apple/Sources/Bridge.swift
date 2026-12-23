import CoreMIDI
import Foundation

enum PlayPage {
  static func accepts(_ url: URL?, mainFrame: Bool, page: URL?) -> Bool {
    guard mainFrame, let page, page.isFileURL, let url else { return false }
    return url == page
  }
}

enum MIDIRequest: Equatable {
  case list
  case connect(String)
  case disconnect

  init?(_ body: Any) {
    guard let request = body as? [String: String] else { return nil }
    switch request["type"] {
    case "list": self = .list
    case "disconnect": self = .disconnect
    case "connect":
      guard let id = request["id"] else { return nil }
      if !id.isEmpty {
        guard id.hasPrefix("midi:"), let uid = Int32(id.dropFirst(5)), uid != 0,
          id == "midi:\(uid)" else { return nil }
      }
      self = .connect(id)
    default: return nil
    }
  }
}

struct InputSource: Equatable {
  let endpoint: MIDIEndpointRef
  let uid: MIDIUniqueID
  let name: String
  var id: String { "midi:\(uid)" }

  static func select(_ id: String, from sources: [Self]) -> Self? {
    let matches = sources.filter { $0.id == id }
    return matches.count == 1 ? matches.first : nil
  }

  static func available() -> [Self] {
    let sources: [Self] = (0..<MIDIGetNumberOfSources()).compactMap { n in
      let endpoint = MIDIGetSource(n)
      var uid: MIDIUniqueID = 0
      var offline: Int32 = 0
      guard endpoint != 0,
        MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyUniqueID, &uid) == noErr,
        uid != 0 else { return nil }
      MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyOffline, &offline)
      guard offline == 0 else { return nil }
      var value: Unmanaged<CFString>?
      MIDIObjectGetStringProperty(endpoint, kMIDIPropertyDisplayName, &value)
      let name = value?.takeRetainedValue() as String? ?? "MIDI input"
      return Self(endpoint: endpoint, uid: uid, name: name)
    }
    // Never present ambiguous IDs as selectable devices.
    let byID = Dictionary(grouping: sources, by: \.uid)
    return sources.filter { byID[$0.uid]?.count == 1 }
  }
}

enum MIDIBytes {
  // Parse the entire list while it is owned by Core MIDI, including mixed-size UMPs.
  static func decode(_ events: UnsafePointer<MIDIEventList>) -> [[UInt8]] {
    var batch = [[UInt8]]()
    withUnsafeMutablePointer(to: &batch) { pointer in
      MIDIEventListForEachEvent(events, { context, _, message in
        guard let context, message.type == .channelVoice1 else { return }
        let voice = message.channelVoice1
        let a: UInt8
        let b: UInt8
        switch voice.status {
        case .noteOff, .noteOn:
          a = voice.note.number
          b = voice.note.velocity
        case .controlChange:
          a = voice.controlChange.index
          b = voice.controlChange.data
        case .pitchBend:
          a = UInt8(voice.pitchBend & 127)
          b = UInt8(voice.pitchBend >> 7)
        default: return
        }
        guard a < 128, b < 128, voice.channel < 16 else { return }
        let status = UInt8(voice.status.rawValue << 4) | voice.channel
        context.assumingMemoryBound(to: [[UInt8]].self).pointee.append([status, a, b])
      }, pointer)
    }
    return batch
  }
}
