import SwiftUI
import Combine

/// Measure the actual SwiftUI header, including its adaptive fallback. A
/// fixed outer size alone can hide a shifting button or truncated caption.
@MainActor enum TransportCheck {
  static func run() throws {
    let studio = Studio(restore: false)
    let original = studio.enMode
    defer { studio.enMode = original }
    var score = Opus()
    score.title = "Pachelbel · Canon in D – Strings and piano"
    score.bars[1] = Bar3(n: 12, d: 16)
    let desk = Desk3(exercise: score)
    studio.desk = desk
    var broadcasts = 0
    let observation = desk.objectWillChange.sink { broadcasts += 1 }
    defer { observation.cancel() }
    for (width, english) in [(1180, true), (990, false), (420, true), (936, false), (1700, true), (2500, false)] {
      let w = CGFloat(width)
      studio.enMode = english
      let surface = StudioView3(s: studio, d: desk)
      let height: CGFloat = width >= 1700 ? 720 : 660
      var display = ""
      TransportProbe3.readout = { display = $0 }
      var frames = [String: CGRect]()
      TransportProbe3.report = { frames[$0] = $1 }
      let host = NSHostingView(rootView: surface.frame(width: w, height: height))
      let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: w, height: height),
        styleMask: .borderless, backing: .buffered, defer: false)
      window.isReleasedWhenClosed = false
      window.contentView = host
      window.orderBack(nil)
      defer { TransportProbe3.report = nil; TransportProbe3.readout = nil; window.close() }
      func settle() {
        host.layoutSubtreeIfNeeded()
        RunLoop.current.run(until: Date().addingTimeInterval(0.045))
      }
      settle()
      let initial = frames
      guard initial.count == 6 && initial.values.allSatisfy({ $0.width > 0 }) else {
        throw OpusError("Missing transport measurements at \(width) · \(initial)")
      }
      var shift: CGFloat = 0
      func measure() {
        settle()
        for (key, rect) in initial {
          guard let now = frames[key] else { continue }
          shift = max(shift, abs(rect.minX - now.minX), abs(rect.minY - now.minY),
            abs(rect.width - now.width), abs(rect.height - now.height))
        }
      }
      broadcasts = 0
      for value in [0, 9, 10, 11, 99, 100] {
        desk.progress = Double(value) / 100
        measure()
        guard display == "\(value)%" else { throw OpusError("Render counter did not advance") }
      }
      let updates = broadcasts
      desk.progress = nil
      desk.playing = true
      measure()
      desk.at = 4
      measure()
      guard display == "00:02" else { throw OpusError("Clock did not resume after rendering") }
      desk.playing = false
      desk.at = 0
      measure()
      print("transport \(width) \(english ? "en" : "zh") max shift \(shift) pt, desk broadcasts \(updates)")
      fflush(stdout)
      guard shift == 0 && updates == 0 else { throw OpusError("Unstable transport at \(width), \(shift) pt, \(updates) broadcasts") }
    }
  }
}
