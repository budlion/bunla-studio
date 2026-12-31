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
      var nativeChinese: Bool?
      @MainActor func newCoordinator() -> WebCoordinator {
        WebCoordinator(dataStore: store, makeMIDI: { device.output = $0; return device },
                       languageChanged: { nativeChinese = $0 }) {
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
      // The sandbox probe has its own persistent store. Start its first page
      // without a remembered device even on consecutive runs of this check.
      view.configuration.userContentController.addUserScript(WKUserScript(
        source: "localStorage.removeItem('bunla.play.port'); localStorage.removeItem('bunla.liveScore.study.1.Play')",
        injectionTime: .atDocumentStart, forMainFrameOnly: true))
      view.frame = NSRect(x: 0, y: 0, width: 1024, height: 768)
      coordinator.setActive(true)
      do {
        let script = """
          !!document.getElementById('panic')
            && !!document.getElementById('clearPractice')
            && !!document.getElementById('showPractice')
            && document.getElementById('sound')?.getAttribute('aria-busy') !== 'true'
            && !window.AudioContext && !window.webkitAudioContext && !window.OfflineAudioContext
            && typeof window.webkit?.messageHandlers?.playMidi?.postMessage === 'function'
            && window.bunlaPlatform === 'mac'
            && typeof window.bunlaActivateMIDI === 'function'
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
        for _ in 0..<50 where !device.enabled { try await Task.sleep(for: .milliseconds(20)) }
        guard try await view.evaluateJavaScript(script) as? Bool == true,
          let url = view.url, url.isFileURL, device.enabled, device.id.isEmpty else {
          print("FAIL active native panel did not request initial MIDI discovery")
          exit(3)
        }
        guard let chinese = try await view.evaluateJavaScript("document.documentElement.lang.startsWith('zh')") as? Bool,
          nativeChinese == chinese else {
          print("FAIL native language at startup")
          exit(9)
        }
        // This exercises the page's click handler in WKWebView. Opening the
        // iPadOS menu itself still needs a touch device.
        let pickerFocus = try await view.evaluateJavaScript("""
          (() => {
            for (const id of ['count', 'anchor', 'channel']) {
              const picker = document.getElementById(id)
              picker.focus({ preventScroll: true })
              if (document.activeElement !== picker) return 'focus ' + id
              picker.dispatchEvent(new MouseEvent('click', {
                bubbles: true, composed: true, detail: 1, cancelable: true
              }))
              if (document.activeElement !== picker) return 'blur ' + id
              picker.blur()
            }
            return 'ok'
          })()
          """) as? String
        guard pickerFocus == "ok" else {
          print("FAIL WebKit picker lost focus \(pickerFocus ?? "unknown")")
          exit(17)
        }
        print("PASS WebKit keeps picker focus through click")
        let study = try await view.evaluateJavaScript("""
          (() => {
            const launch = () => {
              document.getElementById('showLiveScore').click()
              return document.querySelector('#bunla-live-score>div').shadowRoot
            }
            const root = launch()
            for (const selector of ['#open-library', '[data-work=twinkle]', '#next', '#settings', '[data-option=share-study]'])
              root.querySelector(selector).click()
            const code = root.querySelector('.study-share input').value
            if (root.querySelector('.study-share a')) return 'unexpected external link'
            root.querySelector('.study-share').close()
            root.querySelector('#back').click()
            root.querySelector('#back').click()
            const reopened = launch()
            reopened.querySelector('#open-library').click()
            reopened.querySelector('.rp-resume').click()
            if (reopened.querySelector('#app').dataset.repertoire !== 'twinkle' ||
                Number(reopened.querySelector('.range input').value) <= 0) return 'missing position'
            reopened.querySelector('#loop').click()
            reopened.querySelector('[data-option=loop-range]').click()
            const last = reopened.querySelector('#loop-b')
            const apply = reopened.querySelector('.loop-range button[type=submit]')
            if (reopened.querySelector('#loop-a').value !== '2' || last.max !== '24') return 'wrong bar bounds'
            const changeEnd = bar => {
              last.value = bar
              last.dispatchEvent(new Event('input'))
            }
            changeEnd(25)
            if (!apply.disabled) return 'out-of-bounds loop accepted'
            changeEnd(1)
            if (!apply.disabled) return 'reversed loop accepted'
            changeEnd(24)
            if (apply.disabled) return 'last bar unavailable'
            apply.click()
            reopened.querySelector('#library').click()
            reopened.querySelector('[data-work=ode]').click()
            reopened.querySelector('#next').click()
            reopened.querySelector('#back').click()
            reopened.querySelector('#back').click()
            const again = launch()
            again.querySelector('#open-library').click()
            if (!again.querySelector('.rp-resume[data-resume=ode]')) return 'wrong recent work'
            again.querySelector('.rp-list [data-resume=twinkle]').click()
            if (again.querySelector('#app').dataset.repertoire !== 'twinkle' ||
                Number(again.querySelector('.range input').value) <= 0) return 'lost older position'
            if (!again.querySelector('#loop').getAttribute('aria-label').includes('2–24')) return 'lost range'
            again.querySelector('#settings').click()
            again.querySelector('[data-option=share-study]').click()
            const longCode = again.querySelector('.study-share input').value
            if (again.querySelector('.study-share a')) return 'unexpected range link'
            again.querySelector('.study-share').close()
            again.querySelector('#back').click()
            again.querySelector('#back').click()
            return [code, longCode]
          })()
          """) as? [String]
        guard study == ["BP1.twinkle.P2.0.100", "BP1.twinkle.P2.23.100"] else {
          print("FAIL WebKit offline practice code, A–B loop or resume")
          exit(21)
        }
        print("PASS WebKit offline practice codes and per-work A–B resume without an external link")
        // Exercise the actual WK message boundary. Substitute only the picker,
        // never open a panel or read a user's file.
        var savedBoard: String?
        var received = 0
        coordinator.boardRequest = { json, finish in
          received += 1
          if let json { savedBoard = json } else { finish(savedBoard) }
        }
        _ = try await view.evaluateJavaScript("""
          document.querySelector('#showBoard').click()
          window.boardRoot = document.querySelector('#bunla-board').shadowRoot
          const add = window.boardRoot.querySelector('#add')
          add.value = 'amp'
          add.dispatchEvent(new Event('change'))
          window.boardRoot.querySelector('#save').click()
          """)
        for _ in 0..<50 where received == 0 { try await Task.sleep(for: .milliseconds(20)) }
        precondition(savedBoard?.contains(#""kind":"amp""#) == true && received == 1)
        _ = try await view.evaluateJavaScript("""
          window.boardRoot.querySelector('#close').click()
          document.querySelector('#showBoard').click()
          window.boardRoot = document.querySelector('#bunla-board').shadowRoot
          window.boardRoot.querySelector('#load').click()
          """)
        let imported = "!!window.boardRoot.querySelector('.unit.amp')"
        for _ in 0..<50 {
          if try await view.evaluateJavaScript(imported) as? Bool == true { break }
          try await Task.sleep(for: .milliseconds(20))
        }
        guard try await view.evaluateJavaScript(imported) as? Bool == true, received == 2 else {
          print("FAIL pedalboard round trip in the offline WebView")
          exit(16)
        }
        _ = try await view.evaluateJavaScript("window.boardRoot.querySelector('#close').click()")
        coordinator.boardRequest = nil
        print("PASS offline pedalboard export and import through native bridge")
        for expected in [!chinese, chinese] {
          _ = try await view.evaluateJavaScript("document.getElementById('language').click(); true")
          for _ in 0..<50 where nativeChinese != expected { try await Task.sleep(for: .milliseconds(20)) }
          precondition(nativeChinese == expected, "Native Quit must follow the panel language")
        }
        _ = try await view.evaluateJavaScript("""
          const sound = document.getElementById('sound')
          if (sound.getAttribute('aria-pressed') === 'true') sound.click()
          if (sound.getAttribute('aria-pressed') !== 'false') throw Error('Expected silent fixture')
          const picker = document.getElementById('library')
          document.getElementById('libraryOpen').click()
          if (!picker.open || picker.querySelectorAll('[data-voice]').length !== Object.keys(window.PlayVoices).length)
            throw Error('Offline instrument library did not open with all voices')
          document.getElementById('libraryClose').click()
          if (picker.open) throw Error('Instrument library did not close')
          const teaching = document.getElementById('teaching')
          if (teaching.getClientRects().length || !document.getElementById('deck').getClientRects().length)
            throw Error('Expected the performance controls without a lesson on launch')
          document.getElementById('showPractice').click()
          if (!teaching.getClientRects().length) throw Error('Practice did not open')
          const dialog = document.getElementById('clearPractice')
          const cancel = document.getElementById('keepProgress')
          document.getElementById('lessonClear').click()
          if (!dialog.open || !dialog.contains(cancel) || !cancel.autofocus)
            throw Error('Missing in-page confirmation with a safe default')
          cancel.click()
          if (dialog.open) throw Error('Cancel did not dismiss confirmation')
          document.getElementById('lessonFree').click()
          if (teaching.getClientRects().length) throw Error('Free play did not dismiss practice')
          window.panicCount = 0
          document.getElementById('panic').addEventListener('click', () => window.panicCount++)
          window.got = []
          const receive = window.playMidiReceive
          window.playMidiReceive = (id, bytes) => {
            got.push([id, bytes])
            receive(id, bytes)
          }
          true
          """)
        let source = InputSource(endpoint: 15, uid: -42, name: "🎹 '42'")
        let version = device.version
        device.output?(version, .devices([]))
        guard try await view.evaluateJavaScript("""
          document.getElementById('input').disabled
          && !document.getElementById('signal').classList.contains('lit')
          """) as? Bool == true, device.enabled, device.id.isEmpty else {
          print("FAIL waiting for a keyboard after an empty scan")
          exit(8)
        }
        let twin = InputSource(endpoint: 16, uid: 7, name: source.name)
        device.output?(version, .devices([source, twin]))
        for _ in 0..<50 where device.id.isEmpty { try await Task.sleep(for: .milliseconds(20)) }
        precondition(device.id == source.id)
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
        let disconnectedVersion = device.version
        coordinator.setActive(false)
        coordinator.setActive(true)
        guard try await view.evaluateJavaScript("""
          !document.getElementById('connect').disabled
          && !document.getElementById('connect').classList.contains('active')
          """) as? Bool == true, !device.enabled, device.version == disconnectedVersion else {
          print("FAIL returning to a manually disconnected panel restarted discovery")
          exit(10)
        }
        // A tap can reach the page just before the scene deactivates. Its IPC
        // message arrives later, while the native port is suspended.
        @MainActor func tapAndSuspend(_ control: String) {
          view.evaluateJavaScript("document.getElementById('\(control)').click()")
          coordinator.setActive(false)
        }
        tapAndSuspend("connect")
        guard try await view.evaluateJavaScript("document.getElementById('connect').disabled") as? Bool == true,
          !device.enabled, device.version == disconnectedVersion else {
          print("FAIL discovery must not start in the background")
          exit(25)
        }
        coordinator.setActive(true)
        for _ in 0..<50 where !device.enabled { try await Task.sleep(for: .milliseconds(20)) }
        guard device.enabled else {
          print("FAIL foreground dropped the pending discovery request")
          exit(26)
        }
        device.output?(device.version, .devices([twin, source]))
        for _ in 0..<50 where device.id.isEmpty { try await Task.sleep(for: .milliseconds(20)) }
        precondition(device.id == source.id, "Remember the chosen keyboard across reconnects")
        _ = try await view.evaluateJavaScript("""
          const next = document.getElementById('nextInput')
          if (next.hidden) throw Error('Missing switch with two keyboards')
          next.click()
          """)
        for _ in 0..<50 where device.id != twin.id { try await Task.sleep(for: .milliseconds(20)) }
        precondition(device.id == twin.id, "Explicit switching must select the other keyboard by ID")
        let previous = device.version
        _ = try await view.evaluateJavaScript("got.length = 0")
        tapAndSuspend("nextInput")
        let suspended = device.version
        guard try await view.evaluateJavaScript(connected) as? Bool == true,
          !device.enabled, device.version == suspended else {
          print("FAIL a pending keyboard switch must not open a port in the background")
          exit(22)
        }
        coordinator.setActive(true)
        guard device.enabled, device.id == source.id else {
          print("FAIL foreground resumed the old port after a pending keyboard switch")
          exit(23)
        }
        device.output?(previous, .input(source.id, [[144, 60, 88]]))
        device.output?(device.version, .input(twin.id, [[144, 60, 88]]))
        device.output?(device.version, .input(source.id, [[144, 62, 98], [128, 62, 0]]))
        guard try await view.evaluateJavaScript("""
          JSON.stringify(got) === JSON.stringify([
            ['midi:-42',[144,62,98]], ['midi:-42',[128,62,0]]
          ])
          """) as? Bool == true else {
          print("FAIL the foreground session accepted stale input or lost the first note")
          exit(24)
        }
        print("PASS suspended keyboard switch, stale input rejection and foreground first note")
        // Exercise the termination callback and the same fresh-host lifecycle as Try again.
        simulateTermination = true
        coordinator.webViewWebContentProcessDidTerminate(view)
        simulateTermination = false
        precondition(failures == 1 && !device.enabled && device.id.isEmpty)
        coordinator.stop()
        let lastVersion = device.version
        let retry = newCoordinator()
        let reopened = retry.makeView()
        reopened.configuration.userContentController.addUserScript(silent)
        reopened.frame = NSRect(x: 0, y: 0, width: 680, height: 480)
        for _ in 0..<100 {
          try await Task.sleep(for: .milliseconds(100))
          if (try? await reopened.evaluateJavaScript(script)) as? Bool == true { break }
        }
        guard reopened.url == url, try await reopened.evaluateJavaScript(script) as? Bool == true,
          !device.enabled, device.version == lastVersion else {
          print("FAIL inactive retry panel after termination")
          exit(7)
        }
        retry.setActive(true)
        for _ in 0..<50 where !device.enabled { try await Task.sleep(for: .milliseconds(20)) }
        precondition(device.enabled && device.id.isEmpty)
        device.output?(device.version, .devices([twin, source]))
        for _ in 0..<50 where device.id.isEmpty { try await Task.sleep(for: .milliseconds(20)) }
        precondition(device.id == source.id, "Retry after activation must restore the remembered input")
        retry.stop()
        precondition(!device.enabled)
        print("PASS active-only discovery, empty scan, hotplug and retry, sandbox store: \(sandboxed)")
        print("PASS silent library, language, confirmation, simulated WK MIDI, stale input, navigation, interruption and disconnect")
        exit(0)
      } catch {
        print("FAIL", error)
        exit(1)
      }
    }
    NSApp.run()
  }
}
