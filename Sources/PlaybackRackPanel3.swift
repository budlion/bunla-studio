#if os(macOS)
import SwiftUI

/// The sheet is attached to the mixer, outside the console's transient popover.
/// Keep the original strip and route identity even if a scan replaces a row.
@MainActor final class PlaybackGraphEdit3: Identifiable {
  let id = UUID()
  let rack: PlaybackRack3
  let name: String
  let channel: FXChannel3
  private let pane: LoopSession3.Pane
  private let route: UUID?
  private let hadSource: Bool
  private var revision: Int

  init(_ rack: PlaybackRack3, in session: LoopSession3, channel: FXChannel3 = .stereo) {
    self.channel = channel
    pane = session.pane
    self.rack = rack
    let desk = session.playback
    name = desk.name(rack.bundleID)
    route = desk.routeID(rack.bundleID)
    hadSource = desk.canRoute(rack.bundleID)
    revision = rack.revision
  }

  func available(in session: LoopSession3) -> Bool {
    let desk = session.playback, key = rack.bundleID
    return session.canAdjustPlayback && session.pane == pane && pane != .canvas && !rack.transitioning
      && desk.rack(key) === rack && desk.selected === rack && !desk.masterSelected
      && desk.routeID(key) == route && desk.states[key] != .interrupted
      && (!hadSource || desk.canRoute(key)) && rack.revision == revision
  }

  func apply(_ graph: FXGraph3, bypassed: Bool, in session: LoopSession3, forward: Bool? = nil) -> Bool {
    guard available(in: session),
      rack.applyGraph(graph, bypassed: bypassed, expecting: revision, editor: id, forward: forward, channel: channel)
    else { return false }
    revision = rack.revision
    return true
  }
}

struct PlaybackGraphSheet3: View {
  @ObservedObject var session: LoopSession3
  let edit: PlaybackGraphEdit3

  private var scope: String {
    let key = edit.rack.bundleID
    guard edit.available(in: session) else {
      return tr("应用或路由已更改，请重新打开效果图。", "App or route changed. Reopen the graph.")
    }
    if session.isLinked(key) {
      let buses = Set(session.graph.cables.filter { $0.source.app == key }.map(\.bus))
      let record = session.graph.buses.contains { buses.contains($0.id) && $0.record }
      let send = session.sharedBus.map(buses.contains) == true
      if record && send { return tr("播放 · 录音 · 虚拟输出", "Playback · Recording · Virtual output") }
      if record { return tr("播放 · 录音", "Playback · Recording") }
      if send { return tr("播放 · 虚拟输出", "Playback · Virtual output") }
    }
    return session.playback.states[key] == .playing
      ? tr("应用播放", "App playback") : tr("应用播放 · 未接管", "App playback · Not routed")
  }

  var body: some View {
    let rack = edit.rack
    let channel = edit.channel
    let key = channel == .stereo ? rack.bundleID : "side:" + channel.rawValue + ":" + rack.bundleID
    VStack(spacing: 0) {
      FXGraphEditor3(title: channel.name + " · " + edit.name + " → " + session.outputLabel3(rack),
        scope: scope, draftKey: key, graph: rack.profile.editableGraph(for: channel),
        bypassed: rack.profile.bypassed(for: channel),
        canApplyTopology: !session.locked && edit.available(in: session)) { graph, bypass, forward in
          edit.apply(graph, bypassed: bypass, in: session, forward: forward)
        }
      if channel != .stereo && !rack.profile.hasSideFX {
        Text(tr("旧版无法读取分声道效果。首次保存时将备份现有设置。",
          "Older versions can’t read channel effects. Existing settings are backed up on first save."))
          .font(.caption).foregroundStyle(.secondary).padding(8)
      } else if channel == .stereo && rack.profile.graph == nil && !rack.profile.hasSideFX {
        Text(tr("旧版无法读取含效果图的应用设置。首次升级前，现有设置将备份到 Playback-v1.json。",
          "Older versions can’t read profiles with graphs. Existing settings are backed up to Playback-v1.json on first upgrade."))
          .font(.caption).foregroundStyle(.secondary).padding(8)
      }
    }
  }
}

extension FXChannel3 {
  var name: String {
    switch self {
    case .left: return tr("左声道 L", "Left L")
    case .right: return tr("右声道 R", "Right R")
    case .stereo: return tr("统一 L+R", "Stereo L+R")
    }
  }
}

extension PlaybackProfile3 {
  var hasSideFX: Bool { leftFX != nil || rightFX != nil }
  var boardSummary: String {
    let common = graph?.nodes.count ?? inserts.count
    guard hasSideFX else { return String(common) }
    var names = [String]()
    if leftFX != nil { names.append("L") }
    if rightFX != nil { names.append("R") }
    if common > 0 { names.append("L+R") }
    return names.joined(separator: " · ")
  }
  var graphCaption: String {
    if hasSideFX { return tr("效果器", "Effects") + " · " + boardSummary }
    guard let graph else { return tr("效果器", "Effects") }
    let state = effectsActive ? tr("效果图", "Graph") : tr("效果图 · 已旁通", "Graph · Bypassed")
    return state + " · " + graph.summary(!StudioLanguage.shared.english)
  }
}


/// The fork shows processing order, not an exclusive selector. Opening one
/// board never copies settings or clears the other two.
struct FXChannelStrip3: View {
  let count: (FXChannel3) -> Int
  let bypassed: (FXChannel3) -> Bool
  let open: (FXChannel3) -> Void
  var selected: FXChannel3?
  var stereoID = "fx.channel.stereo"
  @Environment(\.studioSkin) private var skin

  var body: some View {
    HStack(spacing: 0) {
      VStack(spacing: 6) {
        chip(.left)
        chip(.right)
      }
      ZStack {
        wire(.left)
        wire(.right)
      }.frame(width: 34, height: 66).allowsHitTesting(false).accessibilityHidden(true)
      chip(.stereo).frame(width: 116)
    }
    .frame(height: 66).padding(7)
    .background(skin.audioSurface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    .accessibilityElement(children: .contain)
    .accessibilityLabel(tr("先分声道，再统一处理", "Channel effects before stereo effects"))
  }

  private func chip(_ channel: FXChannel3) -> some View {
    let n = count(channel)
    let off = n > 0 && bypassed(channel)
    let active = n > 0 && !off
    let status = n < 0 ? tr("未接线", "No wire") : n == 0 ? tr("直通", "Dry")
      : off ? tr("旁通", "Bypass") : "\(n) FX"
    let shape = RoundedRectangle(cornerRadius: 9, style: .continuous)
    return Button { open(channel) } label: {
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 6) {
          Text(channel.name).font(.system(size: 12, weight: .semibold, design: .rounded))
          Spacer(minLength: 2)
          value(status, active, off)
        }.fixedSize(horizontal: false, vertical: true)
        VStack(spacing: 4) {
          Text(channel.name).font(.system(size: 12, weight: .semibold, design: .rounded))
          value(status, active, off)
        }
      }
      .padding(.horizontal, 9)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .foregroundStyle(skin.text)
      .background {
        shape.fill(active ? skin.audioTint.opacity(0.12) : skin.text.opacity(0.055))
        shape.fill(LinearGradient(colors: [.white.opacity(0.09), .clear], startPoint: .top, endPoint: .bottom))
        shape.strokeBorder(selected == channel ? skin.audioTint : skin.text.opacity(0.16),
          style: StrokeStyle(lineWidth: selected == channel ? 1.5 : 1, dash: n < 0 ? [3, 3] : []))
      }.contentShape(shape)
    }
    .buttonStyle(.plain).disabled(n < 0)
    .accessibilityIdentifier(channel == .stereo ? stereoID : "fx.channel." + channel.rawValue)
    .accessibilityLabel(channel.name + tr("效果器", " effects")).accessibilityValue(status)
    .help(channel.name + " · " + status)
  }

  private func value(_ label: String, _ active: Bool, _ off: Bool) -> some View {
    Text(label).font(.system(size: 11, weight: .semibold, design: .rounded)).monospacedDigit()
      .foregroundStyle(active ? skin.onAccent : skin.audioHint)
      .padding(.horizontal, 7).frame(height: 18)
      .background(active ? skin.audioTint : skin.text.opacity(0.06), in: Capsule())
      .overlay { if off { Capsule().strokeBorder(skin.audioHint, style: StrokeStyle(lineWidth: 1, dash: [2, 2])) } }
      .fixedSize()
  }

  private func wire(_ channel: FXChannel3) -> some View {
    let n = count(channel)
    let shape = Wire(top: channel == .left, row: 30)
    return shape.stroke(n > 0 && !bypassed(channel) ? skin.audioTint : skin.audioHint.opacity(0.55),
      style: StrokeStyle(lineWidth: 1.7, lineCap: .round, dash: n < 0 ? [2, 4] : []))
  }

  private struct Wire: Shape {
    let top: Bool
    let row: CGFloat

    func path(in rect: CGRect) -> Path {
      let startY = top ? rect.minY + row / 2 : rect.maxY - row / 2
      let endY = rect.midY + (top ? -4 : 4)
      var path = Path()
      path.move(to: CGPoint(x: rect.minX + 2, y: startY))
      path.addCurve(
        to: CGPoint(x: rect.maxX - 2, y: endY),
        control1: CGPoint(x: rect.midX + 2, y: startY),
        control2: CGPoint(x: rect.midX - 2, y: endY)
      )
      return path
    }
  }
}

extension FXChannelStrip3 {
  init(profile: PlaybackProfile3, stereoID: String = "fx.channel.stereo", open: @escaping (FXChannel3) -> Void) {
    self.init(count: { profile.editableGraph(for: $0).nodes.count },
      bypassed: { profile.bypassed(for: $0) }, open: open, stereoID: stereoID)
  }
}

struct PlaybackRackPanel3: View {
  @ObservedObject var rack: PlaybackRack3
  let openGraph: (FXChannel3) -> Void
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
      FXChannelStrip3(profile: rack.profile, stereoID: "audio.playback.graph." + rack.bundleID, open: openGraph)
      HStack(spacing: 10) {
        if rack.profile.graph != nil {
          Text(tr("统一效果", "Stereo effects")).foregroundStyle(skin.audioHint)
        } else if rack.profile.inserts.count < Insert.allCases.count {
          Menu {
            ForEach(Insert.allCases.filter { !rack.profile.inserts.contains($0) }, id: \.self) { insert in
              Button(title(insert)) { rack.edit { $0.inserts.append(insert) } }
            }
          } label: { Label(tr("添加统一效果", "Add stereo effect"), systemImage: "plus") }
            .menuStyle(.button).buttonStyle(.borderless).fixedSize()
        } else {
          Label(tr("统一效果顺序", "Stereo chain"), systemImage: "arrow.down").foregroundStyle(skin.audioHint)
        }
        Spacer()
        if rack.profile != PlaybackProfile3() {
          AudioTool3(icon: "arrow.counterclockwise", title: tr("重置应用设置", "Reset app settings")) { rack.reset() }
        }
        if rack.profile.graph != nil || !rack.profile.inserts.isEmpty {
          bypassToggle(tr("旁通统一效果", "Bypass stereo"), binding(\.bypassed))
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
