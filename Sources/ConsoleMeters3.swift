#if os(macOS)
import SwiftUI

/// A desk can span several devices with independent clocks. Show the highest
/// channel peaks per side and per frequency, never an invented summed mix.
struct ConsolePeaks3: View {
  let meters: [PlaybackMeter3]
  var master = false
  @Environment(\.studioSkin) private var skin

  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 24, paused: meters.isEmpty)) { _ in
      let peaks = meters.reduce((0.0, 0.0)) { result, meter in
        let sample = meter.read(includeSpectrum: false)
        return (max(result.0, sample.left), max(result.1, sample.right))
      }
      Canvas { ctx, size in
        let w = master ? 51.0 : size.width
        let h = max(1, size.height - (master ? 20 : 0))
        let gap = master ? 6.0 : 3.0
        let bar = (w - gap) / 2
        let count = max(5, Int(h / (master ? 7 : 8)))
        let step = h / Double(count)
        for (side, input) in [peaks.0, peaks.1].enumerated() {
          let x = Double(side) * (bar + gap)
          let slot = Path(roundedRect: CGRect(x: x, y: 0, width: bar, height: h), cornerRadius: 4)
          ctx.fill(slot, with: .color(.black.opacity(skin.isLight ? 0.13 : 0.28)))
          ctx.stroke(slot, with: .color(skin.grid.opacity(0.09)))
          let level = ConsoleScale3.level(input)
          for i in 0..<Int((level * Double(count)).rounded()) {
            let t = Double(i) / Double(count)
            let color = Color(hue: 0.445 - pow(t, 3) * 0.38, saturation: 0.70, brightness: skin.isLight ? 0.70 : 0.97)
            let rect = CGRect(x: x + 1.3, y: h - step * Double(i + 1) + 1, width: bar - 2.6, height: step - 1.7)
            ctx.fill(Path(roundedRect: rect, cornerRadius: 0.75), with: .color(color))
          }
          if master {
            ctx.draw(Text(side == 0 ? "L" : "R").font(.system(size: 11, weight: .medium)).foregroundColor(skin.muted),
              at: CGPoint(x: x + bar / 2, y: h + 12))
          }
        }
        if master {
          for db in stride(from: 0, through: 48, by: h < 145 ? 12 : 6) {
            let y = 5 + (h - 10) * Double(db) / 48
            ctx.fill(Path(CGRect(x: w + 9, y: y, width: 6, height: 1)), with: .color(skin.muted.opacity(0.65)))
            ctx.draw(Text(db == 0 ? "0" : "−\(db)").font(.system(size: 10)).foregroundColor(skin.muted),
              at: CGPoint(x: size.width - 1, y: y), anchor: .trailing)
          }
        }
      }.accessibilityElement().accessibilityLabel(tr("左右声道峰值", "Stereo peaks"))
        .accessibilityValue("L " + ConsoleScale3.db(peaks.0) + " R " + ConsoleScale3.db(peaks.1))
    }.help(master ? tr("已接管通道中的最高峰值", "Highest peaks across routed channels") : tr("推子后电平", "Post-fader levels"))
  }
}

struct ConsoleSpectrum3: View {
  let meters: [PlaybackMeter3]
  @Environment(\.studioSkin) private var skin

  var body: some View {
    VStack(spacing: 4) {
      TimelineView(.animation(minimumInterval: 1 / 24, paused: meters.isEmpty)) { _ in
        let bands = meters.reduce(into: [Double](repeating: 0, count: PlaybackMeter3.bandCount)) { peaks, meter in
          for (index, value) in meter.read().bands.enumerated() {
            peaks[index] = max(peaks[index], value)
          }
        }
        Canvas { ctx, size in
          let w = size.width / Double(bands.count)
          let ink = GraphicsContext.Shading.linearGradient(Gradient(colors: [skin.audioTint, skin.audioTint.opacity(0.48)]),
            startPoint: .zero, endPoint: CGPoint(x: 0, y: size.height))
          for (i, value) in bands.enumerated() where value > 0 {
            let h = value * size.height
            let rect = CGRect(x: Double(i) * w + 1, y: size.height - h, width: max(1, w - 2), height: h)
            ctx.fill(Path(roundedRect: rect, cornerRadius: 1), with: ink)
          }
        }
      }.modifier(AnalyzerGrid3())
      GeometryReader { geo in
        ForEach([100, 1000, 10000], id: \.self) { hz in
          Text(hz == 100 ? "100" : "\(hz / 1000)k").font(.system(size: 10)).foregroundStyle(skin.muted)
            .position(x: geo.size.width * log(Double(hz) / 25) / log(640.0), y: 6)
        }
      }.frame(height: 12)
    }.accessibilityElement().accessibilityLabel(tr("接管通道频谱峰值", "Peak spectrum across routed channels"))
      .help(tr("各频段显示所有已接管应用中的最高电平", "Highest level in each band across routed apps"))
  }
}
#endif
