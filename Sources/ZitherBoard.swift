import SwiftUI

/// Player's view. The lowest string runs along the far edge. All vibrating segments
/// start on the left and end at the right saddle. The static painting never reads held notes.
struct ZitherBoard3 {
  let zones: [Zone]
  let wires: [StringWire3]
  private let size: CGSize
  private let guqin: Bool
  private let body: CGRect
  private let left, right, spacing: CGFloat

  private static let tuning = [36, 38, 41, 43, 45, 48, 50]
  // Distance from the left nut. Pressing at hui 10, 9 and 7 leaves 3/4, 2/3 and 1/2
  // of the string sounding. The hui mark partials, not a row of chromatic frets.
  private static let stops: [(position: CGFloat, semitones: Int)] = [(0.25, 5), (1 / 3, 7), (0.5, 12)]
  private static let hui: [CGFloat] = [
    1 / 8, 1 / 6, 1 / 5, 1 / 4, 1 / 3, 2 / 5, 1 / 2, 3 / 5, 2 / 3, 3 / 4, 4 / 5, 5 / 6, 7 / 8
  ]
  // Relative speaking lengths of a D-tuned zheng, from the bass string to the treble.
  private static let lengths: [CGFloat] = [
    90, 84.5, 80, 75, 72, 67.5, 63, 59, 55, 51, 46.5, 42.5, 38, 34, 32, 28.5, 26, 23, 20, 18, 15.5
  ]

  init(size: CGSize, guqin: Bool, notes: [Int]) {
    self.size = size
    self.guqin = guqin
    let margin = min(14, size.width * 0.013, size.height * 0.03)
    let h = min(size.height - margin * 2, max(guqin ? 282 : 402, size.width * (guqin ? 0.52 : 0.8)))
    let box = CGRect(x: margin, y: (size.height - h) * 0.5, width: size.width - margin * 2, height: h)
    body = box
    let bass = box.minX + box.width * (guqin ? 0.057 : 0.064)
    let saddle = box.maxX - box.width * (guqin ? 0.094 : 0.127)
    left = bass
    right = saddle
    let pitches = guqin ? Self.tuning : notes
    let inset = h * (guqin ? 0.155 : 0.059)
    let row = (h - inset * 2) / CGFloat(max(1, pitches.count))
    spacing = row
    var hit = [Zone]()
    var strings = [StringWire3]()
    for (i, n) in pitches.enumerated() {
      let top = box.minY + inset + CGFloat(i) * row
      let y = top + row * 0.5
      let fraction = CGFloat(i) / CGFloat(max(1, pitches.count - 1))
      let gauge = min(1, row / 15) * (1 - fraction)
      let width = (guqin ? 1.23 : 0.94) + gauge * (guqin ? 1.46 : 1.28)
      let color = guqin ? rgb(0xeed6ad) : rgb(n % 12 == 9 ? 0x39ccb0 : 0xffe4b8)
      let length = Self.lengths[min(i, Self.lengths.count - 1)]
      let a = guqin ? bass : saddle - (saddle - bass) * length / 114
      strings.append(StringWire3(id: i, note: n, a: CGPoint(x: a, y: y),
        b: CGPoint(x: saddle, y: y), width: width, color: color))
      var x: CGFloat = 0
      if guqin {
        for (j, stop) in Self.stops.enumerated() {
          let next = j + 1 < Self.stops.count ? Self.stops[j + 1].position : 0.72
          let edge = bass + (saddle - bass) * (stop.position + next) * 0.5
          hit.append(Zone(rect: CGRect(x: x, y: top, width: edge - x, height: row),
            n: n + stop.semitones, wire: i, stop: stop.position))
          x = edge
        }
      }
      hit.append(Zone(rect: CGRect(x: x, y: top, width: size.width - x, height: row), n: n, wire: i))
    }
    wires = strings
    zones = hit
  }

  private func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
    CGPoint(x: body.minX + body.width * x, y: body.minY + body.height * y)
  }

  private func outline() -> Path {
    guard guqin else {
      return Path(roundedRect: body, cornerRadius: min(12, body.height * 0.045))
    }
    // The neck and waist are cut into both edges of a continuous lacquered body.
    var path = Path()
    path.move(to: point(0, 0.114))
    path.addQuadCurve(to: point(0.021, 0.079), control: point(0, 0.077))
    path.addLine(to: point(0.113, 0.064))
    path.addCurve(to: point(0.25, 0.039), control1: point(0.13, 0.122), control2: point(0.227, 0.103))
    path.addQuadCurve(to: point(0.693, 0.001), control: point(0.47, 0.001))
    path.addCurve(to: point(0.788, 0.08), control1: point(0.733, 0.001), control2: point(0.738, 0.084))
    path.addQuadCurve(to: point(0.881, 0.005), control: point(0.863, 0.084))
    path.addLine(to: point(0.979, 0.005))
    path.addQuadCurve(to: point(1, 0.042), control: point(1, 0.005))
    path.addLine(to: point(1, 0.958))
    path.addQuadCurve(to: point(0.979, 0.995), control: point(1, 0.995))
    path.addLine(to: point(0.881, 0.995))
    path.addQuadCurve(to: point(0.788, 0.92), control: point(0.863, 0.916))
    path.addCurve(to: point(0.693, 0.999), control1: point(0.738, 0.916), control2: point(0.733, 0.999))
    path.addQuadCurve(to: point(0.25, 0.961), control: point(0.47, 0.999))
    path.addCurve(to: point(0.113, 0.936), control1: point(0.227, 0.897), control2: point(0.13, 0.878))
    path.addLine(to: point(0.021, 0.921))
    path.addQuadCurve(to: point(0, 0.886), control: point(0, 0.923))
    path.closeSubpath()
    return path
  }

  func draw(_ c: inout GraphicsContext, skin: StudioSkin) {
    guard body.width > 0, body.height > 0, !wires.isEmpty else { return }
    let center = point(0.5, 0.44)
    let full = Path(CGRect(origin: .zero, size: size))
    c.fill(full, with: .radialGradient(Gradient(colors: [
      skin.outline.opacity(0.19), skin.base.opacity(0.75), .black.opacity(0.48)
    ]), center: center, startRadius: 0, endRadius: size.width * 0.65))
    let shape = outline()
    let depth = min(7, body.height * 0.019)
    c.fill(shape.offsetBy(dx: 1, dy: depth * 1.6), with: .color(.black.opacity(0.44)))
    c.fill(shape.offsetBy(dx: 0, dy: depth), with: .color(rgb(0x1b0e0b)))
    let lacquer = guqin
      ? [0x1a0e0f, 0x6d3426, 0x412123, 0x30181a, 0x241419, 0x51251c, 0x180d12]
      : [0x2e1614, 0x914632, 0x653021, 0x46201c, 0x25100e]
    c.fill(shape, with: finish(lacquer))
    var layer = c
    layer.clip(to: shape)
    if !guqin {
      let face = CGRect(x: left, y: body.minY + depth, width: right - left, height: body.height - depth * 2)
      layer.fill(Path(roundedRect: face, cornerRadius: 3),
        with: finish([0x703819, 0xbc7441, 0xd09863, 0xbb7541, 0xa96032, 0x81451f, 0x56301b]))
    }
    grain(&layer)
    // Broad reflections stay in the wood. Neither the pearls nor the strings inherit them.
    let glare = Gradient(colors: [.clear, rgb(0xffe5c0).opacity(0.14), .clear, .black.opacity(0.18), .clear])
    layer.fill(shape, with: .linearGradient(glare, startPoint: point(0.04, 0), endPoint: point(0.96, 0.52)))
    let edgeLight = Gradient(colors: [rgb(0xffce8b).opacity(0.72), .clear, .black.opacity(0.68)])
    layer.stroke(shape, with: .linearGradient(edgeLight, startPoint: point(0.36, 0), endPoint: point(0.45, 1)),
      lineWidth: min(4, body.height * 0.016))
    if guqin {
      let shine = Gradient(colors: [.clear, .white.opacity(0.085), .white.opacity(0.027), .clear])
      layer.fill(shape, with: .linearGradient(shine, startPoint: point(0.37, 0.19), endPoint: point(0.38, 0.38)))
      qinInlays(&layer)
    } else {
      zhengInlays(&layer)
    }
    for x in [left, right] { saddle(&layer, x: x) }
    for wire in wires {
      anchors(&layer, wire)
      if !guqin { bridge(&layer, wire) }
    }
  }

  private func finish(_ colors: [Int]) -> GraphicsContext.Shading {
    .linearGradient(Gradient(colors: colors.map(rgb)), startPoint: point(0, 0), endPoint: point(0, 1))
  }

  private func grain(_ c: inout GraphicsContext) {
    // Batch long, gently diverging fibres. Fixed phases keep the wood still under the hands.
    let lines = min(260, Int(body.height * 0.7))
    var strokes = [Path](repeating: Path(), count: 4)
    for i in 0..<lines {
      let phase = CGFloat(i)
      let y = (phase + 0.47 * sin(phase * 7.5)) / CGFloat(lines)
      let wave = 0.008 * sin(phase * 0.12) + 0.002 * sin(phase * 2.7)
      let k = i % 4
      strokes[k].move(to: point(0, y))
      strokes[k].addCurve(to: point(1, y + wave), control1: point(0.33, y + 2.4 * wave),
        control2: point(0.61, y - 1.8 * wave))
    }
    for (i, path) in strokes.enumerated() {
      let ink = i.isMultiple(of: 2) ? rgb(0xffd494) : rgb(0x2a0b06)
      c.stroke(path, with: .color(ink.opacity(guqin ? 0.05 : 0.12)), lineWidth: i < 2 ? 0.48 : 1.0)
    }
  }

  private func saddle(_ c: inout GraphicsContext, x: CGFloat) {
    let w = min(13, body.width * 0.013)
    let margin = body.height * (guqin ? 0.113 : 0.037)
    let r = CGRect(x: x - 0.5 * w, y: body.minY + margin, width: w, height: body.height - 2 * margin)
    let rail = Path(roundedRect: r, cornerRadius: w * 0.3)
    c.fill(rail.offsetBy(dx: w * 0.4, dy: 2), with: .color(.black.opacity(0.42)))
    let colors = [0x180e0d, 0x5d3829, 0x9e7252, 0x422119, 0x170e0d]
    c.fill(rail, with: .linearGradient(Gradient(colors: colors.map(rgb)),
      startPoint: CGPoint(x: r.minX, y: r.minY), endPoint: CGPoint(x: r.maxX, y: r.minY)))
    let crest = CGRect(x: x - w * 0.09, y: r.minY + 1, width: w * 0.18, height: r.height - 2)
    c.fill(Path(crest), with: .color(rgb(0xe4c28c)))
  }

  private func anchors(_ c: inout GraphicsContext, _ wire: StringWire3) {
    let y = wire.b.y
    let r = min(3, spacing * 0.22, body.width * 0.005)
    let pin = right + min(16, body.width * 0.019)
    var path = Path()
    path.move(to: CGPoint(x: left - r * 3, y: y))
    path.addLine(to: wire.a)
    path.move(to: wire.b)
    path.addLine(to: CGPoint(x: pin, y: y))
    c.stroke(path.offsetBy(dx: 0, dy: 1.75), with: .color(.black.opacity(0.5)), lineWidth: wire.width + 0.5)
    c.stroke(path, with: .color(wire.color.opacity(0.77)), lineWidth: wire.width)
    for x in [left - r * 3, pin] {
      let cap = Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
      c.fill(cap, with: .color(rgb(guqin ? 0x992e22 : 0xad7a41)))
      c.stroke(cap, with: .color(.black.opacity(0.8)), lineWidth: 0.8)
      c.fill(Path(ellipseIn: CGRect(x: x - r * 0.68, y: y - r * 0.7, width: r, height: r)),
        with: .color(rgb(0xffdc99)))
    }
    if guqin || (wire.note % 12 == 2 && spacing > 3) {
      let x = right + body.width * (guqin ? 0.055 : 0.049)
      let font = min(13, body.width * 0.029, guqin ? spacing * 0.56 : max(9, spacing * 0.89))
      caption(&c, pitch(wire.note), x, y, font)
    }
  }

  private func caption(_ c: inout GraphicsContext, _ label: String, _ x: CGFloat, _ y: CGFloat, _ font: CGFloat) {
    guard font >= 7 else { return }
    c.draw(Text(label).font(.system(size: font, weight: .semibold, design: .serif))
      .foregroundStyle(rgb(0xffe6ba)), at: CGPoint(x: x, y: y))
  }

  private func qinInlays(_ c: inout GraphicsContext) {
    let length = right - left
    let pearl = min(5.5, spacing * 0.17, length * 0.01)
    let y = body.minY + body.height * 0.125
    for (i, ratio) in Self.hui.enumerated() {
      let x = right - ratio * length
      let r = i == 6 ? pearl * 1.28 : pearl
      let disk = Path(ellipseIn: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
      c.stroke(disk, with: .color(.black.opacity(0.68)), lineWidth: 2)
      c.fill(disk, with: .radialGradient(Gradient(colors: [0xfffdf3, 0xffeac1, 0x99cabe, 0xa36b44].map(rgb)),
        center: CGPoint(x: x - 0.25 * r, y: y - 0.37 * r), startRadius: 0, endRadius: r * 1.38))
    }
    let labelY = body.maxY - body.height * 0.128
    let font = min(13, spacing * 0.5, length * 0.036)
    let radius = min(8, spacing * 0.23, length * 0.02)
    for stop in Self.stops {
      let x = left + length * stop.position
      var marks = Path()
      for wire in wires {
        let ring = CGRect(x: x - radius, y: wire.a.y - radius, width: radius * 2, height: radius * 2)
        marks.addEllipse(in: ring)
      }
      c.fill(marks, with: .color(rgb(0xffcd87).opacity(0.11)))
      c.stroke(marks, with: .color(rgb(0xffdc95).opacity(0.62)), lineWidth: 0.85)
      caption(&c, "+\(stop.semitones)", x, labelY, font)
    }
    caption(&c, tr("按音", "Press"), left + length * 0.115, labelY, font)
    caption(&c, tr("散音", "Pluck open"), left + length * 0.79, labelY, font)
  }

  private func zhengInlays(_ c: inout GraphicsContext) {
    // A slim bamboo inlay on the tuning cover, clear of the pitch labels and pins.
    let gold = rgb(0xf3c988)
    let scale = min(body.height / 230, body.width / 780)
    let x = body.maxX - body.width * 0.032
    for fraction: CGFloat in [0.014, 0.981] {
      let rim = CGRect(x: body.minX + 5, y: body.minY + fraction * body.height,
        width: max(0, body.width - 10), height: 0.8)
      c.fill(Path(rim), with: .color(gold.opacity(0.66)))
    }
    let moon = CGPoint(x: x + 6 * scale, y: body.midY - 85 * scale)
    let radius = scale * 10.5
    let disk = Path(ellipseIn: CGRect(x: moon.x - radius, y: moon.y - radius, width: 2 * radius, height: 2 * radius))
    c.fill(disk, with: .linearGradient(Gradient(colors: [rgb(0xffedbd), rgb(0xd49a59)]),
      startPoint: moon, endPoint: CGPoint(x: moon.x, y: moon.y + radius)))
    let stem = CGPoint(x: x + scale * 6, y: body.midY + scale * 85)
    var reed = Path()
    reed.move(to: stem)
    reed.addQuadCurve(to: CGPoint(x: x - 5 * scale, y: body.midY - 78 * scale),
      control: CGPoint(x: x - 9 * scale, y: body.midY))
    c.stroke(reed, with: .color(gold.opacity(0.83)), lineWidth: 1.4 * scale)
    let leaves: [(CGFloat, CGFloat, CGFloat, CGFloat)] = [
      (48, -16, -22, 1), (48, -19, -10, 0.86), (48, -5, -27, 0.66),
      (29, 20, -18, 1), (29, 13, -29, 0.68), (29, 21, -4, 0.71),
      (1, -14, -23, 0.89), (1, -17, -11, 0.6),
      (-18, 13, -23, 0.6), (-18, 22, -16, 1), (-18, 22, -3, 0.75),
      (-44, -13, -26, 0.83), (-44, -16, -14, 0.93), (-44, -5, -31, 0.64)
    ]
    for (height, w, h, opacity) in leaves {
      let t = (85 - height) / 163
      let start = x + scale * (6 - 30 * t + 19 * t * t)
      let node = CGPoint(x: start, y: body.midY + scale * height)
      let dx = scale * w, dy = scale * h
      var leaf = Path()
      leaf.move(to: node)
      leaf.addQuadCurve(to: CGPoint(x: node.x + dx, y: node.y + dy),
        control: CGPoint(x: node.x + dx * 0.29, y: node.y + dy * 0.78))
      leaf.addQuadCurve(to: node, control: CGPoint(x: node.x + dx * 0.79, y: node.y + dy * 0.53))
      c.fill(leaf, with: .color(gold.opacity(opacity)))
    }
  }

  private func bridge(_ c: inout GraphicsContext, _ wire: StringWire3) {
    // A hardwood bridge stands on two flared feet, with a narrow ivory-colored cap.
    let width = min(spacing * 0.43, max(2.5, body.width * 0.009))
    let height = min(21, spacing * 1.25) * (1 - 0.23 * CGFloat(wire.id) / 20)
    func p(_ dx: CGFloat, _ dy: CGFloat) -> CGPoint {
      CGPoint(x: wire.a.x + dx * width, y: wire.a.y + dy * height)
    }
    var form = Path()
    form.move(to: p(-0.54, -0.18))
    form.addLine(to: p(0.44, -0.18))
    form.addQuadCurve(to: p(1, 0.76), control: p(0.49, 0.42))
    form.addLine(to: p(0.36, 0.76))
    form.addCurve(to: p(-0.38, 0.76), control1: p(0.24, 0.18), control2: p(-0.25, 0.18))
    form.addLine(to: p(-1.04, 0.76))
    form.addQuadCurve(to: p(-0.54, -0.18), control: p(-0.53, 0.3))
    form.closeSubpath()
    c.fill(form.offsetBy(dx: width * 0.68, dy: 0.14 * height), with: .color(.black.opacity(0.29)))
    c.fill(form, with: .linearGradient(Gradient(colors: [0x230f0a, 0x73452c, 0x321918, 0x120c0b].map(rgb)),
      startPoint: p(-0.88, 0.3), endPoint: p(0.97, 0.41)))
    c.stroke(form, with: .color(rgb(0x291611)), lineWidth: 0.6)
    let cap = CGRect(origin: p(-0.55, -0.17), size: CGSize(width: 1.04 * width, height: 0.33 * height))
    c.fill(Path(roundedRect: cap, cornerRadius: 0.75), with: .color(rgb(0xffdda4)))
  }
}
