// SPDX-License-Identifier: Apache-2.0
import AppKit
import WebKit

/// Fixed, local-only acceptance path. No user files, script arguments or ports.
/// The same code runs against an ad hoc app and the final signed candidate.
@MainActor final class LaunchCheck {
    private let fixture = Data("Bunla local round trip".utf8)
    private let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    private var state = "waiting for the bundled page"
    private var receivedDownload = false
    private var verifiedPage = false

    func start() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 25) { self.fail("timeout " + self.state) }
    }
    func fail(_ message: String) -> Never {
        try? FileManager.default.removeItem(at: directory)
        FileHandle.standardError.write(Data("FAIL \(state) · \(message)\n".utf8))
        exit(1)
    }
    func input() -> [URL] {
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
            let file = directory.appendingPathComponent("round-trip.txt")
            try fixture.write(to: file, options: .withoutOverwriting)
            return [file]
        } catch { fail(error.localizedDescription) }
    }
    func received(_ bytes: Data) {
        guard bytes == fixture else { fail("download differed from input") }
        receivedDownload = true
        finish()
    }
    private func finish() {
        guard verifiedPage && receivedDownload else { return }
        try? FileManager.default.removeItem(at: directory)
        print("PASS \(Bundle.main.bundleIdentifier!) · window, controls, audio, import, blob export")
        exit(0)
    }
    func run(_ web: WKWebView, product: String) {
        Task {
            do {
                state = "window"
                guard let window = web.window, window.isVisible else { fail("window hidden") }
                guard window.titlebarAppearsTransparent, window.titlebarSeparatorStyle == .none,
                      !window.styleMask.contains(.fullSizeContentView),
                      window.standardWindowButton(.closeButton) != nil,
                      web.underPageBackgroundColor == window.backgroundColor else {
                    fail("title bar does not match the page or overlaps its controls")
                }
                let snapshot = try await web.takeSnapshot(configuration: nil)
                guard snapshot.size.width >= 420, snapshot.size.height >= 440 else { fail("empty window") }
                state = "controls and audio"
                let result = try await web.callAsyncJavaScript("""
                    const $ = s => document.querySelector(s)
                    if (!document.documentElement.classList.contains('bunla-mac') ||
                        !getComputedStyle(document.body).backgroundImage.startsWith('linear-gradient('))
                      return 'missing Mac title bar blend'
                    if (!document.title.includes(product) || !$('main button')) return 'missing body or title'
                    if (product === 'Bunla Set') {
                      $('#loop').click()
                      if ($('#loop').getAttribute('aria-pressed') !== 'true') return 'loop disabled'
                      $('#loop').click()
                    } else {
                      $(product === 'Bunla Sketch' ? '#info' : '#about').click()
                      if (!$('dialog[open]')?.innerText.trim()) return 'help unavailable'
                      $('dialog[open]').close()
                    }
                    if ((product === 'Bunla Sketch' || product === 'Bunla Remote') &&
                        (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)) return 'capture API missing'
                    const ctx = new OfflineAudioContext(1, 256, 48000)
                    const src = ctx.createConstantSource()
                    src.offset.value = 0.125
                    src.connect(ctx.destination)
                    src.start()
                    const data = (await ctx.startRendering()).getChannelData(0)
                    if (!data.some(x => x === 0.125)) return 'no Web Audio samples'
                    return 'ok'
                """, arguments: ["product": product], in: nil, contentWorld: .page)
                guard result as? String == "ok" else { fail(String(describing: result)) }
                state = "file picker and download"
                let imported = try await web.callAsyncJavaScript("""
                    const file = document.createElement('input')
                    file.type = 'file'
                    document.body.append(file)
                    const changed = new Promise(resolve => file.onchange = resolve)
                    file.click()
                    await changed
                    const bytes = await file.files[0].text()
                    const link = document.createElement('a')
                    link.download = 'round-trip.txt'
                    link.href = URL.createObjectURL(new Blob([bytes], {type:'text/plain'}))
                    document.body.append(link)
                    link.click()
                    return bytes
                """, arguments: [:], in: nil, contentWorld: .page)
                guard imported as? String == String(decoding: fixture, as: UTF8.self) else { fail("input mismatch") }
                state = "download"
                verifiedPage = true
                finish()
            } catch { fail(String(describing: error)) }
        }
    }
}
