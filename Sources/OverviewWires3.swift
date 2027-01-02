#if os(macOS)
import SwiftUI

enum OverviewPin3: Hashable {
  case source(LoopSource3), bus(UUID), device(String), master
}

struct OverviewLink3 {
  let from: OverviewPin3
  let to: OverviewPin3
  let start: CGPoint
  let end: CGPoint
  let tint: Color
  let muted: Bool
  let monitor: Bool
}

private extension OverviewLink3 {
  func touches(_ pin: OverviewPin3?) -> Bool { pin != nil && (from == pin || to == pin) }
  func strong(_ pin: OverviewPin3?) -> Bool { !muted && (pin == nil || touches(pin)) }
}

struct OverviewWires3: View {
  let links: [OverviewLink3]
  let focus: OverviewPin3?
  let onTrace: (OverviewPin3?) -> Void
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var glint: CGFloat = 0

  /// Keep every assignment discoverable, including idle players. Trace
  /// brings the selected paths forward without making a silent wire look live.
  private var visible: [OverviewLink3] {
    let active = links.filter { $0.strong(focus) }
    let quiet = links.filter { !$0.strong(focus) }
    guard let focus else { return quiet + active }
    return quiet.filter { !$0.touches(focus) } + quiet.filter { $0.touches(focus) } + active
  }

  var body: some View {
    OverviewWireLayer3(links: visible, focus: focus, glint: reduceMotion ? 0 : glint)
      .animation(.easeInOut(duration: 0.55), value: glint)
      .contentShape(Rectangle())
      .onTapGesture { point in
        let hit = visible.last(where: {
          OverviewCable3.contains(point, from: $0.start, to: $0.end, tolerance: 8)
        })
        onTrace(hit?.from)
      }
      .accessibilityHidden(true)
      .task(id: focus) {
        if focus != nil, !reduceMotion { glint += 1 }
      }
  }
}

/// Each whole step of `glint` is one pass. Its fractional part is the travel progress, so idle draws nothing.
private struct OverviewWireLayer3: View, Animatable {
  let links: [OverviewLink3]
  let focus: OverviewPin3?
  var glint: CGFloat

  nonisolated var animatableData: CGFloat {
    get { glint }
    set { glint = newValue }
  }

  var body: some View {
    Canvas { context, _ in
      for link in links {
        let strong = link.strong(focus)
        let selected = link.touches(focus)
        let width: CGFloat = selected ? 3.2 : (strong ? 2.6 : 1.9)
        let opacity = strong ? 0.95 : (selected ? 0.66 : (focus == nil ? 0.42 : 0.18))
        let dash: [CGFloat]
        if link.monitor { dash = [0.1, width * 2.6] }
        else if case .bus = link.to { dash = [5, 5] }
        else { dash = [] }
        let path = OverviewCable3.path(from: link.start, to: link.end)
        if strong || selected {
          context.stroke(path, with: .color(.black.opacity(0.3)), lineWidth: width + 3)
        }
        let style = StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round, dash: dash)
        context.stroke(path, with: .color(link.tint.opacity(opacity)), style: style)
      }
      let t = glint - glint.rounded(.down)
      guard t > 0 else { return }
      for link in links where !link.muted && link.touches(focus) {
        let fraction = link.from == focus ? t : 1 - t
        let p = OverviewCable3.point(from: link.start, to: link.end, fraction: fraction)
        let glow = Gradient(colors: [.white.opacity(0.95 * sin(Double(t) * .pi)), .clear])
        context.fill(Path(ellipseIn: CGRect(x: p.x - 7, y: p.y - 7, width: 14, height: 14)),
               with: .radialGradient(glow, center: p, startRadius: 0, endRadius: 7))
      }
    }
  }
}

private struct OverviewCard3: ViewModifier {
  @Environment(\.studioSkin) var skin
  @State private var hovering = false
  let tint: Color
  let selected: Bool

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
    let rim = selected ? tint : (hovering ? tint.opacity(0.55) : skin.outline.opacity(0.25))
    content
      .background {
        shape.fill(LinearGradient(colors: [skin.surface, skin.panel], startPoint: .top, endPoint: .bottom))
      }
      .overlay { shape.strokeBorder(rim, lineWidth: selected ? 1.5 : 1).allowsHitTesting(false) }
      .onHover { hovering = $0 }
      .motion3(hovering)
  }
}

extension View {
  func overviewCard3(_ tint: Color, selected: Bool) -> some View {
    modifier(OverviewCard3(tint: tint, selected: selected))
  }
}
#endif
