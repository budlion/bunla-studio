#if os(macOS)
import SwiftUI

struct OverviewSource3: View {
  @ObservedObject var session: LoopSession3
  let row: AudioOverviewRow3
  let tint: Color
  let compact: Bool
  let trace: () -> Void

  @Environment(\.studioSkin) private var skin

  var body: some View {
    VStack(alignment: .leading, spacing: compact ? 7 : 12) {
      header
      controls
    }
    .padding(.horizontal, 16)
    .frame(maxWidth: .infinity)
    .frame(maxHeight: .infinity, alignment: .center)
  }

  // MARK: - Header

  private var header: some View {
    HStack(alignment: .center, spacing: 10) {
      Button(action: trace) {
        HStack(spacing: 10) {
          if row.playback {
            OverviewSignalGlyph3(symbol: symbol, color: row.muted ? skin.muted : tint,
              size: compact ? 31 : 42, app: row.appID, desk: session.playback)
          } else {
            AudioGlyph3(symbol: symbol, color: row.muted ? skin.muted : tint,
              size: compact ? 31 : 42, app: row.appID)
          }
          VStack(alignment: .leading, spacing: 2) {
            Text(row.title).font(.system(size: compact ? 14 : 16, weight: .bold, design: .rounded))
              .foregroundStyle(skin.text)
            ViewThatFits(in: .horizontal) {
              Text(subtitle).fixedSize()
              Text(status)
            }
            .font(.system(size: 12)).foregroundStyle(skin.muted)
          }.lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
        }.contentShape(Rectangle())
      }
      .buttonStyle(.plain).help(traceHelp)
      .accessibilityLabel(row.title + " · " + scopeName)
      .accessibilityValue(traceHelp)
      .accessibilityIdentifier("audio.overview.trace." + row.controlID)
      moreMenu
    }
  }

  private var moreMenu: some View {
    Menu {
      if !row.buses.isEmpty {
        Button(tr("在路由中打开", "Open in Routing")) {
          guard session.pane == .overview else { return }
          session.selected = session.graph.cables.first { $0.source.mixKey == row.source }?.id
          session.pane = .canvas
        }
      }
      if row.appID != nil {
        Button(tr("在混音器中打开", "Open in Mixer")) {
          session.openOverviewMixer(row)
        }
      }
      Divider()
      Button(tr("重置增益", "Reset Gain")) {
        resetGain()
      }
      .disabled(!row.canEdit)
    } label: {
      AudioCircle3(symbol: "ellipsis", selected: false)
    }
    .menuStyle(.button)
    .buttonStyle(.plain)
    .menuIndicator(.hidden)
    .fixedSize()
    .help(tr("更多操作", "More actions"))
    .accessibilityLabel(tr("\(row.title)的更多操作", "More actions for \(row.title)"))
  }

  // MARK: - Controls

  private var controls: some View {
    HStack(alignment: .center, spacing: 8) {
      AudioTool3(
        icon: row.muted ? "speaker.slash.fill" : "speaker.wave.2.fill",
        title: row.title + (row.muted ? tr(" · 取消静音", " · Unmute") : tr(" · 静音", " · Mute")),
        highlighted: row.muted,
        action: { session.toggleOverviewMute(row) }
      )

      AudioFader3(
        value: row.gainDB,
        range: row.gainRange,
        tint: row.muted ? skin.muted : tint,
        title: row.playback
          ? tr("\(row.title)音量", "\(row.title) volume")
          : tr("\(row.title)增益", "\(row.title) gain"),
        readout: readout,
        change: { session.setOverviewGain(row, dB: $0) },
        drag: { session.overviewDrag(row, $0) }
      )
      .accessibilityIdentifier("audio.overview.gain." + row.controlID)
      .accessibilityHint(row.linked ? (session.linkedHint ?? "") : "")
      .id(row.playback)
      .frame(maxWidth: .infinity)

      Button(action: resetGain) {
        Text(readout)
          .font(.system(size: 12, weight: .semibold).monospacedDigit())
          .foregroundStyle(row.muted || isSilent ? skin.muted : skin.text)
          .lineLimit(1)
          .minimumScaleFactor(0.85)
          .frame(width: 63, alignment: .trailing)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .help(tr("点按重置增益", "Click to reset gain"))
      .accessibilityLabel(tr("重置增益", "Reset gain"))
      .accessibilityValue(readout)
    }
    .disabled(!row.canEdit)
  }

  // MARK: - Derived values

  private var isGuitar: Bool {
    row.title.localizedCaseInsensitiveContains("guitar") || row.title.contains("吉他")
  }

  private var isMetronome: Bool {
    row.title.localizedCaseInsensitiveContains("metronome")
      || row.title.contains("节拍器")
      || (row.appID?.localizedCaseInsensitiveContains("metronome") ?? false)
  }

  private var symbol: String {
    if row.source.wholeSystem { return "speaker.wave.2.fill" }
    if isMetronome { return "metronome.fill" }
    if row.appID != nil || row.playback { return "music.note" }
    return isGuitar ? "guitars.fill" : "mic.fill"
  }

  private var status: String {
    guard !row.playback, session.live, let input = session.inputLevels[row.source] else { return row.detail }
    switch input {
    case .waiting: return tr("等待信号", "Waiting for input")
    case .stalled: return tr("无数据", "No data")
    case .silent: return tr("无声", "Silent")
    case .peak: return row.detail
    }
  }

  private var destinations: [String] {
    var paths = [row.output].compactMap { $0 } + row.buses.map(\.displayName)
    if let monitor = row.monitor { paths.append(monitor) }
    return paths
  }

  private var subtitle: String {
    let paths = destinations
    guard !paths.isEmpty else { return status }
    return status + " → " + paths.joined(separator: " + ")
  }

  private var scopeName: String {
    if row.source.wholeSystem { return tr("整个系统播放", "Whole system playback") }
    if row.playback {
      return row.appID != nil ? tr("应用播放", "App playback") : tr("播放", "Playback")
    }
    return row.appID != nil ? tr("应用录音来源", "App recording source") : tr("录音输入", "Recording input")
  }

  private var traceHelp: String {
    [tr("追踪", "Trace"), row.title, subtitle].joined(separator: " · ")
  }

  private var isSilent: Bool {
    guard row.playback, let id = row.appID else { return false }
    return session.playback.rack(id)?.profile.gain == 0
  }

  private var readout: String {
    if row.playback, let id = row.appID, let rack = session.playback.rack(id) {
      return ConsoleScale3.db(rack.profile.gain)
    }
    let rounded = (row.gainDB * 10).rounded() / 10
    if rounded == 0 { return "0.0 dB" }
    let sign = rounded > 0 ? "+" : "−"
    return sign + String(format: "%.1f", abs(rounded)) + " dB"
  }

  private func resetGain() {
    guard row.canEdit else { return }
    session.setOverviewGain(row, dB: 0)
  }
}
#endif
