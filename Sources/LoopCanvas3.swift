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
      let sourceStep = Self.sourceHeight + 16, busStep = Self.busHeight + 18
      let rows = max(CGFloat(groups.count) * sourceStep, CGFloat(right.count) * busStep)
      size = CGSize(width: max(viewport.width, 680), height: max(viewport.height, rows + 16))
      width = Self.column(size.width)
      var points = [LoopPin3: CGPoint]()
      let x = 26 + width
      for (i, group) in groups.enumerated() {
        let y = size.height / 2 + (CGFloat(i) - CGFloat(groups.count - 1) / 2) * sourceStep
        for (j, port) in group.enumerated() {
          points[.source(port)] = CGPoint(x: x, y: y + (group.count == 1 ? 0 : j == 0 ? -18 : 18))
        }
      }
      for (i, pin) in right.enumerated() {
        let y = size.height / 2 + (CGFloat(i) - CGFloat(right.count - 1) / 2) * busStep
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
    let addSource: () -> Void
    let addBus: () -> Void
    @Environment(\.studioSkin) private var skin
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
      VStack(spacing: 0) {
        HStack {
          add(tr("音源", "Sources"), tr("添加音源", "Add source"), addSource)
          Spacer()
          add(tr("总线", "Mix buses"), tr("添加总线", "Add bus"), addBus)
            .disabled(graph.buses.count >= 8)
        }.padding(.horizontal, 26).padding(.top, 12)
        GeometryReader { bounds in
          let layout = LoopLayout3(bounds.size, session.edits.patch.sources, graph)
          ScrollView(.vertical) {
            board(layout).frame(width: layout.size.width, height: layout.size.height)
              .coordinateSpace(.named(space))
          }
          .onChange(of: layout.left) { armed = nil }
          .onChange(of: layout.right) { armed = nil }
          .onChange(of: locked) { armed = nil }
        }
      }
      .background {
        Canvas { c, size in
          c.fill(Path(CGRect(origin: .zero, size: size)), with: .color(skin.base.opacity(0.66)))
          var dots = Path()
          for x in stride(from: CGFloat(10), through: size.width, by: 19) {
            for y in stride(from: CGFloat(50), through: size.height, by: 19) {
              dots.addEllipse(in: CGRect(x: x, y: y, width: 1.6, height: 1.6))
            }
          }
          c.fill(dots, with: .color(skin.outline.opacity(0.24)))
        }.allowsHitTesting(false)
      }
    }

    private func add(_ label: String, _ title: String, _ action: @escaping () -> Void) -> some View {
      Button(action: action) {
        HStack(spacing: 8) {
          Text(label).font(.system(size: 14, weight: .semibold, design: .rounded))
          Image(systemName: "plus").font(.system(size: 11, weight: .bold))
            .foregroundStyle(skin.audioTint).frame(width: 22, height: 22)
            .background(skin.audioTint.opacity(0.13), in: Circle())
        }.frame(height: 30).contentShape(Rectangle())
      }.buttonStyle(.plain).help(title).accessibilityLabel(title).disabled(locked)
    }
    private func board(_ layout: LoopLayout3) -> some View {
      let pick = graph.cables.first { $0.id == selected }
      let pending = locked ? nil : drag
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
            c.stroke(path, with: .color(skin.base.opacity(0.84)), lineWidth: active ? 7 : 5)
            c.stroke(path, with: .color(color.opacity(mute ? 0.62 : 1)),
              style: StrokeStyle(lineWidth: active ? 4 : 2.6, dash: mute ? [6, 5] : []))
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
        }
        if graph.cables.isEmpty && pending == nil && !locked {
          Text(armed == nil ? tr("拖动连线，或依次点按两端", "Drag a cable or tap both ports")
              : tr("选择另一端", "Choose the other end"))
            .font(.callout).foregroundStyle(skin.audioHint).multilineTextAlignment(.center)
            .frame(width: layout.size.width - 2 * layout.width - 94)
            .position(x: layout.size.width / 2, y: layout.size.height / 2)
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

    private func surface(_ color: Color, highlighted: Bool) -> some View {
      let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
      return shape.fill(LinearGradient(colors: [skin.surface, skin.panel], startPoint: .topLeading, endPoint: .bottomTrailing))
        .overlay { shape.stroke(highlighted ? color.opacity(0.8) : skin.outline.opacity(0.28),
          lineWidth: highlighted ? 1.5 : 1) }
        .shadow(color: .black.opacity(skin.isLight ? 0.07 : 0.19), radius: 8, y: 4)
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

    private func sourceCard(_ group: [LoopSource3], _ source: LoopSource3, _ layout: LoopLayout3) -> some View {
      let color = wire(source, layout)
      let name = session.sourceTitle(source)
      let mix = graph.mix(for: source)
      let links = graph.cables.filter { $0.source.mixKey == source.mixKey }
      let subtitle = source.inputIndex != nil
        ? session.inputs.first(where: { $0.id == graph.device })?.name ?? tr("设备离线", "Device offline")
        : group.count == 2 ? tr("立体声", "Stereo") : tr("单声道", "Mono")
      let instrument = name.localizedCaseInsensitiveContains("guitar") || name.contains("吉他")
      let symbol = source.inputIndex != nil ? (instrument ? "guitars.fill" : "mic.fill")
        : source.app != nil ? "music.note" : "speaker.wave.2.fill"
      return VStack(spacing: 7) {
        HStack(spacing: 10) {
          AudioGlyph3(symbol: symbol, color: color, size: 35, app: source.app)
          VStack(alignment: .leading, spacing: 2) {
            Text(name).font(.system(size: 14, weight: .semibold, design: .rounded))
              .lineLimit(1).truncationMode(.middle).help(name)
            Text(subtitle).font(.caption).foregroundStyle(skin.audioHint).lineLimit(1)
          }
          Spacer(minLength: 3)
          Menu {
            ForEach(links) { link in
              Button(label(link.source) + " → " + title(.bus(link.bus))) { selected = link.id }
            }
            if !links.isEmpty { Divider() }
            Button(tr("移除音源", "Remove source"), role: .destructive) {
              session.edit { patch in for member in group { patch.remove(member) } }
            }.disabled(locked)
          } label: { Image(systemName: "ellipsis").frame(width: 25, height: 26) }
          .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().accessibilityLabel(name + tr(" · 选项", " · Options"))
        }
        volume(name, mix.gainDB, mix.muted, color,
          toggle: { session.editSource(source) { $0.muted.toggle() } },
          change: { value in session.editSource(source) { $0.gainDB = value } }).disabled(links.isEmpty)
      }
      .padding(.leading, 15).padding(.trailing, 38).frame(width: layout.width, height: LoopLayout3.sourceHeight)
      .background { surface(color, highlighted: links.contains { $0.id == selected }) }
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
          AudioGlyph3(symbol: "waveform", color: tint, size: 35)
          VStack(alignment: .leading, spacing: 5) {
            Text(name).font(.system(size: 15, weight: .bold, design: .rounded)).lineLimit(1)
            meter(i)
          }
          if graph.buses.count > 1 {
            AudioTool3(icon: "minus.circle", title: tr("移除总线", "Remove bus")) {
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
          monitor(b)
        }.font(.callout.weight(.medium)).disabled(locked)
      }.padding(.leading, 24).padding(.trailing, 17)
        .frame(width: layout.width, height: LoopLayout3.busHeight)
        .background { surface(tint, highlighted: graph.cables.contains { $0.id == selected && $0.bus == b.id }) }
    }

    private func monitor(_ bus: LoopBus3) -> some View {
      let name = session.outputs.first { $0.id == graph.output }?.name ?? tr("离线", "Offline")
      let multiple = graph.buses.contains { $0.id != bus.id && $0.monitor }
      return Menu {
        Button(tr("不监听", "Monitor off")) {
          session.edit { patch in
            guard let i = patch.graph.buses.firstIndex(where: { $0.id == bus.id }) else { return }
            patch.graph.buses[i].monitor = false
            if !patch.monitored { patch.graph.output = "" }
          }
        }
        Divider()
        if multiple { Text(tr("更改设备会影响所有监听总线", "Device changes apply to all monitored buses")) }
        ForEach(session.outputs.filter { $0.channels >= 2 }) { port in
          Button {
            session.edit { patch in
              guard let i = patch.graph.buses.firstIndex(where: { $0.id == bus.id }) else { return }
              patch.graph.output = port.id
              patch.graph.buses[i].monitor = true
            }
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
      }.menuStyle(.borderlessButton).menuIndicator(.visible)
        .help(bus.monitor ? name : tr("选择监听输出", "Choose a monitor output"))
    }

    private func wire(_ source: LoopSource3, _ layout: LoopLayout3) -> Color {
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
      return Circle().fill(links.isEmpty && !hot ? skin.base : color)
        .frame(width: 8, height: 8).padding(4).background(skin.base, in: Circle())
        .overlay { Circle().stroke(color, lineWidth: 2) }
        .shadow(color: color.opacity(hot ? 0.7 : 0.22), radius: hot ? 7 : 3)
        .scaleEffect(hot || selectedEnd ? 1.17 : 1)
        .overlay { Text(channel).font(.caption.weight(.bold)).foregroundStyle(color).offset(x: -20) }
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
    private func meter(_ i: Int) -> some View {
      let levels = session.levels
      let peak = levels.indices.contains(i) && levels[i].isFinite ? max(0, min(levels[i], 1)) : 0
      let ratio = max(0, 1 + log10(max(0.001, Double(peak))) / 3)
      return GeometryReader { g in
        let fill = LinearGradient(colors: [skin.track(2), skin.track(0), .red],
          startPoint: .leading, endPoint: .trailing)
        Capsule().fill(skin.grid.opacity(0.14))
          .overlay { Capsule().fill(fill).mask(alignment: .leading) {
            Rectangle().frame(width: g.size.width * ratio)
          } }
      }.frame(height: 5)
    }

    private func connect(_ pin: LoopPin3, _ layout: LoopLayout3) -> some Gesture {
      DragGesture(minimumDistance: 0, coordinateSpace: .named(space))
        .updating($drag) { v, state, _ in
          guard !locked, hypot(v.translation.width, v.translation.height) > 4 else { return }
          state = (pin, v.location)
        }
        .onEnded { v in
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
