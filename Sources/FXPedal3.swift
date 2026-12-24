#if os(macOS) || os(iOS)
  import SwiftUI

  /// The two desks share the hardware, not the audio model. The original
  /// GuitarRig uses normalized parameters even for EQ and compression.
  struct FXPedalFace3 {
    let kind: FXGraph3.Kind
    let id: Int
    let bypassed: Bool
    let label: String
    let values: [Double]
    let labels: [String]
    let ranges: [ClosedRange<Double>]
    let reset: [Double]?
    let value: (Int) -> String

    init(node: FXGraph3.Node) {
      kind = node.kind
      id = node.id
      bypassed = node.bypassed
      label = node.label
      values = node.values
      labels = node.kind.labels
      ranges = node.kind.ranges
      reset = nil
      value = node.value
    }

    init(pedal: Pedal, number: Int, english: Bool) {
      kind = pedal.kind.hardware
      id = number
      bypassed = !pedal.on
      label = "\(number) · " + pedal.kind.title(english)
      values = pedal.values
      labels = pedal.kind.labels(english)
      ranges = Array(repeating: 0...1, count: values.count)
      reset = pedal.kind.defaults
      value = { pedal.kind.display($0, pedal.values[$0]) }
    }
  }

  extension EffectKind {
    var hardware: FXGraph3.Kind {
      switch self {
      case .gate: return .gate
      case .compressor: return .compressor
      case .wah: return .wah
      case .overdrive: return .overdrive
      case .distortion: return .distortion
      case .fuzz: return .fuzz
      case .amp: return .amp
      case .eq: return .eq
      case .chorus: return .chorus
      case .flanger: return .flanger
      case .tremolo: return .tremolo
      case .delay: return .delay
      case .reverb: return .reverb
      }
    }
  }

  /// A pedal's jacks stay on the case. Control coordinates are local points,
  /// independent of patch zoom and never written into the audio profile.
  struct FXPedal3: View {
    let face: FXPedalFace3
    let selected, muted: Bool
    let select, toggle: () -> Void
    let change: (Int, Double) -> Void
    let adjusting: (Bool) -> Void
    @Environment(\.studioSkin) private var skin
    @Environment(\.accessibilityReduceMotion) private var reduced

    private var kind: FXGraph3.Kind { face.kind }
    private var width: CGFloat { kind.pedalSize.width }
    private var height: CGFloat { kind.pedalSize.height }
    private var on: Bool { !face.bypassed && !muted }
    private var ink: Color { rgb(0x201e28) }
    private var cream: Color { rgb(0xfff2d5) }
    private var lightPrint: Bool {
      [.gate, .fuzz, .wah, .flanger, .overdrive, .reverb, .eq].contains(kind)
    }
    private var printColor: Color { lightPrint ? cream : ink }

    private var paint: Color {
      switch kind {
      case .compressor: return rgb(0xe8a470)
      case .eq: return rgb(0x354557)
      case .blend: return rgb(0x80e0c1)
      case .gate: return rgb(0x3e4049)
      case .delay: return rgb(0xadcdda)
      case .chorus: return rgb(0x85c9b7)
      case .flanger: return rgb(0x325a9f)
      case .reverb: return rgb(0x5e397e)
      case .tremolo: return rgb(0xf1d7ac)
      case .wah: return rgb(0x35373c)
      case .distortion: return rgb(0xff873c)
      case .overdrive: return rgb(0x207557)
      case .amp: return rgb(0x242429)
      case .fuzz: return rgb(0xb23550)
      }
    }

    var body: some View {
      ZStack {
        Group {
          if kind == .amp { AmpShell3() } else { enclosure }
        }.shadow(color: .black.opacity(0.48), radius: 5, x: 4, y: 8)
        legend
        controls
        action
      }
      .frame(width: width, height: height)
      .foregroundStyle(printColor)
      .overlay {
        shape.stroke(skin.audioTint, lineWidth: 2).padding(-5).offset(y: 2)
          .opacity(selected ? 1 : 0).allowsHitTesting(false)
      }
      .accessibilityElement(children: .contain)
      .accessibilityAddTraits(selected ? .isSelected : [])
      .help(
        tr(
          "拖动外壳移动，拖动旋钮或推子调整，按下开关旁通",
          "Drag the case to move, drag a control to adjust, press the switch to bypass"))
    }

    private var shape: RoundedRectangle {
      RoundedRectangle(
        cornerRadius: kind == .fuzz ? width / 2 : (kind == .wah ? 21 : 12),
        style: kind == .fuzz ? .circular : .continuous)
    }

    private var enclosure: some View {
      shape.fill(paint)
        .overlay {
          shape.fill(
            LinearGradient(
              stops: [
                .init(color: .white.opacity(0.38), location: 0),
                .init(color: .clear, location: 0.06),
                .init(color: .white.opacity(0.06), location: 0.39),
                .init(color: .black.opacity(0.14), location: 0.89),
                .init(color: .black.opacity(0.3), location: 1),
              ], startPoint: .topLeading, endPoint: .bottomTrailing))
        }
        .overlay {
          shape.strokeBorder(
            LinearGradient(
              colors: [
                .white.opacity(0.88), .white.opacity(0.12),
                .black.opacity(0.3),
              ], startPoint: .topLeading, endPoint: .bottomTrailing),
            lineWidth: kind == .fuzz ? 6 : 2)
        }
        .overlay { shape.inset(by: 4).stroke(.black.opacity(0.14), lineWidth: 0.8) }
        .background { shape.fill(paint).overlay { shape.fill(.black.opacity(0.53)) }.offset(y: 6) }
        .overlay {
          if kind != .fuzz {
            VStack {
              HStack {
                screw
                Spacer()
                screw
              }
              Spacer()
              HStack {
                screw
                Spacer()
                screw
              }
            }.padding(10)
          }
        }
    }

    private func dial(
      _ i: Int, _ x: Double, _ y: Double, _ diameter: Double, pale: Bool = false,
      darkPanel: Bool? = nil
    ) -> some View {
      let dark = darkPanel ?? lightPrint
      return FXKnob3(
        face: face, index: i, diameter: diameter, pale: pale, darkPanel: dark,
        change: { change(i, $0) }, adjusting: adjusting
      )
      .foregroundStyle(dark ? cream : ink).position(x: x, y: y)
    }

    @ViewBuilder private var controls: some View {
      switch kind {
      case .amp:
        dial(0, 55, 69, 40)
        dial(1, 112, 69, 40)
        dial(2, 169, 69, 40)
      case .fuzz:
        dial(0, 61, 75, 54)
        dial(1, 110, 47, 33, pale: true)
        dial(2, 159, 75, 54)
      case .overdrive:
        dial(0, 44, 56, 54, pale: true)
        dial(1, 89, 92, 38, pale: true)
        dial(2, 134, 56, 54, pale: true)
      case .compressor:
        if face.values.count == 3 {
          dial(0, 51, 51, 48)
          dial(1, 122, 51, 48)
          dial(2, 193, 51, 48)
        } else {
          dial(0, 37, 51, 44)
          dial(1, 90, 51, 44)
          dial(2, 154, 51, 44)
          dial(3, 207, 51, 44)
        }
      case .eq:
        ForEach(0..<3, id: \.self) { i in dial(i, 42 + Double(i) * 44, 74, 38) }
      case .gate:
        dial(0, 76, 49, 54, pale: true)
        dial(1, 38, 95, 33)
        dial(2, 114, 95, 33)
      case .wah, .distortion:
        let step = (width - 20) / 3
        ForEach(0..<3, id: \.self) { i in
          dial(i, 10 + step * (Double(i) + 0.5), 41, step - 5, pale: kind == .wah, darkPanel: true)
        }
      case .blend:
        dial(0, 71, 45, 52)
      case .delay:
        dial(0, 48, 53, 58)
        dial(1, 117, 49, 38)
        dial(2, 174, 49, 38)
      case .reverb:
        dial(0, 93, 60, 65, pale: true)
        dial(1, 36, 86, 37, pale: true)
        dial(2, 150, 86, 37, pale: true)
      case .tremolo:
        dial(0, 46, 61, 52)
        dial(1, 138, 61, 52)
        dial(2, 92, 36, 32)
      case .chorus:
        dial(0, 40, 52, 43)
        dial(1, 94, 52, 43)
        dial(2, 148, 52, 43)
      case .flanger:
        dial(0, 37, 47, 38, pale: true)
        dial(1, 87, 74, 44, pale: true)
        dial(2, 137, 47, 38, pale: true)
      }
    }

    private var badge: String {
      switch face.kind {
      case .compressor: return "COMP"
      case .eq: return "EQ"
      case .overdrive: return "DRIVE"
      case .distortion: return "DIST"
      case .reverb: return "VERB"
      default: return face.kind.rawValue.uppercased()
      }
    }

    private var plateY: Double {
      switch kind {
      case .wah: return 85
      case .fuzz: return 129
      case .compressor: return 103
      case .eq: return 139
      case .amp: return 141
      case .blend: return 93
      case .gate: return 136
      case .delay: return 109
      case .distortion: return 100
      default: return height - 106
      }
    }

    @ViewBuilder private var legend: some View {
      if kind == .distortion {
        RoundedRectangle(cornerRadius: 6).fill(gradient([0x363236, 0x16151a]))
          .frame(width: width - 14, height: 72).position(x: width / 2, y: 45)
      }
      if kind == .blend {
        ForEach(0..<2, id: \.self) { i in
          Text(i == 0 ? "A" : "B").font(.system(size: 11, weight: .black, design: .rounded))
            .position(x: 19, y: i == 0 ? 46 : 140).accessibilityHidden(true)
        }
      }
      if kind == .amp {
        Text("Bunla").font(.system(size: 25, weight: .heavy, design: .serif)).italic()
          .foregroundStyle(cream).shadow(color: .black, radius: 1, y: 2).position(x: 132, y: 137)
      }
      if kind != .amp && kind != .wah && kind != .fuzz && kind != .distortion {
        Text(String(format: "BUNLA · %02ld", face.id))
          .font(.system(size: 8, weight: .heavy, design: .monospaced)).tracking(1.4)
          .position(x: width / 2, y: height - 11)
      }
      if kind == .fuzz {
        Circle().trim(from: 0.105, to: 0.395).stroke(cream.opacity(0.82), lineWidth: 1.5)
          .padding(12)
      }
      if kind == .reverb {
        CelestialPrint3().allowsHitTesting(false).accessibilityHidden(true)
      }
      if [.chorus, .flanger, .tremolo, .delay, .overdrive].contains(kind) {
        decal.frame(width: 176, height: 216).position(x: width / 2, y: height - 109)
          .allowsHitTesting(false).accessibilityHidden(true)
      }
      Button(action: select) {
        VStack(spacing: 1) {
          Text(
            kind == .amp ? tr("音箱", "COMBO") : (StudioLanguage.shared.english ? badge : kind.label)
          )
          .font(
            .system(
              size: kind == .fuzz ? 27 : kind == .amp ? 12 : 18, weight: .black,
              design: [.fuzz, .reverb, .tremolo].contains(kind) ? .serif : .rounded)
          )
          .italic().tracking(kind == .fuzz ? 2 : 0.45).lineLimit(1).minimumScaleFactor(0.67)
          if kind == .blend {
            Text(face.value(0)).font(.system(size: 10, weight: .bold)).monospacedDigit().lineLimit(
              1)
          }
        }.frame(width: width - 40, height: 31)
          .background {
            if kind == .overdrive {
              RoundedRectangle(cornerRadius: 4).fill(gradient([0xf1e6d0, 0xa9a28d, 0xe5dbc4]))
                .overlay {
                  HStack {
                    screw
                    Spacer()
                    screw
                  }.padding(.horizontal, 7)
                }
                .overlay { RoundedRectangle(cornerRadius: 4).stroke(.black.opacity(0.35)) }
                .shadow(color: .black.opacity(0.45), radius: 1, y: 2)
            }
          }.contentShape(Rectangle())
      }.buttonStyle(.plain).foregroundStyle(
        kind == .amp ? cream : kind == .overdrive ? ink : printColor
      )
      .accessibilityIdentifier("fx.node.\(face.id)").accessibilityLabel(face.label)
      .position(x: width / 2, y: kind == .amp ? 160 : plateY)
    }

    private var action: some View {
      let rubber = kind == .wah || kind == .distortion
      let amp = kind == .amp
      let y: Double =
        switch kind {
        case .fuzz: 174
        case .amp: 73
        case .wah: 184
        case .distortion: 176
        case .compressor: 151
        case .gate, .blend: height - 40
        default: height - 47
        }
      let x = amp ? 222 : width / 2
      return ZStack {
        Button(action: toggle) {
          if rubber {
            WahTread3().frame(width: kind == .wah ? 106 : 146, height: kind == .wah ? 136 : 88)
              .overlay {
                Text("BUNLA").font(.system(size: 11, weight: .black)).tracking(1.5)
                  .foregroundStyle(cream.opacity(0.82)).padding(5).background(.black.opacity(0.76))
              }.contentShape(Rectangle())
          } else if amp {
            RoundedRectangle(cornerRadius: 3).fill(.black).frame(width: 20, height: 26)
              .overlay {
                RoundedRectangle(cornerRadius: 2).fill(
                  gradient(on ? [0x7d1310, 0xfb573b] : [0x605254, 0x220e10])
                )
                .padding(2).overlay {
                  Text(on ? "I" : "O").font(.caption.bold()).foregroundStyle(cream)
                }
              }
              .frame(width: 38, height: 36).contentShape(Rectangle())
          } else {
            footswitch
          }
        }.buttonStyle(StompPress3(reduce: reduced))
          .accessibilityLabel(tr("旁通", "Bypass") + " · " + face.label)
          .accessibilityValue(face.bypassed ? tr("是", "Yes") : tr("否", "No"))
          .accessibilityIdentifier("fx.switch.\(face.id)")
          .help(face.bypassed ? tr("启用节点", "Enable node") : tr("旁通节点", "Bypass node"))
          .position(x: x, y: y)
        let sideLamp = kind == .compressor || kind == .gate || kind == .fuzz || kind == .blend
        let lampX = sideLamp ? x - (kind == .blend || kind == .gate ? 43 : 51) : x
        let lampY =
          amp ? 51 : kind == .blend ? y - 21 : sideLamp ? y : rubber ? plateY + 17 : y - 34
        HStack(spacing: 4) {
          Circle().fill(on ? rgb(0xff5237) : rgb(0x411b24)).frame(width: 9, height: 9)
            .overlay { Circle().stroke(rgb(0x3a1b28), lineWidth: 1) }
            .overlay {
              Circle().fill(on ? rgb(0xffecad) : .white.opacity(0.22)).frame(width: 4, height: 4)
                .offset(x: -1, y: -1)
            }
            .shadow(color: on ? .red.opacity(0.95) : .clear, radius: 4)
          if !sideLamp && !amp {
            Text(on ? tr("开启", "ON") : tr("旁通", "BYPASS")).font(.system(size: 8, weight: .heavy))
          }
        }.position(x: lampX, y: lampY)
        if sideLamp || amp {
          Text(on ? tr("开启", "ON") : tr("旁通", "BYPASS")).font(.system(size: 8, weight: .black))
            .position(x: amp ? x : width - lampX, y: amp ? 93 : y)
        }
      }
    }

    private var footswitch: some View {
      ZStack {
        Circle().fill(.black.opacity(0.8)).frame(width: 43, height: 43)
        Polygon(sides: 6).fill(chrome).frame(width: 39, height: 39)
          .shadow(color: .black.opacity(0.6), radius: 1, y: 1)
        Circle().fill(.black.opacity(0.75)).frame(width: 30, height: 30)
        Circle().fill(chrome).frame(width: 27, height: 27)
          .overlay { Circle().stroke(.white.opacity(0.75), lineWidth: 0.8) }
          .overlay { Circle().stroke(.black.opacity(0.18), lineWidth: 0.6).padding(3) }
          .offset(y: -2).shadow(color: .black.opacity(0.7), radius: 2, y: 3)
      }.frame(width: 51, height: 49).contentShape(Circle())
    }

    /// Screen-printed markings around the switch. Keep clear of the controls,
    /// including the nameplate, so identifying a pedal never depends on color.
    private var decal: some View {
      Canvas { ctx, _ in
        let pigment = GraphicsContext.Shading.color(printColor.opacity(0.46))
        for side in [1.0, -1.0] {
          func point(_ distance: Double, _ offset: Double) -> CGPoint {
            CGPoint(x: 88 + side * distance, y: 170 + offset)
          }
          var p = Path()
          switch face.kind {
          case .overdrive:
            for i in -3...3 {
              let y = Double(i) * 5
              p.move(to: point(32, y * 0.5))
              p.addLine(to: point(69 - abs(y) * 0.85, y))
            }
          case .delay:
            for i in 0..<5 {
              let x = 32.0 + Double(i) * 7
              let height = 17.0 - Double(i) * 2.8
              p.move(to: point(x, -height))
              p.addQuadCurve(to: point(x, height), control: point(x + 14, 0))
            }
          case .tremolo:
            for i in 0...6 {
              let angle = Double(i) * 0.17
              p.move(to: point(29 * cos(angle), 6 - 29 * sin(angle)))
              p.addLine(to: point(72 * cos(angle), 6 - 58 * sin(angle)))
            }
          case .flanger:
            for i in 0...3 {
              let y = Double(i) * 9
              var stripe = Path()
              stripe.move(to: point(32, y - 17))
              stripe.addLine(to: point(72, y - 17 - side * 20))
              ctx.stroke(stripe, with: pigment, lineWidth: 2 + Double(i))
            }
          case .chorus:
            for i in -1...1 {
              let y = Double(i) * 5
              p.move(to: point(32, y))
              p.addCurve(to: point(68, y), control1: point(44, y - 15), control2: point(56, y + 15))
            }
          default: break
          }
          ctx.stroke(p, with: pigment, style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
        }
      }
    }

    private var chrome: AngularGradient {
      AngularGradient(
        colors: [
          rgb(0x8d8b95), .white, rgb(0x888791), rgb(0xe8e7ef), .white, rgb(0x787781), .white,
          rgb(0x8d8b95),
        ], center: .center)
    }
    private var screw: some View {
      Circle().fill(chrome).frame(width: 7, height: 7)
        .overlay { Circle().stroke(.black.opacity(0.35), lineWidth: 0.7) }
        .overlay {
          Rectangle().fill(.black.opacity(0.68)).frame(width: 5, height: 1).rotationEffect(
            .degrees(40))
        }
        .shadow(color: .black.opacity(0.25), radius: 0.6, y: 0.6).accessibilityHidden(true)
    }

    private struct Polygon: Shape {
      let sides: Int
      func path(in rect: CGRect) -> Path {
        var path = Path()
        for i in 0..<sides {
          let a = Double(i) * 2 * Double.pi / Double(sides)
          let p = CGPoint(
            x: rect.midX + rect.width * cos(a) / 2, y: rect.midY + rect.height * sin(a) / 2)
          if i == 0 { path.move(to: p) } else { path.addLine(to: p) }
        }
        path.closeSubpath()
        return path
      }
    }
  }

  private struct StompPress3: ButtonStyle {
    let reduce: Bool
    func makeBody(configuration: Configuration) -> some View {
      configuration.label.scaleEffect(configuration.isPressed ? 0.93 : 1)
        .offset(y: configuration.isPressed ? 2 : 0)
        .animation(reduce ? nil : .easeOut(duration: 0.15), value: configuration.isPressed)
    }
  }

  private struct FXKnob3: View {
    let face: FXPedalFace3
    let index: Int
    let diameter: Double
    let pale, darkPanel: Bool
    let change: (Double) -> Void
    let adjusting: (Bool) -> Void
    @State private var start: Double?
    private var title: String { face.labels[index] }
    private var range: ClosedRange<Double> { face.ranges[index] }
    private var span: Double { range.upperBound - range.lowerBound }
    private var fraction: Double { (face.values[index] - range.lowerBound) / span }
    private func set(_ unit: Double) { change(range.lowerBound + span * min(1, max(0, unit))) }
    var body: some View {
      VStack(spacing: 1) {
        if face.kind == .eq {
          ZStack {
            ForEach(0..<11, id: \.self) { i in
              Rectangle().fill(.white.opacity(i == 5 ? 0.9 : 0.43))
                .frame(width: i == 5 ? 36 : 28, height: 1)
                .offset(y: Double(i - 5) * 7)
            }
            Capsule().fill(.black).frame(width: 8, height: 83)
            RoundedRectangle(cornerRadius: 3)
              .fill(gradient([0xf4f3f1, 0x939aa2, 0x3b4049, 0xe0e3e6, 0x93979d]))
              .frame(width: 22, height: 15).shadow(color: .black, radius: 1, y: 2)
              .overlay { Rectangle().fill(rgb(0xa2f9dc)).frame(width: 22, height: 2) }
              .offset(y: (0.5 - fraction) * 70)
          }.frame(width: 38, height: 92)
        } else {
          dial
        }
        Text(face.kind == .blend ? "A ↔ B" : (start == nil ? title : face.value(index))).font(.system(size: 10.5, weight: .bold))
          .lineLimit(1).minimumScaleFactor(0.64)
      }.frame(width: diameter + 3).contentShape(Rectangle())
        .gesture(
          DragGesture(minimumDistance: 1).onChanged { event in
            let translation = event.translation
            if start == nil {
              start = fraction
              adjusting(true)
            }
            let scale = face.kind == .eq ? 70.0 : 125.0
            #if os(macOS)
              let factor = NSEvent.modifierFlags.contains(.shift) ? 650.0 : scale
            #else
              let factor = scale
            #endif
            let distance =
              face.kind == .eq ? -translation.height : translation.width - translation.height
            set((start ?? fraction) + distance / factor)
          }.onEnded { _ in finish() }
        )
        .gesture(face.reset.map { defaults in
          TapGesture(count: 2).onEnded { change(defaults[index]) }
        })
        .onDisappear { finish() }
        .accessibilityElement().accessibilityIdentifier("fx.knob.\(face.id).\(index)")
        .accessibilityLabel(face.reset == nil ? title : face.label + " " + title)
        .accessibilityValue(face.value(index))
        .accessibilityAdjustableAction { set(fraction + ($0 == .increment ? 0.01 : -0.01)) }
        .help(title + " · " + face.value(index))
    }

    private var creamTop: Color { rgb(0xfff6d9) }
    private var dial: some View {
      Canvas { ctx, size in
        let center = CGPoint(x: size.width / 2, y: size.height / 2)
        let radius = min(size.width, size.height) * 0.375
        func circle(_ r: Double) -> Path {
          Path(ellipseIn: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
        }
        func tick(_ theta: Double, _ r1: Double, _ r2: Double) -> Path {
          var path = Path()
          path.move(to: CGPoint(x: center.x + cos(theta) * r1, y: center.y + sin(theta) * r1))
          path.addLine(to: CGPoint(x: center.x + cos(theta) * r2, y: center.y + sin(theta) * r2))
          return path
        }
        let angle = { (v: Double) in (0.75 + v * 1.5) * Double.pi }
        for i in 0...10 {
          ctx.stroke(
            tick(angle(Double(i) / 10), radius + 1, radius + (i % 5 == 0 ? 4 : 3)),
            with: .color((darkPanel ? Color.white : Color.black).opacity(0.76)), lineWidth: 1)
        }
        let pointer = face.kind == .overdrive || face.kind == .tremolo
        let metal =
          [.delay, .amp, .fuzz, .blend, .reverb].contains(face.kind)
          && !(face.kind == .fuzz && index == 1)
        ctx.fill(circle(radius), with: .color(pointer ? rgb(0xaf916c) : rgb(0x18171d)))
        for i in 0..<32 {
          ctx.stroke(
            tick(Double(i) * .pi / 16, radius * 0.78, radius - 0.65),
            with: .color(.white.opacity(0.33)), lineWidth: 0.8)
        }
        ctx.fill(
          circle(radius * 0.78),
          with: .linearGradient(
            Gradient(
              colors: pale
                ? [rgb(0xfffdf8), rgb(0xfbe8c1), rgb(0xb99976)]
                : [rgb(0x676774), rgb(0x31313b), rgb(0x16161d)]),
            startPoint: CGPoint(x: center.x, y: 4),
            endPoint: CGPoint(x: center.x, y: size.height - 5)))
        if metal {
          let colors =
            face.kind == .amp
            ? [0x9e752f, 0xffedba, 0xa78754, 0xffdf9b, 0x805428, 0xfff3ce, 0x9e752f]
            : [0x87827b, 0xfffcf1, 0x969188, 0xe6e2da, 0x736f6b, 0xfffcf3, 0x87827b]
          ctx.fill(
            circle(radius * 0.74),
            with: .conicGradient(Gradient(colors: colors.map(rgb)), center: center))
          ctx.stroke(circle(radius * 0.72), with: .color(.white.opacity(0.45)), lineWidth: 0.65)
        } else if pointer {
          ctx.fill(
            circle(radius * 0.94),
            with: .linearGradient(
              Gradient(colors: [creamTop, rgb(0xf3dfbc), rgb(0xbea47b)]),
              startPoint: .zero, endPoint: CGPoint(x: diameter, y: diameter)))
          var hand = ctx
          hand.translateBy(x: center.x, y: center.y)
          hand.rotate(by: .radians(angle(fraction)))
          var fin = Path()
          fin.move(to: CGPoint(x: radius, y: 0))
          fin.addLine(to: CGPoint(x: -radius * 0.54, y: -radius * 0.68))
          fin.addLine(to: CGPoint(x: -radius * 0.54, y: radius * 0.68))
          fin.closeSubpath()
          hand.fill(fin, with: .color(face.kind == .tremolo ? rgb(0x57382c) : creamTop))
          hand.stroke(fin, with: .color(.black.opacity(0.19)), lineWidth: 0.8)
        }
        let angleMark = angle(fraction)
        ctx.stroke(
          tick(angleMark, radius * 0.28, radius * 0.92),
          with: .color(pale || metal ? .black : .white), lineWidth: 2.0)
      }
      .frame(width: diameter, height: diameter)
      .shadow(color: .black.opacity(0.46), radius: 1.5, x: 1, y: 2.5)
    }
    private func finish() {
      if start != nil {
        start = nil
        adjusting(false)
      }
    }
  }
#endif
