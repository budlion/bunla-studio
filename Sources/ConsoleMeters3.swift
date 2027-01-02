#if os(macOS)
import SwiftUI

/// Only drawing and discovery respond to window visibility. Never suspend a
/// tap, device watchdog, recorder or audio callback when a window goes away.
enum ConsoleRefresh3 {
  enum Window: Equatable { case hidden, background, front }

  static func interval(visible: Bool, active: Bool, audible: Bool, reduceMotion: Bool) -> Int? {
    guard visible else { return nil }
    guard audible else { return 125 }
    return active && !reduceMotion ? 42 : 83
  }

  static func segments(level: Double, count: Int) -> Int {
    guard count > 0, level > 0 else { return 0 }
    guard level < 1 else { return count }
    return Int((level * Double(count)).rounded())
  }
}

private enum ConsoleWindowKey3: EnvironmentKey {
  static let defaultValue = ConsoleRefresh3.Window.front
}
extension EnvironmentValues {
  var consoleWindow3: ConsoleRefresh3.Window {
    get { self[ConsoleWindowKey3.self] }
    set { self[ConsoleWindowKey3.self] = newValue }
  }
}

struct ConsoleWindowProbe3: NSViewRepresentable {
  @Binding var state: ConsoleRefresh3.Window
  final class Probe: NSView {
    var changed: ((ConsoleRefresh3.Window) -> Void)?
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func viewDidMoveToWindow() {
      super.viewDidMoveToWindow()
      let center = NotificationCenter.default
      center.removeObserver(self, name: NSWindow.didChangeOcclusionStateNotification, object: nil)
      center.removeObserver(self, name: NSWindow.didBecomeKeyNotification, object: nil)
      center.removeObserver(self, name: NSWindow.didResignKeyNotification, object: nil)
      guard let window else { return }
      for name in [NSWindow.didChangeOcclusionStateNotification,
                   NSWindow.didBecomeKeyNotification, NSWindow.didResignKeyNotification] {
        center.addObserver(self, selector: #selector(updateState), name: name, object: window)
      }
      updateState()
    }
    @objc private func updateState() {
      // Read the current window after AppKit has settled key/occlusion changes.
      DispatchQueue.main.async { [weak self] in
        guard let self, let window else { return }
        changed?(window.occlusionState.contains(.visible) ? (window.isKeyWindow ? .front : .background) : .hidden)
      }
    }
  }
  func makeNSView(context: Context) -> Probe {
    let view = Probe()
    view.changed = { if state != $0 { state = $0 } }
    return view
  }
  func updateNSView(_ view: Probe, context: Context) {}
}

/// Most polls return the same flag. Don't redraw app artwork for those.
struct ConsoleSignal3<Face: View>: View {
  let active: Bool
  let app: String?
  let read: @MainActor () -> Bool
  @ViewBuilder let face: (Bool) -> Face
  @State private var signal = false

  var body: some View {
    face(active && signal)
      .task(id: active ? app ?? "" : nil) { @MainActor in
        guard active else { signal = false; return }
        while !Task.isCancelled {
          let next = read()
          if signal != next { signal = next }
          do { try await Task.sleep(for: .milliseconds(100)) } catch { return }
        }
      }
  }
}

/// The audio producer publishes independently. Sample on the main actor only
/// while visible, and invalidate the canvas only for a new display value.
private struct ConsoleSample3<Value: Equatable, Face: View>: View {
  let meters: [PlaybackMeter3]
  let empty: Value
  let sample: @MainActor ([PlaybackMeter3]) -> (Value, Bool)
  @ViewBuilder let face: (Value) -> Face
  @State private var current: Value?
  @Environment(\.consoleWindow3) private var window
  @Environment(\.accessibilityReduceMotion) private var reduced
  private struct Request: Equatable {
    let sources: [ObjectIdentifier]
    let window: ConsoleRefresh3.Window
    let reduced: Bool
  }

  var body: some View {
    let request = Request(sources: meters.map(ObjectIdentifier.init), window: window, reduced: reduced)
    face(meters.isEmpty ? empty : current ?? empty)
      .task(id: request) { @MainActor in
        guard !meters.isEmpty, window != .hidden else {
          if current != nil { current = nil }
          return
        }
        while !Task.isCancelled {
          let (next, audible) = sample(meters)
          if next != current { current = next }
          guard let ms = ConsoleRefresh3.interval(visible: window != .hidden, active: window == .front,
                                                  audible: audible, reduceMotion: reduced) else { return }
          do { try await Task.sleep(for: .milliseconds(ms)) } catch { return }
        }
      }
  }
}

/// A desk can span several devices with independent clocks. Show the highest
/// channel peaks per side and per frequency, never an invented summed mix.
struct ConsolePeaks3: View {
  let meters: [PlaybackMeter3]
  var master = false
  @Environment(\.studioSkin) private var skin

  var body: some View {
    ConsoleSample3(meters: meters, empty: SIMD2<Double>.zero) { sources in
      let peaks = sources.reduce(SIMD2<Double>.zero) { result, meter in
        let sample = meter.read(includeSpectrum: false)
        return SIMD2(max(result.x, sample.left), max(result.y, sample.right))
      }
      return (peaks, max(peaks.x, peaks.y) > 0.001)
    } face: { peaks in
      Canvas { ctx, size in
        let w = master ? 51.0 : size.width
        let h = max(1, size.height - (master ? 20 : 0))
        let gap = master ? 6.0 : 3.0
        let bar = (w - gap) / 2
        let count = max(5, Int(h / (master ? 7 : 8)))
        let step = h / Double(count)
        for (side, input) in [peaks.x, peaks.y].enumerated() {
          let x = Double(side) * (bar + gap)
          let slot = Path(roundedRect: CGRect(x: x, y: 0, width: bar, height: h), cornerRadius: 4)
          ctx.fill(slot, with: .color(.black.opacity(skin.isLight ? 0.13 : 0.28)))
          ctx.stroke(slot, with: .color(skin.grid.opacity(0.09)))
          let level = ConsoleScale3.level(input)
          for i in 0..<ConsoleRefresh3.segments(level: level, count: count) {
            let t = Double(i) / Double(count)
            let color = Color(hue: 0.445 - pow(t, 3) * 0.38, saturation: 0.70, brightness: skin.isLight ? 0.70 : 0.97)
            let rect = CGRect(x: x + 1.3, y: h - step * Double(i + 1) + 1, width: bar - 2.6, height: step - 1.7)
            ctx.fill(Path(roundedRect: rect, cornerRadius: 0.75), with: .color(color))
          }
          if master {
            ctx.draw(Text(side == 0 ? "L" : "R").font(.system(size: 11, weight: .medium)).foregroundStyle(skin.muted),
              at: CGPoint(x: x + bar / 2, y: h + 12))
          }
        }
        if master {
          for db in stride(from: 0, through: 48, by: h < 145 ? 12 : 6) {
            let y = 5 + (h - 10) * Double(db) / 48
            ctx.fill(Path(CGRect(x: w + 9, y: y, width: 6, height: 1)), with: .color(skin.muted.opacity(0.65)))
            ctx.draw(Text(db == 0 ? "0" : "−\(db)").font(.system(size: 10)).foregroundStyle(skin.muted),
              at: CGPoint(x: size.width - 1, y: y), anchor: .trailing)
          }
        }
      }.accessibilityElement().accessibilityLabel(tr("左右声道峰值", "Stereo peaks"))
        .accessibilityValue("L " + ConsoleScale3.db(peaks.x) + " R " + ConsoleScale3.db(peaks.y))
    }.help(master ? tr("已接管通道中的最高峰值", "Highest peaks across routed channels") : tr("推子后电平", "Post-fader levels"))
  }
}

struct ConsoleSpectrum3: View {
  let meters: [PlaybackMeter3]
  @Environment(\.studioSkin) private var skin

  var body: some View {
    VStack(spacing: 4) {
      let silence = [Double](repeating: 0, count: PlaybackMeter3.bandCount)
      ConsoleSample3(meters: meters, empty: silence) { sources in
        var bands = silence
        for meter in sources {
          let peaks = meter.read(includeSpectrum: false)
          // Skip window copies and FFT below the analyzer's display floor.
          guard max(peaks.left, peaks.right) > 0.00001 else { continue }
          for (index, value) in meter.read().bands.enumerated() {
            bands[index] = max(bands[index], value)
          }
        }
        return (bands, bands != silence)
      } face: { bands in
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
