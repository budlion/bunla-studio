import SwiftUI

/// The bridge pins, eyelets and touch strips all use the same 1000 × 440 elevation.
/// Only the frame is painted here. The shared player draws the moving strings.
struct ConcertHarp3 {
  let zones: [Zone]
  let wires: [StringWire3]
  private let size: CGSize

  init(size: CGSize, notes: [Int]) {
    self.size = size
    guard size.width.isFinite, size.height.isFinite, size.width > 0, size.height > 0,
      !notes.isEmpty else {
      zones = []
      wires = []
      return
    }
    let sx = size.width / 1000, sy = size.height / 440
    let count = CGFloat(max(1, notes.count - 1))
    let spacing = 790 * sx / count
    var contacts = [Zone]()
    var strings = [StringWire3]()
    for (i, note) in notes.enumerated() {
      let t = notes.count == 1 ? 0.5 : CGFloat(i) / count
      let x = (109 + 790 * t) * sx
      let a = CGPoint(x: x, y: HarpFrame3.neck(t) * sy)
      let b = CGPoint(x: x, y: HarpFrame3.board(t) * sy)
      let tone: Int
      switch note % 12 {
      case 0: tone = 0xff5458
      case 5: tone = 0x599eff
      default: tone = t < 0.29 ? 0xd4dce3 : 0xffedc7
      }
      let gauge = (1.94 - t * 0.89) * min(1.35, sqrt(sx * sy))
      let marked = note % 12 == 0 || note % 12 == 5
      let width = min(spacing * 0.28, max(0.8, gauge) + (marked ? 0.61 : 0))
      strings.append(StringWire3(id: i, note: note, a: a, b: b, width: width, color: rgb(tone)))
      let strip = CGRect(x: x - spacing / 2, y: a.y, width: spacing, height: b.y - a.y)
      contacts.append(Zone(rect: strip, n: note, wire: i))
    }
    zones = contacts
    wires = strings
  }

  func draw(_ c: inout GraphicsContext, skin: StudioSkin) {
    guard !wires.isEmpty else { return }
    let sx = size.width / 1000, sy = size.height / 440
    var frame = c
    frame.scaleBy(x: sx, y: sy)
    HarpFrame3(g: frame, detailed: min(sx, sy) >= 0.56, stretch: sx/sy).paint(skin)
    // Round hardware and type stay undistorted on unusually wide or tall stages.
    let radius = min(5, min(4.85 * sy, 4.55 * sx))
    let detailed = radius >= 2.1
    let brass = Gradient(colors: [0xfff3bd, 0xf6bd51, 0x815018, 0x422107].map(rgb))
    func stud(_ p: CGPoint, _ r: CGFloat, hollow: Bool) {
      let circle = Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: 2*r, height: 2*r))
      c.fill(circle, with: .linearGradient(brass, startPoint: CGPoint(x: p.x - r/2, y: p.y - r),
        endPoint: CGPoint(x: p.x + r/2, y: p.y + r)))
      c.stroke(circle, with: .color(rgb(0x46240f)), lineWidth: max(0.42, r * 0.17))
      if hollow {
        c.fill(Path(ellipseIn: CGRect(x: p.x - r*0.46, y: p.y - r*0.46,
          width: r*0.92, height: r*0.92)), with: .color(rgb(0x231608)))
      } else if detailed {
        var slot = Path()
        slot.move(to: CGPoint(x: p.x - r*0.52, y: p.y + r*0.28))
        slot.addLine(to: CGPoint(x: p.x + r*0.52, y: p.y - r*0.28))
        c.stroke(slot, with: .color(rgb(0x552c0a)), lineWidth: max(0.45, r * 0.29))
      }
    }
    for wire in wires {
      let a = wire.a, b = wire.b
      let upper = CGPoint(x: a.x, y: a.y - 17 * sy)
      var winding = Path()
      winding.move(to: upper)
      winding.addLine(to: a)
      c.stroke(winding, with: .color(rgb(0x4b2710)), lineWidth: max(0.75, radius * 0.48))
      c.stroke(winding, with: .color(wire.color), lineWidth: max(0.45, radius * 0.23))
      stud(upper, radius * 0.87, hollow: false)
      if 8.5 * sy > radius * 2.3 {
        stud(CGPoint(x: a.x, y: a.y - 8.5 * sy), radius * 0.81, hollow: false)
      }
      stud(a, radius, hollow: true)
      stud(b, radius * 0.83, hollow: true)
      if detailed {
        // The two fork pins flank the string on the action disc.
        for side: CGFloat in [-1, 1] {
          let pin = CGRect(x: a.x + side * radius * 0.64 - radius * 0.14,
            y: a.y - radius * (side * 0.23 + 0.14), width: radius * 0.28, height: radius * 0.28)
          c.fill(Path(ellipseIn: pin), with: .color(rgb(0xffefaf)))
        }
      }
      if wire.note % 12 == 0, size.height >= 190, size.width >= 360 {
        let label = Text(pitch(wire.note))
          .font(.system(size: min(13, 13 * sy, 22 * sx), weight: .semibold, design: .serif))
          .foregroundStyle(rgb(0x4d220e))
        let inset = wire.id == 0 ? max(0, 8 - 8 * sx) : 0
        c.draw(label, at: CGPoint(x: b.x + inset, y: b.y + (wire.id == 0 ? 12 : 14) * sy))
      }
    }
  }
}

private struct HarpFrame3 {
  let g: GraphicsContext
  let detailed: Bool
  let stretch: CGFloat
  private let brass = [0x663611, 0xe39b3e, 0xffefaa, 0xb67024, 0x754119, 0xf0b548, 0x5b2b0d]
  private let walnut = [0x210e0a, 0x60301a, 0xac5530, 0x76351b, 0x40170f, 0x23100d]
  private let rim = 0x311409

  // A smooth double curve keeps the vibrating length decreasing into the treble.
  static func neck(_ t: CGFloat) -> CGFloat {
    func bend(_ x: CGFloat) -> CGFloat { x * x * (3 - 2 * x) }
    if t < 0.53 { return 63 + 62 * bend(t / 0.53) }
    return 125 - 34 * bend((t - 0.53) / 0.47)
  }
  static func board(_ t: CGFloat) -> CGFloat { 358 - 189 * t }

  private func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
  private func line(_ a: CGPoint, _ b: CGPoint) -> Path {
    Path { path in path.move(to: a); path.addLine(to: b) }
  }
  private func polygon(_ points: [CGPoint]) -> Path {
    Path { path in
      path.addLines(points)
      path.closeSubpath()
    }
  }
  private func stroke(_ path: Path, _ color: Int, _ width: CGFloat, _ opacity: Double = 1) {
    g.stroke(path, with: .color(rgb(color).opacity(opacity)),
      style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
  }
  private func finish(_ path: Path, _ colors: [Int], _ a: CGPoint, _ b: CGPoint) {
    g.fill(path, with: .linearGradient(Gradient(colors: colors.map(rgb)), startPoint: a, endPoint: b))
  }

  func paint(_ skin: StudioSkin) {
    let backdrop = Path(CGRect(x: 0, y: 0, width: 1000, height: 440))
    g.fill(backdrop, with: .linearGradient(Gradient(colors: [skin.base, skin.surface, skin.base]),
      startPoint: p(0, 15), endPoint: p(160, 440)))
    g.fill(backdrop, with: .color(rgb(0x090d17).opacity(skin.isLight ? 0.85 : 0.57)))
    g.fill(backdrop, with: .radialGradient(Gradient(colors: [skin.outline.opacity(0.14), .clear]),
      center: p(770, 60), startRadius: 0, endRadius: 510))
    let shadow = Path(ellipseIn: CGRect(x: 7, y: 405, width: 477, height: 35))
    g.fill(shadow, with: .radialGradient(Gradient(colors: [.black.opacity(0.75), .clear]),
      center: p(185, 424), startRadius: 38, endRadius: 290))
    soundbox()
    action()
    pillar()
    pedals()
  }

  private func soundbox() {
    // Curved walnut shell behind a pale spruce face, broadest at the bass end.
    let side = Path { path in
      path.move(to: p(60, 360))
      path.addLine(to: p(930, 144))
      path.addCurve(to: p(975, 170), control1: p(956, 137), control2: p(977, 149))
      path.addQuadCurve(to: p(951, 194), control: p(977, 187))
      path.addCurve(to: p(161, 407), control1: p(716, 257), control2: p(423, 351))
      path.addQuadCurve(to: p(60, 360), control: p(73, 418))
    }
    finish(side, [0x28100a, 0xb45528, 0x53200f, 0x210f0b], p(490, 268), p(506, 327))
    stroke(side, 0x100906, 3)
    let face = polygon([p(71, 357), p(945, 148), p(961, 176), p(147, 390), p(95, 389)])
    finish(face, [0x763719, 0xc57a37, 0xf5cd87, 0xffdda4, 0xe4ac60, 0xa55b24],
      p(453, 264), p(463, 307))
    stroke(face, rim, 2)
    if detailed {
      for i in 0..<16 {
        let n = CGFloat(i)
        let grain = Path { path in
          path.move(to: p(113, 361 + n * 1.55))
          path.addCurve(to: p(945, 162 + n * 0.78),
            control1: p(373, 296 + n * 1.45 + sin(n * 3) * 1.5),
            control2: p(621, 237 + n + cos(n * 4)))
        }
        stroke(grain, i % 3 == 0 ? 0xfff4be : 0x733316, 0.52, 0.21)
      }
    }
    stroke(line(p(83, 356), p(952, 148)), 0xffe8a5, 2)
    stroke(line(p(90, 362), p(947, 157)), 0x653414, 7.8)
    stroke(line(p(90, 361), p(947, 156)), 0xda9d50, 4.7)
    stroke(line(p(139, 395), p(963, 178)), rim, 5)
    stroke(line(p(139, 394), p(963, 177)), 0xf4bd57, 1.7)
    // Recessed sound holes in the back of the case.
    for i in 0..<5 {
      let t = CGFloat(i)/4
      let x = 267 + 527 * t, y = 368 - 140 * t
      let length = 46 - 21 * t
      let slot = line(p(x - length/2, y + length*0.134), p(x + length/2, y - length*0.134))
      stroke(slot, 0xe49849, 10 - t * 4, 0.64)
      stroke(slot, 0x1b0c07, 8 - t * 4)
    }
  }

  private func action() {
    // Each Bézier has equally spaced control x coordinates, matching neck(t) exactly.
    func rail(_ dy: CGFloat) -> Path {
      let join: CGFloat = 109 + 790 * 0.53
      let l = (join - 109)/3, r = (899 - join)/3
      return Path { path in
        path.move(to: p(63, 63 + dy))
        path.addLine(to: p(109, 63 + dy))
        path.addCurve(to: p(join, 125 + dy), control1: p(109 + l, 63 + dy),
          control2: p(join - l, 125 + dy))
        path.addCurve(to: p(899, 91 + dy), control1: p(join + r, 125 + dy),
          control2: p(899 - r, 91 + dy))
        path.addLine(to: p(915, 91 + dy))
      }
    }
    func band(_ offset: CGFloat, _ width: CGFloat, _ colors: [Int]) {
      g.stroke(rail(offset),
        with: .linearGradient(Gradient(colors: colors.map(rgb)), startPoint: p(88, 0), endPoint: p(908, 0)),
        style: StrokeStyle(lineWidth: width, lineCap: .round))
    }
    stroke(rail(-11), 0x130b0b, 49, 0.86)
    band(-14, 47, [0x61250f, 0xb35f2d, 0x632713, 0x9c431c, 0x431411])
    stroke(rail(-36), 0xf1bf68, 2.2)
    stroke(rail(-29), 0x331609, 3)
    stroke(rail(-28), 0xd99347, 1.2)
    if detailed {
      stroke(rail(-32), 0xe49348, 0.9)
      stroke(rail(-24), 0x31180c, 1.2)
      for n in 0..<4 {
        stroke(rail(-34.7 + CGFloat(n) * 1.08), n == 2 ? 0xfad07c : 0x541904, 0.43, 0.48)
      }
    }
    band(-8, 29, [0x874712, 0xedb355, 0xffde8d, 0xc38023, 0xf9ce76, 0xb87828, 0xf6c967])
    stroke(rail(-22), 0xffefac, 1.6)
    stroke(rail(-9), 0xffe791, 1, 0.62)
    stroke(rail(5), 0x8f5517, 2.5)
    stroke(rail(7.4), 0xe7a551, 1.2)
    let shoulder = Path { path in
      path.move(to: p(899, 54))
      path.addCurve(to: p(973, 155), control1: p(973, 51), control2: p(960, 121))
      path.addQuadCurve(to: p(930, 172), control: p(973, 186))
      path.addCurve(to: p(914, 100), control1: p(896, 150), control2: p(956, 115))
      path.addLine(to: p(909, 100))
      path.addLine(to: p(909, 68))
      path.addLine(to: p(899, 55))
    }
    finish(shoulder, walnut, p(905, 142), p(970, 107))
    stroke(shoulder, 0x35190d, 2)
    let scroll = Path { path in
      path.move(to: p(900, 55))
      path.addCurve(to: p(965, 146), control1: p(970, 56), control2: p(947, 113))
      path.addCurve(to: p(927, 151), control1: p(977, 181), control2: p(922, 175))
      path.addCurve(to: p(954, 147), control1: p(931, 128), control2: p(951, 132))
      path.addQuadCurve(to: p(939, 151), control: p(954, 164))
    }
    stroke(scroll, 0x421a0d, 9)
    stroke(scroll, 0xce852c, 6)
    stroke(scroll, 0xffde87, 2.5)
    medallion(924, 82, 17)
  }

  private func medallion(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat) {
    let disk = Path(ellipseIn: CGRect(x: x-r, y: y-r, width: 2*r, height: 2*r))
    finish(disk, brass, p(x-r, y-r), p(x+r, y+r))
    stroke(disk, rim, 1.6)
    let inset = Path(ellipseIn: CGRect(x: x-r*0.78, y: y-r*0.78, width: r*1.56, height: r*1.56))
    g.fill(inset, with: .color(rgb(0x50210e)))
    for i in 0..<8 {
      let a = CGFloat(i) * .pi / 4
      func polar(_ scale: CGFloat, _ shift: CGFloat) -> CGPoint {
        p(x + r * scale * cos(a + shift) * min(1, 1/stretch),
          y + r * scale * sin(a + shift) * min(1, stretch))
      }
      let leaf = Path { path in
        path.move(to: polar(0.16, 0))
        path.addQuadCurve(to: polar(0.7, 0), control: polar(0.47, -0.48))
        path.addQuadCurve(to: polar(0.16, 0), control: polar(0.47, 0.48))
      }
      g.fill(leaf, with: .color(rgb(i % 2 == 0 ? 0xffe494 : 0xe6a544)))
    }
  }

  private func pillar() {
    let shaft = polygon([p(43, 64), p(79, 64), p(86, 361), p(36, 361)])
    finish(shaft, walnut, p(37, 210), p(85, 210))
    stroke(shaft, rim, 2.5)
    for i in -3...3 {
      let d = CGFloat(i)
      stroke(line(p(61+d*4.8, 96), p(61+d*6.6, 336)), 0x2b1008, 3.2, 0.78)
      stroke(line(p(60+d*4.8, 96), p(60+d*6.6, 336)), 0xf1ab4c, 1.45)
    }
    func collar(_ y: CGFloat, _ width: CGFloat, _ h: CGFloat, wood: Bool = false) {
      let x = 61 - width/2
      let shape = Path(roundedRect: CGRect(x: x, y: y, width: width, height: h),
        cornerRadius: min(4, h/2))
      finish(shape, wood ? walnut : brass, p(x, y), p(x+width, y))
      stroke(shape, rim, 1.3)
      stroke(line(p(x+3, y+1), p(x+width-3, y+1)), 0xffe199, 0.9, 0.8)
    }
    let capital = Path { path in
      path.move(to: p(32, 34))
      path.addQuadCurve(to: p(61, 8), control: p(38, 12))
      path.addQuadCurve(to: p(90, 34), control: p(84, 12))
      path.addLine(to: p(84, 74))
      path.addCurve(to: p(78, 104), control1: p(86, 93), control2: p(74, 90))
      path.addLine(to: p(44, 104))
      path.addCurve(to: p(38, 74), control1: p(48, 90), control2: p(36, 93))
      path.closeSubpath()
    }
    finish(capital, brass, p(32, 45), p(90, 45))
    stroke(capital, rim, 2)
    for i in -2...2 {
      let n = CGFloat(i)
      stroke(line(p(61+n*6, 13+abs(n)*2), p(61+n*10, 31)), 0x682908, 2, 0.8)
    }
    collar(27, 61, 7)
    collar(34, 72, 11, wood: true)
    collar(43, 64, 6)
    collar(48, 57, 28, wood: true)
    medallion(61, 61, 16)
    collar(75, 56, 6)
    collar(93, 41, 8)
    collar(103, 40, 3)
    collar(324, 50, 4)
    collar(331, 55, 8)
    collar(339, 59, 20, wood: true)
    collar(355, 66, 7)
    collar(362, 73, 11, wood: true)
    collar(371, 80, 6)
  }

  private func pedals() {
    let foot = Path { path in
      path.move(to: p(25, 377))
      path.addLine(to: p(113, 377))
      path.addCurve(to: p(272, 392), control1: p(154, 389), control2: p(172, 372))
      path.addQuadCurve(to: p(300, 417), control: p(294, 394))
      path.addLine(to: p(15, 417))
      path.addQuadCurve(to: p(25, 377), control: p(15, 389))
    }
    finish(foot, [0xb5652f, 0x722f18, 0x3e190f, 0x1f0d0c], p(124, 377), p(124, 417))
    stroke(foot, rim, 2.5)
    stroke(line(p(21, 393), p(272, 393)), 0xd28b43, 2)
    let shoe = Path(roundedRect: CGRect(x: 12, y: 411, width: 291, height: 10), cornerRadius: 4)
    finish(shoe, brass, p(12, 411), p(12, 421))
    stroke(shoe, rim, 1.8)
    for i in 0..<7 {
      let x = 44 + 34 * CGFloat(i) + (i < 3 ? 0 : 17)
      let shift = (x - 154)/13
      let recess = Path(roundedRect: CGRect(x: x-8, y: 397, width: 16, height: 13), cornerRadius: 3)
      g.fill(recess, with: .color(rgb(0x160b08)))
      stroke(recess, 0xb27133, 0.9)
      let arm = line(p(x, 404), p(x+shift, 427))
      stroke(arm, 0x29150c, 8)
      stroke(arm, 0xdba656, 5)
      stroke(arm, 0xffe8a4, 1.1)
      let pad = Path(roundedRect: CGRect(x: x+shift-11, y: 423, width: 22, height: 10), cornerRadius: 3)
      finish(pad, brass, p(x, 423), p(x, 433))
      stroke(pad, 0x160d08, 1.4)
    }
  }
}
