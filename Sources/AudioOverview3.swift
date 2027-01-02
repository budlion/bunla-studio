#if os(macOS)
import SwiftUI

struct AudioOverview3: View {
  @ObservedObject var session: LoopSession3
  @Environment(\.studioSkin) private var skin
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var focus: OverviewPin3?
  @State private var graphEdit: PlaybackGraphEdit3?

  var body: some View {
    GeometryReader { proxy in
      let rows = session.overviewRows
      let buses = session.graph.buses
      let layout = OverviewLayout3(viewport: proxy.size, sources: rows.count, buses: buses.count, hasOutput: true)
      let master = layout.outputRect ?? .zero
      let routed = rows.filter { $0.playback && $0.isRouted }
      let single = singleOutput(routed)
      let links = makeLinks(rows, buses, layout, master, single)
      let masterTitle = single?.name ?? tr("应用主输出", "App master")
      let masterDetail = playbackDetail(routed, single?.id)
      ScrollView(.vertical) {
        ZStack(alignment: .topLeading) {
          OverviewWires3(links: links, focus: focus, onTrace: select)
            .frame(width: layout.size.width, height: layout.size.height)
          if rows.isEmpty, let anchor = layout.busRects.first {
            emptyPrompt.position(x: max(anchor.minX / 2, 96), y: anchor.midY)
          }
          ForEach(Array(rows.enumerated()), id: \.element.id) { index, row in
            if layout.sourceRects.indices.contains(index) {
              let rect = layout.sourceRects[index]
              let tint = color(row, rows)
              place(OverviewSource3(session: session, row: row, tint: tint, compact: layout.compact,
                          trace: { select(.source(row.id)) }, openGraph: editPlayback),
                  rect, tint, .source(row.id), links)
              port(.source(row.id), CGPoint(x: rect.maxX, y: rect.midY), tint, row.title, links)
            }
          }
          ForEach(Array(buses.enumerated()), id: \.element.id) { index, bus in
            if layout.busRects.indices.contains(index) {
              let rect = layout.busRects[index]
              let peak: Float = session.live && session.levels.indices.contains(index) ? session.levels[index] : 0
              place(OverviewBus3(session: session, bus: bus, peak: peak, detail: busDetail(bus, rows),
                         compact: layout.compact, trace: { select(.bus(bus.id)) }),
                  rect, skin.track(1), .bus(bus.id), links)
              port(.bus(bus.id), CGPoint(x: rect.minX, y: rect.midY), skin.track(1), bus.displayName, links)
            }
          }
          place(OverviewMaster3(session: session, title: masterTitle, detail: masterDetail,
                      compact: layout.compact, trace: { select(.master) }),
              master, skin.audioTint, .master, links)
          port(.master, CGPoint(x: master.minX, y: master.midY), skin.audioTint, masterTitle, links)
        }
        .frame(width: layout.size.width, height: layout.size.height, alignment: .topLeading)
      }
      .audioScroll3(standalone: true)
      .background { dotGrid }
      .onChange(of: rows.map(\.id)) { _, ids in
        if case .source(let id) = focus, !ids.contains(id) { focus = nil }
      }
      .onChange(of: buses.map(\.id)) { _, ids in
        if case .bus(let id) = focus, !ids.contains(id) { focus = nil }
      }
    }
    .sheet(item: $graphEdit) { edit in PlaybackGraphSheet3(session: session, edit: edit) }
  }

  private func editPlayback(_ rack: PlaybackRack3, _ channel: FXChannel3) {
    guard session.pane == .overview, session.canAdjustPlayback, !rack.transitioning,
      session.playback.rack(rack.bundleID) === rack, session.sendEditor == nil else { return }
    session.focusOverview(.app(rack.bundleID))
    rack.drag(false)
    graphEdit = PlaybackGraphEdit3(rack, in: session, channel: channel)
  }

  private var dotGrid: some View {
    Canvas { context, size in
      var dots = Path()
      for x in stride(from: 14.0, to: size.width, by: 22) {
        for y in stride(from: 14.0, to: size.height, by: 22) {
          dots.addEllipse(in: CGRect(x: x - 0.75, y: y - 0.75, width: 1.5, height: 1.5))
        }
      }
      context.fill(dots, with: .color(skin.outline.opacity(0.115)))
    }
    .allowsHitTesting(false).accessibilityHidden(true)
  }

  private var emptyPrompt: some View {
    VStack(spacing: 8) {
      Text(tr("还没有音频源", "No audio sources yet")).font(.callout).foregroundStyle(skin.muted)
      Button(tr("打开路由", "Open Routing")) { session.pane = .canvas }
    }
    .frame(width: 176)
  }

  private func place<Card: View>(_ card: Card, _ rect: CGRect, _ tint: Color, _ pin: OverviewPin3, _ links: [OverviewLink3]) -> some View {
    card.frame(width: rect.width, height: rect.height)
      .overviewCard3(tint, selected: lit(pin, links))
      .position(x: rect.midX, y: rect.midY)
  }

  @ViewBuilder
  private func port(_ pin: OverviewPin3, _ point: CGPoint, _ tint: Color, _ name: String, _ links: [OverviewLink3]) -> some View {
    if links.contains(where: { $0.from == pin || $0.to == pin }) {
      Button { select(pin) } label: {
        Circle().fill(skin.base)
          .overlay { Circle().strokeBorder(tint, lineWidth: 2.5) }
          .overlay { Circle().fill(tint).frame(width: 7, height: 7) }
          .frame(width: 18, height: 18)
          .background { Circle().fill(tint.opacity(lit(pin, links) ? 0.25 : 0)).padding(-4) }
          .frame(width: 30, height: 30).contentShape(Circle())
      }
      .buttonStyle(.plain)
      .help(tr("追踪 \(name) 的连线", "Trace connections for \(name)"))
      .accessibilityLabel(tr("追踪 \(name) 的连线", "Trace connections for \(name)"))
      .accessibilityAddTraits(lit(pin, links) ? .isSelected : [])
      .position(point)
    }
  }

  private func lit(_ pin: OverviewPin3, _ links: [OverviewLink3]) -> Bool {
    guard let focus else { return false }
    return pin == focus || links.contains { ($0.from == focus && $0.to == pin) || ($0.from == pin && $0.to == focus) }
  }

  private func select(_ pin: OverviewPin3?) {
    withAnimation(reduceMotion ? nil : .easeOut(duration: 0.16)) { focus = pin == focus ? nil : pin }
  }

  private func singleOutput(_ routed: [AudioOverviewRow3]) -> (id: String, name: String)? {
    let ids = Set(routed.compactMap(\.outputID))
    guard ids.count == 1, let id = ids.first else { return nil }
    return (id, session.outputs.first { $0.id == id }?.name ?? routed.first { $0.outputID == id }?.output ?? id)
  }

  private func playbackDetail(_ rows: [AudioOverviewRow3], _ output: String?) -> String {
    if rows.isEmpty { return tr("前往混音接管应用", "Open Mixer to route apps") }
    var names = rows.map { row in
      let name = output == nil ? row.title + " → " + (row.output ?? "—") : row.title
      return row.audible ? name : name + tr("（无声）", " (silent)")
    }
    if let output, session.edits.patch.monitored, session.graph.output == output {
      names.append(session.live ? tr("独立监听", "Separate monitor") : tr("监听待启动", "Monitor on start"))
    }
    return names.joined(separator: " + ")
  }

  private func color(_ row: AudioOverviewRow3, _ rows: [AudioOverviewRow3]) -> Color {
    if let id = row.appID { return id == "com.apple.Music" ? skin.track(0) : (id.localizedCaseInsensitiveContains("metronome") ? skin.track(3) : skin.audioColor3(for: id)) }
    return rows.first { $0.appID == nil }?.id == row.id ? skin.track(4) : skin.track(3)
  }

  private func busDetail(_ bus: LoopBus3, _ rows: [AudioOverviewRow3]) -> String {
    var parts: [String] = []
    let device = session.monitorOutputs.first { $0.id == session.graph.output }?.name
    if session.live && session.sharedBus == bus.id { parts.append(tr("共享中", "Sharing")) }
    if bus.muted { parts.append(tr("已静音", "Muted")) }
    if bus.record { parts.append(session.live ? "WAV" : tr("WAV 待录", "WAV armed")) }
    if bus.monitor {
      let destination = device ?? tr("输出不可用", "Output unavailable")
      parts.append(session.live ? tr("监听 \(destination)", "Monitor \(destination)")
        : tr("启动后监听 \(destination)", "On start: monitor \(destination)"))
    }
    let feeds = rows.filter { row in row.buses.contains { $0.id == bus.id } }.map(\.title)
    parts.append(feeds.isEmpty ? tr("无音源", "No sources") : feeds.joined(separator: " + "))
    return parts.joined(separator: " · ")
  }

  private func makeLinks(_ rows: [AudioOverviewRow3], _ buses: [LoopBus3], _ layout: OverviewLayout3, _ master: CGRect, _ single: (id: String, name: String)?) -> [OverviewLink3] {
    var links: [OverviewLink3] = []
    let sink = CGPoint(x: master.minX, y: master.midY)
    for (index, row) in rows.enumerated() where layout.sourceRects.indices.contains(index) {
      let rect = layout.sourceRects[index], from = OverviewPin3.source(row.id), tint = color(row, rows)
      let start = CGPoint(x: rect.maxX, y: rect.midY)
      if row.playback {
        if row.isRouted { links.append(OverviewLink3(from: from, to: .master, start: start, end: sink, tint: tint, muted: !row.audible, monitor: false)) }
      }
      for bus in row.buses {
        guard let slot = buses.firstIndex(where: { $0.id == bus.id }), layout.busRects.indices.contains(slot) else { continue }
        let end = CGPoint(x: layout.busRects[slot].minX, y: layout.busRects[slot].midY)
        let active = !row.playback || (row.linked && row.audible && (bus.record || bus.id == session.sharedBus))
        let dim = !active || row.muted || row.mutedBusIDs.contains(bus.id)
        links.append(OverviewLink3(from: from, to: .bus(bus.id), start: start, end: end, tint: tint, muted: dim, monitor: false))
      }
      if let single, row.monitor != nil, session.graph.output == single.id {
        links.append(OverviewLink3(from: from, to: .master, start: start, end: sink, tint: skin.audioTint, muted: !row.monitorAudible, monitor: true))
      }
    }
    return links
  }
}
#endif
