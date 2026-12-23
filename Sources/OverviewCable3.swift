#if os(macOS)
import SwiftUI

enum OverviewCable3 {
  private static func controls(from start: CGPoint, to end: CGPoint) -> (CGPoint, CGPoint) {
    let dx = (end.x - start.x) * 0.48
    return (CGPoint(x: start.x + dx, y: start.y), CGPoint(x: end.x - dx, y: end.y))
  }

  static func path(from start: CGPoint, to end: CGPoint) -> Path {
    Path { p in
      p.move(to: start)
      guard start != end else { p.addLine(to: start); return }
      let (c1, c2) = controls(from: start, to: end)
      p.addCurve(to: end, control1: c1, control2: c2)
    }
  }

  static func point(from start: CGPoint, to end: CGPoint, fraction: CGFloat) -> CGPoint {
    guard start != end else { return start }
    let t = min(max(fraction, 0), 1), u = 1 - t
    let (c1, c2) = controls(from: start, to: end)
    let a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t
    return CGPoint(x: a * start.x + b * c1.x + c * c2.x + d * end.x,
             y: a * start.y + b * c1.y + c * c2.y + d * end.y)
  }

  static func contains(_ p: CGPoint, from start: CGPoint, to end: CGPoint, tolerance: CGFloat) -> Bool {
    guard tolerance >= 0 else { return false }
    if start == end { return hypot(p.x - start.x, p.y - start.y) <= tolerance }
    guard tolerance > 0 else { return false }
    // SwiftUI's stroked path can miss a point on the centerline of a tall cable.
    // Sample the same cubic as the highlight. Its second derivative is bounded
    // by 6 * span, so n² >= 12 * span limits interpolation error to 1/16 pt.
    // The cap exceeds the step count for the largest supported layout.
    let span = hypot(end.x - start.x, end.y - start.y)
    guard span.isFinite else { return false }
    let steps = max(1, Int(min(512, ceil(sqrt(12 * span)))))
    var a = start
    for i in 1...steps {
      let b = point(from: start, to: end, fraction: CGFloat(i) / CGFloat(steps))
      let dx = b.x - a.x, dy = b.y - a.y
      let lengthSquared = dx * dx + dy * dy
      let dot = (p.x - a.x) * dx + (p.y - a.y) * dy
      let t = lengthSquared > 0 ? min(1, max(0, dot / lengthSquared)) : 0
      if hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) <= tolerance { return true }
      a = b
    }
    return false
  }
}
#endif
