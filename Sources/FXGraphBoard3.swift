#if os(macOS) || os(iOS)
import SwiftUI

/// Geometry in unscaled canvas points. Use the very same anchors for painting
/// and hit testing, including while dragging in a zoomed, scrolled viewport.
struct FXBoardLayout3 {
  let graph: FXGraph3
  let drag: (Int, CGSize)?
  var right: CGFloat { max(470, (graph.nodes.map { frame($0).maxX }.max() ?? 0) + 76) }
  var size: CGSize {
    let bottom = graph.nodes.map { frame($0).maxY }.max() ?? 0
    return CGSize(width: right + 144, height: max(282, bottom + 48))
  }

  func origin(_ node: FXGraph3.Node) -> CGPoint {
    let d = drag?.0 == node.id ? drag!.1 : .zero
    return CGPoint(x: min(6000, max(220, node.x + d.width)), y: min(6000, max(48, node.y + d.height)))
  }
  func frame(_ node: FXGraph3.Node) -> CGRect {
    CGRect(origin: origin(node), size: node.kind.pedalSize)
  }
  func outlet(_ id: Int) -> CGPoint {
    guard let node = graph.nodes.first(where: { $0.id == id }) else { return CGPoint(x: 144, y: size.height / 2) }
    let box = frame(node)
    return CGPoint(x: box.maxX, y: box.midY)
  }
  func inlet(_ port: FXGraph3.Port) -> CGPoint {
    guard let node = graph.nodes.first(where: { $0.id == port.target }) else { return CGPoint(x: right, y: size.height / 2) }
    let box = frame(node)
    return CGPoint(x: box.minX, y: node.kind == .blend ? box.minY + (port.b ? 140 : 46) : box.midY)
  }

  typealias Cable = (path: Path, handle: CGPoint)

  /// Parallel branches can have identical midpoints. Slide their insertion
  /// buttons along the actual wire, keeping a clear target for drag and click.
  var cables: [FXGraph3.Port: Cable] {
    var result = [FXGraph3.Port: Cable]()
    var occupied = graph.nodes.map { frame($0).insetBy(dx: -16, dy: -16) }
    let ports = graph.ports
    for port in ports {
      occupied.append(CGRect(origin: inlet(port), size: .zero).insetBy(dx: -30, dy: -30))
      occupied.append(CGRect(origin: outlet(port.target), size: .zero).insetBy(dx: -30, dy: -30))
    }
    for port in ports {
      guard var cable = route(port) else { continue }
      func free(_ p: CGPoint) -> Bool { !occupied.contains(where: { $0.contains(p) }) }
      if !free(cable.handle) {
        for step in [1, -1, 2, -2, 3, -3, 4, -4, 5, -5] {
          let t = 0.5 + CGFloat(step) * 0.05
          if let p = cable.path.trimmedPath(from: 0, to: t).currentPoint, free(p) {
            cable.handle = p
            break
          }
        }
      }
      result[port] = cable
      occupied.append(CGRect(origin: cable.handle, size: .zero).insetBy(dx: -32, dy: -32))
    }
    return result
  }

  private func route(_ port: FXGraph3.Port) -> Cable? {
    guard let id = graph.source(port), id >= 0 else { return nil }
    let p = outlet(id), q = inlet(port)
    var path = Path()
    path.move(to: p)
    let dx = max(32, (q.x - p.x) / 2)
    var center = CGPoint(x: (p.x + q.x) / 2, y: (p.y + q.y) / 2)
    // Route a skip connection outside other cards instead of hiding it under them.
    let backward = q.x - p.x < 58
    let between = graph.nodes.compactMap { node -> CGRect? in
      if !backward && (node.id == id || node.id == port.target) { return nil }
      let box = frame(node)
      return box.minX < max(p.x, q.x) + 16 && box.maxX > min(p.x, q.x) - 16 ? box : nil
    }
    if backward || between.contains(where: { $0.minY - 18 < max(p.y, q.y) && $0.maxY + 18 > min(p.y, q.y) }) {
      let top = between.map(\.minY).min() ?? min(p.y, q.y)
      let bottom = between.map(\.maxY).max() ?? max(p.y, q.y)
      center.y = port.b ? bottom + 28 : top - 28
      // Leave and enter horizontally. Complete each bend inside the socket gap
      // so the middle of the cable and its + button clear even very wide amps.
      let start = CGPoint(x: p.x + 36, y: center.y)
      let end = CGPoint(x: q.x - 36, y: center.y)
      path.addCurve(to: start, control1: CGPoint(x: p.x + 36, y: p.y),
        control2: CGPoint(x: p.x + 12, y: center.y))
      path.addLine(to: end)
      path.addCurve(to: q, control1: CGPoint(x: q.x - 12, y: center.y),
        control2: CGPoint(x: q.x - 36, y: q.y))
    } else {
      path.addCurve(to: q, control1: CGPoint(x: p.x + dx, y: p.y), control2: CGPoint(x: q.x - dx, y: q.y))
    }
    return (path, center)
  }
}

struct FXGraphBoard3: View {
  typealias Port = FXGraph3.Port
  let graph: FXGraph3
  @Binding var selected: Int?
  @Binding var wiring: Int?
  let bypass, fit: Bool
  let zoom: Double
  let insert: (Port) -> Void
  let connect: (Int, Port) -> Void
  let disconnect: (Port) -> Void
  let place: (Int, CGPoint) -> Void
  let move: (Int, Port) -> Void
  let toggle: (Int) -> Void
  let adjust: (Int, Int, Double) -> Void
  let adjusting: (Int, Bool) -> Void
  let report: (String) -> Void
  @State private var drag: (Int, CGSize)?
  @State private var pointer: CGPoint?
  @Environment(\.studioSkin) private var skin
  private var hitSize: CGFloat {
    #if os(iOS)
    44
    #else
    36
    #endif
  }
  private var layout: FXBoardLayout3 { .init(graph: graph, drag: drag) }

  var body: some View {
    GeometryReader { geo in
      let size = layout.size
      let scale = fit ? max(0.12, min(1, geo.size.width / size.width, geo.size.height / size.height)) : zoom
      ScrollViewReader { reader in
        ScrollView([.vertical, .horizontal]) {
          surface.frame(width: size.width, height: size.height)
            .coordinateSpace(name: "patch3")
            .scaleEffect(scale, anchor: .topLeading)
            .frame(width: size.width * scale, height: size.height * scale, alignment: .topLeading)
            .frame(minWidth: geo.size.width, minHeight: geo.size.height)
        }.onChange(of: selected, initial: true) { _, id in
          if let id, !fit, drag == nil { reader.scrollTo(id, anchor: .center) }
        }.onChange(of: scale) { _, _ in
          if let selected, !fit, drag == nil { reader.scrollTo(selected, anchor: .center) }
        }
      }
    }
    .background {
      Canvas { ctx, size in
        for x in stride(from: 10.0, to: size.width, by: 21) {
          for y in stride(from: 10.0, to: size.height, by: 21) {
            ctx.fill(Path(ellipseIn: CGRect(x: x, y: y, width: 1.6, height: 1.6)), with: .color(skin.audioHint.opacity(0.17)))
          }
        }
      }.background(skin.base)
    }
  }

  private var surface: some View {
    let plan = layout
    let cables = plan.cables
    return ZStack(alignment: .topLeading) {
      Canvas { ctx, _ in
        for port in graph.ports {
          guard let cable = cables[port] else { continue }
          let source = graph.nodes.first { $0.id == graph.source(port) }
          let tint = source?.kind.tint(skin) ?? skin.audioTint
          ctx.stroke(cable.path, with: .color(.black.opacity(0.65)), lineWidth: 7)
          ctx.stroke(cable.path, with: .color(tint.opacity(bypass || source?.bypassed == true ? 0.4 : 1)), lineWidth: 4.5)
          ctx.translateBy(x: 0, y: -1)
          ctx.stroke(cable.path, with: .color(.white.opacity(0.4)), lineWidth: 0.85)
          ctx.translateBy(x: 0, y: 1)
        }
        if let pointer, let wiring {
          var path = Path()
          path.move(to: plan.outlet(wiring))
          path.addLine(to: pointer)
          ctx.stroke(path, with: .color(skin.audioTint), style: StrokeStyle(lineWidth: 2, dash: [6, 4]))
        }
      }.allowsHitTesting(false)
      terminal(true).position(x: 84, y: plan.size.height / 2)
      outlet(0)
      ForEach(graph.signalOrder) { node in
        let box = plan.frame(node)
        card(node).frame(width: box.width, height: box.height).id(node.id)
          .position(x: box.midX, y: box.midY)
        inlet(.init(target: node.id))
        if node.kind == .blend { inlet(.init(target: node.id, b: true)) }
        outlet(node.id)
      }
      terminal(false).position(x: plan.right + 60, y: plan.size.height / 2)
      inlet(.init(target: 0))
      ForEach(graph.ports, id: \.self) { port in
        if let wire = cables[port] {
          Button { insert(port) } label: {
            Image(systemName: "plus").font(.body.weight(.medium)).frame(width: 26, height: 26)
              .background(skin.panel, in: Circle()).overlay(Circle().stroke(skin.audioHint.opacity(0.65)))
              .frame(width: hitSize, height: hitSize).contentShape(Circle())
          }.buttonStyle(.plain)
            .help(tr("在此插入，长按或右键断开", "Insert here. Hold or secondary click to disconnect."))
            .accessibilityLabel(tr("插入效果", "Insert effect") + " · " + graph.name(graph.source(port) ?? -1) + " → " + graph.name(port))
            .contextMenu {
              Button(tr("在此插入", "Insert here")) { insert(port) }
              Button(tr("断开", "Disconnect")) { disconnect(port) }
            }.position(wire.handle)
        }
      }
    }
  }

  private func terminal(_ input: Bool) -> some View {
    VStack(spacing: 8) {
      Image(systemName: input ? "waveform" : "speaker.wave.2").font(.title).foregroundStyle(skin.audioTint)
      Text(input ? tr("输入", "Input") : tr("输出", "Output")).font(.headline)
    }.frame(width: 120, height: 94)
      .background(skin.panel, in: RoundedRectangle(cornerRadius: 20))
      .overlay(RoundedRectangle(cornerRadius: 20).stroke(skin.audioTint.opacity(0.55)))
  }

  private func socket(_ fill: Bool, _ chosen: Bool) -> some View {
    Circle().fill(AngularGradient(colors: [rgb(0x82818d), .white, rgb(0x666673),
      .white, rgb(0xb5b4c0), .white, rgb(0x82818d)], center: .center))
      .overlay(Circle().stroke(.black.opacity(0.54)))
      .overlay(Circle().fill(rgb(0x202032)).padding(3))
      .overlay(Circle().stroke(chosen ? skin.text : skin.audioTint, lineWidth: chosen ? 3 : 1.6).padding(4))
      .overlay(Circle().fill(fill ? skin.audioTint : Color.clear).padding(7))
      .shadow(color: .black.opacity(0.55), radius: 1, y: 1)
      .frame(width: 20, height: 20).frame(width: hitSize, height: hitSize).contentShape(Circle())
  }

  private func outlet(_ id: Int) -> some View {
    let select = {
      report("")
      wiring = wiring == id ? nil : id
    }
    return Button(action: select) { socket(true, wiring == id) }
      .buttonStyle(.plain).focusable()
      .onKeyPress(.return) { select(); return .handled }
      .accessibilityLabel(graph.name(id) + tr("，输出端口", ", outlet"))
      .accessibilityIdentifier("fx.out.\(id)")
      .simultaneousGesture(DragGesture(minimumDistance: 5, coordinateSpace: .named("patch3"))
        .onChanged { v in wiring = id; pointer = v.location }
        .onEnded { v in
          pointer = nil
          wiring = nil
          if let port = graph.ports.first(where: { near(layout.inlet($0), v.location) }) { connect(id, port) }
        })
      .position(layout.outlet(id))
  }

  private func near(_ p: CGPoint, _ q: CGPoint) -> Bool { hypot(p.x - q.x, p.y - q.y) < 22 }

  private func inlet(_ port: Port) -> some View {
    let source = graph.source(port) ?? -1
    let pick = {
      if let wiring { connect(wiring, port) }
      else if source != -1 { disconnect(port) }
      else { report(tr("先选择一个输出端口。", "Choose an outlet first.")) }
    }
    return Button(action: pick) { socket(source != -1, wiring != nil && source == -1) }
      .buttonStyle(.plain).focusable()
      .onKeyPress(.return) { pick(); return .handled }
      .accessibilityIdentifier("fx.in.\(port.target).\(port.b ? "b" : "a")")
      .accessibilityLabel(graph.name(port) + tr("，输入端口，", ", inlet, ") + graph.name(source))
      .help(wiring == nil ? tr("断开输入", "Disconnect inlet") : tr("连接", "Connect"))
      .position(layout.inlet(port))
  }

  private func card(_ node: FXGraph3.Node) -> some View {
    FXPedal3(face: FXPedalFace3(node: node), selected: selected == node.id, muted: bypass,
      select: { selected = node.id }, toggle: { toggle(node.id) },
      change: { adjust(node.id, $0, $1) }, adjusting: { adjusting(node.id, $0) })
      .contentShape(Rectangle()).onTapGesture { selected = node.id }
      .gesture(DragGesture(minimumDistance: 5, coordinateSpace: .named("patch3"))
        .onChanged { drag = (node.id, $0.translation) }
        .onEnded { v in
          let origin = layout.origin(node)
          let cables = FXBoardLayout3(graph: graph, drag: nil).cables
          drag = nil
          if let port = graph.ports.first(where: {
            guard let h = cables[$0]?.handle else { return false }
            return near(h, v.location)
          }) { move(node.id, port) } else { place(node.id, origin) }
        })
  }
}
#endif
