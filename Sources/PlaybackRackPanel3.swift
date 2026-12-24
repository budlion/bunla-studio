#if os(macOS)
import SwiftUI

/// The sheet is attached to the mixer, outside the console's transient popover.
/// Keep the original strip and route identity even if a scan replaces a row.
@MainActor final class PlaybackGraphEdit3: Identifiable {
  let id = UUID()
  let rack: PlaybackRack3
  let name: String
  private let route: UUID?
  private let hadSource: Bool
  private var revision: Int

  init(_ rack: PlaybackRack3, in session: LoopSession3) {
    self.rack = rack
    let desk = session.playback
    name = desk.name(rack.bundleID)
    route = desk.routeID(rack.bundleID)
    hadSource = desk.canRoute(rack.bundleID)
    revision = rack.revision
  }

  func available(in session: LoopSession3) -> Bool {
    let desk = session.playback, key = rack.bundleID
    return session.canAdjustPlayback && session.pane == .playback && !rack.transitioning
      && desk.rack(key) === rack && desk.selected === rack && !desk.masterSelected
      && desk.routeID(key) == route && desk.states[key] != .interrupted
      && (!hadSource || desk.canRoute(key)) && rack.revision == revision
  }

  func apply(_ graph: FXGraph3, bypassed: Bool, in session: LoopSession3, forward: Bool? = nil) -> Bool {
    guard available(in: session),
      rack.applyGraph(graph, bypassed: bypassed, expecting: revision, editor: id, forward: forward)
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
    VStack(spacing: 0) {
      FXGraphEditor3(title: edit.name + " → " + session.outputLabel3(rack),
        scope: scope, draftKey: rack.bundleID, graph: rack.profile.editableGraph, bypassed: rack.profile.bypassed,
        canApplyTopology: !session.locked && edit.available(in: session)) { graph, bypass, forward in
          edit.apply(graph, bypassed: bypass, in: session, forward: forward)
        }
      if rack.profile.graph == nil {
        Text(tr("旧版无法读取含效果图的应用设置。首次升级前，现有设置将备份到 Playback-v1.json。",
          "Older versions can’t read profiles with graphs. Existing settings are backed up to Playback-v1.json on first upgrade."))
          .font(.caption).foregroundStyle(.secondary).padding(8)
      }
    }
  }
}

extension PlaybackProfile3 {
  var graphCaption: String {
    guard let graph else { return tr("效果器", "Effects") }
    let state = effectsActive ? tr("效果图", "Graph") : tr("效果图 · 已旁通", "Graph · Bypassed")
    return state + " · " + graph.summary(!StudioLanguage.shared.english)
  }
}

struct PlaybackRackPanel3: View {
  @ObservedObject var rack: PlaybackRack3
  let openGraph: () -> Void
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
        if rack.profile.graph != nil {
          graphButton(rack.profile.graphCaption)
        } else if rack.profile.inserts.count < Insert.allCases.count {
          Menu {
            ForEach(Insert.allCases.filter { !rack.profile.inserts.contains($0) }, id: \.self) { insert in
              Button(title(insert)) { rack.edit { $0.inserts.append(insert) } }
            }
          } label: { Label(tr("添加效果", "Add effect"), systemImage: "plus") }
            .menuStyle(.button).buttonStyle(.borderless).fixedSize()
        } else {
          Label(tr("效果顺序", "Signal chain"), systemImage: "arrow.down").foregroundStyle(skin.audioHint)
        }
        if rack.profile.graph == nil { graphButton(tr("效果图", "Graph")) }
        Spacer()
        if rack.profile != PlaybackProfile3() {
          AudioTool3(icon: "arrow.counterclockwise", title: tr("重置应用设置", "Reset app settings")) { rack.reset() }
        }
        if rack.profile.graph != nil || !rack.profile.inserts.isEmpty {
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

  private func graphButton(_ title: String) -> some View {
    Button(action: openGraph) {
      Label(title, systemImage: "point.3.connected.trianglepath.dotted")
        .font(.callout.weight(.semibold)).lineLimit(1).foregroundStyle(highlight)
    }.buttonStyle(.borderless)
      .help(title).accessibilityLabel(title)
      .accessibilityIdentifier("audio.playback.graph." + rack.bundleID)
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
