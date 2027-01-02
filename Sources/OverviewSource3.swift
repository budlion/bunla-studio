#if os(macOS)
import SwiftUI

struct OverviewSource3: View {
  @ObservedObject var session: LoopSession3
  let row: AudioOverviewRow3
  let tint: Color
  let compact: Bool
  let trace: () -> Void
  let openGraph: (PlaybackRack3, FXChannel3) -> Void
  @State private var showingFX = false

  @Environment(\.studioSkin) private var skin

  var body: some View {
    Group {
      if row.playback, let id = row.appID, let rack = appRack {
        playbackCard(id, rack)
      } else {
        VStack(alignment: .leading, spacing: compact ? 7 : 12) {
          HStack(spacing: 10) {
            heading
            if let id = row.appID {
              PlayerButtons3(desk: session.playback, id: id, compact: true, displayName: row.title)
            }
            effects
            moreMenu
          }
          captureControls
        }
        .padding(.horizontal, 16)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  private func playbackCard(_ id: String, _ rack: PlaybackRack3) -> some View {
    HStack(spacing: compact ? 6 : 9) {
      VStack(spacing: compact ? 6 : 10) {
        HStack(spacing: 5) {
          heading
          PlayerButtons3(desk: session.playback, id: id, compact: true)
            .fixedSize()
        }
        HStack(spacing: compact ? 5 : 7) {
          mute
          AppDestinationPicker3(session: session, appID: id)
            .frame(maxWidth: .infinity)
          effects
          moreMenu
        }
      }
      Divider().accessibilityHidden(true)
      VStack(spacing: 3) {
        HStack(spacing: 3) {
          ConsoleControl3(
            label: tr("\(row.title)音量", "\(row.title) volume"),
            value: rack.profile.gain, color: row.muted ? skin.muted : tint,
            edit: { session.setOverviewPlaybackGain(row, gain: $0) },
            drag: { session.overviewDrag(row, $0) }
          )
          .disabled(!row.canEdit)
          .accessibilityIdentifier("audio.overview.gain." + row.controlID)
          .accessibilityHint(row.linked ? (session.linkedHint ?? "") : "")
          .frame(width: 42)
          ConsolePeaks3(meters: row.audible ? [session.playback.meter(id)].compactMap { $0 } : [])
            .frame(width: compact ? 17 : 20)
        }
        reset
      }
      .frame(width: compact ? 63 : 68)
    }
    .padding(.leading, compact ? 10 : 14).padding(.trailing, 17)
    .padding(.vertical, compact ? 7 : 9)
  }

  private var heading: some View {
    Button(action: trace) {
      HStack(spacing: compact ? 6 : 9) {
        if row.playback {
          OverviewSignalGlyph3(symbol: symbol, color: row.muted ? skin.muted : tint,
            size: compact ? 30 : 36, app: row.appID, desk: session.playback)
        } else {
          AudioGlyph3(symbol: symbol, color: row.muted ? skin.muted : tint,
            size: compact ? 30 : 36, app: row.appID)
        }
        VStack(alignment: .leading, spacing: 2) {
          Text(row.title).font(.system(size: compact ? 14 : 16, weight: .bold, design: .rounded))
            .foregroundStyle(skin.text)
          ViewThatFits(in: .horizontal) {
            Text(row.playback ? status : subtitle).fixedSize()
            Text(status).truncationMode(.tail)
          }
          .font(.system(size: 12)).foregroundStyle(skin.muted)
        }.lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
      }.contentShape(Rectangle())
    }
    .buttonStyle(.plain).help(traceHelp)
    .accessibilityLabel(row.title + " · " + scopeName)
    .accessibilityValue(traceHelp)
    .accessibilityIdentifier("audio.overview.trace." + row.controlID)
  }

  @ViewBuilder private var effects: some View {
    if appRack != nil || !row.buses.isEmpty {
      Button { showingFX = true } label: {
        Text("FX").font(.system(size: 12, weight: .bold, design: .rounded))
          .foregroundStyle(hasEffects ? skin.onAccent : skin.audioTint)
          .frame(width: 32, height: 32)
          .background(hasEffects ? skin.audioTint : skin.text.opacity(0.08), in: Circle())
          .contentShape(Circle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel(row.title + tr(" · 效果器", " · Effects"))
      .accessibilityIdentifier("audio.overview.fx." + row.controlID)
      .help(tr("应用与发送效果", "App and send effects"))
      .popover(isPresented: $showingFX) { effectTargets }
    }
  }

  private var appRack: PlaybackRack3? {
    guard let id = row.appID else { return nil }
    return session.playback.rack(id)
  }

  private var hasEffects: Bool {
    if appRack?.profile.effectsActive == true { return true }
    return session.graph.cables.contains {
      $0.source.mixKey == row.source.mixKey && ($0.fx?.bypass == false || $0.sideFX?.bypassed == false)
    }
  }

  /// Linked applications can have both a playback insert and several
  /// downstream sends. Keep the destination visible above every board.
  private var effectTargets: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 10) {
        Text(row.title).font(.headline).lineLimit(1).truncationMode(.middle)
        if let rack = appRack {
          Label(row.isRouted ? tr("应用播放", "App playback") : tr("应用播放 · 未接管", "App playback · Not routed"),
            systemImage: "headphones").font(.callout.weight(.semibold))
          FXChannelStrip3(profile: rack.profile) { channel in
            showingFX = false
            DispatchQueue.main.async { openGraph(rack, channel) }
          }
          .disabled(!session.canAdjustPlayback || rack.transitioning)
        }
        ForEach(row.buses) { bus in
          if let wire = session.graph.cables.first(where: {
            $0.source.mixKey == row.source.mixKey && $0.bus == bus.id
          }) {
            let access = SendBoardAccess3(wire, session: session)
            Label(tr("发送到 ", "Send to ") + bus.displayName, systemImage: "arrow.triangle.branch")
              .font(.callout.weight(.semibold)).lineLimit(1)
            if !access.destinations.isEmpty {
              Text(access.destinations).font(.caption).foregroundStyle(skin.audioHint)
            }
            if access.stereoSource {
              SendBoards3(access: access) { channel in presentSend(access, channel) }
                .disabled(!session.canMix)
            } else {
              Button(tr("打开效果图", "Open graph")) { presentSend(access, .stereo) }
                .disabled(!session.canMix)
            }
          }
        }
      }.padding(14)
    }
    .frame(width: 352, height: min(432, 50 + CGFloat((appRack == nil ? 0 : 1) * 122 + row.buses.count * 145)))
    .background(skin.panel).foregroundStyle(skin.text).environment(\.studioSkin, skin)
  }

  private func presentSend(_ access: SendBoardAccess3, _ channel: FXChannel3) {
    showingFX = false
    DispatchQueue.main.async {
      guard session.pane == .overview else { return }
      access.open(channel, in: session)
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

  private var mute: some View {
    AudioTool3(
      icon: row.muted ? "speaker.slash.fill" : "speaker.wave.2.fill",
      title: row.title + (row.muted ? tr(" · 取消静音", " · Unmute") : tr(" · 静音", " · Mute")),
      highlighted: row.muted,
      action: { session.toggleOverviewMute(row) }
    )
    .disabled(!row.canEdit)
  }

  private var reset: some View {
    Button(action: resetGain) {
      Text(readout)
        .font(.system(size: 12, weight: .semibold).monospacedDigit())
        .foregroundStyle(row.muted || isSilent ? skin.muted : skin.text)
        .lineLimit(1)
        .minimumScaleFactor(0.85)
        .frame(width: 63, alignment: row.playback ? .center : .trailing)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .help(tr("点按重置增益", "Click to reset gain"))
    .accessibilityLabel(tr("重置增益", "Reset gain"))
    .accessibilityValue(readout)
    .disabled(!row.canEdit)
  }

  private var captureControls: some View {
    HStack(alignment: .center, spacing: 8) {
      mute
      AudioFader3(
        value: row.gainDB,
        range: row.gainRange,
        tint: row.muted ? skin.muted : tint,
        title: tr("\(row.title)增益", "\(row.title) gain"),
        readout: readout,
        change: { session.setOverviewGain(row, dB: $0) },
        drag: { session.overviewDrag(row, $0) }
      )
      .accessibilityIdentifier("audio.overview.gain." + row.controlID)
      .accessibilityHint(row.linked ? (session.linkedHint ?? "") : "")
      .frame(maxWidth: .infinity)

      reset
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
