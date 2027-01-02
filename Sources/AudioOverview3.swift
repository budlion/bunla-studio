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
      let diagram = Diagram(session, viewport: proxy.size)
      let layout = diagram.layout
      let links = makeLinks(diagram)
      ScrollView(.vertical) {
        ZStack(alignment: .topLeading) {
          OverviewWires3(links: links, focus: focus, onTrace: select)
            .frame(width: layout.size.width, height: layout.size.height)
          if diagram.rows.isEmpty {
            emptyPrompt.position(x: (layout.outputRect?.minX ?? 340) / 2, y: min(160, layout.size.height / 2))
          }
          sources(diagram, links)
          sends(diagram, links)
          destinations(diagram, links)
        }
        .frame(width: layout.size.width, height: layout.size.height, alignment: .topLeading)
      }
      .audioScroll3(standalone: true)
      .background { dotGrid }
      .onChange(of: diagram.rows.map(\.id)) { _, ids in
        if case .source(let id) = focus, !ids.contains(id) { focus = nil }
      }
      .onChange(of: diagram.buses.map(\.element.id)) { _, ids in
        if case .bus(let id) = focus, !ids.contains(id) { focus = nil }
      }
      .onChange(of: diagram.outputs.map(\.id)) { _, ids in
        if case .device(let id) = focus, !ids.contains(id) { focus = nil }
      }
    }
    .sheet(item: $graphEdit) { edit in PlaybackGraphSheet3(session: session, edit: edit) }
  }

  /// A destination is assigned even when its player isn't routed yet. Keep
  /// those assignments separate from the live meters and capture sends.
  private struct Diagram {
    let rows: [AudioOverviewRow3]
    let buses: [(offset: Int, element: LoopBus3)]
    let outputs: [AppOutput3]
    let members: [[Int]]
    let layout: OverviewLayout3

    @MainActor init(_ session: LoopSession3, viewport: CGSize) {
      let rows = session.overviewRows
      let wired = Set(session.graph.cables.map(\.bus))
      let buses = session.graph.buses.enumerated().filter { wired.contains($0.element.id) }
      let outputs = session.appOutputs
      var groups = Array(repeating: [Int](), count: outputs.count)
      for (index, row) in rows.enumerated() {
        guard let id = row.appID, session.playback.rack(id) != nil else { continue }
        let targets = session.appOutputIDs(id)
        for slot in outputs.indices where targets.contains(outputs[slot].id) {
          groups[slot].append(index)
        }
      }
      var positions: [OverviewLayout3.Destination: CGFloat] = [:]
      func align(_ node: OverviewLayout3.Destination, with sources: [Int]) {
        guard !sources.isEmpty else { return }
        positions[node] = CGFloat(sources.reduce(0, +)) / CGFloat(sources.count)
      }
      for (slot, bus) in buses.enumerated() {
        align(.bus(slot), with: rows.indices.filter { index in
          rows[index].buses.contains { $0.id == bus.element.id }
        })
      }
      for slot in outputs.indices {
        align(slot == 0 ? .master : .device(slot - 1), with: groups[slot])
      }
      self.rows = rows
      self.buses = buses
      self.outputs = outputs
      self.members = groups
      self.layout = OverviewLayout3(viewport: viewport, sources: rows.count, buses: buses.count,
        hasOutput: !outputs.isEmpty, devices: outputs.count - 1, sourcePositions: positions)
    }

    func frame(_ slot: Int) -> CGRect {
      slot == 0 ? layout.outputRect ?? .zero : layout.deviceRects[slot - 1]
    }

    func pin(_ slot: Int) -> OverviewPin3 {
      slot == 0 ? .master : .device(outputs[slot].id)
    }
  }

  private func sources(_ diagram: Diagram, _ links: [OverviewLink3]) -> some View {
    ForEach(Array(diagram.rows.enumerated()), id: \.element.id) { index, row in
      let rect = diagram.layout.sourceRects[index]
      let tint = color(row, diagram.rows)
      place(OverviewSource3(session: session, row: row, tint: tint, compact: diagram.layout.compact,
          trace: { select(.source(row.id)) }, openGraph: editPlayback),
        rect, tint, .source(row.id), links)
      port(.source(row.id), CGPoint(x: rect.maxX, y: rect.midY), tint, row.title, links)
    }
  }

  private func sends(_ diagram: Diagram, _ links: [OverviewLink3]) -> some View {
    ForEach(Array(diagram.buses.enumerated()), id: \.element.element.id) { slot, entry in
      let rect = diagram.layout.busRects[slot]
      let bus = entry.element
      // Meter indexes belong to the complete graph, including hidden empty buses.
      let peak: Float = session.live && session.levels.indices.contains(entry.offset) ? session.levels[entry.offset] : 0
      place(OverviewBus3(session: session, bus: bus, peak: peak, detail: busDetail(bus, diagram.rows),
          compact: diagram.layout.compact, trace: { select(.bus(bus.id)) }),
        rect, skin.track(1), .bus(bus.id), links)
      port(.bus(bus.id), CGPoint(x: rect.minX, y: rect.midY), skin.track(1), bus.displayName, links)
    }
  }

  private func destinations(_ diagram: Diagram, _ links: [OverviewLink3]) -> some View {
    ForEach(Array(diagram.outputs.enumerated()), id: \.element.id) { slot, output in
      let rect = diagram.frame(slot)
      let pin = diagram.pin(slot)
      let tint = output.isMain ? skin.audioTint : skin.track(0)
      let players = diagram.members[slot].map { diagram.rows[$0] }
      place(OverviewOutput3(session: session, output: output, players: players, tint: tint,
          compact: diagram.layout.compact || rect.height < 174, showSpectrum: rect.height >= 174,
          trace: { select(pin) }),
        rect, tint, pin, links)
      port(pin, CGPoint(x: rect.minX, y: rect.midY), tint, output.name, links)
    }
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

  private func makeLinks(_ diagram: Diagram) -> [OverviewLink3] {
    var links: [OverviewLink3] = []
    for (index, row) in diagram.rows.enumerated() {
      let rect = diagram.layout.sourceRects[index]
      let start = CGPoint(x: rect.maxX, y: rect.midY)
      let from = OverviewPin3.source(row.id)
      for slot in diagram.outputs.indices {
        let output = diagram.outputs[slot]
        let monitor = row.monitor != nil && session.graph.output == output.uid && output.pair == 0
        guard diagram.members[slot].contains(index) || monitor else { continue }
        let target = diagram.frame(slot)
        let active = monitor ? row.monitorAudible :
          row.isRouted && row.audible && output.available && !session.visibleOutputMuted(output)
            && session.visibleOutputGain(output) > 0
        links.append(OverviewLink3(from: from, to: diagram.pin(slot), start: start,
          end: CGPoint(x: target.minX, y: target.midY), tint: monitor ? skin.audioTint : color(row, diagram.rows),
          muted: !active, monitor: monitor))
      }
      for bus in row.buses {
        guard let slot = diagram.buses.firstIndex(where: { $0.element.id == bus.id }) else { continue }
        let target = diagram.layout.busRects[slot]
        let active = !row.playback || (row.linked && row.audible && (bus.record || bus.id == session.sharedBus))
        let dim = !active || row.muted || row.mutedBusIDs.contains(bus.id)
        links.append(OverviewLink3(from: from, to: .bus(bus.id), start: start,
          end: CGPoint(x: target.minX, y: target.midY), tint: skin.track(1), muted: dim, monitor: false))
      }
    }
    return links
  }
}
#endif
