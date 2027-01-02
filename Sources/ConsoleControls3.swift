#if os(macOS)
import SwiftUI

/// The level rail spreads out the top of the gain range. Store linear gain so
/// a switch to the percentage slider does not quantize the original value.
enum ConsoleScale3 {
  static func position(_ gain: Double) -> Double { cbrt(min(1, max(0, gain))) }
  static func gain(_ position: Double) -> Double {
    let x = min(1, max(0, position))
    return x * x * x
  }
  static func level(_ gain: Double) -> Double {
    gain > 0 ? min(1, max(0, 1 + 20 * log10(gain) / 48)) : 0
  }
  static func db(_ gain: Double) -> String {
    guard gain > 0 else { return "−∞ dB" }
    return String(format: "%.1f dB", 20 * log10(gain)).replacingOccurrences(of: "-", with: "−")
  }
}

/// One gesture, one edit. Finish any outstanding gesture if a channel disappears.
struct ConsoleControl3: View {
  let label: String
  let value: Double
  let color: Color
  var knob = false
  let edit: (Double) -> Void
  let drag: (Bool) -> Void
  @Environment(\.studioSkin) private var skin
  @Environment(\.isEnabled) private var enabled
  @FocusState private var focused: Bool
  @State private var origin: Double?
  @State private var hover = false

  private var readout: String {
    if !knob { return ConsoleScale3.db(value) }
    if abs(value) < 0.005 { return tr("中央", "Center") }
    return (value < 0 ? "L " : "R ") + String(Int((abs(value) * 100).rounded()))
  }

  private func finish() {
    guard origin != nil else { return }
    origin = nil
    drag(false)
  }

  private func step(_ up: Bool) {
    guard enabled else { return }
    let delta = up ? 0.01 : -0.01
    edit(knob ? max(-1, min(1, value + 2 * delta)) : ConsoleScale3.gain(ConsoleScale3.position(value) + delta))
  }

  private func reset() {
    guard enabled else { return }
    finish()
    edit(knob ? 0 : 1)
  }

  var body: some View {
    controlFace(showsFocus: focused)
      .onHover { hover = $0 }
      .focusable().focusEffectDisabled().focused($focused)
      .onKeyPress(.upArrow) { step(true); return .handled }
      .onKeyPress(.rightArrow) { step(true); return .handled }
      .onKeyPress(.downArrow) { step(false); return .handled }
      .onKeyPress(.leftArrow) { step(false); return .handled }
      .onKeyPress(.return) { reset(); return .handled }
      .accessibilityElement().accessibilityLabel(label).accessibilityValue(readout)
      .accessibilityAdjustableAction { step($0 == .increment) }
      .accessibilityAction(named: Text(tr("重置", "Reset")), reset)
      .help(label + " · " + readout + tr(" · 双击复位", " · Double-click to reset"))
      .onDisappear(perform: finish)
  }

  func controlFace(showsFocus: Bool) -> some View {
    GeometryReader { proxy in
      let size = proxy.size
      let cap = min(34, max(22, size.height * 0.18))
      let length = max(1, size.height - cap)
      Group {
        if knob { dial(side: min(size.width, size.height)) }
        else { rail(cap: cap, length: length, marked: showsFocus || origin != nil) }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .contentShape(Rectangle())
      .gesture(DragGesture(minimumDistance: 1).onChanged { event in
        guard enabled else { return }
        if origin == nil {
          focused = true
          origin = value
          drag(true)
        }
        let initial = origin ?? value
        if knob {
          let x = initial + (event.translation.width - event.translation.height) / 90
          edit(abs(x) < 0.025 ? 0 : max(-1, min(1, x)))
        } else {
          let start = (1 - ConsoleScale3.position(initial)) * length + cap * 0.5
          let grabbed = abs(start - event.startLocation.y) <= cap * 0.5
          let y = grabbed ? start + event.translation.height : event.location.y
          edit(ConsoleScale3.gain(1 - (y - cap * 0.5) / length))
        }
      }.onEnded { _ in finish() })
      .onTapGesture(count: 2, perform: reset)
    }
    .overlay {
      if knob && showsFocus { Capsule().strokeBorder(color.opacity(0.7)).allowsHitTesting(false) }
    }
  }

  private func rail(cap: CGFloat, length: CGFloat, marked: Bool) -> some View {
    ZStack {
      Canvas { ctx, size in
        for db in [0.0, -3, -6, -9, -12, -18, -24, -36, -60] {
          let y = (1 - ConsoleScale3.position(pow(10, db / 20))) * length + cap / 2
          let w: CGFloat = db == 0 || db == -12 || db == -24 ? 10 : 6
          for side in [-1.0, 1.0] {
            let x = size.width / 2 + side * 10
            var tick = Path()
            tick.move(to: CGPoint(x: x, y: y))
            tick.addLine(to: CGPoint(x: x + side * w, y: y))
            ctx.stroke(tick, with: .color(skin.grid.opacity(0.42)), lineWidth: 0.9)
          }
        }
      }
      Capsule().fill(.black.opacity(skin.isLight ? 0.16 : 0.33)).frame(width: 12)
        .overlay { Capsule().strokeBorder(skin.grid.opacity(0.12)) }
      RoundedRectangle(cornerRadius: 5, style: .continuous)
        .fill(LinearGradient(colors: [.white, Color(white: 0.83), Color(white: 0.72),
          Color(white: 0.92), Color(white: 0.77)], startPoint: .top, endPoint: .bottom))
        .overlay { RoundedRectangle(cornerRadius: 5).strokeBorder(.white.opacity(0.6)) }
        .overlay { Rectangle().fill(Color.black.opacity(0.56)).frame(height: 2).shadow(color: .white, radius: 0, y: 1) }
        .frame(width: 30, height: cap)
        .shadow(color: .black.opacity(0.42), radius: 3, y: 2)
        .overlay { if marked { capMark } }
        .scaleEffect(hover || origin != nil ? 1.07 : 1).motion3(hover, .press)
        .offset(y: (0.5 - ConsoleScale3.position(value)) * length)
    }
  }

  // The index stays at the exact gain position, including at either end of the rail.
  private var capMark: some View {
    ZStack {
      Capsule().fill(Color(white: 0.11)).frame(width: 25, height: 5)
      Capsule().fill(skin.isLight ? .white : color).frame(width: 19, height: 2)
    }
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }

  private func dial(side: CGFloat) -> some View {
    ZStack {
      Circle().fill(LinearGradient(colors: [skin.surface, skin.base], startPoint: .top, endPoint: .bottom))
        .shadow(color: .black.opacity(0.24), radius: 3, y: 2)
      Circle().trim(from: 0, to: 0.75).stroke(skin.grid.opacity(0.22), style: .init(lineWidth: 2.5, lineCap: .round))
        .rotationEffect(.degrees(135))
      Circle().trim(from: 0, to: 0.375 * (1 + value))
        .stroke(color, style: .init(lineWidth: 2.5, lineCap: .round)).rotationEffect(.degrees(135))
      Capsule().fill(skin.text).frame(width: 2.6, height: side * 0.3)
        .offset(y: -side * 0.34).rotationEffect(.degrees(value * 135))
    }.padding(2).frame(width: side, height: side).scaleEffect(hover ? 1.05 : 1).motion3(hover, .press)
  }
}

struct ConsoleEQ3: View {
  let profile: PlaybackProfile3
  let color: Color
  @Environment(\.studioSkin) private var skin

  var body: some View {
    let eq = profile.eq
    let active = profile.inserts.contains(.eq) && !profile.bypassed && !eq.bypassed
    let ink = color.opacity(active ? 1 : 0.65)
    Canvas { ctx, rect in
      let w = rect.width, h = rect.height
      let y = { (db: Double) in h * (0.5 - (active ? db : 0) / 32) }
      let points = [CGPoint(x: w * 0.15, y: y(eq.lowDB)), CGPoint(x: w * 0.5, y: y(eq.midDB)),
        CGPoint(x: w * 0.85, y: y(eq.highDB))]
      var curve = Path()
      curve.move(to: CGPoint(x: 0, y: points[0].y))
      curve.addLine(to: points[0])
      for (a,b) in zip(points, points.dropFirst()) {
        let x = (a.x + b.x) / 2
        curve.addCurve(to: b, control1: CGPoint(x: x, y: a.y), control2: CGPoint(x: x, y: b.y))
      }
      curve.addLine(to: CGPoint(x: w, y: points[2].y))
      var fill = curve
      fill.addLine(to: CGPoint(x: w, y: h))
      fill.addLine(to: CGPoint(x: 0, y: h))
      fill.closeSubpath()
      ctx.fill(fill, with: .linearGradient(Gradient(colors: [ink.opacity(0.36), .clear]),
        startPoint: .zero, endPoint: CGPoint(x: 0, y: h)))
      ctx.stroke(curve, with: .color(ink), lineWidth: 1.8)
      for point in points {
        ctx.fill(Path(ellipseIn: CGRect(x: point.x - 3, y: point.y - 3, width: 6, height: 6)), with: .color(ink))
      }
    }.modifier(AnalyzerGrid3())
  }
}

struct AnalyzerGrid3: ViewModifier {
  @Environment(\.studioSkin) private var skin
  func body(content: Content) -> some View {
    content.background {
      Canvas { ctx, size in
        var lines = Path()
        for index in 1..<10 {
          let x = size.width * CGFloat(index) / 10
          lines.move(to: CGPoint(x: x, y: 0)); lines.addLine(to: CGPoint(x: x, y: size.height))
        }
        for index in 1..<4 {
          let y = size.height * CGFloat(index) / 4
          lines.move(to: CGPoint(x: 0, y: y)); lines.addLine(to: CGPoint(x: size.width, y: y))
        }
        ctx.stroke(lines, with: .color(skin.grid.opacity(0.09)), lineWidth: 0.8)
      }
    }.background(skin.base.opacity(0.78)).clipShape(RoundedRectangle(cornerRadius: 8))
      .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(skin.outline.opacity(0.24)) }
  }
}
#endif
