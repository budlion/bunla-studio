#if os(macOS)
  import SwiftUI

  /// The same local coordinates drive the drawing, hit testing and drag targets,
  /// including when a tall patch scrolls underneath the pointer.
  enum LoopPin3: Hashable {
    case source(LoopSource3)
    case bus(UUID)

    func pair(_ other: Self) -> (LoopSource3, UUID)? {
      switch (self, other) {
      case (.source(let source), .bus(let id)), (.bus(let id), .source(let source)):
        return (source, id)
      default: return nil
      }
    }
  }

  /// Keep stereo sockets distinct while drawing the source and its fader once.
  struct LoopLayout3 {
    let size: CGSize
    let width: CGFloat
    let middle: CGFloat
    let groups: [[LoopSource3]]
    let left, right: [LoopPin3]
    let sockets: [LoopPin3: CGPoint]
    static let sourceHeight: CGFloat = 100
    static let busHeight: CGFloat = 152

    static func column(_ width: CGFloat) -> CGFloat { min(358, (max(680, width) - 160) * 0.44) }

    init(_ viewport: CGSize, _ sources: [LoopSource3], _ graph: LoopGraph3) {
      var seen = Set<LoopSource3>(), keys = [LoopSource3]()
      var map = [LoopSource3: [LoopSource3]]()
      for source in sources + graph.cables.map(\.source) where seen.insert(source).inserted {
        if map[source.mixKey] == nil { keys.append(source.mixKey) }
        map[source.mixKey, default: []].append(source)
      }
      groups = keys.map { (map[$0] ?? []).sorted { $0.defaultPan < $1.defaultPan } }
      left = groups.flatMap { $0.map(LoopPin3.source) }
      right = graph.buses.map { .bus($0.id) }
      // Fit three full inputs or two buses in a short sheet without
      // shrinking their controls. Longer patches still scroll.
      let gap: CGFloat = viewport.height < 3 * Self.sourceHeight + 64 ? 8 : 16
      let sourceStep = Self.sourceHeight + gap, busStep = Self.busHeight + gap + 2
      let rows = max(CGFloat(groups.count) * sourceStep, CGFloat(right.count) * busStep)
      size = CGSize(width: max(viewport.width, 680), height: max(viewport.height, rows + gap))
      width = Self.column(size.width)
      var points = [LoopPin3: CGPoint]()
      // Anchor the taller column to the top. Both sides and their hit targets
      // share a centerline independent of any extra window height.
      middle = (rows + gap) / 2
      let x = 26 + width
      for (i, group) in groups.enumerated() {
        let y = middle + (CGFloat(i) - CGFloat(groups.count - 1) / 2) * sourceStep
        for (j, port) in group.enumerated() {
          points[.source(port)] = CGPoint(x: x, y: y + (group.count == 1 ? 0 : j == 0 ? -18 : 18))
        }
      }
      for (i, pin) in right.enumerated() {
        let y = middle + (CGFloat(i) - CGFloat(right.count - 1) / 2) * busStep
        points[pin] = CGPoint(x: size.width - x, y: y)
      }
      sockets = points
    }

    func target(from pin: LoopPin3, at point: CGPoint) -> LoopPin3? {
      // A stereo pair shares one card. The closest socket wins within its own row.
      var nearest: LoopPin3?
      var distance = CGFloat.infinity
      for (other, p) in sockets where pin.pair(other) != nil {
        let bus = p.x > size.width / 2
        let across = (point.x - p.x) * (bus ? 1 : -1)
        let dy = abs(point.y - p.y)
        if dy < distance, dy <= (bus ? Self.busHeight / 2 : 31), (-22...width).contains(across) {
          nearest = other
          distance = dy
        }
      }
      return nearest
    }

    static func path(_ a: CGPoint, _ b: CGPoint) -> Path {
      let d = max(28, (b.x - a.x) * 0.48)
      var path = Path()
      path.move(to: a)
      path.addCurve(to: b, control1: CGPoint(x: a.x + d, y: a.y),
        control2: CGPoint(x: b.x - d, y: b.y))
      return path
    }

    func path(_ cable: LoopCable3) -> Path? {
      guard let a = sockets[.source(cable.source)], let b = sockets[.bus(cable.bus)]
      else { return nil }
      return Self.path(a, b)
    }

    func hit(_ p: CGPoint, cables: [LoopCable3], selected: UUID?) -> UUID? {
      // Prefer the closest stroke. Repeated taps can reach both crossing cables.
      for width in [CGFloat(4), 10, 20] {
        let hits = cables.reversed().filter {
          path($0)?.strokedPath(StrokeStyle(lineWidth: width)).contains(p) == true
        }
        if let i = hits.firstIndex(where: { $0.id == selected }) {
          return hits[(i + 1) % hits.count].id
        }
        if let first = hits.first { return first.id }
      }
      return nil
    }
  }

  private struct LoopTrace3: View {
    let path: Path
    let tint: Color
    @Environment(\.accessibilityReduceMotion) private var reduced
    @State private var extent: CGFloat = 0

    var body: some View {
      path.trim(from: 0, to: reduced ? 1 : extent)
        .stroke(tint.opacity(0.34), style: StrokeStyle(lineWidth: 12, lineCap: .round))
        .onAppear { withAnimation(reduced ? nil : .easeOut(duration: 0.23)) { extent = 1 } }
        .allowsHitTesting(false)
    }
  }

  struct LoopCanvas3: View {
    @ObservedObject var session: LoopSession3
    @Environment(\.studioSkin) private var skin
    @Environment(\.audioWindow3) private var standalone
    @State private var hoveredCard: LoopPin3?
    @State private var hoveredCable: UUID?
    @State private var hoveredPort: LoopSource3?
    @State private var cancelDrag = false
    @State private var channelDevice: AudioPort3?
    @State private var channelBus: UUID?
    @FocusState private var patchFocus: Bool
    @Namespace private var space
    @State private var armed: LoopPin3?
    @GestureState private var drag: (pin: LoopPin3, point: CGPoint)?
    private var graph: LoopGraph3 { session.graph }
    private var locked: Bool { !session.readyToEdit }
    private var selected: UUID? {
      get { session.selected }
      nonmutating set { session.selected = newValue }
    }
    private var label: (LoopSource3) -> String { session.label }
    private var patch: (LoopSource3, UUID) -> Void { session.patch }

    var body: some View {
      GeometryReader { bounds in
        let layout = LoopLayout3(bounds.size, session.edits.patch.sources, graph)
        ScrollView(.vertical) {
          let content = board(layout).frame(width: layout.size.width, height: layout.size.height)
          if standalone {
            content
              .onContinuousHover { phase in
                switch phase {
                case .active(let point): hover(point, layout)
                case .ended: clearHover()
                }
              }
              .focusable().focusEffectDisabled().focused($patchFocus)
              .onKeyPress(.escape) {
                guard armed != nil || drag != nil || selected != nil else { return .ignored }
                cancelDrag = drag != nil
                armed = nil
                selected = nil
                return .handled
              }
              .onChange(of: drag != nil) { _, dragging in
                if dragging { patchFocus = true } else { cancelDrag = false }
              }
              .onChange(of: armed) { _, pin in if pin != nil { patchFocus = true } }
              .onChange(of: layout.left) { clearHover() }
              .onChange(of: layout.right) { clearHover() }
              .coordinateSpace(.named(space))
          } else {
            content.coordinateSpace(.named(space))
          }
        }
        .audioScroll3(standalone: standalone)
        .onChange(of: layout.left) { armed = nil }
        .onChange(of: layout.right) { armed = nil }
        .onChange(of: locked) { armed = nil }
        .sheet(item: $channelDevice) { port in
          AudioInputs3(session: session, port: port, bus: channelBus) { channelDevice = nil }
        }
      }
      .background {
        Canvas { c, size in
          if !standalone {
            c.fill(Path(CGRect(origin: .zero, size: size)), with: .color(skin.base.opacity(0.66)))
          }
          var dots = Path()
          for x in stride(from: CGFloat(10), through: size.width, by: 19) {
            for y in stride(from: CGFloat(10), through: size.height, by: 19) {
              dots.addEllipse(in: CGRect(x: x, y: y, width: 1.6, height: 1.6))
            }
          }
          c.fill(dots, with: .color(skin.outline.opacity(standalone ? 0.115 : 0.24)))
        }.allowsHitTesting(false)
      }
    }

    private func clearHover() {
      hoveredCable = nil
      hoveredCard = nil
      hoveredPort = nil
    }

    // Resolve hover using the board's scrolling coordinates, including the 34 pt sockets.
    private func hover(_ point: CGPoint, _ layout: LoopLayout3) {
      let edge = 26 + layout.width
      var card: LoopPin3?
      var cable: UUID?
      var port: LoopSource3?
      if point.x > edge + 17 && point.x < layout.size.width - edge - 17 {
        cable = layout.hit(point, cables: graph.cables, selected: selected)
      } else if (26...layout.size.width - 26).contains(point.x) {
        if point.x <= edge + 17 {
          for group in layout.groups {
            guard let source = group.first, let p = layout.sockets[.source(source)] else { continue }
            let center = p.y + (group.count == 2 ? 18 : 0)
            if abs(center - point.y) <= LoopLayout3.sourceHeight / 2 {
              card = .source(source.mixKey)
              if point.x >= edge - 17 {
                port = group.first { member in
                  guard let socket = layout.sockets[.source(member)] else { return false }
                  return abs(socket.y - point.y) <= 17
                }
              }
              break
            }
          }
        } else {
          card = layout.right.first { pin in
            guard let p = layout.sockets[pin] else { return false }
            return abs(point.y - p.y) <= LoopLayout3.busHeight / 2
          }
        }
      }
      if cable != hoveredCable { hoveredCable = cable }
      if card != hoveredCard { hoveredCard = card }
      if port != hoveredPort { hoveredPort = port }
    }

    // Midpoints of these symmetric cubics are exact. At crossings, give the
    // selected send the space. All other sends remain reachable from the card.
    private struct Badge {
      let wire: LoopCable3
      let point: CGPoint
    }
    private func badges(_ layout: LoopLayout3) -> [Badge] {
      var result = [Badge]()
      let candidates = [selected, hoveredCable].compactMap { id in graph.cables.first { $0.id == id } }
      // Always expose the insert on a stereo route. The selected wire
      // wins at intersections and determines the highlighted side.
      let wired = graph.cables.filter { $0.sideFX != nil || $0.fx != nil }
      for cable in candidates + wired + graph.cables.filter({ $0.source.inputIndex == nil }) {
        guard let a = layout.sockets[.source(cable.source)], let b = layout.sockets[.bus(cable.bus)],
          !result.contains(where: { $0.wire.sameSend(as: cable) }) else { continue }
        let y = (a.y + b.y) / 2
        guard !result.contains(where: { abs($0.point.y - y) < 30 }) else { continue }
        result.append(Badge(wire: cable, point: CGPoint(x: (a.x + b.x) / 2, y: y)))
      }
      return result
    }

    private func traced(_ cable: LoopCable3) -> Bool {
      guard standalone else { return false }
      if let hoveredPort { return cable.source == hoveredPort }
      return hoveredCable == cable.id || hoveredCard == .source(cable.source.mixKey)
        || hoveredCard == .bus(cable.bus)
    }

    private func board(_ layout: LoopLayout3) -> some View {
      let pick = graph.cables.first { $0.id == selected }
      let pending = locked || cancelDrag ? nil : drag
      let target = pending.flatMap { layout.target(from: $0.pin, at: $0.point) }
      return ZStack(alignment: .topLeading) {
        if let pick, let path = layout.path(pick) {
          LoopTrace3(path: path, tint: skin.accent).id(pick.id)
        }
        Canvas { c, _ in
          for cable in graph.cables.filter({ $0.id != selected }) + [pick].compactMap({ $0 }) {
            guard let path = layout.path(cable) else { continue }
            let active = cable.id == selected
            let mute = graph.mix(for: cable.source).muted || cable.muted
              || graph.buses.contains { $0.id == cable.bus && $0.muted }
            let color = active ? skin.accent : wire(cable.source, layout)
            let highlight = !active && traced(cable)
            if highlight { c.stroke(path, with: .color(color.opacity(0.18)), lineWidth: 9) }
            c.stroke(path, with: .color(skin.base.opacity(0.84)), lineWidth: active ? 7 : 5)
            c.stroke(path, with: .color(color.opacity(mute ? 0.62 : 1)),
              style: StrokeStyle(lineWidth: active ? 4 : highlight ? 3.5 : 2.6, dash: mute ? [6, 5] : []))
          }
          if let pending, let a = layout.sockets[pending.pin] {
            let b = target.flatMap { layout.sockets[$0] } ?? pending.point
            let path = a.x < layout.size.width / 2
              ? LoopLayout3.path(a, b) : LoopLayout3.path(b, a)
            c.stroke(path, with: .color(skin.accent),
              style: StrokeStyle(lineWidth: 3, dash: target == nil ? [6, 4] : []))
          }
        }
        .contentShape(Rectangle())
        .onTapGesture(coordinateSpace: .named(space)) { point in
          armed = nil
          selected = layout.hit(point, cables: graph.cables, selected: selected)
          if standalone && selected != nil { patchFocus = true }
        }
        if pending == nil && session.canMix {
          ForEach(badges(layout), id: \.wire.id) { badge in
            SendFXButton3(session: session, cable: badge.wire, onWire: true).position(badge.point)
          }
        }
        if graph.cables.isEmpty && pending == nil && !locked {
          Text(armed == nil ? tr("拖动连线，或依次点按两端", "Drag a cable or tap both ports")
              : tr("选择另一端", "Choose the other end"))
            .font(.callout).foregroundStyle(skin.audioHint).multilineTextAlignment(.center)
            .frame(width: layout.size.width - 2 * layout.width - 94)
            .position(x: layout.size.width / 2, y: layout.middle)
            .allowsHitTesting(false)
        }
        ForEach(layout.groups, id: \.self) { group in
          if let source = group.first, let p = layout.sockets[.source(source)] {
            sourceCard(group, source, layout)
              .position(x: p.x - layout.width / 2, y: p.y + (group.count > 1 ? 18 : 0))
          }
        }
        ForEach(Array(graph.buses.enumerated()), id: \.element.id) { i, bus in
          if let p = layout.sockets[.bus(bus.id)] {
            busCard(i, bus, layout)
              .position(x: p.x + layout.width / 2, y: p.y)
          }
        }
        ForEach(layout.left + layout.right, id: \.self) { pin in
          if let p = layout.sockets[pin] {
            let hot = pin == (pending?.pin ?? armed) || pin == target
            let selectedEnd = pick.map { pin == .source($0.source) || pin == .bus($0.bus) } ?? false
            socket(pin, layout, hot: hot, selectedEnd: selectedEnd).position(p)
          }
        }
      }
    }

    @ViewBuilder private func surface(_ color: Color, highlighted: Bool, over: Bool) -> some View {
      let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
      if standalone {
        shape.fill(skin.panel)
          .overlay { shape.fill(LinearGradient(colors: [skin.surface.opacity(0.76), skin.surface.opacity(0.15)],
            startPoint: .top, endPoint: .bottom)) }
          .overlay { shape.fill(color.opacity(over ? 0.07 : 0)) }
          .overlay { shape.strokeBorder(highlighted || over ? color.opacity(highlighted ? 0.9 : 0.56)
            : skin.outline.opacity(0.22), lineWidth: highlighted ? 1.5 : 1) }
          .shadow(color: .black.opacity(skin.isLight ? 0.06 : 0.17), radius: over ? 9 : 6, y: 3)
          .motion3(over)
      } else {
        shape.fill(LinearGradient(colors: [skin.surface, skin.panel], startPoint: .topLeading, endPoint: .bottomTrailing))
          .overlay { shape.stroke(highlighted ? color.opacity(0.8) : skin.outline.opacity(0.28),
            lineWidth: highlighted ? 1.5 : 1) }
          .shadow(color: .black.opacity(skin.isLight ? 0.07 : 0.19), radius: 8, y: 4)
      }
    }

    private func volume(_ name: String, _ value: Double, _ mute: Bool, _ tint: Color,
                        toggle: @escaping () -> Void, change: @escaping (Double) -> Void) -> some View {
      let db = String(format: "%+.1f dB", value)
      let label = name + " · " + tr("增益", "Gain")
      return HStack(spacing: 7) {
        AudioTool3(icon: mute ? "speaker.slash.fill" : "speaker.wave.2.fill",
          title: name + (mute ? tr(" · 取消静音", " · Unmute") : tr(" · 静音", " · Mute")),
          highlighted: mute, action: toggle)
        AudioFader3(value: value, range: -60...12, tint: mute ? skin.audioHint : tint,
          title: label, readout: db, change: change, drag: session.drag)
        Button(db) { change(0) }.buttonStyle(.plain).font(.system(size: 12, weight: .medium).monospacedDigit())
          .foregroundStyle(skin.muted).frame(width: 65, alignment: .trailing)
          .help(tr("重置至 0 dB", "Reset to 0 dB")).accessibilityLabel(name + tr(" · 重置增益", " · Reset gain"))
      }.disabled(!session.canMix)
    }

    @ViewBuilder private func soundcheck(_ input: LoopMixer3.InputLevel) -> some View {
      let text: String = {
        switch input {
        case .waiting: return tr("等待中", "Waiting")
        case .stalled: return tr("无数据", "No data")
        case .silent: return tr("无声", "Silent")
        case .peak(let db): return "\(db) dB"
        }
      }()
      let hint = tr("推子前输入峰值（dBFS）", "Input peak before gain (dBFS)")
      Text(text).font(.system(size: 11, weight: .medium).monospacedDigit())
        .foregroundStyle(input == .stalled ? skin.accent : skin.audioTint)
        .fixedSize().help(hint).accessibilityLabel(hint).accessibilityValue(text)
    }

    private func sourceCard(_ group: [LoopSource3], _ source: LoopSource3, _ layout: LoopLayout3) -> some View {
      let color = wire(source, layout)
      let device = session.inputs.first(where: { $0.id == source.inputDevice(in: graph) })
      let channel = source.inputIndex
      let name: String = {
        if group.count == 2, source.app != nil { return session.sourceTitle(source) }
        guard standalone, let channel, let labels = device?.labels,
          labels.indices.contains(channel), !labels[channel].isEmpty else { return session.label(source) }
        return labels[channel]
      }()
      let mix = graph.mix(for: source)
      let links = graph.cables.filter { $0.source.mixKey == source.mixKey }
      let subtitle: String = {
        guard let channel else { return group.count == 2 ? tr("立体声", "Stereo") : tr("单声道", "Mono") }
        let hardware = device?.name ?? tr("设备离线", "Device offline")
        return standalone && name != session.label(source) ? "\(hardware) · IN \(channel + 1)" : hardware
      }()
      let instrument = name.localizedCaseInsensitiveContains("guitar") || name.contains("吉他")
      let symbol = source.inputIndex != nil ? (instrument ? "guitars.fill" : "mic.fill")
        : source.app != nil ? "music.note" : "speaker.wave.2.fill"
      let playerID = standalone ? source.app.flatMap { PlayerTransport3.supported($0) ? $0 : nil } : nil
      return VStack(spacing: playerID == nil ? 7 : 2) {
        HStack(spacing: 10) {
          AudioGlyph3(symbol: symbol, color: color, size: standalone ? 36 : 35, app: source.app)
          VStack(alignment: .leading, spacing: playerID == nil ? 2 : 1) {
            HStack(spacing: 6) {
              Text(name).font(.system(size: 14, weight: .semibold, design: standalone ? .default : .rounded))
                .lineLimit(1).truncationMode(.middle).help(name)
              if standalone, session.live, let input = session.inputLevels[source] { soundcheck(input) }
            }
            HStack(spacing: 5) {
              if !standalone, session.live, let input = session.inputLevels[source] { soundcheck(input) }
              Text(subtitle).font(standalone ? .system(size: 11.5) : .caption).foregroundStyle(skin.audioHint)
                .lineLimit(1).truncationMode(.middle).help(subtitle)
            }
            if let playerID {
              PlayerButtons3(desk: session.playback, id: playerID, compact: true, displayName: name)
            }
          }
          Spacer(minLength: 3)
          Menu {
            if let id = source.app, AppPlayback3.supported, AppPlayback3.eligibleApp(id) {
              Button(tr("在应用混音中打开", "Open in App mixer"), systemImage: "slider.horizontal.3") {
                session.openInMixer(source)
              }.disabled(locked)
                .accessibilityIdentifier("audio.source.mixer." + id)
            }
            if let device {
              Button(tr("输入通道…", "Input channels…"), systemImage: "slider.horizontal.3") {
                channelBus = links.first?.bus
                channelDevice = device
              }.disabled(locked)
            }
            if standalone { sends(group) }
            ForEach(links) { link in
              Button(label(link.source) + " → " + title(.bus(link.bus))) { selected = link.id }
            }
            if !links.isEmpty { Divider() }
            Button(tr("移除音源", "Remove source"), role: .destructive) {
              session.edit { patch in for member in group { patch.remove(member) } }
            }.disabled(locked)
          } label: {
            if standalone { AudioCircle3(symbol: "ellipsis", size: 28) }
            else { Image(systemName: "ellipsis").frame(width: 25, height: 26) }
          }
          .audioMenu3(standalone: standalone).menuIndicator(.hidden).fixedSize().accessibilityLabel(name + tr(" · 选项", " · Options"))
        }
        volume(name, mix.gainDB, mix.muted, color,
          toggle: { session.editSource(source) { $0.muted.toggle() } },
          change: { value in session.editSource(source) { $0.gainDB = value } }).disabled(links.isEmpty)
      }
      .padding(.leading, standalone ? 16 : 15).padding(.trailing, standalone && channel != nil ? 24 : 38)
      .frame(width: layout.width, height: LoopLayout3.sourceHeight)
      .background {
        surface(color, highlighted: links.contains { $0.id == selected },
          over: hoveredCard == .source(source.mixKey) || links.contains { $0.id == hoveredCable })
      }
    }

    private func sends(_ group: [LoopSource3]) -> some View {
      Menu(tr("发送到", "Send to"), systemImage: "arrow.turn.up.right") {
        ForEach(graph.buses) { bus in
          if group.count > 1 {
            Menu(bus.displayName) {
              ForEach(group, id: \.self) { source in
                send(source, to: bus, title: source.defaultPan < 0 ? tr("左声道", "Left") : tr("右声道", "Right"))
              }
            }
          } else if let source = group.first {
            send(source, to: bus, title: bus.displayName)
          }
        }
      }.disabled(locked)
    }

    private func send(_ source: LoopSource3, to bus: LoopBus3, title: String) -> some View {
      let existing = graph.cables.contains { $0.bus == bus.id && $0.source == source }
      return Button {
        guard !locked, graph.buses.contains(where: { $0.id == bus.id }) else { return }
        armed = nil
        patch(source, bus.id)
      } label: {
        if existing { Label(title, systemImage: "checkmark") } else { Text(title) }
      }
    }

    private func busCard(_ i: Int, _ b: LoopBus3, _ layout: LoopLayout3) -> some View {
      func edit(_ change: (inout LoopBus3) -> Void) {
        session.edit { patch in
          if let index = patch.graph.buses.firstIndex(where: { $0.id == b.id }) { change(&patch.graph.buses[index]) }
        }
      }
      let name = b.displayName
      let tint = skin.audioTint
      return VStack(spacing: 9) {
        HStack(spacing: 10) {
          AudioGlyph3(symbol: "waveform", color: tint, size: standalone ? 36 : 35,
            playing: session.live && !b.muted, hasLevel: session.levels.indices.contains(i) && session.levels[i] > 0.001)
          VStack(alignment: .leading, spacing: 5) {
            Text(name).font(.system(size: 15, weight: standalone ? .semibold : .bold,
              design: standalone ? .default : .rounded)).lineLimit(1)
            meter(i)
          }
          if graph.buses.count > 1 {
            AudioTool3(icon: standalone ? "minus" : "minus.circle", title: tr("移除总线", "Remove bus")) {
              session.edit { $0.removeBus(b.id) }
            }.disabled(locked)
          }
        }
        volume(name, b.gainDB, b.muted, tint, toggle: { edit { $0.muted.toggle() } },
          change: { value in edit { $0.gainDB = value } })
        Divider()
        HStack(spacing: 9) {
          Button {
            edit { $0.record.toggle() }
          } label: {
            Label(tr("录音", "Record"), systemImage: b.record ? "record.circle.fill" : "circle")
              .foregroundStyle(b.record ? skin.track(1) : skin.audioHint)
          }.buttonStyle(.plain).accessibilityAddTraits(b.record ? .isSelected : [])
            .fixedSize()
          Spacer(minLength: 1)
          if standalone { sharedMonitor(b) } else { monitor(b) }
        }.font(.callout.weight(.medium)).disabled(locked)
      }.padding(.leading, 24).padding(.trailing, 17)
        .frame(width: layout.width, height: LoopLayout3.busHeight)
        .background {
          surface(tint, highlighted: graph.cables.contains { $0.id == selected && $0.bus == b.id },
            over: hoveredCard == .bus(b.id) || graph.cables.contains { $0.id == hoveredCable && $0.bus == b.id })
        }
    }

    private func monitorSwitch(_ bus: LoopBus3, port: AudioPort3, title: String) -> some View {
      let enabled = Binding<Bool>(
        get: { bus.monitor },
        set: { on in session.setMonitor(bus.id, output: on ? port.id : nil) })
      let hint = tr("共享监听输出", "Shared monitor output")
      let description = [bus.displayName, title, port.name].joined(separator: " · ")
      return Toggle(title, isOn: enabled)
        .toggleStyle(.switch).controlSize(.small)
        .help(Text("\(hint) · \(port.name)"))
        .accessibilityLabel(Text(verbatim: description))
    }

    @ViewBuilder private func sharedMonitor(_ bus: LoopBus3) -> some View {
      let devices = session.monitorOutputs
      let monitorTitle = tr("监听", "Monitor")
      if let port = devices.first(where: { $0.id == graph.output }) {
        monitorSwitch(bus, port: port, title: monitorTitle)
      } else {
        Menu {
          if bus.monitor {
            Button(tr("关闭监听", "Turn off monitoring")) { session.setMonitor(bus.id, output: nil) }
            Divider()
          }
          Text(tr("所有监听总线共用一个输出", "All monitored buses share this output"))
          if devices.isEmpty { Text(tr("没有立体声输出", "No stereo outputs")) }
          ForEach(devices) { port in
            Button(port.name) { session.setMonitor(bus.id, output: port.id) }
          }
        } label: {
          Label(bus.monitor ? tr("离线", "Offline") : monitorTitle, systemImage: "headphones")
            .foregroundStyle(bus.monitor ? skin.accent : skin.audioHint)
        }.menuStyle(.button).buttonStyle(.borderless).fixedSize()
          .help(tr("选择共享监听输出", "Choose a shared monitor output"))
      }
    }

    private func monitor(_ bus: LoopBus3) -> some View {
      let name = session.outputs.first { $0.id == graph.output }?.name ?? tr("离线", "Offline")
      let multiple = graph.buses.contains { $0.id != bus.id && $0.monitor }
      return Menu {
        Button(tr("不监听", "Monitor off")) {
          session.setMonitor(bus.id, output: nil)
        }
        Divider()
        if multiple { Text(tr("更改设备会影响所有监听总线", "Device changes apply to all monitored buses")) }
        ForEach(session.monitorOutputs) { port in
          Button {
            session.setMonitor(bus.id, output: port.id)
          } label: {
            if bus.monitor && graph.output == port.id { Label(port.name, systemImage: "checkmark") }
            else { Text(port.name) }
          }
        }
      } label: {
        HStack(spacing: 5) {
          Image(systemName: "headphones")
          Text(bus.monitor ? name : tr("不监听", "Monitor off")).lineLimit(1).truncationMode(.middle)
          Image(systemName: "chevron.down").font(.caption2)
        }.foregroundStyle(bus.monitor ? skin.audioTint : skin.audioHint)
      }.menuStyle(.button).buttonStyle(.borderless).menuIndicator(.visible)
        .help(bus.monitor ? name : tr("选择监听输出", "Choose a monitor output"))
    }

    private func wire(_ source: LoopSource3, _ layout: LoopLayout3) -> Color {
      if standalone {
        switch source {
        case .input(let channel): return skin.audioColor3(for: "input-\(channel)")
        case .interface(let uid, let channel): return skin.audioColor3(for: "\(uid)-\(channel)")
        case .application(let id, _): return skin.audioColor3(for: id)
        case .system: return skin.audioColor3(for: "system")
        }
      }
      let n = layout.groups.firstIndex { $0.first?.mixKey == source.mixKey } ?? 0
      return skin.track([4, 0, 3, 1, 5, 2][n % 6])
    }

    private func socket(_ pin: LoopPin3, _ layout: LoopLayout3, hot: Bool, selectedEnd: Bool) -> some View {
      let links = graph.cables.filter { pin == .source($0.source) || pin == .bus($0.bus) }
      let color: Color
      let channel: String
      switch pin {
      case .source(let input):
        color = wire(input, layout)
        channel = input.inputIndex == nil ? input.defaultPan < 0 ? "L" : "R" : ""
      case .bus: color = skin.audioTint; channel = ""
      }
      let name = title(pin)
      let hover = standalone && (hoveredPort.map { pin == .source($0) } == true
        || links.contains { $0.id == hoveredCable })
      return Circle().fill(links.isEmpty && !hot ? skin.base : color)
        .frame(width: 8, height: 8).padding(4).background(skin.base, in: Circle())
        .overlay { Circle().stroke(color, lineWidth: 2) }
        .shadow(color: color.opacity(hot ? 0.7 : 0.22), radius: hot ? 7 : 3)
        .scaleEffect(hot || selectedEnd || hover ? 1.17 : 1)
        .overlay {
          Text(channel).font(standalone ? .system(size: 11, weight: .semibold) : .caption.weight(.bold))
            .foregroundStyle(color).offset(x: standalone ? -21 : -20)
        }
        .frame(width: 34, height: 34).contentShape(Rectangle())
        .gesture(connect(pin, layout)).help(name)
        .accessibilityElement(children: .ignore).accessibilityLabel(name)
        .accessibilityValue(hot ? tr("已选择", "Selected") :
          links.isEmpty ? tr("未连接", "Disconnected") : tr("已连接", "Connected"))
        .accessibilityAddTraits(.isButton).accessibilityAction { tap(pin, links) }
        .contextMenu {
          ForEach(links) { link in
            Button(label(link.source) + " → " + title(.bus(link.bus))) { armed = nil; selected = link.id }
          }
        }
    }
    @ViewBuilder private func meter(_ i: Int) -> some View {
      let levels = session.levels
      let peak = levels.indices.contains(i) && levels[i].isFinite ? max(0, min(levels[i], 1)) : 0
      let ratio = max(0, 1 + log10(max(0.001, Double(peak))) / 3)
      if standalone {
        Canvas { context, size in
          let count = max(1, Int(size.width / 5))
          let step = size.width / CGFloat(count)
          for n in 0..<count {
            let level = Double(n + 1) / Double(count)
            let color: Color = level > 0.95 ? .red : level > 0.80 ? skin.track(0) : skin.audioTint
            let segment = CGRect(x: CGFloat(n) * step, y: 0, width: max(1, step - 1.5), height: size.height)
            context.fill(Path(roundedRect: segment, cornerRadius: 1),
              with: .color(level <= ratio ? color : skin.grid.opacity(0.18)))
          }
        }.frame(height: 6).accessibilityHidden(true)
      } else {
        GeometryReader { g in
          let fill = LinearGradient(colors: [skin.track(2), skin.track(0), .red],
            startPoint: .leading, endPoint: .trailing)
          Capsule().fill(skin.grid.opacity(0.14))
            .overlay { Capsule().fill(fill).mask(alignment: .leading) {
              Rectangle().frame(width: g.size.width * ratio)
            } }
        }.frame(height: 5)
      }
    }

    private func connect(_ pin: LoopPin3, _ layout: LoopLayout3) -> some Gesture {
      DragGesture(minimumDistance: 0, coordinateSpace: .named(space))
        .updating($drag) { v, state, _ in
          guard !locked, hypot(v.translation.width, v.translation.height) > 4 else { return }
          state = (pin, v.location)
        }
        .onEnded { v in
          guard !cancelDrag else { return }
          if hypot(v.translation.width, v.translation.height) <= 4 {
            let links = graph.cables.filter { pin == .source($0.source) || pin == .bus($0.bus) }
            tap(pin, links)
          } else if !locked {
            armed = nil
            if let other = layout.target(from: pin, at: v.location),
              let pair = pin.pair(other) { patch(pair.0, pair.1) }
          }
        }
    }

    private func tap(_ pin: LoopPin3, _ links: [LoopCable3]) {
      if locked {
        if let link = links.first { selected = link.id }
      } else if let pair = armed?.pair(pin) {
        armed = nil
        patch(pair.0, pair.1)
      } else {
        selected = nil
        armed = armed == pin ? nil : pin
      }
    }

    private func title(_ pin: LoopPin3) -> String {
      switch pin {
      case .source(let input): return label(input)
      case .bus(let id): return graph.buses.first { $0.id == id }?.displayName ?? tr("总线", "Bus")
      }
    }

  }
#endif
