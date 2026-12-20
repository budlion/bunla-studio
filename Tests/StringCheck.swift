import SwiftUI

@MainActor enum StringCheck3 {
  static func run(_ check: (Bool, String) throws -> Void) throws {
    let naturals = (low[6]...high[6]).filter { !black($0) }
    let pentatonic = (low[7]...high[7]).filter { [2,4,6,9,11].contains($0 % 12) }
    for (w,h) in [(320,140),(390,500),(844,286),(1024,330),(1536,420)] {
      let size = CGSize(width: w, height: h)
      let harp = PluckedBoard3(track: 6, size: size, pitches: naturals).path
      let left = CGPoint(x: 0, y: size.height * 0.33)
      let right = CGPoint(x: size.width, y: left.y)
      let forward = harp.crossings(from: left, to: right)
      let back = harp.crossings(from: right, to: left)
      try check(forward.count == 47 && forward.map { $0.0.n } == naturals
        && back.reversed().map { $0.0.n } == naturals, "47 harp notes in either sweep at \(w) points")
      try check(harp.wires.allSatisfy { wire in
        let p = CGPoint(x: wire.a.x, y: (wire.a.y + wire.b.y) * 0.5)
        return wire.a.y < wire.b.y && harp.crossings(from: p, to: p).first?.0.wire == wire.id
      } && harp.crossings(from: .zero, to: .zero).isEmpty,
        "harp contacts follow the playable segment and exclude the frame")
      let limits = StringWire3.travelLimits(harp.wires)
      let spacing = harp.wires[1].a.x - harp.wires[0].a.x
      try check(limits.allSatisfy { $0 > 0 && $0 <= spacing * 0.4 + 1e-6 },
        "adjacent harp strings retain clearance")
      let zheng = PluckedBoard3(track: 7, size: size, pitches: pentatonic).path
      let qin = PluckedBoard3(track: guqinIndex3, size: size, pitches: []).path
      let p = CGPoint(x: size.width * 0.84, y: 0), q = CGPoint(x: p.x, y: size.height)
      try check(zheng.crossings(from: p, to: q).map { $0.0.n } == pentatonic
        && zheng.wires.count == 21 && zheng.wires.first!.a.x < zheng.wires.last!.a.x,
        "21 movable bridges and pitches on the guzheng")
      let open = [36,38,41,43,45,48,50]
      try check(qin.crossings(from: p, to: q).map { $0.0.n } == open
        && qin.zones.count == 28 && qin.wires.count == 7,
        "open right-side sweep and seven guqin strings")
      for wire in qin.wires {
        let zones = qin.crossings(from: wire.b, to: wire.a).map { $0.0 }
        try check(zones.map { $0.n - wire.note } == [0,12,7,5]
          && zones.allSatisfy { $0.wire == wire.id && $0.string == nil },
          "stopped guqin string \(wire.id + 1) stays out of the guitar metadata")
      }
    }

    let body = StringWire3(id: 2, note: 55, a: .zero, b: CGPoint(x: 200, y: 0),
      width: 1, color: .white, fullLength: true)
    let path = StringPath3(zones: [Zone(rect: .zero, n: 56, string: 3, fret: 1, wire: 2)],
      wires: [body])
    let highFret = Note(t: 1, n: 72, s: 0, d: 1, string: 3, fret: 17)
    try check(path.locate(highFret)?.wire == 2 && path.locate(highFret)?.stop == 1,
      "offscreen frets excite the recorded string on the guitar body")
    let m = StringMotion3()
    m.pluck(id: 1, note: 55, velocity: 110, position: 0.73, direction: 1, start: 0.25, at: 10)
    m.pluck(id: 2, note: 55, velocity: 35, position: 0.73, direction: -1, start: 0.25, at: 10)
    guard let a = m.frame(id: 1, at: 10), let b = m.frame(id: 2, at: 10),
      let later = m.frame(id: 1, at: 10.11), let top = m.frame(id: 1, at: 10, fullLength: true)
      else { throw Failure.invalid }
    try check(a.offset(at: 0.1) == 0 && a.offset(at: 0.25) == 0 && a.offset(at: 1) == 0
      && top.start == 0 && top.offset(at: 0.1) != 0,
      "only the speaking length vibrates above a fret")
    try check(a.energy > b.energy && a.offset(at: 0.73) * b.offset(at: 0.73) < 0
      && later.energy < a.energy && later.offset(at: 0.73) != a.offset(at: 0.73),
      "up and down attacks, velocity and time affect string displacement")
    m.damp(id: 2, at: 10.12)
    m.expire(at: 10.23)
    try check(m.count == 1 && m.frame(id: 1, at: 10.23) != nil,
      "damping one wire leaves the others ringing")
    for i in 0..<1000 {
      m.pluck(id: 1, note: 42, velocity: 127, position: 0.5, direction: 1, at: 11 + Double(i) * 0.001)
    }
    try check(m.count == 1 && abs(m.frame(id: 1, at: 12)!.offset(at: 0.5)) <= 1,
      "one bounded voice remains after 1000 repeated attacks")
    m.expire(at: 14)
    try check(m.count == 0, "all string tails expire")

    let stage = Studio(restore: false)
    stage.openInstruments(6)
    let token = UUID()
    let harp = PluckedBoard3(track: 6, size: CGSize(width: 640,height: 320), pitches: naturals).path
    stage.stageStrings.attach(token, track: 6, path: harp)
    let midi = Keyboard3()
    stage.bindPerformanceMIDI(midi)
    let original = stage.song
    midi.event(mach_absolute_time(),9,0,60,107)
    let c = naturals.firstIndex(of: 60)!
    try check(stage.stageStrings.motion.frame(id: c, at: CACurrentMediaTime()) != nil
      && stage.held.values.first?.v == 107, "MIDI note and dynamics reach the matching harp wire")
    midi.event(mach_absolute_time(),8,0,60,0)
    stage.stageStrings.detach(UUID())
    try check(stage.stageStrings.motion.count == 1, "old surface cannot clear a new owner")
    stage.stageStrings.detach(token)
    try check(stage.stageStrings.motion.count == 0 && stage.held.isEmpty
      && stage.song.events.count == original.events.count && !stage.dirty,
      "detaching releases visual state without adding a recorded event")
  }
}

extension StringCheck3 {
  /// Exercise the actual hosted SwiftUI contact and display-link lifetime.
  static func window(_ check: (Bool, String) throws -> Void) throws {
    let stage = Studio(restore: false)
    stage.openInstruments(6)
    stage.song.volume[6] = 0
    let size = CGSize(width: 820, height: 390)
    let host = NSHostingView(rootView:
      Instrument(s: stage, computerOctave: .constant(4), focusedKeys: true)
        .frame(width: size.width, height: size.height))
    let window = NSWindow(contentRect: CGRect(origin: .zero, size: size),
      styleMask: .borderless, backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = host
    window.orderBack(nil)
    defer { stage.releaseAll(); window.close() }
    func settle(_ seconds: Double) {
      host.layoutSubtreeIfNeeded()
      RunLoop.current.run(until: Date().addingTimeInterval(seconds))
    }
    func find(_ view: NSView) -> Surface.InputView? {
      if let input = view as? Surface.InputView { return input }
      for child in view.subviews {
        if let input = find(child) { return input }
      }
      return nil
    }
    func snapshot(_ label: String) throws -> Data {
      guard let image = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { throw Failure.invalid }
      host.cacheDisplay(in: host.bounds, to: image)
      guard let data = image.representation(using: .png, properties: [:]) else { throw Failure.invalid }
      try data.write(to: URL(filePath: "Stroke-" + label + ".png"))
      return data
    }
    settle(0.65)
    guard let harp = find(host), let play = harp.action else { throw Failure.invalid }
    let a = CGPoint(x: 0, y: harp.bounds.height * 0.33)
    let b = CGPoint(x: harp.bounds.width, y: a.y)
    let still = try snapshot("Idle")
    play(1,a,true)
    play(1,b,false)
    play(1,nil,false)
    try check(stage.held.isEmpty && stage.stageStrings.motion.count == 47,
      "one coalesced stroke excites every string in the native window")
    settle(0.045)
    let plucked = try snapshot("Attack")
    settle(0.07)
    let ringing = try snapshot("Ringing")
    try check(plucked != still && ringing != plucked, "the native surface redraws the ringing strings")
    settle(1.22)
    let tail = try snapshot("Tail")
    try check(stage.stageStrings.motion.count == 0 && still == tail,
      "no hanging voice or residual highlight after all strings fall silent")

    for track in [guqinIndex3, 2, 1] {
      stage.openInstruments(track)
      stage.song.volume[track] = 0
      stage.audio.mix.setGuitar(stage.song)
      settle(0.65)
      guard let input = find(host), let touch = input.action else { throw Failure.invalid }
      let w = input.bounds.width, h = input.bounds.height
      let isQin = track == guqinIndex3
      let count: CGFloat = track == 1 ? 6 : 4
      let y = isQin ? ZitherBoard3(size: input.bounds.size, guqin: true, notes: []).wires[0].a.y
        : h * (0.34 + 0.33 / count)
      let stop = CGPoint(x: isQin ? 0.25 * w : 68, y: y)
      let brush = CGPoint(x: 0.77 * w, y: isQin ? y : h * 0.17 / count)
      touch(10,stop,true)
      guard let first = stage.held[10] else { throw Failure.invalid }
      touch(11,brush,true)
      try check(first.n == (isQin ? 41 : track == 1 ? 65 : 44)
        && stage.held[11]?.n == first.n && stage.held[11]?.fret == first.fret
        && stage.held[11]?.string == first.string, "two hands share a stopped string on " + en[track])
      touch(11,nil,false)
      touch(12,brush,true)
      touch(10,nil,false)
      try check(stage.held[12]?.n == first.n && stage.stageStrings.motion.count == 1,
        "lifting the stopping finger preserves the second attack on " + en[track])
      touch(12,nil,false)
      touch(13,brush,true)
      try check(stage.held[13]?.n == first.n - (isQin ? 5 : 1), "open pitch returns on " + en[track])
      touch(13,nil,false)
    }
    stage.select(0,0)
    try check(stage.held.isEmpty && stage.stageStrings.motion.count == 0 && !stage.dirty,
      "changing tracks clears touches and tails without an edit")
  }
}
