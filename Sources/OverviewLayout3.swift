#if os(macOS)
import CoreGraphics

/// Single coordinate space for scrolling, cable ends and focus targets.
struct OverviewLayout3 {
  enum Destination: Hashable {
    case bus(Int), device(Int), master
  }

  let size: CGSize
  let compact: Bool
  let sourceRects: [CGRect]
  let busRects: [CGRect]
  let deviceRects: [CGRect]
  let outputRect: CGRect?

  init(viewport: CGSize, sources: Int, buses: Int, hasOutput: Bool, devices: Int = 0,
       sourcePositions: [Destination: CGFloat] = [:]) {
    let sourceCount = max(0, sources)
    let busCount = max(0, buses)
    let deviceCount = max(0, devices)
    // Order by the mean source position to reduce crossings. Empty outputs
    // follow connected ones. Keep the model's order when positions tie.
    var destinations = (0..<deviceCount).map(Destination.device) + (0..<busCount).map(Destination.bus)
    if hasOutput { destinations.append(.master) }
    destinations.sort { sourcePositions[$0, default: .infinity] < sourcePositions[$1, default: .infinity] }

    let compact = viewport.height < 455 || viewport.width < 820
    let gap: CGFloat = compact ? 9 : 16
    let inset: CGFloat = compact ? 10 : 14
    let totalW = max(viewport.width, 680)
    let areaW = min(totalW, 1340)
    let margin: CGFloat = areaW < 860 ? 16 : 30
    let leftX = (totalW - areaW) / 2 + margin
    let leftW = max(322, areaW * 0.41)
    let rightW = max(275, areaW * 0.33)
    let rightX = totalW - leftX - rightW

    func gaps(_ count: Int) -> CGFloat { CGFloat(max(0, count - 1)) * gap }
    let available = viewport.height - 2 * inset
    let idealH = (available - gaps(sourceCount)) / CGFloat(max(1, sourceCount))
    let sourceH = min(compact ? 102 : 124, max(compact ? 88 : 98, idealH.rounded(.down)))
    let leftH = CGFloat(sourceCount) * sourceH + gaps(sourceCount)
    let count = destinations.count
    let slotH = ((available - gaps(count)) / CGFloat(max(1, count))).rounded(.down)
    let outputH = max(132, min(count == 1 ? 276 : 204, slotH))
    let busH = max(112, min(compact ? 116 : 158, slotH))
    let rightH = CGFloat(busCount) * busH + CGFloat(count - busCount) * outputH + gaps(count)
    let totalH = max(viewport.height, max(leftH, rightH) + 2 * inset)
    let leftY = max(inset, (viewport.height - leftH) / 2)
    var nextY = max(inset, (viewport.height - rightH) / 2)
    var busFrames = Array(repeating: CGRect.zero, count: busCount)
    var deviceFrames = Array(repeating: CGRect.zero, count: deviceCount)
    var masterFrame: CGRect?
    for node in destinations {
      var rect = CGRect(x: rightX, y: nextY, width: rightW, height: outputH)
      switch node {
      case .device(let index): deviceFrames[index] = rect
      case .bus(let index):
        rect.size.height = busH
        busFrames[index] = rect
      case .master: masterFrame = rect
      }
      nextY = rect.maxY + gap
    }
    self.size = CGSize(width: totalW, height: totalH)
    self.compact = compact
    self.sourceRects = (0..<sourceCount).map {
      CGRect(x: leftX, y: leftY + CGFloat($0) * (sourceH + gap), width: leftW, height: sourceH)
    }
    self.busRects = busFrames
    self.deviceRects = deviceFrames
    self.outputRect = masterFrame
  }
}
#endif
