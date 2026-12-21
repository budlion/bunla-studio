import SwiftUI
import Combine

/// Measure the actual SwiftUI header, including its adaptive fallback. A
/// fixed outer size alone can hide a shifting button or truncated caption.
@MainActor enum TransportCheck {
  static func run() throws {
    let cue = PlaybackFeedback3()
    cue.prepare()
    cue.cancel()
    cue.confirm()
    guard cue.startedAt == nil else { throw OpusError("Cancelled playback signalled a note") }
    cue.prepare()
    cue.confirm()
    guard let first = cue.startedAt else { throw OpusError("Missing playback note") }
    for _ in 0..<120 { cue.confirm() }
    guard cue.startedAt == first else { throw OpusError("Repeated playback note") }
    let high = PlaybackFloat3(elapsed: 0.8)
    let low = PlaybackFloat3(elapsed: 1.6)
    let later = PlaybackFloat3(elapsed: 4.0)
    guard high.opacity == 1, low.opacity == 1, later.opacity == 1, high.lift > low.lift,
      abs(later.lift - high.lift) < 0.001 else { throw OpusError("Playback note stopped floating") }
    cue.cancel()
    guard cue.startedAt == nil else { throw OpusError("Note survived stop") }
    let studio = Studio(restore: false)
    studio.playbackFeedback.prepare()
    studio.playbackFeedback.confirm()
    let stageStart = studio.playbackFeedback.startedAt
    studio.stop(restartingLoop: true)
    guard stageStart != nil, studio.playbackFeedback.startedAt == stageStart else {
      throw OpusError("Stage loop reset the note")
    }
    studio.stop()
    guard studio.playbackFeedback.startedAt == nil else { throw OpusError("Note survived stage stop") }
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
      desk.playbackFeedback.prepare()
      // Exercise a confirmed start in the same transaction as the Play icon.
      if !english { measure() }
      guard desk.playbackFeedback.startedAt == nil else { throw OpusError("Premature note") }
      desk.playbackFeedback.confirm()
      guard let began = desk.playbackFeedback.startedAt else { throw OpusError("Missing confirmation") }
      measure()
      desk.playbackFeedback.confirm()
      guard desk.playbackFeedback.startedAt == began else { throw OpusError("Unstable playback note") }
      desk.at = 4
      measure()
      guard display == "00:02" else { throw OpusError("Clock did not resume after rendering") }
      if let directory = ProcessInfo.processInfo.environment["BUNLA_TRANSPORT_SNAPSHOTS"] {
        let bounds = CGRect(x: 0, y: 0, width: host.bounds.width, height: 148)
        for (name, delay) in [("rise", 0.09), ("crest", 0.6), ("return", 0.8), ("rest", 0.1)] {
          if name == "rest" { desk.stop() }
          RunLoop.current.run(until: Date().addingTimeInterval(delay))
          guard let image = host.bitmapImageRepForCachingDisplay(in: bounds) else { throw OpusError("No transport image") }
          host.cacheDisplay(in: bounds, to: image)
          let url = URL(fileURLWithPath: directory).appendingPathComponent("Play-\(width)-\(name).png")
          try image.representation(using: .png, properties: [:])?.write(to: url)
        }
      } else {
        desk.stop()
      }
      guard desk.playbackFeedback.startedAt == nil else { throw OpusError("Note survived desk stop") }
      desk.at = 0
      measure()
      print("transport \(width) \(english ? "en" : "zh") max shift \(shift) pt, desk broadcasts \(updates)")
      fflush(stdout)
      guard shift == 0 && updates == 0 else { throw OpusError("Unstable transport at \(width), \(shift) pt, \(updates) broadcasts") }
    }
  }
}
