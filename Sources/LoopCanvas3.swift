#if os(macOS)
  import SwiftUI

  /// The same local coordinates drive the drawing, hit testing and drag targets,
  /// including when a tall patch scrolls underneath the pointer.
  private enum LoopPin3: Hashable {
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

  private struct LoopLayout3 {
    let size: CGSize
    let width: CGFloat
    let left, right: [LoopPin3]
    let sockets: [LoopPin3: CGPoint]

    init(_ viewport: CGSize, _ sources: [LoopSource3], _ graph: LoopGraph3) {
      var seen = Set<LoopSource3>()
      left = (sources + graph.cables.map(\.source)).filter { seen.insert($0).inserted }
        .map(LoopPin3.source)
      right = graph.buses.map { .bus($0.id) }
      size = CGSize(width: max(viewport.width, 580),
        height: max(viewport.height, CGFloat(max(left.count, right.count)) * 54 + 24))
      width = min(248, size.width * 0.31)
      var points = [LoopPin3: CGPoint]()
      let edge = 16 + width
      for (pins, x) in [(left, edge), (right, size.width - edge)] {
        let step = min(102, (size.height - 24) / CGFloat(max(1, pins.count)))
        for (i, pin) in pins.enumerated() {
          let dy = CGFloat(i) - CGFloat(pins.count - 1) / 2
          points[pin] = CGPoint(x: x, y: size.height / 2 + dy * step)
        }
      }
      sockets = points
    }

    func target(from pin: LoopPin3, at point: CGPoint) -> LoopPin3? {
      // The whole destination card accepts a drop. Just outside its socket,
      // magnetize within half a row so adjacent inputs never compete.
      for (other, p) in sockets where pin.pair(other) != nil {
        let across = (point.x - p.x) * (p.x > size.width / 2 ? 1 : -1)
        if abs(point.y - p.y) <= 26, (-24...width).contains(across) { return other }
      }
      return nil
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
    let graph: LoopGraph3
    let sources: [LoopSource3]
    let label: (LoopSource3) -> String
    @Binding var selected: UUID?
    let levels: [Float]
    let locked: Bool
    let patch: (LoopSource3, UUID) -> Void

    @Environment(\.studioSkin) private var skin
    @Namespace private var space
    @State private var armed: LoopPin3?
    @GestureState private var drag: (pin: LoopPin3, point: CGPoint)?

    var body: some View {
      GeometryReader { bounds in
        let layout = LoopLayout3(bounds.size, sources, graph)
        ScrollView([.horizontal, .vertical]) {
          board(layout)
            .frame(width: layout.size.width, height: layout.size.height)
            .coordinateSpace(.named(space))
        }
        .onChange(of: layout.left) { armed = nil }
        .onChange(of: layout.right) { armed = nil }
        .onChange(of: locked) { armed = nil }
      }
      .background {
        Canvas { c, size in
          c.fill(Path(CGRect(origin: .zero, size: size)), with: .color(skin.base))
          var grid = Path()
          for x in stride(from: CGFloat(0), through: size.width, by: 20) {
            grid.move(to: CGPoint(x: x, y: 0))
            grid.addLine(to: CGPoint(x: x, y: size.height))
          }
          for y in stride(from: CGFloat(0), through: size.height, by: 20) {
            grid.move(to: CGPoint(x: 0, y: y))
            grid.addLine(to: CGPoint(x: size.width, y: y))
          }
          c.stroke(grid, with: .color(skin.grid.opacity(0.055)), lineWidth: 1)
        }
      }
      .clipShape(RoundedRectangle(cornerRadius: 10))
      .overlay {
        RoundedRectangle(cornerRadius: 10).stroke(skin.outline.opacity(0.32))
          .allowsHitTesting(false)
      }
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
            guard let path = layout.path(cable),
              let i = layout.left.firstIndex(of: .source(cable.source)) else { continue }
            let active = cable.id == selected
            let mute = graph.mix(for: cable.source).muted || cable.muted
              || graph.buses.contains { $0.id == cable.bus && $0.muted }
            let color = active ? skin.accent : skin.track(i)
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
          Text(layout.left.isEmpty ? tr("添加输入或应用", "Add an input or app")
            : armed == nil ? tr("拖动连线，或依次点按两端", "Drag a cable or tap both ends")
              : tr("选择另一端", "Choose the other end"))
            .font(.callout).foregroundStyle(skin.muted).multilineTextAlignment(.center)
            .frame(width: layout.size.width - 2 * layout.width - 70)
            .position(x: layout.size.width / 2, y: layout.size.height / 2)
            .allowsHitTesting(false)
        }
        ForEach(layout.left + layout.right, id: \.self) { pin in
          if let p = layout.sockets[pin] {
            let hot = pin == (pending?.pin ?? armed) || pin == target
            let selectedEnd = pick.map { pin == .source($0.source) || pin == .bus($0.bus) } ?? false
            node(pin, layout, hot: hot, selectedEnd: selectedEnd)
              .position(x: p.x + (p.x < layout.size.width / 2 ? -1 : 1) * layout.width / 2, y: p.y)
          }
        }
      }
    }

    private func node(_ pin: LoopPin3, _ layout: LoopLayout3, hot: Bool, selectedEnd: Bool)
      -> some View
    {
      let index = layout.left.firstIndex(of: pin)
      let source = index != nil
      let color = hot || selectedEnd ? skin.accent : index.map { skin.track($0) } ?? skin.titleInk
      let links = graph.cables.filter { pin == .source($0.source) || pin == .bus($0.bus) }
      let name = title(pin)
      let face = RoundedRectangle(cornerRadius: min(10, skin.radius))
      return HStack(spacing: 9) {
        switch pin {
        case .source(let input):
          Image(systemName: symbol(input)).font(.system(size: 16, weight: .medium))
            .foregroundStyle(color).frame(width: 20)
          VStack(alignment: .leading, spacing: 3) {
            Text(name).font(.system(size: 13, weight: .semibold)).truncationMode(.middle)
              .minimumScaleFactor(0.85)
            Text(kind(input)).font(.caption).foregroundStyle(skin.muted)
          }.frame(maxWidth: .infinity, alignment: .leading)
        case .bus(let id):
          if let i = graph.buses.firstIndex(where: { $0.id == id }) {
            let bus = graph.buses[i]
            VStack(alignment: .leading, spacing: 6) {
              HStack(spacing: 6) {
                Text(name).font(.system(size: 13, weight: .semibold))
                Spacer(minLength: 0)
                if bus.record { Image(systemName: "record.circle").foregroundStyle(color) }
                if bus.monitor { Image(systemName: "headphones") }
                if bus.muted { Image(systemName: "speaker.slash.fill") }
              }.font(.caption)
              meter(i)
            }
          }
        }
      }
      .foregroundStyle(skin.text).lineLimit(1)
      .padding(.horizontal, 16).frame(width: layout.width, height: 44)
      .background(hot ? skin.selected : skin.panel, in: face)
      .overlay { face.stroke(color.opacity(hot || selectedEnd ? 1 : 0.45),
        lineWidth: hot || selectedEnd ? 2 : 1) }
      .overlay(alignment: source ? .trailing : .leading) {
        Circle().fill(links.isEmpty && !hot ? skin.base : color).frame(width: 10, height: 10)
          .padding(3).background(skin.base, in: Circle())
          .overlay { Circle().stroke(color, lineWidth: 2) }.offset(x: source ? 8 : -8)
      }
      .padding(.horizontal, 12).contentShape(Rectangle())
      .gesture(connect(pin, layout))
      .help(name)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(name)
      .accessibilityValue(hot ? tr("已选择", "Selected") :
        links.isEmpty ? tr("未连接", "Disconnected") : tr("已连接", "Connected"))
      .accessibilityAddTraits(.isButton)
      .accessibilityAction { tap(pin, links) }
      .contextMenu {
        ForEach(links) { link in
          Button(label(link.source) + " → " + title(.bus(link.bus))) {
            armed = nil
            selected = link.id
          }
        }
      }
    }

    private func meter(_ i: Int) -> some View {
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
      case .bus(let id): return graph.buses.first { $0.id == id }?.name ?? tr("总线", "Bus")
      }
    }

    private func symbol(_ input: LoopSource3) -> String {
      switch input {
      case .input: return "waveform"
      case .application: return "macwindow"
      case .system: return "speaker.wave.2"
      }
    }

    private func kind(_ input: LoopSource3) -> String {
      switch input {
      case .input: return tr("声卡输入", "Interface input")
      case .application: return tr("应用音频", "App audio")
      case .system: return tr("系统音频", "System audio")
      }
    }
  }
#endif
