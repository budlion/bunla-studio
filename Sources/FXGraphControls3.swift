#if os(macOS) || os(iOS)
import SwiftUI

#if os(iOS)
extension StudioSkin {
  var audioSurface: LinearGradient {
    LinearGradient(colors: [panel, base], startPoint: .topLeading, endPoint: .bottomTrailing)
  }
  var audioTint: Color { track(2) }
  var audioHint: Color { muted.opacity(isLight ? 1 : 0.76) }
}
#endif

extension FXGraph3 {
  func summary(_ chinese: Bool) -> String {
    let count = nodes.count
    return chinese ? "\(count) 个节点" : (count == 1 ? "1 node" : "\(count) nodes")
  }

  /// Reserve the full enclosure of each pedal. Center short branches vertically
  /// and leave room between columns for two sockets and an insertion button.
  private var automaticFrames: [Int: CGRect] {
    var layers = [0: 0], columns = [[Node]]()
    for node in signalOrder {
      let layer = max(layers[node.a] ?? 0, layers[node.b] ?? 0)
      if layer == columns.count { columns.append([]) }
      columns[layer].append(node)
      layers[node.id] = layer + 1
    }
    let heights = columns.map { $0.reduce(CGFloat(-68)) { $0 + $1.kind.pedalSize.height + 68 } }
    let height = heights.max() ?? 0
    var frames = [Int: CGRect]()
    var x: CGFloat = 220
    for (column, span) in zip(columns, heights) {
      let width = column.map { $0.kind.pedalSize.width }.max() ?? 0
      var y = 48 + (height - span) / 2
      for node in column {
        let size = node.kind.pedalSize
        let point = CGPoint(x: x + (width - size.width) / 2, y: y)
        frames[node.id] = CGRect(origin: point, size: size)
        y += size.height + 68
      }
      x += width + 76
    }
    return frames
  }

  // Older boards may have no coordinates, or use a shorter input strip.
  // Reflow the display without rewriting the shared preset on load or export.
  private var needsNativeLayout: Bool { nodes.contains { $0.x < 220 || $0.y < 48 } }
  var nativeLayout: Self {
    guard needsNativeLayout else { return self }
    var display = self
    display.arrange()
    return display
  }

  /// Insertions and replacements retain hand-placed pedals. An explicit Arrange
  /// starts fresh. Wiring, parameter values and the order of storage never change.
  mutating func arrange(preserving old: FXGraph3? = nil) {
    let automatic = automaticFrames
    var placed = [Int: CGRect]()
    func overlaps(_ box: CGRect) -> Bool {
      placed.values.contains { $0.insetBy(dx: -64, dy: -48).intersects(box) }
    }
    if let old, !old.needsNativeLayout {
      let previous = old.automaticFrames
      for node in old.signalOrder {
        guard let size = automatic[node.id]?.size else { continue }
        let point = CGPoint(x: node.x, y: node.y)
        guard point != .zero, point != previous[node.id]?.origin else { continue }
        let box = CGRect(origin: point, size: size)
        if !overlaps(box) { placed[node.id] = box }
      }
    }
    for node in signalOrder where placed[node.id] == nil {
      guard var box = automatic[node.id] else { continue }
      let edge = max(placed[node.a]?.maxX ?? 0, placed[node.b]?.maxX ?? 0)
      if edge + 76 <= 6000 { box.origin.x = max(box.minX, edge + 76) }
      if overlaps(box) {
        box.origin.y = 48
        for other in placed.values.sorted(by: { $0.minY < $1.minY }) {
          if other.insetBy(dx: -64, dy: -48).intersects(box) { box.origin.y = other.maxY + 68 }
        }
        if box.minY > 6000 { arrange(); return }
      }
      placed[node.id] = box
    }
    for i in nodes.indices {
      guard let frame = placed[nodes[i].id] else { continue }
      nodes[i].x = frame.minX
      nodes[i].y = frame.minY
    }
  }

  func name(_ id: Int) -> String {
    if id == 0 { return tr("输入", "Input") }
    guard let node = nodes.first(where: { $0.id == id }) else { return tr("未连接", "Open") }
    return node.label
  }

  func name(_ port: Port) -> String {
    if port.target == 0 { return tr("输出", "Output") }
    return name(port.target) + (port.b ? " B" : " A")
  }
}

extension FXGraph3.Issue {
  var message: String {
    switch self {
    case .limit: return tr("每张图最多 16 个节点，添加并行路径需要两个空位。", "Up to 16 nodes. A parallel path needs two free slots.")
    case .cycle: return tr("这条接线会产生反馈回路。", "This connection would create a feedback loop.")
    case .duplicate: return tr("这条线路已经连接。", "This path is already connected.")
    case .occupied: return tr("输入已有接线。请先断开，或使用混合节点。", "Input in use. Disconnect it first or add a Blend.")
    case .incomplete: return tr("请连接空端口，再应用。", "Connect the open ports before applying.")
    case .orphan: return tr("请将所有节点接入输出，或删除未使用的节点。", "Route every node to the output or remove unused nodes.")
    case .ambiguous: return tr("请先断开支路，再重新接线。", "Disconnect the branch first, then reconnect it.")
    case .invalid: return tr("接线或参数无效。", "Invalid connection or control value.")
    }
  }
}

extension FXGraph3.Kind {
  var pedalSize: CGSize {
    switch self {
    case .amp: return CGSize(width: 264, height: 242)
    case .fuzz: return CGSize(width: 220, height: 220)
    case .wah: return CGSize(width: 138, height: 272)
    case .eq: return CGSize(width: 172, height: 246)
    case .gate: return CGSize(width: 152, height: 214)
    case .compressor: return CGSize(width: 244, height: 198)
    case .overdrive: return CGSize(width: 178, height: 242)
    case .distortion: return CGSize(width: 174, height: 236)
    case .chorus: return CGSize(width: 188, height: 224)
    case .flanger: return CGSize(width: 174, height: 238)
    case .tremolo: return CGSize(width: 184, height: 224)
    case .delay: return CGSize(width: 220, height: 212)
    case .reverb: return CGSize(width: 186, height: 252)
    case .blend: return CGSize(width: 142, height: 186)
    }
  }

  func title(_ english: Bool) -> String {
    switch self {
    case .blend: return english ? "Blend" : "混合"
    case .compressor: return english ? "Compressor" : "压缩器"
    case .eq: return english ? "Equalizer" : "均衡器"
    default: return EffectKind(rawValue: rawValue)?.title(english) ?? rawValue
    }
  }
  var label: String { title(StudioLanguage.shared.english) }
  var symbol: String {
    switch self {
    case .blend: return "arrow.triangle.merge"
    case .eq: return "slider.horizontal.3"
    case .compressor: return "arrow.down.right.and.arrow.up.left"
    case .gate: return "rectangle.split.2x1"
    case .amp: return "hifispeaker.fill"
    case .delay, .reverb: return "dot.radiowaves.right"
    case .tremolo, .wah, .flanger, .chorus: return "waveform.path"
    default: return "bolt.fill"
    }
  }
  func tint(_ skin: StudioSkin) -> Color {
    switch self {
    case .eq, .gate: return skin.track(1)
    case .compressor, .distortion, .overdrive, .amp, .fuzz: return skin.track(3)
    case .blend: return skin.audioTint
    default: return skin.track(0)
    }
  }
  var labels: [String] {
    switch self {
    case .blend: return [tr("混合比例", "Blend")]
    case .compressor: return [tr("阈值", "Threshold"), tr("比率", "Ratio"), tr("起音", "Attack"), tr("释放", "Release")]
    default: return EffectKind(rawValue: rawValue)?.labels(StudioLanguage.shared.english) ?? []
    }
  }
}

extension FXGraph3.Node {
  var label: String { kind.label + " \(id)" }
  func value(_ i: Int) -> String {
    switch kind {
    case .blend:
      let b = Int((values[0] * 100).rounded())
      return "A \(100 - b)%  ·  B \(b)%"
    case .eq: return String(format: "%+.1f dB", values[i])
    case .compressor:
      return String(format: ["%.1f dB", "%.1f:1", "%.0f ms", "%.0f ms"][i], values[i])
    default: return EffectKind(rawValue: kind.rawValue)?.display(i, values[i]) ?? ""
    }
  }
}

struct FXPalette3: View {
  let replace: Bool
  let choose: (FXGraph3.Kind) -> Void
  @State private var query = ""
  @Environment(\.studioSkin) private var skin
  @FocusState private var focus: Bool
  private var matches: [FXGraph3.Kind] {
    FXGraph3.Kind.allCases.filter {
      (!replace || $0 != .blend) && (query.isEmpty ||
        ($0.title(true) + " " + $0.title(false) + " " + $0.rawValue).localizedCaseInsensitiveContains(query))
    }
  }

  var body: some View {
    VStack(spacing: 10) {
      TextField(tr("搜索效果器", "Search effects"), text: $query)
        .textFieldStyle(.roundedBorder).focused($focus).focusedValue(\.nativeText3, true)
        .onSubmit { if let first = matches.first { choose(first) } }
      if matches.isEmpty { Text(tr("没有匹配的效果器", "No matching effects")).foregroundStyle(skin.audioHint) }
      LazyVGrid(columns: [.init(.flexible()), .init(.flexible())]) {
        ForEach(matches, id: \.self) { kind in
          Button {
            choose(kind)
          } label: {
            Label(kind.label, systemImage: kind.symbol).frame(maxWidth: .infinity, alignment: .leading)
              .padding(9)
              #if os(iOS)
              .frame(minHeight: 44)
              #endif
              .background(kind.tint(skin).opacity(0.14), in: RoundedRectangle(cornerRadius: 10))
          }.buttonStyle(.plain).accessibilityIdentifier("fx.add." + kind.rawValue)
        }
      }
    }.padding(14).labelStyle(.titleAndIcon)
    #if os(macOS)
    .frame(width: 352).onAppear { focus = true }
    #endif
  }
}
#endif
