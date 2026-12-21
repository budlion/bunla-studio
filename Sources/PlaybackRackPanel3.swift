#if os(macOS)
import SwiftUI

struct PlaybackRackPanel3: View {
  @ObservedObject var rack: PlaybackRack3
  @Environment(\.studioSkin) private var skin
  private typealias Insert = PlaybackProfile3.Insert

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      if !rack.error.isEmpty {
        Label(rack.error, systemImage: "exclamationmark.triangle")
          .font(.callout).foregroundStyle(skin.accent).fixedSize(horizontal: false, vertical: true)
      }
      HStack(spacing: 10) {
        Label(tr("效果器机架", "Effects rack"), systemImage: "slider.horizontal.3")
          .font(.headline).foregroundStyle(skin.titleInk)
        Spacer()
        Toggle(tr("全部旁通", "Bypass all"), isOn: binding(\.bypassed))
          .disabled(rack.profile.inserts.isEmpty)
        Menu(tr("添加效果", "Add effect")) {
          ForEach(Insert.allCases, id: \.self) { insert in
            Button(title(insert)) { rack.edit { $0.inserts.append(insert) } }
              .disabled(rack.profile.inserts.contains(insert))
          }
        }.fixedSize().disabled(rack.profile.inserts.count == Insert.allCases.count)
      }
      if rack.profile.inserts.isEmpty {
        Text(tr("用均衡器调音色，用压缩器减小音量起伏。仅影响此应用的播放。",
          "Shape the tone with EQ or even out loud passages with compression. Only this app’s playback changes."))
          .font(.callout).foregroundStyle(skin.muted).fixedSize(horizontal: false, vertical: true)
      } else {
        Text(tr("效果从上到下处理，再调整应用音量。仅用于播放。",
          "Playback only. Effects run from top to bottom before the app volume control."))
          .font(.caption).foregroundStyle(skin.muted).fixedSize(horizontal: false, vertical: true)
        ForEach(rack.profile.inserts, id: \.self) { insert in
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
    return VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 8) {
        Text(first ? "01" : "02").font(.callout.bold().monospacedDigit())
          .foregroundStyle(skin.accent).accessibilityHidden(true)
        Text(name).font(.headline).lineLimit(1)
        Spacer()
        Toggle(tr("旁通", "Bypass"), isOn: bypass)
          .accessibilityLabel(name + " · " + tr("旁通", "Bypass"))
        pad("", first ? "arrow.down" : "arrow.up", false, 26) {
          rack.edit { $0.inserts.reverse() }
        }.disabled(rack.profile.inserts.count < 2).help(move).accessibilityLabel(move + " · " + name)
        pad("", "minus.circle", false, 26) {
          rack.edit { $0.remove(insert) }
        }.help(tr("移除效果", "Remove effect")).accessibilityLabel(tr("移除", "Remove") + " · " + name)
      }
      LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 16)], spacing: 8) {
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
    }
    .padding(12).background(skin.panel, in: RoundedRectangle(cornerRadius: skin.radius))
    .motion3(off).accessibilityElement(children: .contain)
  }

  private func control(
    _ title: String, _ key: WritableKeyPath<PlaybackProfile3, Double>,
    _ range: ClosedRange<Double>, _ step: Double, _ format: String
  ) -> some View {
    let text = String(format: format, rack.profile[keyPath: key])
    return VStack(spacing: 3) {
      HStack {
        Text(title)
        Spacer(minLength: 4)
        Text(text).monospacedDigit().foregroundStyle(skin.muted)
      }.font(.callout).accessibilityHidden(true)
      Slider(value: binding(key), in: range, step: step, onEditingChanged: rack.drag)
        .accessibilityLabel(title).accessibilityValue(text)
    }
  }
}
#endif
