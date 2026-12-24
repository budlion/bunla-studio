#if os(macOS) || os(iOS)
  import SwiftUI
  struct AmpShell3: View {
    private var chrome: LinearGradient {
      LinearGradient(
        colors: [.white, rgb(0xC5CAD1), rgb(0x6C727A), rgb(0xE6EAEE)], startPoint: .topLeading,
        endPoint: .bottomTrailing)
    }
    var body: some View {
      ZStack(alignment: .topLeading) {
        handle
        cabinet
        RoundedRectangle(cornerRadius: 6).fill(Color.black.opacity(0.55))
          .overlay(
            RoundedRectangle(cornerRadius: 6).strokeBorder(Color.white.opacity(0.08), lineWidth: 1)
          )
          .frame(width: 244, height: 197).offset(x: 10, y: 34)
        plate.frame(width: 236, height: 64).offset(x: 14, y: 38)
        grille.frame(width: 236, height: 119).offset(x: 14, y: 108)
        ForEach(0..<4) { i in
          AmpCorner3().fill(chrome).overlay(
            AmpCorner3().stroke(Color.black.opacity(0.55), lineWidth: 0.6)
          )
          .overlay(Circle().fill(rgb(0x4A4F56)).frame(width: 3, height: 3).offset(x: -6, y: -6))
          .frame(width: 24, height: 24)
          .scaleEffect(x: i % 2 == 0 ? 1 : -1, y: i < 2 ? 1 : -1)
          .offset(x: i % 2 == 0 ? 0 : 240, y: i < 2 ? 12 : 218)
        }
      }
      .frame(width: 264, height: 242, alignment: .topLeading)
      .accessibilityHidden(true)
    }
    private var handle: some View {
      ZStack(alignment: .topLeading) {
        Capsule().fill(
          LinearGradient(
            colors: [rgb(0x3A3A3D), rgb(0x0D0D0E)], startPoint: .top, endPoint: .bottom)
        )
        .overlay(Capsule().strokeBorder(Color.white.opacity(0.14), lineWidth: 0.8))
        .frame(width: 104, height: 10).offset(x: 80, y: 1)
        ForEach(0..<2) { i in
          RoundedRectangle(cornerRadius: 2.5).fill(chrome).frame(width: 16, height: 10).offset(
            x: i == 0 ? 74 : 174, y: 4)
        }
      }
    }
    private var cabinet: some View {
      let shape = RoundedRectangle(cornerRadius: 12)
      return shape.fill(
        LinearGradient(colors: [rgb(0x232325), rgb(0x0C0C0D)], startPoint: .top, endPoint: .bottom)
      )
      .overlay(
        Canvas { ctx, size in
          var s: UInt64 = 42
          func rnd() -> Double {
            s = s &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
            return Double(s >> 40) / 16_777_216
          }
          var grain = Path()
          for _ in 0..<850 {
            let r = CGRect(
              x: rnd() * Double(size.width), y: rnd() * Double(size.height), width: 1 + rnd() * 2.2,
              height: 0.8 + rnd())
            grain.addEllipse(in: r)
          }
          ctx.fill(grain, with: .color(Color.white.opacity(0.075)))
        }.clipShape(shape)
      )
      .overlay(
        shape.strokeBorder(
          LinearGradient(
            colors: [Color.white.opacity(0.22), Color.clear, Color.black.opacity(0.6)],
            startPoint: .top, endPoint: .bottom), lineWidth: 1.2)
      )
      .frame(width: 264, height: 230).offset(y: 12)
    }
    private var plate: some View {
      let shape = RoundedRectangle(cornerRadius: 3)
      return shape.fill(
        LinearGradient(
          colors: [rgb(0xE2C988), rgb(0xBF9C52), rgb(0xA07F3C), rgb(0xC4A45C)], startPoint: .top,
          endPoint: .bottom)
      )
      .overlay(
        Canvas { ctx, size in
          for y in stride(from: 0.0, to: Double(size.height), by: 1) {
            let a = (sin(y * 12.9898) * 43758.5453).magnitude.truncatingRemainder(dividingBy: 1)
            ctx.fill(
              Path(CGRect(x: 0, y: y, width: Double(size.width), height: 0.5)),
              with: .color(Color.white.opacity(0.03 + 0.09 * a)))
          }
        }
      )
      .overlay(
        RadialGradient(
          colors: [Color.clear, rgb(0x4A3312).opacity(0.5)], center: .center, startRadius: 50,
          endRadius: 135)
      )
      .clipShape(shape)
      .overlay(
        shape.strokeBorder(
          LinearGradient(
            colors: [Color.white.opacity(0.7), rgb(0x5A4418)], startPoint: .top, endPoint: .bottom),
          lineWidth: 1)
      )
      .shadow(color: Color.black.opacity(0.7), radius: 1.5, y: 1)
    }
    private var grille: some View {
      let shape = RoundedRectangle(cornerRadius: 5)
      let cone = RadialGradient(
        colors: [
          Color.black.opacity(0.3), Color.black.opacity(0.14), Color.black.opacity(0.22),
          Color.clear,
        ], center: .center, startRadius: 4, endRadius: 54)
      return shape.fill(
        LinearGradient(colors: [rgb(0xA8946A), rgb(0x857350)], startPoint: .top, endPoint: .bottom)
      )
      .overlay(Circle().fill(cone).frame(width: 108, height: 108))
      .overlay(
        Canvas { ctx, size in
          var warp = Path()
          var weft = Path()
          for j in 0...Int(size.height / 4) {
            for i in 0...Int(size.width / 4) {
              let over = (i + j) % 2 == 0
              let x = Double(i) * 4
              let y = Double(j) * 4
              let r =
                over
                ? CGRect(x: x, y: y + 1, width: 4, height: 2)
                : CGRect(x: x + 1, y: y, width: 2, height: 4)
              if over { warp.addRect(r) } else { weft.addRect(r) }
            }
          }
          ctx.fill(warp, with: .color(.white.opacity(0.2)))
          ctx.fill(weft, with: .color(.black.opacity(0.26)))
        }
      )
      .overlay(shape.stroke(Color.black.opacity(0.55), lineWidth: 7).blur(radius: 4))
      .clipShape(shape)
      .overlay(
        shape.strokeBorder(
          LinearGradient(
            colors: [rgb(0xF4ECD6), rgb(0xB3A582)], startPoint: .top, endPoint: .bottom),
          lineWidth: 2)
      )
      .overlay(shape.inset(by: 2).strokeBorder(Color.black.opacity(0.5), lineWidth: 0.8))
    }
  }
  private struct AmpCorner3: Shape {
    func path(in r: CGRect) -> Path {
      var p = Path()
      p.move(to: CGPoint(x: 0, y: r.maxY))
      p.addLine(to: CGPoint(x: 0, y: 12))
      p.addQuadCurve(to: CGPoint(x: 12, y: 0), control: .zero)
      p.addLine(to: CGPoint(x: r.maxX, y: 0))
      p.addQuadCurve(to: CGPoint(x: 0, y: r.maxY), control: CGPoint(x: 6, y: 6))
      p.closeSubpath()
      return p
    }
  }

  struct WahTread3: View {
    var body: some View {
      Canvas { ctx, s in
        let u = min(s.width / 106, s.height / 136)
        let r = CGRect(origin: .zero, size: s)
        let rim = Path(roundedRect: r.insetBy(dx: u, dy: u), cornerRadius: 16 * u)
        ctx.fill(
          rim,
          with: .linearGradient(
            .init(colors: [.init(white: 0.34), .init(white: 0.14), .init(white: 0.07)]),
            startPoint: .zero, endPoint: .init(x: 0, y: s.height)))
        ctx.stroke(
          rim,
          with: .linearGradient(
            .init(colors: [.white.opacity(0.30), .black.opacity(0.65)]), startPoint: .zero,
            endPoint: .init(x: 0, y: s.height)), lineWidth: 1.4 * u)
        let pr = r.insetBy(dx: 5.5 * u, dy: 5.5 * u)
        let plate = Path(roundedRect: pr, cornerRadius: 12 * u)
        ctx.fill(
          plate,
          with: .linearGradient(
            .init(colors: [.init(white: 0.21), .init(white: 0.13), .init(white: 0.09)]),
            startPoint: .zero, endPoint: .init(x: s.width, y: s.height)))
        ctx.stroke(plate, with: .color(.black.opacity(0.8)), lineWidth: 1.6 * u)
        ctx.stroke(
          Path(roundedRect: pr.insetBy(dx: 1.5 * u, dy: 1.5 * u), cornerRadius: 10.5 * u),
          with: .linearGradient(
            .init(colors: [.white.opacity(0.14), .clear]), startPoint: .zero,
            endPoint: .init(x: 0, y: s.height * 0.45)), lineWidth: u)
        // Longitudinal ribs on the expression pedal. The square stomp pad
        // uses horizontal ribs and the same recessed metal plate.
        if s.height > s.width {
          var ridges = Path()
          for index in 0..<16 {
            let x = 15 + Double(index) * 5
            ridges.addRoundedRect(
              in: CGRect(x: x, y: 23, width: 2.7, height: 90),
              cornerSize: CGSize(width: 1.3, height: 1.3))
          }
          ctx.fill(ridges, with: .color(.black.opacity(0.9)))
          ctx.translateBy(x: -1, y: 0)
          ctx.stroke(ridges, with: .color(.white.opacity(0.23)), lineWidth: 0.65)
          ctx.translateBy(x: 1, y: 0)
        } else {
          let step = (s.height - 56 * u) / 10
          let ribH = step * 0.56
          for i in 0..<10 {
            let y = 28 * u + CGFloat(i) * step + (step - ribH) * 0.5
            let box = CGRect(x: 13 * u, y: y, width: s.width - 26 * u, height: ribH)
            ctx.fill(
              Path(roundedRect: box.offsetBy(dx: 0, dy: 1.4 * u), cornerRadius: 2.2 * u),
              with: .color(.black.opacity(0.85)))
            ctx.fill(
              Path(roundedRect: box, cornerRadius: 2.2 * u),
              with: .linearGradient(
                .init(colors: [.init(white: 0.30), .init(white: 0.15)]),
                startPoint: .init(x: 0, y: y), endPoint: .init(x: 0, y: y + ribH)))
            ctx.stroke(
              Path(roundedRect: box.insetBy(dx: 0.4 * u, dy: 0.4 * u), cornerRadius: 1.8 * u),
              with: .linearGradient(
                .init(colors: [.white.opacity(0.18), .clear]), startPoint: .init(x: 0, y: y),
                endPoint: .init(x: 0, y: y + ribH * 0.5)), lineWidth: 0.8 * u)
          }
        }
        for (x, y) in [
          (16 * u, 16 * u), (s.width - 16 * u, 16 * u), (16 * u, s.height - 16 * u),
          (s.width - 16 * u, s.height - 16 * u),
        ] {
          let well = CGRect(x: x - 4.8 * u, y: y - 4.8 * u, width: 9.6 * u, height: 9.6 * u)
          ctx.fill(Path(ellipseIn: well), with: .color(.black.opacity(0.8)))
          let head = well.insetBy(dx: u, dy: u)
          ctx.fill(
            Path(ellipseIn: head),
            with: .linearGradient(
              .init(colors: [.init(white: 0.68), .init(white: 0.24)]),
              startPoint: .init(x: head.minX, y: head.minY),
              endPoint: .init(x: head.maxX, y: head.maxY)))
          ctx.stroke(Path(ellipseIn: head), with: .color(.black.opacity(0.55)), lineWidth: 0.7 * u)
          ctx.stroke(
            Path { p in
              p.move(to: .init(x: x - 2.3 * u, y: y - 1.5 * u))
              p.addLine(to: .init(x: x + 2.3 * u, y: y + 1.5 * u))
            }, with: .color(.black.opacity(0.8)), lineWidth: 1.3 * u)
        }
      }

    }
  }

  /// Fixed silk-screen art, clear of the parameter labels and travel of the switch.
  struct CelestialPrint3: View {
    var body: some View {
      Canvas { ctx, size in
        let tint = GraphicsContext.Shading.color(rgb(0xffe3c7).opacity(0.78))
        let center = CGPoint(x: size.width / 2, y: size.height - 47)
        for r in [32.0, 41, 55, 63, 69] {
          var path = Path()
          for start in [0.0, 180.0] {
            path.addArc(
              center: center, radius: r, startAngle: .degrees(start - 37),
              endAngle: .degrees(start + 20), clockwise: false)
            ctx.stroke(path, with: tint, lineWidth: 0.65)
            path = Path()
          }
        }
        for (x, y, r) in [
          (23.0, 33.0, 4.0), (48, 46, 2), (35, 53, 1.5), (157, 37, 3),
          (142, 24, 2), (166, 54, 1.5), (33, 140, 6), (143, 126, 2), (155, 147, 4),
          (54, 194, 3), (157, 190, 3), (145, 219, 2), (24, 210, 2),
        ] {
          var p = Path()
          for i in 0..<8 {
            let a = .pi * Double(i) / 4
            let d = i.isMultiple(of: 2) ? r : r * 0.32
            let mark = CGPoint(x: x + d * cos(a), y: y + d * sin(a))
            if i == 0 { p.move(to: mark) } else { p.addLine(to: mark) }
          }
          p.closeSubpath()
          ctx.fill(p, with: tint)
        }
        var moon = Path()
        moon.addArc(
          center: CGPoint(x: 157, y: 135), radius: 9, startAngle: .degrees(180),
          endAngle: .degrees(0), clockwise: false)
        moon.addQuadCurve(to: CGPoint(x: 148, y: 135), control: CGPoint(x: 157, y: 126))
        ctx.fill(moon, with: tint)
      }
    }
  }
#endif
