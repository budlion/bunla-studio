#if os(macOS)
import Foundation

/// A snapshot of an existing gain control. The diagram has no audio adapter,
/// profile store, or history of its own. A captured app can still be audible
/// on its original output, which Bunla does not control or measure.
struct AudioOverviewRow3: Identifiable {
  let id: LoopSource3
  let source: LoopSource3
  var appID: String? { source.app }
  let title: String
  let detail: String
  let buses: [LoopBus3]
  let mutedBusIDs: Set<UUID>
  let monitor: String?
  let shared: Bool
  let linked: Bool
  let playback: Bool
  let isRouted: Bool
  let outputID: String?
  let output: String?
  let gainDB: Double
  let muted: Bool
  let audible: Bool
  let canEdit: Bool
  var monitorAudible: Bool {
    !playback && audible && buses.contains { $0.monitor && !mutedBusIDs.contains($0.id) }
  }
  var gainRange: ClosedRange<Double> { playback ? -60...0 : -60...12 }
}

extension AudioOverviewRow3 {
  var controlID: String {
    switch id {
    case let .application(bundleID, _):
      return bundleID
    case let .input(index):
      return "input:\(index)"
    case let .interface(uid, index):
      return "interface:\(uid):\(index)"
    case .system:
      return "system"
    }
  }
}

extension LoopSession3 {
  /// Cable order gives input rows stable positions as players appear and
  /// disappear. Left/right cables are a single app row even for a right-only
  /// patch. A primary interface swap must create a new control identity.
  var overviewRows: [AudioOverviewRow3] {
    let graph = self.graph
    let sends = Dictionary(grouping: graph.cables) { $0.source.mixKey }
    let players = playback.apps.compactMap { app -> LoopSource3? in
      let key = LoopSource3.application(app.id, 0)
      return sends[key] == nil ? key : nil
    }
    return (graph.connectedSources + players).map { source in
      let links = sends[source] ?? []
      let wired = Set(links.map(\.bus))
      let buses = graph.buses.filter { wired.contains($0.id) }
      let muted = Set(buses.filter { bus in
        bus.muted || !links.contains(where: { $0.bus == bus.id && !$0.muted })
      }.map(\.id))
      // One row owns the app fader. Routing retains a separate downstream trim.
      if let id = source.app, let rack = playback.rack(id),
        links.isEmpty || playback.states[id] != nil {
        let profile = rack.profile
        let state = playback.states[id]
        let uid = outputUID(rack)
        let output = uid.isEmpty ? nil : overviewOutput(uid)
        var detail: String
        switch state {
        case .starting: detail = tr("正在接管…", "Routing…")
        case .stopping: detail = tr("正在还原…", "Restoring…")
        case .interrupted: detail = tr("输出中断", "Output interrupted")
        case .playing:
          if !playback.canRoute(id) { detail = tr("等待播放", "Waiting for audio") }
          else if playback.masterMuted { detail = tr("主控已静音", "Master muted") }
          else if !playback.soloIDs.isEmpty && !playback.soloIDs.contains(id) {
            detail = tr("其他应用独奏中", "Muted by solo")
          } else { detail = tr("仅回放", "Playback only") }
        case nil:
          detail = playback.canRoute(id) ? tr("未接管", "Not routed") : tr("空闲", "Idle")
          if let output { detail += " · " + output }
        }
        let linked = isLinked(id)
        let sharing = linked && buses.contains { $0.id == sharedBus }
        if state == .playing && !links.isEmpty {
          if linked {
            let recording = buses.contains(where: \.record)
            if sharing && recording { detail = tr("录音与共享", "Rec + share") }
            else { detail = sharing ? tr("共享中", "Sharing") : tr("录音中", "Recording") }
            if !playback.passesMix(id) { detail += tr(" · 静音", " · Muted") }
            else if !playback.canRoute(id) { detail += tr(" · 等待播放", " · Waiting") }
          } else {
            detail += tr(" · 已接线", " · Wired")
          }
        }
        return AudioOverviewRow3(id: source, source: source, title: playback.name(id), detail: detail,
          buses: buses, mutedBusIDs: graph.mix(for: source).muted ? wired : muted,
          monitor: nil, shared: sharing, linked: linked, playback: true,
          isRouted: state == .playing, outputID: state == .playing ? uid : nil,
          output: state == .playing ? output : nil,
          gainDB: profile.gain > 0 ? max(-60, 20 * log10(profile.gain)) : -60, muted: profile.muted,
          audible: playback.isAudible(id), canEdit: canAdjustPlayback && !rack.transitioning)
      }

      let mix = graph.mix(for: source)
      let monitor = !monitorInterrupted && buses.contains(where: \.monitor) ? overviewOutput(graph.output) : nil
      let shared = live && buses.contains { $0.id == sharedBus }
      let title: String, detail: String
      if let index = source.inputIndex, let uid = source.inputDevice(in: graph) {
        let port = inputs.first { $0.id == uid && $0.channels > index }
        let channel = "IN \(index + 1)"
        if let port, port.labels.indices.contains(index), !port.labels[index].isEmpty {
          title = port.labels[index]
          detail = port.name + " · " + channel
        } else {
          title = channel
          detail = port?.name ?? tr("输入不可用", "Input unavailable")
        }
      } else {
        if let id = source.app, playback.rack(id) != nil { title = playback.name(id) }
        else { title = sourceTitle(source) }
        detail = source.wholeSystem ? tr("系统采集", "System capture")
          : tr("保留原始播放", "Original playback retained")
      }
      return AudioOverviewRow3(id: overviewIdentity(source), source: source, title: title, detail: detail,
        buses: buses, mutedBusIDs: muted, monitor: monitor, shared: shared, linked: false, playback: false,
        isRouted: false, outputID: nil, output: nil, gainDB: mix.gainDB, muted: mix.muted,
        audible: live && !mix.muted && muted.count < buses.count, canEdit: canMix)
    }
  }

  private func overviewIdentity(_ source: LoopSource3) -> LoopSource3 {
    if case .input(let index) = source { return .interface(graph.device, index) }
    return source
  }

  private func overviewOutput(_ uid: String) -> String {
    outputs.first { $0.id == uid && $0.channels >= 2 }?.name ?? tr("输出不可用", "Output unavailable")
  }

  /// A late gesture must never cross from a prepared patch to live playback,
  /// from a restored app to capture, or between two interfaces' input 1.
  private func focusEditableRow(_ row: AudioOverviewRow3) -> Bool {
    guard pane == .overview, row.playback ? canAdjustPlayback : canMix, row.canEdit, overviewIdentity(row.source) == row.id else { return false }
    let connected = graph.cables.contains { $0.source.mixKey == row.source }
    if row.playback {
      guard let id = row.appID, let rack = playback.rack(id), !rack.transitioning,
        row.isRouted == (playback.states[id] == .playing), row.isRouted || !connected else { return false }
      focusOverview(.app(id))
    } else {
      guard connected, row.appID.flatMap({ playback.states[$0] }) == nil else { return false }
      focusOverview(.routing)
    }
    return true
  }

  func overviewDrag(_ row: AudioOverviewRow3, _ active: Bool) {
    guard !active || focusEditableRow(row) else { return }
    if row.playback, let id = row.appID { playback.rack(id)?.drag(active) }
    else { drag(active) }
  }

  func setOverviewPlaybackGain(_ row: AudioOverviewRow3, gain: Double) {
    guard (0...1).contains(gain), row.playback, let id = row.appID, focusEditableRow(row) else { return }
    playback.rack(id)?.edit { $0.gain = gain }
  }

  func setOverviewGain(_ row: AudioOverviewRow3, dB: Double) {
    guard dB.isFinite, row.gainRange.contains(dB), focusEditableRow(row) else { return }
    if row.playback, let id = row.appID {
      playback.rack(id)?.edit { $0.gain = dB == -60 ? 0 : pow(10, dB / 20) }
    } else { editSource(row.source) { $0.gainDB = dB } }
  }

  func toggleOverviewMute(_ row: AudioOverviewRow3) {
    guard focusEditableRow(row) else { return }
    overviewDrag(row, false)
    if row.playback, let id = row.appID { playback.rack(id)?.edit { $0.muted.toggle() } }
    else { editSource(row.source) { $0.muted.toggle() } }
  }

  /// Select a strip in either mixer layout. Routing, permissions and playback
  /// stay untouched until the user explicitly invokes a transport action.
  func openOverviewMixer(_ row: AudioOverviewRow3) {
    guard pane == .overview, ownsWorkspace, AppPlayback3.supported, let id = row.appID,
      AppPlayback3.eligibleApp(id), overviewRows.contains(where: { $0.id == row.id }) else { return }
    playback.showRoutingSource((id, row.title))
    pane = .playback
  }
}
#endif
