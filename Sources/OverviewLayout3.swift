#if os(macOS)
import Foundation

/// Single coordinate space for scrolling, cable ends and focus targets.
struct OverviewLayout3 {
  let size: CGSize
  let compact: Bool
  let sourceRects: [CGRect]
  let busRects: [CGRect]
  let outputRect: CGRect?
  init(viewport: CGSize, sources: Int, buses: Int, hasOutput: Bool) {
    let (sCount, bCount) = (max(0, sources), max(0, buses))
    let compact = viewport.height < 455
    // Expand short sessions into the available height without adding a scroll step.
    let room = sCount <= 3 && bCount <= 1 ? min(1, max(0, (viewport.height - 455) / 160)) : 0
    let sourceH: CGFloat = compact ? 92 : 114 + 26 * room
    let busH: CGFloat = compact ? 116 : 158 + 36 * room
    let masterH: CGFloat = compact ? 158 : 218 + 42 * room
    let gap: CGFloat = compact ? 10 : 24 + 12 * room
    let totalW = max(viewport.width, 680)
    let areaW = min(totalW, 1340)
    let originX = (totalW - areaW) / 2
    let (leftW, rightW) = (max(260, areaW * 0.355), max(275, areaW * 0.395))
    let (leftX, rightX) = (originX + 26, originX + areaW - 26 - rightW)
    let leftH = CGFloat(sCount) * sourceH + CGFloat(max(0, sCount - 1)) * gap
    let rCount = bCount + (hasOutput ? 1 : 0)
    let rightH = CGFloat(bCount) * busH + (hasOutput ? masterH : 0) + CGFloat(max(0, rCount - 1)) * gap
    let contentH = max(leftH, rightH) + 24
    let totalH = max(viewport.height, contentH)
    let fits = contentH <= viewport.height
    let leftY = fits ? (totalH - leftH) / 2 : 12
    let rightY = fits ? (totalH - rightH) / 2 : 12
    self.size = CGSize(width: totalW, height: totalH)
    self.compact = compact
    self.sourceRects = (0..<sCount).map { CGRect(x: leftX, y: leftY + CGFloat($0) * (sourceH + gap), width: leftW, height: sourceH) }
    self.busRects = (0..<bCount).map { CGRect(x: rightX, y: rightY + CGFloat($0) * (busH + gap), width: rightW, height: busH) }
    self.outputRect = hasOutput ? CGRect(x: rightX, y: rightY + CGFloat(bCount) * (busH + gap), width: rightW, height: masterH) : nil
  }
}
#endif
