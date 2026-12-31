import AppKit
import CoreMIDI
import WebKit

// Compile alongside WebCoordinator and put the executable beside the generated
// Bundle directory. No device, persistent WebKit store or system save panel.
private final class TestInput: MIDIService {
  var output: PlayMIDI.Handler?
  var version: UInt64 = 0
  var id = ""
  func update(enabled: Bool, selected: String, generation: UInt64, requestList: Bool) {
    version = generation
    id = selected
  }
}

@main struct TransferTests {
  @MainActor static func main() {
    _ = NSApplication.shared
    Task { @MainActor in
      do {
        try await check()
        print("PASS silent Play WebKit capture, MIDI packet timestamps, export cancellation and retry")
        exit(0)
      } catch {
        print("FAIL Play transfer", error)
        exit(1)
      }
    }
    NSApp.run()
  }

  @MainActor static func check() async throws {
    let data = #"{"kind":"bunla.play.take","version":1,"bpm":100,"voice":"piano","notes":[{"pitch":60,"velocity":76,"start":0,"duration":1}],"sustain":[]}"#
    precondition(PlayTakeExport(data)?.json == data)
    precondition(PlayTakeExport(data + String(repeating: " ", count: 1_048_576)) == nil)
    precondition(PlayTakeExport(data.replacingOccurrences(of: "piano", with: "piano\",\"path\":\"x")) == nil)
    precondition(PlayTakeExport(["path": "test"]) == nil)
    var list = MIDIEventList()
    withUnsafeMutablePointer(to: &list) { ptr in
      let first = MIDIEventListInit(ptr, ._1_0)
      let word: [UInt32] = [0x2090_3c58]
      _ = MIDIEventListAdd(ptr, MemoryLayout<MIDIEventList>.size, first, 1234, 1, word)
      let batch = MIDIBytes.timed(ptr)
      precondition(batch.timestamps == [1234] && batch.messages == [[144, 60, 88]])
    }
    let device = TestInput()
    let coordinator = WebCoordinator(dataStore: .nonPersistent(), makeMIDI: { device.output = $0; return device }) {
      print("FAIL offline page did not load")
      exit(2)
    }
    let view = coordinator.makeView()
    var exports = [String]()
    coordinator.takeRequest = { text, done in
      exports.append(text)
      done(exports.count > 1)
    }
    defer { coordinator.stop() }
    view.configuration.userContentController.addUserScript(WKUserScript(source: """
      // Simulate the visible document of an active window in this offscreen fixture.
      Object.defineProperty(document, 'hidden', {value:false})
      for (const key of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext'])
        Object.defineProperty(window, key, {value:undefined})
      """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    view.frame = NSRect(x: 0, y: 0, width: 900, height: 720)
    coordinator.setActive(true)
    for _ in 0..<150 where device.version == 0 { try await Task.sleep(for: .milliseconds(40)) }
    precondition(device.version > 0)
    let source = InputSource(endpoint: 11, uid: 11, name: "Silent test")
    device.output?(device.version, .devices([source]))
    for _ in 0..<60 where device.id.isEmpty { try await Task.sleep(for: .milliseconds(25)) }
    precondition(device.id == source.id)
    _ = try await view.evaluateJavaScript("""
      document.getElementById('recordTake').click()
      document.getElementById('startTake').click()
      if (!window.PlayTake.active) throw Error('Recorder did not start')
      true
      """)
    try await Task.sleep(for: .milliseconds(400))
    var base = mach_timebase_info_data_t()
    mach_timebase_info(&base)
    let now = mach_absolute_time()
    let stamps = [300, 250, 125, 50].map { now - UInt64($0 * 1_000_000) * UInt64(base.denom) / UInt64(base.numer) }
    device.output?(device.version, .input(source.id,
      [[144, 60, 88], [176, 64, 127], [128, 60, 0], [176, 64, 0]], timestamps: stamps))
    _ = try await view.evaluateJavaScript("""
      document.getElementById('recordTake').click()
      document.getElementById('saveTake').click()
      true
      """)
    for pass in 1...2 {
      for _ in 0..<60 {
        if exports.count == pass,
           try await view.evaluateJavaScript("!document.getElementById('saveTake').disabled") as? Bool == true { break }
        try await Task.sleep(for: .milliseconds(25))
      }
      guard exports.count == pass else {
        print("FAIL missing export", pass, try await view.evaluateJavaScript("document.getElementById('takePanel').innerText") as Any)
        exit(3)
      }
      if pass == 1 {
        _ = try await view.evaluateJavaScript("document.getElementById('saveTake').click();true")
      }
    }
    precondition(exports[0] == exports[1])
    struct Take: Decodable {
      struct Note: Decodable { let pitch, velocity: Int; let duration: Double }
      struct Point: Decodable { let value: Int; let beat: Double }
      let notes: [Note]
      let sustain: [Point]
    }
    let take = try JSONDecoder().decode(Take.self, from: Data(exports[0].utf8))
    precondition(take.notes.count == 1 && take.notes[0].velocity == 88 && take.notes[0].pitch == 60)
    precondition(abs(take.notes[0].duration - 0.35) < 0.015)
    precondition(take.sustain.map(\.value) == [0, 1, 0])
    precondition(abs(take.sustain[2].beat - take.sustain[1].beat - 0.4) < 0.015)
  }
}
