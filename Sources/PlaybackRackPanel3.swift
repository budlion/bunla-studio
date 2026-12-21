#if os(macOS)
import SwiftUI

struct PlaybackRackPanel3: View {
  @ObservedObject var rack: PlaybackRack3
  @Environment(\.studioSkin) private var skin
  @Environment(\.audioWindow3) private var standalone
  private typealias Insert = PlaybackProfile3.Insert
  private var highlight: Color { standalone ? skin.audioColor3(for: rack.bundleID) : skin.audioTint }

  @ViewBuilder private func bypassToggle(_ caption: String, _ value: Binding<Bool>) -> some View {
    if standalone {
      Toggle(caption, isOn: value).toggleStyle(.switch).controlSize(.small)
        .font(.callout).fixedSize().tint(skin.accent)
    } else {
      Toggle(caption, isOn: value)
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: standalone ? 5 : 10) {
      HStack(spacing: 10) {
        if rack.profile.inserts.count < Insert.allCases.count {
          Menu {
            ForEach(Insert.allCases.filter { !rack.profile.inserts.contains($0) }, id: \.self) { insert in
              Button(title(insert)) { rack.edit { $0.inserts.append(insert) } }
            }
          } label: { Label(tr("添加效果", "Add effect"), systemImage: "plus") }
            .menuStyle(.button).buttonStyle(.borderless).fixedSize()
        } else {
          Label(tr("效果顺序", "Signal chain"), systemImage: "arrow.down").foregroundStyle(skin.audioHint)
        }
        Spacer()
        if rack.profile != PlaybackProfile3() {
          AudioTool3(icon: "arrow.counterclockwise", title: tr("重置应用设置", "Reset app settings")) { rack.reset() }
        }
        if !rack.profile.inserts.isEmpty {
          bypassToggle(tr("全部旁通", "Bypass all"), binding(\.bypassed))
        }
      }
      if !rack.profile.inserts.isEmpty {
        ForEach(rack.profile.inserts, id: \.self) { insert in
          if standalone { Divider() }
          row(insert).transition(.opacity)
        }
      }
    }
    .motion3(rack.profile.inserts, .selection)
    .onDisappear { rack.drag(false) }
  }

  private func binding<T>(_ key: WritableKeyPath<PlaybackProfile3, T>) -> Binding<T> {
    Binding(get: { rack.profile[keyPath: key] }, set: { value in
      rack.edit { $0[keyPath: key] = value }
    })
  }

  private func title(_ insert: Insert) -> String {
    insert == .eq ? tr("三段均衡器", "Three-band EQ") : tr("压缩器", "Compressor")
  }

  private func row(_ insert: Insert) -> some View {
    let first = rack.profile.inserts.first == insert
    let bypass = binding(insert == .eq ? \.eq.bypassed : \.compressor.bypassed)
    let off = rack.profile.bypassed || bypass.wrappedValue
    let move = first ? tr("下移", "Move down") : tr("上移", "Move up")
    let name = title(insert)
    return VStack(alignment: .leading, spacing: standalone ? 3 : 8) {
      HStack(spacing: 8) {
        Text(first ? "01" : "02").font(.callout.bold().monospacedDigit())
          .foregroundStyle(standalone ? highlight : skin.accent).accessibilityHidden(true)
        Text(name).font(.headline).lineLimit(1)
        Spacer()
        bypassToggle(tr("旁通", "Bypass"), bypass)
          .accessibilityLabel(name + " · " + tr("旁通", "Bypass"))
        AudioTool3(icon: first ? "arrow.down" : "arrow.up", title: move) {
          rack.edit { $0.inserts.reverse() }
        }.disabled(rack.profile.inserts.count < 2).help(move).accessibilityLabel(move + " · " + name)
        AudioTool3(icon: "minus.circle", title: tr("移除效果", "Remove effect")) {
          rack.edit { $0.remove(insert) }
        }.help(tr("移除效果", "Remove effect")).accessibilityLabel(tr("移除", "Remove") + " · " + name)
      }
      HStack(spacing: standalone ? 24 : 20) {
        if insert == .eq {
          control(tr("低频", "Low"), \.eq.lowDB, -12...12, 0.5, "%+.1f dB")
          control(tr("中频", "Mid"), \.eq.midDB, -12...12, 0.5, "%+.1f dB")
          control(tr("高频", "High"), \.eq.highDB, -12...12, 0.5, "%+.1f dB")
        } else {
          control(tr("阈值", "Threshold"), \.compressor.thresholdDB, -48...0, 1, "%.0f dB")
          control(tr("压缩比", "Ratio"), \.compressor.ratio, 1...12, 0.5, "%.1f:1")
          control(tr("启动", "Attack"), \.compressor.attackMS, 1...50, 1, "%.0f ms")
          control(tr("释放", "Release"), \.compressor.releaseMS, 30...500, 5, "%.0f ms")
        }
      }.tint(off ? skin.muted : skin.accent)
        .opacity(standalone && off ? 0.7 : 1)
    }
    .padding(standalone ? 0 : 12)
    .background(standalone ? Color.clear : skin.panel, in: RoundedRectangle(cornerRadius: skin.radius))
    .motion3(off).accessibilityElement(children: .contain)
  }

  private func control(
    _ title: String, _ key: WritableKeyPath<PlaybackProfile3, Double>,
    _ range: ClosedRange<Double>, _ step: Double, _ format: String
  ) -> some View {
    let text = String(format: format, rack.profile[keyPath: key])
    return VStack(spacing: standalone ? 0 : 3) {
      HStack {
        Text(title)
        Spacer(minLength: 4)
        Text(text).monospacedDigit().foregroundStyle(skin.muted)
      }.font(.callout).accessibilityHidden(true)
      AudioFader3(value: rack.profile[keyPath: key], range: range, tint: highlight, title: title,
        readout: text, change: { value in binding(key).wrappedValue = (value / step).rounded() * step }, drag: rack.drag, increment: step)
    }
  }
}
#endif
