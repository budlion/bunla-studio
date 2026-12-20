import SwiftUI

let guqinIndex3 = en.firstIndex(of: "Guqin")!

enum PluckedBoard3 {
  case harp(ConcertHarp3)
  case zither(ZitherBoard3)

  init(track: Int, size: CGSize, pitches: [Int]) {
    if track == 6 {
      self = .harp(ConcertHarp3(size: size, notes: pitches))
    } else {
      self = .zither(ZitherBoard3(size: size, guqin: track == guqinIndex3, notes: pitches))
    }
  }
  var path: StringPath3 {
    switch self {
    case .harp(let board): return StringPath3(zones: board.zones, wires: board.wires)
    case .zither(let board): return StringPath3(zones: board.zones, wires: board.wires)
    }
  }
}

/// The wood and metal never redraw at string vibration frequency.
private struct Resonator3: View, Equatable {
  let board: PluckedBoard3
  let skin: StudioSkin
  let size: CGSize
  let english: Bool
  static func == (a: Self, b: Self) -> Bool {
    a.size == b.size && a.skin == b.skin && a.english == b.english
      && a.board.path.zones == b.board.path.zones
  }

  var body: some View {
    Canvas { c, _ in
      switch board {
      case .harp(let instrument): instrument.draw(&c, skin: skin)
      case .zither(let instrument): instrument.draw(&c, skin: skin)
      }
    }
  }
}

struct StringBoardView3: View {
  @ObservedObject var s: Studio
  let size: CGSize
  let pitches: [Int]
  @Environment(\.studioSkin) private var skin

  var body: some View {
    let board = PluckedBoard3(track: s.track, size: size, pitches: pitches)
    let path = board.path
    ZStack {
      Resonator3(board: board, skin: skin, size: size, english: s.enMode).equatable()
        .accessibilityChildren {
          ForEach(path.zones.indices, id: \.self) { i in
            let z = path.zones[i]
            Button {
              let key = -10000 - i
              s.release(key)
              let p = CGPoint(x: z.rect.midX, y: z.rect.midY)
              if let pick = path.pick(z, at: p, delta: .zero, elapsed: 0) {
                s.pickString(key, zone: z, contact: pick)
                s.release(key)
              }
            } label: {
              Text(pitch(z.n) + " · " + tr("第 \((z.wire ?? 0) + 1) 弦", "String \((z.wire ?? 0) + 1)"))
            }.frame(width: z.rect.width, height: z.rect.height)
              .position(x: z.rect.midX, y: z.rect.midY)
          }
        }
      StringLayer3(motion: s.stageStrings.motion, wires: path.wires)
      PlaySurface(s: s, zones: path.zones, wires: path.wires)
    }.frame(width: size.width, height: size.height)
  }
}

/// A body without printed wires. Its saddle, bridge pins and pickup poles
/// are centered on the same rows as the playing surface.
struct StrumBody3: View {
  let bass: Bool
  var body: some View {
    Canvas { c, size in
      let w = size.width, h = size.height
      guard w > 0, h > 0 else { return }
      let full = CGRect(origin: .zero, size: size)
      func plate(_ r: CGRect, _ colors: [Int], _ radius: CGFloat = 0) {
        c.fill(Path(roundedRect: r, cornerRadius: radius), with: .linearGradient(
          Gradient(colors: colors.map(rgb)), startPoint: r.origin, endPoint: CGPoint(x: r.maxX, y: r.minY)))
      }
      let steel = [0x484243, 0xfcead4, 0x968777, 0x504744, 0xfff4cd, 0x504744]
      let black = [0x241914, 0x3e2b23, 0x1c100c]
      plate(full, bass ? [0x042424, 0x0e6164, 0x16817f, 0x063433]
        : [0x653215, 0xb46727, 0xefba67, 0xd2924a, 0x7c3c1c])
      for j in 0..<80 {
        let y = h * CGFloat(j) / 80
        var line = Path()
        line.move(to: CGPoint(x: 0, y: y))
        line.addQuadCurve(to: CGPoint(x: w, y: y + sin(CGFloat(j)) * 2),
          control: CGPoint(x: w * 0.52, y: y - cos(CGFloat(j) * 1.4) * 3))
        c.stroke(line, with: .color(.black.opacity(j % 3 == 0 ? 0.09 : 0.042)), lineWidth: 0.68)
      }
      plate(CGRect(x: 0, y: 0, width: w * 0.34, height: h), black)
      for i in 0...6 {
        plate(CGRect(x: w * 0.055 * CGFloat(i), y: 0, width: 3, height: h), steel)
      }
      let count = bass ? 4 : 6
      let step = h / CGFloat(count)
      if bass {
        for x in [0.48, 0.68] {
          plate(CGRect(x: w * x - w * 0.043, y: -4, width: w * 0.086, height: h+8),
            [0x070707, 0x333335, 0x131315, 0x050505], 5)
          for i in 0..<count {
            for f in [-1.0, 1.0] {
              let r = min(4, step * 0.17)
              let rect = CGRect(x: w * (x + 0.019 * f) - r, y: (CGFloat(i) + 0.5) * step - r,
                width: 2*r, height: 2*r)
              c.fill(Path(ellipseIn: rect), with: .color(rgb(0xbcb5a7)))
            }
          }
        }
      } else {
        let d = min(w * 0.445, max(h * 1.24, w * 0.32))
        for (fraction, col) in [(1.0,0x291712),(0.98,0xf9dea3),(0.96,0x632809),(0.92,0x281109),
                                (0.89,0xedca88),(0.86,0x461707),(0.83,0x120a07)] {
          let side = fraction * d
          let box = CGRect(x: w * 0.523 - side / 2, y: (h - side) / 2, width: side, height: side)
          c.fill(Path(ellipseIn: box), with: .color(rgb(col)))
        }
      }
      plate(CGRect(x: w * 0.795, y: -6, width: w * 0.131, height: h+12), bass ? steel : black, 6)
      plate(CGRect(x: w * 0.828, y: 0, width: max(2, w * 0.009), height: h), bass ? steel : [0x99856a,0xffefcd])
      for i in 0..<count {
        let y = (CGFloat(i) + 0.5) * step
        let r = min(step * 0.29, 6)
        c.fill(Path(ellipseIn: CGRect(x: w * 0.88 - r, y: y-r, width: r*2, height: r*2)), with: .color(rgb(0xf6daad)))
        c.fill(Path(ellipseIn: CGRect(x: w * 0.88 - r*0.62, y: y-r*0.62, width: r*1.24, height: r*1.24)), with: .color(.black))
      }
    }.clipped()
  }
}
