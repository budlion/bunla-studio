#if os(macOS)
import SwiftUI

/// Pure, testable record of the most recent meter readings (oldest first, newest last).
struct OverviewEnvelopeHistory3: Equatable {
  static let capacity = 100
  private(set) var levels: [Float] = []
  private(set) var lastElapsed: Double?

  /// Feed one parent snapshot. Appends only when `elapsed` changes, clears on stop or backwards time.
  mutating func record(peak: Float, elapsed: Double, live: Bool) {
    guard live else { self = Self(); return }
    guard elapsed.isFinite else { return }
    if let last = lastElapsed {
      if elapsed == last { return }
      if elapsed < last { levels.removeAll(keepingCapacity: true) }
    }
    lastElapsed = elapsed
    levels.append(peak.isFinite ? min(max(peak, 0), 1) : 0) // unknown stays silent, never invented
    if levels.count > Self.capacity { levels.removeFirst(levels.count - Self.capacity) }
  }
}

struct OverviewEnvelope3: View {
  let peak: Float
  let elapsed: Double
  let live: Bool
  let tint: Color

  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var history = OverviewEnvelopeHistory3()

  var body: some View {
    let levels = history.levels, still = reduceMotion
    Canvas { context, size in
      guard size.width > 0, size.height > 0 else { return }
      if still { // Reduce Motion: static current-level meter, no scrolling history
        let thickness = min(size.height, 8), level = CGFloat(levels.last ?? 0)
        let track = CGRect(x: 0, y: (size.height - thickness) / 2, width: size.width, height: thickness)
        context.fill(Path(roundedRect: track, cornerRadius: thickness / 2), with: .color(tint.opacity(0.2)))
        guard level > 0 else { return }
        let fill = CGRect(x: 0, y: track.minY, width: size.width * level, height: thickness)
        context.fill(Path(roundedRect: fill, cornerRadius: min(fill.width, thickness) / 2), with: .color(tint))
      } else {
        context.fill(Self.bars(levels, in: size), with: .color(tint))
      }
    }
    .accessibilityHidden(true) // parent supplies the accessible label
    .onChange(of: elapsed, initial: true) { sync() }
    .onChange(of: live) { sync() }
  }

  private func sync() {
    var next = history
    next.record(peak: peak, elapsed: elapsed, live: live)
    if next != history { history = next }
  }

  /// Vertically symmetric rounded bars, newest at the far right, silent readings leave a gap.
  private static func bars(_ levels: [Float], in size: CGSize) -> Path {
    let capacity = CGFloat(OverviewEnvelopeHistory3.capacity)
    let spacing = min(max(size.width / capacity * 0.4, 2), 4)
    let slots = max(1, Int(min(capacity, (size.width + spacing) / (2 + spacing))))
    let step = (size.width + spacing) / CGFloat(slots), barWidth = step - spacing
    var path = Path()
    for (index, level) in levels.suffix(slots).reversed().enumerated() where level > 0 {
      let height = CGFloat(level) * size.height, radius = min(barWidth, height) / 2
      let rect = CGRect(x: size.width - barWidth - CGFloat(index) * step,
                y: (size.height - height) / 2, width: barWidth, height: height)
      path.addRoundedRect(in: rect, cornerSize: CGSize(width: radius, height: radius))
    }
    return path
  }
}
#endif
