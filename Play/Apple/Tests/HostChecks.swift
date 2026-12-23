import AppKit
import WebKit

private final class MockMIDI: MIDIService {
  var output: PlayMIDI.Handler?
  var version: UInt64 = 0
  var enabled = false
  var id = ""

  func update(enabled: Bool, selected: String, generation: UInt64, requestList: Bool) {
    self.enabled = enabled
    version = generation
    id = selected
  }
}

// Place the executable beside the packaged Bundle directory. Inject a synthetic
// service before loading the page. The checks never open a MIDI client or play sound.
@main
struct HostChecks {
  @MainActor static func main() {
    _ = NSApplication.shared
    Task { @MainActor in
      let device = MockMIDI()
      let sandboxed = CommandLine.arguments.contains("--sandbox-store")
      if sandboxed {
        precondition(Bundle.main.bundleIdentifier == "app.bunla-studio.play.hostchecks")
      }
      let store: WKWebsiteDataStore = sandboxed ? .default() : .nonPersistent()
      var simulateTermination = false
      var failures = 0
      @MainActor func newCoordinator() -> WebCoordinator {
        WebCoordinator(dataStore: store, makeMIDI: { device.output = $0; return device }) {
          guard simulateTermination else {
            print("FAIL offline content could not load")
            exit(2)
          }
          failures += 1
        }
      }
      let coordinator = newCoordinator()
      let view = coordinator.makeView()
      // Disable Web Audio before the page initializes, even on a failed preload
      // or if a future localization changes how the Sound toggle is presented.
      let silent = WKUserScript(source: """
        for (const key of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext']) {
          Object.defineProperty(window, key, { value: undefined })
        }
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
      view.configuration.userContentController.addUserScript(silent)
      view.frame = NSRect(x: 0, y: 0, width: 1024, height: 768)
      coordinator.setActive(true)
      do {
        let script = """
          !!document.getElementById('panic')
            && !!document.getElementById('clearPractice')
            && document.getElementById('sound')?.getAttribute('aria-busy') !== 'true'
            && !window.AudioContext && !window.webkitAudioContext && !window.OfflineAudioContext
            && typeof window.webkit?.messageHandlers?.playMidi?.postMessage === 'function'
            && typeof window.PlaySound?.start === 'function'
            && typeof window.playMidiReceive === 'function'
            && typeof window.playMidiDevices === 'function'
            && typeof window.playMidiError === 'function'
            && document.querySelectorAll('[data-instrument]').length === 4
          """
        for _ in 0..<100 {
          try await Task.sleep(for: .milliseconds(100))
          if (try? await view.evaluateJavaScript(script)) as? Bool == true { break }
        }
        guard try await view.evaluateJavaScript(script) as? Bool == true,
          let url = view.url, url.isFileURL, device.version == 0 else {
          print("FAIL initialization or unsolicited MIDI request")
          exit(3)
        }
        _ = try await view.evaluateJavaScript("""
          const sound = document.getElementById('sound')
          if (sound.getAttribute('aria-pressed') === 'true') sound.click()
          if (sound.getAttribute('aria-pressed') !== 'false') throw Error('Expected silent fixture')
          const dialog = document.getElementById('clearPractice')
          const cancel = document.getElementById('keepProgress')
          document.getElementById('lessonClear').click()
          if (!dialog.open || !dialog.contains(cancel) || !cancel.autofocus)
            throw Error('Missing in-page confirmation with a safe default')
          cancel.click()
          if (dialog.open) throw Error('Cancel did not dismiss confirmation')
          window.panicCount = 0
          document.getElementById('panic').addEventListener('click', () => window.panicCount++)
          window.got = []
          const receive = window.playMidiReceive
          window.playMidiReceive = (id, bytes) => {
            got.push([id, bytes])
            receive(id, bytes)
          }
          document.getElementById('connect').click()
          true
          """)
        for _ in 0..<50 where !device.enabled { try await Task.sleep(for: .milliseconds(20)) }
        precondition(device.enabled && device.id == "")
        let source = InputSource(endpoint: 15, uid: -42, name: "🎹 '42'")
        let version = device.version
        device.output?(version, .devices([source]))
        for _ in 0..<50 where device.id.isEmpty { try await Task.sleep(for: .milliseconds(20)) }
        precondition(device.id == source.id)
        let twin = InputSource(endpoint: 15, uid: 7, name: source.name)
        let connected = """
          document.getElementById('signal').classList.contains('lit')
          && document.getElementById('input').value === 'midi:-42'
          && document.getElementById('input').selectedOptions[0]?.textContent === "🎹 '42'"
          """
        device.output?(device.version, .devices([twin]))
        guard try await view.evaluateJavaScript("!document.getElementById('signal').classList.contains('lit')") as? Bool == true,
          device.id == source.id else {
          print("FAIL switched to another device with the same name")
          exit(5)
        }
        device.output?(device.version, .devices([twin, source]))
        guard try await view.evaluateJavaScript(connected) as? Bool == true else {
          print("FAIL reconnect by unique ID")
          exit(6)
        }
        device.output?(version, .input(source.id, [[176, 64, 127]]))
        device.output?(device.version, .input("midi:7", [[176, 64, 127]]))
        device.output?(device.version, .input(source.id, [[176, 64, 0], [228, 4, 64]]))
        device.output?(device.version, .input(source.id, [[144, 32, 1], [128, 32, 0]]))
        _ = try await view.evaluateJavaScript("location.assign('data:text/html,untrusted'); true")
        try await Task.sleep(for: .milliseconds(300))
        coordinator.setActive(false)
        precondition(!device.enabled)
        device.output?(device.version, .input(source.id, [[176, 64, 127]]))
        let expected = """
          window.panicCount === 1
          && document.getElementById('sound').getAttribute('aria-pressed') === 'false'
          && JSON.stringify(got) === JSON.stringify([
            ['midi:-42',[176,64,0]], ['midi:-42',[228,4,64]],
            ['midi:-42',[144,32,1]], ['midi:-42',[128,32,0]]
          ])
          """
        guard view.url == url, try await view.evaluateJavaScript(expected) as? Bool == true else {
          print("FAIL navigation, message filtering or interruption")
          exit(4)
        }
        coordinator.setActive(true)
        precondition(device.enabled && device.id == source.id)
        _ = try await view.evaluateJavaScript("document.getElementById('connect').click(); true")
        for _ in 0..<50 where device.enabled { try await Task.sleep(for: .milliseconds(20)) }
        precondition(!device.enabled && device.id.isEmpty)
        // Exercise the termination callback and the same fresh-host lifecycle as Try again.
        simulateTermination = true
        coordinator.webViewWebContentProcessDidTerminate(view)
        simulateTermination = false
        precondition(failures == 1)
        coordinator.stop()
        let lastVersion = device.version
        let retry = newCoordinator()
        let reopened = retry.makeView()
        reopened.configuration.userContentController.addUserScript(silent)
        reopened.frame = NSRect(x: 0, y: 0, width: 680, height: 480)
        retry.setActive(true)
        for _ in 0..<100 {
          try await Task.sleep(for: .milliseconds(100))
          if (try? await reopened.evaluateJavaScript(script)) as? Bool == true { break }
        }
        guard reopened.url == url, try await reopened.evaluateJavaScript(script) as? Bool == true,
          !device.enabled, device.version == lastVersion else {
          print("FAIL fresh panel after termination")
          exit(7)
        }
        retry.stop()
        print("PASS retry without unsolicited MIDI after simulated termination, sandbox store: \(sandboxed)")
        print("PASS silent local panel, confirmation, simulated WK MIDI, stale input, navigation, interruption and disconnect")
        exit(0)
      } catch {
        print("FAIL", error)
        exit(1)
      }
    }
    NSApp.run()
  }
}
