#if os(macOS)
import SwiftUI

func outputPairTitle3(_ pair: Int) -> String { "\(pair * 2 + 1)–\(pair * 2 + 2)" }

extension LoopSession3 {
  var stereoPorts3: [AudioPort3] {
    outputs.filter { $0.channels >= 2 && AppPlayback3.allowsOutput($0.id) }
  }

  // Identical models can have identical labels. Keep offline entries in the
  // numbering, and keep hardware serial numbers out of the sheet.
  fileprivate func outputName3(_ uid: String, _ name: String) -> String {
    var ids = Set(stereoPorts3.filter { $0.name == name }.map(\.id))
    for row in outputOrder where row.name == name { ids.insert(row.id) }
    guard ids.count > 1, let index = ids.sorted().firstIndex(of: uid) else { return name }
    return "\(name) · \(index + 1)"
  }

  func outputName3(_ port: AudioPort3) -> String { outputName3(port.id, port.name) }

  fileprivate func pairLimit3(_ rack: PlaybackRack3) -> Int {
    let uid = outputUID(rack)
    let matching = stereoPorts3.filter { port in
      rack.profile.automaticOutput ? outputOrder.contains { $0.id == port.id } : port.id == uid
    }
    return min(OutputTrims3.channelCount, matching.map(\.channels).max() ?? 0) / 2
  }

  func outputLabel3(_ rack: PlaybackRack3, withPair: Bool = true) -> String {
    let uid = outputUID(rack), pair = outputPair(rack)
    guard let port = stereoPorts3.first(where: { $0.id == uid }) else {
      if rack.profile.automaticOutput { return tr("离线", "Offline") }
      return uid.isEmpty ? tr("选择输出", "Output") : tr("离线", "Offline")
    }
    let name = outputName3(port)
    if (pair + 1) * 2 > port.channels { return name + tr(" · 声道不可用", " · Pair unavailable") }
    let label = withPair && port.channels > 2 ? name + " · " + outputPairTitle3(pair) : name
    let count = playback.destinations(rack).count
    return count > 1 ? label + " +\(count - 1)" : label
  }

  fileprivate func destinationLabel3(_ destination: PlaybackBusDestination3) -> String {
    let port = LoopEndpoints3.unique(destination.uid, in: stereoPorts3)
    let name = port.map { outputName3($0) } ?? tr("离线", "Offline")
    return name + " · " + outputPairTitle3(destination.pair)
  }
}

private struct PlayerPairs3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3

  var body: some View {
    let uid = session.outputUID(rack)
    let automatic = rack.profile.automaticOutput
    ForEach(0..<session.pairLimit3(rack), id: \.self) { pair in
      Button {
        guard session.outputUID(rack) == uid, rack.profile.automaticOutput == automatic else { return }
        session.selectOutput(rack, uid: automatic ? "" : uid, automatic: automatic, pair: pair)
      } label: {
        if pair == session.outputPair(rack) { Label(outputPairTitle3(pair), systemImage: "checkmark") }
        else { Text(outputPairTitle3(pair)) }
      }
    }
  }
}

private struct SharedOutputOptions3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3
  private var desk: PlaybackDesk3 { session.playback }

  var body: some View {
    let selected = desk.destinations(rack)
    Toggle(tr("共享输出 · 本次会话", "Shared outputs · This session"),
      isOn: Binding(get: { desk.sharedOutputs }, set: { enabled in
        guard session.canAdjustPlayback else { return }
        desk.setSharedOutputs(enabled)
      })).disabled(desk.active).accessibilityIdentifier("audio.output.shared")
    if desk.sharedOutputs {
      if selected.isEmpty {
        Text(tr("请先指定主输出设备。", "Choose a fixed primary output first."))
      } else if rack.outputLocked {
        ForEach(selected, id: \.self) { destination in
          Text(session.destinationLabel3(destination))
        }
      } else {
        Menu(tr("同时输出到…", "Also play through…")) {
          Text(tr("含主输出最多 4 对声道", "Up to four pairs including the primary"))
          ForEach(session.stereoPorts3) { port in
            Menu(session.outputName3(port)) {
              ForEach(0..<(min(96, port.channels) / 2), id: \.self) { pair in
                let target = PlaybackBusDestination3(uid: port.id, pair: pair)
                let included = selected.contains(target)
                Button {
                  guard session.canAdjustPlayback, selected == desk.destinations(rack) else { return }
                  desk.toggleDestination(target, rack: rack)
                } label: {
                  if included { Label(outputPairTitle3(pair), systemImage: "checkmark") }
                  else { Text(outputPairTitle3(pair)) }
                }.disabled(target == selected.first || (!included && selected.count >= PlaybackBusMixer3.maximumDestinations))
              }
            }
          }
          if selected.count > 1 {
            Divider()
            ForEach(Array(selected.dropFirst()), id: \.self) { target in
              Button(tr("移除 · ", "Remove · ") + session.destinationLabel3(target)) {
                guard session.canAdjustPlayback, selected == desk.destinations(rack) else { return }
                desk.toggleDestination(target, rack: rack)
              }
            }
          }
        }.accessibilityIdentifier("audio.output.additional")
      }
    }
    if desk.active {
      Text(tr("还原所有应用后可切换共享模式。", "Restore all apps to change shared mode."))
    }
  }
}

/// Shared by the narrow strips, list, wide toolbar and output desk.
struct PlayerOutputOptions3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3
  var inSheet = false

  var body: some View {
    let automatic = rack.profile.automaticOutput
    let ports = session.stereoPorts3
    let pairLimit = session.pairLimit3(rack)
    if rack.outputLocked {
      if let info = session.playback.outputInfo(rack.bundleID) {
        let path = info.sameClock ? tr("设备原生时钟", "Device clock") : tr("跨设备补偿", "Clock compensation")
        Text("\(path) · \(Int(info.sampleRate)) Hz")
      }
      Text(tr("先还原此应用，再切换输出。", "Restore this app before switching outputs."))
    } else {
      Button {
        session.selectOutput(rack, uid: "", automatic: true, pair: automatic ? rack.profile.outputPair : 0)
      } label: {
        Label(tr("自动 · 按优先级", "Auto · Priority order"),
          systemImage: automatic ? "checkmark" : "arrow.triangle.2.circlepath")
      }.disabled(session.outputOrder.isEmpty || session.playback.sharedOutputs)
      Divider()
      ForEach(ports) { port in
        let pinned = !automatic && port.id == rack.profile.outputUID
        Button {
          session.selectOutput(rack, uid: port.id, pair: pinned ? rack.profile.outputPair : 0)
        } label: {
          if pinned { Label(session.outputName3(port), systemImage: "checkmark") }
          else { Text(session.outputName3(port)) }
        }
      }
      if ports.isEmpty { Text(tr("未找到立体声设备", "No stereo devices found")) }
      if !inSheet && (pairLimit > 1 || rack.profile.outputPair > 0) {
        Menu(tr("输出声道", "Output pair")) { PlayerPairs3(session: session, rack: rack) }
          .disabled(pairLimit == 0)
      }
      Divider()
      Button(session.playback.supportsAppMain ? tr("应用主输出", "App main output") : tr("清除选择", "Clear selection")) {
        session.selectOutput(rack, uid: "")
      }.disabled(rack.profile.followsMain)
    }
    Divider()
    SharedOutputOptions3(session: session, rack: rack)
    if !inSheet {
      Divider()
      Button(tr("音频路径…", "Audio path…"), systemImage: "waveform.path.ecg") {
        guard session.playback.rack(rack.bundleID) === rack, session.ownsWorkspace,
          !session.showOutputDesk, session.pathInspection == nil else { return }
        session.pathInspection = PlaybackPathInspection3(rack: rack)
      }.accessibilityIdentifier("audio.path.inspect")
      Button(tr("输出设置…", "Output settings…"), systemImage: "hifispeaker.2") {
        guard session.playback.rack(rack.bundleID) === rack else { return }
        session.playback.select(rack.bundleID)
        session.showOutputDesk = true
      }
      Button(tr("刷新设备", "Refresh devices"), systemImage: "arrow.clockwise") { session.refresh() }
    }
  }
}

/// A saved output preference is not proof that this app is reaching a device.
/// Resolve the pinned connection against the latest device snapshot only.
enum PlaybackPath3 {
  case idle, starting, stopping, interrupted, unverified
  case playing(AudioPort3, Int, AppPlayback3.OutputInfo)

  static func resolve(state: PlaybackDesk3.State?, uid: String?, pair: Int?,
                      info: AppPlayback3.OutputInfo?, ports: [AudioPort3]) -> Self {
    switch state {
    case nil: return .idle
    case .starting: return .starting
    case .stopping: return .stopping
    case .interrupted: return .interrupted
    case .playing:
      guard let uid, !uid.isEmpty, let pair, let info, info.device != 0,
        let port = LoopEndpoints3.unique(uid, in: ports), port.objectID == info.device,
        info.sampleRate.isFinite, info.sampleRate > 0, info.sampleRate == port.sampleRate,
        pair >= 0, pair < port.channels / 2 else { return .unverified }
      return .playing(port, pair, info)
    }
  }

  enum Signal: Equatable {
    case appMuted, masterMuted, excludedBySolo, unknown, quiet, peak(Double)
  }

  static func signal(profile: PlaybackProfile3, masterMuted: Bool, excludedBySolo: Bool, peak: Double?) -> Signal {
    if profile.muted || profile.gain <= 0 { return .appMuted }
    if masterMuted { return .masterMuted }
    if excludedBySolo { return .excludedBySolo }
    guard let peak, peak.isFinite, peak >= 0 else { return .unknown }
    return peak < 0.001 ? .quiet : .peak(20 * log10(peak))
  }

  static func effects(_ profile: PlaybackProfile3) -> String {
    if profile.hasSideFX {
      return FXChannel3.allCases.map { channel in
        channel.name + " · " + describeBoard(profile.editableGraph(for: channel), off: profile.bypassed(for: channel))
      }.joined(separator: "   /   ")
    }
    return describeBoard(profile.editableGraph, off: profile.bypassed)
  }

  private static func describeBoard(_ graph: FXGraph3, off: Bool) -> String {
    guard let nodes = graph.ordered else { return tr("配置无效", "Invalid graph") }
    guard !nodes.isEmpty else { return tr("直通", "Dry") }
    let branched = nodes.contains { $0.kind == .blend }
    let labels = nodes.map { $0.kind.label + ($0.bypassed ? tr("（旁通）", " (off)") : "") }
    let prefix = off ? tr("全部旁通 · ", "Bypassed · ") : ""
    return prefix + (branched ? tr("含并联 · ", "Branched · ") : "") + labels.joined(separator: branched ? " · " : " → ")
  }
}

struct PlaybackPathInspection3: Identifiable {
  let id = UUID()
  let rack: PlaybackRack3
}

struct PlaybackPathSheet3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3
  @Environment(\.studioSkin) private var skin
  @Environment(\.dismiss) private var dismiss
  private var desk: PlaybackDesk3 { session.playback }
  private var id: String { rack.bundleID }

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack {
        Label(tr("音频路径", "Audio path"), systemImage: "waveform.path.ecg")
          .font(.system(size: 18, weight: .bold, design: .rounded))
        Spacer()
        Button(tr("完成", "Done")) { dismiss() }.buttonStyle(AudioAction3(color: skin.audioTint))
          .keyboardShortcut(.defaultAction)
      }
      Divider()
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          if desk.rack(id) === rack {
            row(tr("来源", "Source"), desk.name(id))
            route(PlaybackPath3.resolve(state: desk.states[id], uid: desk.activeUID(id), pair: desk.activePair(id),
              info: desk.outputInfo(id), ports: session.outputs))
            Divider()
            row(tr("效果配置", "FX settings"), PlaybackPath3.effects(rack.profile))
            if desk.sharedOutputs {
              ForEach(Array(desk.destinations(rack).dropFirst()), id: \.self) { target in
                row(tr("附加输出", "Additional output"), session.destinationLabel3(target))
              }
              row(tr("每对声道混合后限幅", "Limiter after each pair’s mix"),
                desk.limiterEnabled ? tr("开启", "On") : tr("关闭", "Off"))
            } else {
              row(tr("主控限幅器", "Master limiter"), desk.limiterEnabled ? tr("开启", "On") : tr("关闭", "Off"))
            }
            if !rack.error.isEmpty { Text(rack.error).foregroundStyle(skin.accent) }
          } else {
            Text(tr("此应用已移除，请重新选择。", "This app was removed. Select it again."))
          }
        }.frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .padding(18).frame(width: 456, height: 362)
    .foregroundStyle(skin.text).background(skin.audioSurface).tint(skin.audioTint)
    .onExitCommand { dismiss() }
  }

  private func row(_ label: String, _ value: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 12) {
      Text(label).foregroundStyle(skin.audioHint)
      Spacer(minLength: 0)
      Text(value).multilineTextAlignment(.trailing).fixedSize(horizontal: false, vertical: true)
    }.accessibilityElement(children: .combine)
  }

  @ViewBuilder private func route(_ path: PlaybackPath3) -> some View {
    switch path {
    case .idle:
      row(tr("所选输出", "Selected output"), session.outputLabel3(rack))
      Text(desk.canRoute(id)
        ? tr("未接管。确认输出后点按接管。", "Not routed. Check the output and start routing.")
        : tr("未接管。请先在应用中播放声音。", "Not routed. Start playback in the app."))
    case .starting: Text(tr("正在连接，等待设备确认。", "Connecting. Waiting for the device."))
    case .stopping: Text(tr("正在还原应用播放。", "Restoring app playback."))
    case .interrupted:
      Text(tr("路径中断。请先暂停播放，再还原并检查输出。", "Interrupted. Pause playback before restoring and checking the output."))
        .foregroundStyle(skin.accent)
    case .unverified:
      Text(tr("暂时无法核对输出。请刷新设备并检查声道。", "Output unverified. Refresh devices and check the channel pair."))
        .foregroundStyle(skin.accent)
    case .playing(let port, let pair, let info):
      row(tr("接管输出", "Routed output"), session.outputName3(port) + " · " + outputPairTitle3(pair))
      let tap = info.tapRate.flatMap { $0.isFinite && $0 > 0 ? String(format: "%.0f Hz", $0) : nil }
      row(tr("采集 → 输出", "Tap → Output"), (tap ?? tr("未知", "Unknown")) + String(format: " → %.0f Hz", info.sampleRate))
      row(tr("时钟", "Clock"), info.sameClock ? tr("设备原生时钟", "Device clock") : tr("跨设备补偿", "Clock compensation"))
      TimelineView(.periodic(from: .now, by: 0.25)) { _ in
        let peak = desk.meter(id)?.read(includeSpectrum: false)
        let signal = PlaybackPath3.signal(profile: rack.profile, masterMuted: desk.masterMuted || desk.masterGain <= 0,
          excludedBySolo: !desk.soloIDs.isEmpty && !desk.soloIDs.contains(id), peak: peak.map { max($0.left, $0.right) })
        Text(signalText(signal)).monospacedDigit().foregroundStyle(skin.audioTint)
      }
    }
  }

  private func signalText(_ signal: PlaybackPath3.Signal) -> String {
    switch signal {
    case .appMuted: return tr("应用静音或增益为零，请检查应用推子。", "App muted or at zero gain. Check its fader.")
    case .masterMuted: return tr("主控静音或增益为零，请检查主控。", "Master muted or at zero gain. Check the master.")
    case .excludedBySolo: return tr("其他应用正在独奏，请检查独奏开关。", "Another app is soloed. Check Solo.")
    case .unknown: return tr("应用电平未知。", "App level unavailable.")
    case .quiet: return tr("近期无明显信号，请检查应用播放和推子。", "No recent signal above −60 dBFS. Check playback and gain.")
    case .peak(let db):
      return tr("推子后峰值（输出微调前）", "Post-fader peak (before trims)") + String(format: "  %.1f dBFS", db)
    }
  }
}

/// The inspected device is separate from the player's target. Looking at
/// another bank never moves a live connection or changes a system setting.
struct OutputDesk3: View {
  @ObservedObject var session: LoopSession3
  @Environment(\.studioSkin) private var skin
  @Environment(\.dismiss) private var dismiss
  @State private var inspection: String?
  private var desk: PlaybackDesk3 { session.playback }
  private var ports: [AudioPort3] { session.stereoPorts3 }
  private var inspected: AudioPort3? {
    if let inspection { return ports.first { $0.id == inspection } }
    if let rack = desk.selected, let port = ports.first(where: { $0.id == session.outputUID(rack) }) { return port }
    return ports.first
  }

  var body: some View {
    VStack(spacing: 12) {
      HStack(spacing: 12) {
        Label(tr("输出设置", "Output settings"), systemImage: "hifispeaker.2")
          .font(.system(size: 18, weight: .bold, design: .rounded))
        Spacer()
        OutputPriority3(session: session).frame(maxWidth: 190)
        let target = session.trimTarget
        icon("arrow.uturn.backward", target.undoTitle) { target.step(false) }.disabled(!target.canUndo)
        icon("arrow.uturn.forward", target.redoTitle) { target.step(true) }.disabled(!target.canRedo)
        icon("arrow.clockwise", tr("刷新设备", "Refresh devices")) { session.refresh() }
        Button(tr("完成", "Done")) { dismiss() }.buttonStyle(AudioAction3(color: skin.audioTint))
          .keyboardShortcut(.defaultAction)
      }
      HStack(alignment: .top, spacing: 16) {
        VStack(alignment: .leading, spacing: 9) {
          if let rack = desk.selected { player(rack) }
          bankHeader
          if let port = inspected {
            bank(port).id(port.id)
          } else {
            Text(tr("输出设备离线，请选择可用的设备。", "Output offline. Select a connected device."))
              .foregroundStyle(skin.audioHint).frame(maxWidth: .infinity, maxHeight: .infinity)
          }
          Text(tr("仅调整 Bunla 接管的播放，不改变录音或系统音量。",
            "Trims affect routed playback only. Recordings and system volume stay unchanged."))
            .font(.caption).foregroundStyle(skin.audioHint).fixedSize(horizontal: false, vertical: true)
        }.frame(maxWidth: .infinity, maxHeight: .infinity)
      }
      let notice = session.outputNotice.isEmpty ? desk.selected?.error ?? "" : session.outputNotice
      if !notice.isEmpty {
        Text(notice).foregroundStyle(skin.accent).font(.callout).lineLimit(2).help(notice)
      }
    }
    .padding(18).frame(width: 672, height: 440)
    .foregroundStyle(skin.text).background(skin.audioSurface).tint(skin.audioTint)
    .onAppear {
      if inspection == nil { inspection = inspected?.id }
      if desk.apps.isEmpty && !desk.scanning { desk.scan() }
    }
    .focusedSceneValue(\.graphEdits3, session.trimTarget)
    .onChange(of: desk.selected.map { session.outputUID($0) }) { _, id in
      if let id, !id.isEmpty { inspection = id }
    }
    .onDisappear { session.trimDrag(false) }
    .onExitCommand { dismiss() }
  }

  private func icon(_ symbol: String, _ title: String, selected: Bool = false,
    action: @escaping () -> Void) -> some View {
    Button(action: action) { AudioCircle3(symbol: symbol, selected: selected, size: 26) }
      .buttonStyle(.plain).help(title).accessibilityLabel(title)
      .accessibilityAddTraits(selected ? .isSelected : [])
  }

  private func player(_ rack: PlaybackRack3) -> some View {
    HStack(spacing: 6) {
      Menu {
        ForEach(desk.apps, id: \.id) { app in
          Button(app.name) { desk.select(app.id) }
        }
      } label: { Text(desk.name(rack.bundleID)) }
        .frame(width: 92).accessibilityLabel(tr("应用", "Application"))
      Image(systemName: "arrow.right").foregroundStyle(skin.audioHint)
      Menu {
        PlayerOutputOptions3(session: session, rack: rack, inSheet: true)
      } label: {
        Text((rack.profile.automaticOutput ? tr("自动 · ", "Auto · ") : "") + session.outputLabel3(rack, withPair: false))
      }.disabled(rack.outputLocked).accessibilityLabel(tr("应用输出", "App output"))
        .help(rack.outputLocked ? tr("先还原此应用，再切换输出。", "Restore this app before switching outputs.")
          : tr("选择设备或输出声道", "Choose device or output pair"))
      if session.pairLimit3(rack) > 1 || rack.profile.outputPair > 0 {
        Menu(outputPairTitle3(session.outputPair(rack))) { PlayerPairs3(session: session, rack: rack) }
          .frame(width: 64).disabled(rack.outputLocked || session.pairLimit3(rack) == 0)
          .accessibilityLabel(tr("输出声道", "Output pair"))
      }
    }.lineLimit(1).truncationMode(.middle)
  }

  private var bankHeader: some View {
    HStack(spacing: 8) {
      Text(tr("声道", "Channels")).font(.headline)
      Menu {
        ForEach(ports) { port in
          Button(session.outputName3(port)) { inspection = port.id }
        }
      } label: { Text(inspected.map { session.outputName3($0) } ?? tr("离线", "Offline")) }
        .lineLimit(1).truncationMode(.middle).accessibilityLabel(tr("调节设备", "Adjust device"))
      if let port = inspected {
        let selected = session.trims(port.id).allLinked
        Text(tr("全部", "All")).font(.caption).foregroundStyle(selected ? skin.audioTint : skin.audioHint).fixedSize()
        icon("link", tr("联动全部声道", "Link all channels"), selected: selected) {
          session.link(port.id, pair: nil, enabled: !selected)
        }
        icon("arrow.counterclockwise", tr("全部恢复到 0 dB", "Reset all to 0 dB")) { session.resetTrims(port.id) }
      }
    }
  }

  private func bank(_ port: AudioPort3) -> some View {
    let count = min(OutputTrims3.channelCount, port.channels)
    let pairs = (count + 1) / 2
    let values = session.trims(port.id)
    return ScrollView(.horizontal) {
      LazyHStack(spacing: 8) {
        ForEach(0..<pairs, id: \.self) { pair in
          VStack(spacing: 4) {
            HStack(spacing: 8) {
              strip(port, pair * 2, values)
              if pair * 2 + 1 < count { strip(port, pair * 2 + 1, values) }
            }
            let linked = values.linked(pair)
            icon("link", outputPairTitle3(pair) + tr(" · 联动声道", " · Link pair"), selected: linked || values.allLinked) {
              session.link(port.id, pair: pair, enabled: !linked)
            }.disabled(values.allLinked || pair * 2 + 1 >= count).opacity(pair * 2 + 1 < count ? 1 : 0)
              .accessibilityHidden(pair * 2 + 1 >= count)
          }.padding(.vertical, 8).frame(width: pairs < 4 ? (616 / CGFloat(pairs)) : 164)
            .background(skin.panel, in: RoundedRectangle(cornerRadius: 14))
        }
      }.padding(.horizontal, 2)
    }.scrollIndicators(pairs > 2 ? .visible : .hidden, axes: .horizontal)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .accessibilityIdentifier("audio.output.channels")
  }

  private func strip(_ port: AudioPort3, _ channel: Int, _ values: OutputTrims3) -> some View {
    let title = "\(channel + 1)" + (channel.isMultiple(of: 2) ? (channel + 1 < port.channels ? " L" : "") : " R")
    let value = pow(10.0, values.db(channel) / 20)
    return VStack(spacing: 5) {
      Text(title).monospacedDigit().font(.callout.weight(.semibold)).foregroundStyle(skin.audioTint)
      ConsoleControl3(label: session.outputName3(port) + " · " + title, value: value, color: skin.audioTint,
        edit: { gain in session.trim(port.id, channel: channel, db: 20 * log10(max(0.001, gain))) },
        drag: session.trimDrag).frame(width: 48)
      Text(ConsoleScale3.db(value)).monospacedDigit().font(.caption.weight(.medium))
    }.frame(minWidth: 68, maxWidth: .infinity)
  }
}

private struct OutputPriority3: View {
  @ObservedObject var session: LoopSession3
  @Environment(\.studioSkin) private var skin
  @State private var open = false
  private var ports: [AudioPort3] { session.stereoPorts3 }
  private var live: String {
    if let rack = session.playback.selected, !session.outputUID(rack).isEmpty {
      return session.outputLabel3(rack, withPair: false)
    }
    return ports.first(where: \.isDefault).map { session.outputName3($0) } ?? tr("设备优先级", "Output priority")
  }
  private var summary: String {
    let rows = session.outputOrder.enumerated().map { i, row in
      let online = ports.first { $0.id == row.id }
      let label = session.outputName3(row.id, online?.name ?? row.name)
      return "\(i + 1). \(label)" + (online == nil ? tr(" · 离线", " · Offline") : "")
    }
    return ([tr("设备优先级", "Output priority")] + rows).joined(separator: "\n")
  }
  var body: some View {
    Button { open.toggle() } label: {
      HStack(spacing: 7) {
        Image(systemName: "list.number").foregroundStyle(skin.audioTint)
        Text(live).lineLimit(1).truncationMode(.middle)
        Image(systemName: "chevron.down").font(.caption2)
      }.font(.callout.weight(.medium)).padding(.horizontal, 11).frame(height: 31)
        .background(skin.panel, in: Capsule()).overlay { Capsule().stroke(skin.audioTint.opacity(0.3)) }
    }.buttonStyle(.plain).help(summary).accessibilityLabel(tr("设备优先级", "Output priority"))
      .accessibilityValue(live).accessibilityIdentifier("output.priority")
      .popover(isPresented: $open, arrowEdge: .bottom) {
        PriorityEditor3(session: session, open: $open)
      }
  }
}

private struct PriorityEditor3: View {
  @ObservedObject var session: LoopSession3
  @Binding var open: Bool
  @Environment(\.studioSkin) private var skin
  @State private var draft: PriorityDraft3
  @State private var drag: (uid: String, target: Int)?
  @State private var cancelled = false
  @State private var error = ""
  @FocusState private var focus: String?
  private var ports: [AudioPort3] { session.stereoPorts3 }
  private var inventory: [String] { ports.map { "\($0.objectID)-\($0.channels)-\($0.id)" }.sorted() }
  private var available: [AudioPort3] {
    ports.filter { port in DevicePreferences3.eligible(port.id) && !draft.order.contains { $0.id == port.id } }
  }
  private var winner: AudioPort3? {
    for row in draft.order {
      if let port = ports.first(where: { $0.id == row.id }) { return port }
    }
    return nil
  }

  init(session: LoopSession3, open: Binding<Bool>) {
    self.session = session
    _open = open
    _draft = State(initialValue: PriorityDraft3(session.devices.settings, ports: session.stereoPorts3))
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 11) {
      HStack {
        Text(tr("设备优先级", "Output priority")).font(.headline)
        Spacer()
        Menu {
          ForEach(available) { port in
            Button(session.outputName3(port)) { draft.add(port) }
          }
          if available.isEmpty { Text(tr("暂无可添加的设备", "No more devices")) }
        } label: { AudioCircle3(symbol: "plus", tint: skin.audioTint, size: 26) }
          .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
          .accessibilityLabel(tr("添加设备", "Add device"))
          .disabled(available.isEmpty || draft.order.count >= 64)
      }
      if draft.order.isEmpty {
        Text(tr("用 ＋ 选择允许自动切换的设备。", "Use + to choose outputs for automatic switching."))
          .font(.callout).foregroundStyle(skin.audioHint).padding(.vertical, 12)
      } else {
        ScrollViewReader { reader in
          ScrollView {
            VStack(spacing: 4) {
              ForEach(Array(draft.order.enumerated()), id: \.element.id) { i, item in
                row(item, i).id(item.id)
              }
            }
          }.frame(height: CGFloat(min(5, draft.order.count)) * 46)
            .onChange(of: draft.order) { _, order in
              if let focus, order.contains(where: { $0.id == focus }) { reader.scrollTo(focus) }
            }
        }
      }
      HStack {
        Text(tr("自动", "Auto")).foregroundStyle(skin.audioHint)
        Image(systemName: "arrow.right")
        Text(winner.map { session.outputName3($0) } ?? tr("无可用设备", "No available device"))
          .lineLimit(1).truncationMode(.middle)
      }.font(.callout.weight(.medium)).foregroundStyle(skin.audioTint)
      Toggle(tr("macOS 默认输出遵循此顺序", "Follow order for macOS output"), isOn: $draft.system)
        .toggleStyle(.switch).controlSize(.small).disabled(draft.order.isEmpty)
      Text(tr("开启后，其他应用的声音也可能转到扬声器。", "When enabled, other apps may also switch to speakers."))
        .font(.caption).fixedSize(horizontal: false, vertical: true).foregroundStyle(skin.audioHint)
      if draft.needsReview {
        HStack {
          Text(tr("设备已变化，请核对自动输出。", "Devices changed. Check the Auto output."))
          Spacer()
          Button(tr("已核对", "Reviewed")) { draft.refresh(ports); draft.review(); error = "" }
        }.foregroundStyle(skin.accent).font(.callout)
      } else if !error.isEmpty {
        Text(error).font(.callout).foregroundStyle(skin.accent)
      }
      HStack {
        Spacer()
        Button(tr("取消", "Cancel")) { open = false }.accessibilityIdentifier("output.priority.cancel")
        Button(tr("应用", "Apply")) {
          draft.refresh(ports)
          if session.commitPriority(draft) { open = false }
          else { error = tr("无法应用，请重新打开并核对设备。", "Couldn’t apply. Reopen to check devices.") }
        }.keyboardShortcut(.defaultAction).buttonStyle(AudioAction3(color: skin.audioTint))
          .disabled(!draft.changed || draft.needsReview || drag != nil || !session.canAdjustPlayback)
          .accessibilityIdentifier("output.priority.apply")
      }
    }.padding(16).frame(width: 370).foregroundStyle(skin.text).background(skin.audioSurface).tint(skin.audioTint)
      .onChange(of: inventory, initial: true) { _, _ in
        if drag != nil { cancelled = true; drag = nil }
        draft.refresh(ports)
      }
      .onExitCommand {
        if drag != nil { drag = nil; cancelled = true } else { open = false }
      }
  }

  private func move(_ id: String, to index: Int) {
    guard draft.order.indices.contains(index) else { return }
    draft.move(id, to: index)
    focus = id
    let name = draft.order[index].name
    AccessibilityNotification.Announcement("\(name) · \(index + 1) / \(draft.order.count)").post()
  }

  private func row(_ item: PreferredOutput3, _ i: Int) -> some View {
    let port = ports.first { $0.id == item.id }
    let name = session.outputName3(item.id, port?.name ?? item.name)
    let status = port == nil ? tr("离线", "Offline") : port?.isDefault == true ? tr("系统输出", "System output") : tr("在线", "Online")
    let lifted = drag?.uid == item.id
    return HStack(spacing: 7) {
      Image(systemName: "line.3.horizontal").foregroundStyle(skin.audioHint)
        .frame(width: 26, height: 40).contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 4, coordinateSpace: .global)
          .onChanged { value in
            guard !cancelled else { return }
            let offset = Int((value.translation.height / 46).rounded())
            drag = (item.id, min(max(0, i + offset), draft.order.count - 1))
          }.onEnded { _ in
            defer { drag = nil; cancelled = false }
            if let drag, !cancelled, drag.uid == item.id { move(item.id, to: drag.target) }
          })
        .accessibilityHidden(true)
      Text("\(i + 1)").monospacedDigit().foregroundStyle(skin.audioHint)
      Text(name).lineLimit(1).truncationMode(.middle).help(name)
      Spacer(minLength: 0)
      Text(status).font(.caption).foregroundStyle(port == nil ? skin.audioHint : skin.audioTint)
      Menu {
        Button(tr("上移", "Move up")) { move(item.id, to: i - 1) }.disabled(i == 0)
        Button(tr("下移", "Move down")) { move(item.id, to: i + 1) }.disabled(i + 1 == draft.order.count)
        Divider()
        Button(tr("移除", "Remove")) { draft.remove(item.id) }
      } label: { AudioCircle3(symbol: "ellipsis", size: 24) }
        .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
        .accessibilityLabel(name + tr(" · 排序和移除", " · Reorder and remove"))
    }.font(.callout.weight(.medium)).padding(.trailing, 7).frame(height: 42)
      .background(skin.panel, in: RoundedRectangle(cornerRadius: 10))
      .overlay {
        if let drag, drag.target == i, let source = draft.order.firstIndex(where: { $0.id == drag.uid }) {
          Rectangle().fill(skin.audioTint).frame(height: 2).offset(y: source > i ? -22 : 22)
        }
      }.scaleEffect(lifted ? 1.016 : 1).opacity(lifted ? 0.78 : 1)
      .overlay {
        if focus == item.id {
          RoundedRectangle(cornerRadius: 10).strokeBorder(skin.audioTint, lineWidth: 1.5)
            .allowsHitTesting(false)
        }
      }
      .focusable().focusEffectDisabled().focused($focus, equals: item.id)
      .onKeyPress(keys: [.upArrow, .downArrow]) { key in
        guard key.modifiers.contains(.option) else { return .ignored }
        move(item.id, to: i + (key.key == .upArrow ? -1 : 1)); return .handled
      }
      .accessibilityElement(children: .contain)
      .accessibilityHint(tr("按住 Option 并按上下键调整顺序", "Use Option and Up or Down to reorder"))
  }
}
#endif
