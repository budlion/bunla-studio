#if os(macOS)
import SwiftUI

func outputPairTitle3(_ pair: Int) -> String { "\(pair * 2 + 1)–\(pair * 2 + 2)" }

extension LoopSession3 {
  fileprivate var stereoPorts3: [AudioPort3] {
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
    let uid = outputUID(rack), pair = rack.profile.outputPair
    guard let port = stereoPorts3.first(where: { $0.id == uid }) else {
      if rack.profile.automaticOutput { return tr("离线", "Offline") }
      return uid.isEmpty ? tr("选择输出", "Output") : tr("离线", "Offline")
    }
    let name = outputName3(port)
    if (pair + 1) * 2 > port.channels { return name + tr(" · 声道不可用", " · Pair unavailable") }
    return withPair && port.channels > 2 ? name + " · " + outputPairTitle3(pair) : name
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
        if pair == rack.profile.outputPair { Label(outputPairTitle3(pair), systemImage: "checkmark") }
        else { Text(outputPairTitle3(pair)) }
      }
    }
  }
}

/// Shared by the narrow strips, list, wide toolbar and output desk.
struct PlayerOutputOptions3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3
  var inSheet = false

  var body: some View {
    let uid = session.outputUID(rack)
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
      }.disabled(session.outputOrder.isEmpty)
      Divider()
      ForEach(ports) { port in
        let pinned = !automatic && port.id == uid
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
      Button(tr("清除选择", "Clear selection")) { session.selectOutput(rack, uid: "") }
        .disabled(!automatic && uid.isEmpty)
    }
    if !inSheet {
      Divider()
      Button(tr("输出设置…", "Output settings…"), systemImage: "hifispeaker.2") {
        guard session.playback.rack(rack.bundleID) === rack else { return }
        session.playback.select(rack.bundleID)
        session.showOutputDesk = true
      }
      Button(tr("刷新设备", "Refresh devices"), systemImage: "arrow.clockwise") { session.refresh() }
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
  private var available: [AudioPort3] {
    ports.filter { port in !session.outputOrder.contains { $0.id == port.id } }
  }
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
        let target = session.trimTarget
        icon("arrow.uturn.backward", target.undoTitle) { target.step(false) }.disabled(!target.canUndo)
        icon("arrow.uturn.forward", target.redoTitle) { target.step(true) }.disabled(!target.canRedo)
        icon("arrow.clockwise", tr("刷新设备", "Refresh devices")) { session.refresh() }
        Button(tr("完成", "Done")) { dismiss() }.buttonStyle(AudioAction3(color: skin.audioTint))
          .keyboardShortcut(.defaultAction)
      }
      HStack(alignment: .top, spacing: 16) {
        priority.frame(width: 260)
        Divider()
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

  private var priority: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack {
        Text(tr("设备优先级", "Output priority")).font(.headline)
        Spacer()
        Menu {
          ForEach(available) { port in
            Button(session.outputName3(port)) { session.addOutput(port) }
          }
          if available.isEmpty { Text(tr("暂无可添加的设备", "No more devices")) }
        } label: { AudioCircle3(symbol: "plus", tint: skin.audioTint, size: 26) }
          .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
          .help(tr("添加设备", "Add device")).accessibilityLabel(tr("添加设备", "Add device"))
      }
      Text(tr("自动模式优先使用排在最前的在线设备。", "Auto uses the first available output in this list."))
        .font(.callout).foregroundStyle(skin.audioHint).fixedSize(horizontal: false, vertical: true)
      ScrollView {
        VStack(spacing: 6) {
          ForEach(Array(session.outputOrder.enumerated()), id: \.element.id) { index, row in
            entry(row, index)
          }
        }
      }.overlay {
        if session.outputOrder.isEmpty {
          Text(tr("点＋添加允许自动切换的设备。", "Use + to allow automatic switching to a device."))
            .font(.callout).foregroundStyle(skin.audioHint).multilineTextAlignment(.center).padding()
        }
      }
      Divider()
      Toggle(tr("macOS 默认输出遵循此顺序", "Follow order for macOS output"),
        isOn: Binding(get: { session.followSystem }, set: { session.setSystemFollow($0) }))
        .toggleStyle(.switch).controlSize(.small)
        .disabled(session.outputOrder.isEmpty && !session.followSystem)
      Text(tr("打开后，设备顺序也将影响其他应用的播放。", "When enabled, this order also affects audio from other apps."))
        .font(.caption).foregroundStyle(skin.audioHint).fixedSize(horizontal: false, vertical: true)
    }
  }

  private func entry(_ row: PreferredOutput3, _ index: Int) -> some View {
    let port = ports.first { $0.id == row.id }
    let name = session.outputName3(row.id, port?.name ?? row.name)
    let status = port == nil ? tr("离线", "Offline") : port?.isDefault == true ? tr("系统输出", "System output") : tr("在线", "Online")
    return HStack(spacing: 4) {
      Text("\(index + 1)").monospacedDigit().foregroundStyle(skin.audioHint).frame(width: 20)
      VStack(alignment: .leading, spacing: 3) {
        Text(name).fontWeight(.medium).truncationMode(.middle)
        Text(status).font(.caption).foregroundStyle(port == nil ? skin.audioHint : skin.audioTint)
      }.lineLimit(1).frame(maxWidth: .infinity, alignment: .leading).help(name)
      icon("chevron.up", name + tr(" · 上移", " · Move up")) { session.moveOutput(row.id, by: -1) }
        .disabled(index == 0)
      icon("chevron.down", name + tr(" · 下移", " · Move down")) { session.moveOutput(row.id, by: 1) }
        .disabled(index + 1 == session.outputOrder.count)
      icon("minus", name + tr(" · 从优先级移除", " · Remove from priority")) { session.removeOutput(row.id) }
    }.padding(7).background(skin.panel, in: RoundedRectangle(cornerRadius: 12))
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
        Menu(outputPairTitle3(rack.profile.outputPair)) { PlayerPairs3(session: session, rack: rack) }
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
    return ScrollView(.horizontal, showsIndicators: pairs > 2) {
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
          }.padding(.vertical, 8).frame(width: pairs == 1 ? 336 : 164)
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
#endif
