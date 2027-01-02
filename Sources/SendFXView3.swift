#if os(macOS)
  import SwiftUI
  // Compact send FX inspector for EQ and Compressor stages.
  struct SendFXView3: View {
    let title: String
    let destinations: String
    @Binding var fx: SendFX3
    let editable: Bool
    let drag: (Bool) -> Void
    let openGraph: () -> Void
    @Environment(\.studioSkin) private var skin
    @State private var dragging: SendStage3?
    init(
      title: String, destinations: String, fx: Binding<SendFX3>, editable: Bool,
      drag: @escaping (Bool) -> Void, openGraph: @escaping () -> Void
    ) {
      self.title = title
      self.destinations = destinations
      self._fx = fx
      self.editable = editable
      self.drag = drag
      self.openGraph = openGraph
    }
    private var stages: [SendStage3] {
      fx.order.reduce(into: []) { if !$0.contains($1), $0.count < 2 { $0.append($1) } }
    }
    private var missing: [SendStage3] { SendStage3.allCases.filter { !stages.contains($0) } }
    var body: some View {
      ScrollView {
        VStack(alignment: .leading, spacing: 8) {
          headerBar
          warningBar
          orderBar
          if !editable {
            Text(tr("运行中可调参数或旁通，停止后可增删和排序", "Live mode locks add, remove, and reorder")).font(.caption2)
              .foregroundStyle(skin.audioHint).fixedSize(horizontal: false, vertical: true)
          }
          if let graph = fx.graph {
            Text(graph.summary(!StudioLanguage.shared.english)).font(.callout)
              .foregroundStyle(skin.text).fixedSize(horizontal: false, vertical: true)
              .frame(maxWidth: .infinity, alignment: .leading).padding(10)
              .background(skin.audioSurface, in: RoundedRectangle(cornerRadius: 10))
          } else if stages.isEmpty {
            Text(tr("未添加效果器，点击上方添加", "No processors active. Add EQ or Compressor above.")).font(.caption)
              .foregroundStyle(skin.audioHint).frame(maxWidth: .infinity, alignment: .leading).padding(10)
              .background(skin.audioSurface, in: RoundedRectangle(cornerRadius: 10))
          } else {
            ForEach(Array(stages.enumerated()), id: \.element) { i, s in stageCard(s, idx: i) }.opacity(
              fx.bypass ? 0.55 : 1)
          }
        }.padding(12)
      }.frame(width: 342, height: CGFloat((stages.isEmpty ? 182 : stages.count == 1 ? 262 : 359) + (editable ? 0 : 30))).background(skin.panel)
        .tint(skin.audioTint).onDisappear {
          dragging = nil
          drag(false)
        }
    }
    private var headerBar: some View {
      HStack(spacing: 6) {
        Text(title).font(.headline).foregroundStyle(skin.text).lineLimit(1)
        Spacer(minLength: 4)
        pill(fx.bypass ? tr("已旁通", "Bypassed") : tr("旁通", "Bypass"), "power", fx.bypass) {
          fx.bypass.toggle()
        }.accessibilityLabel(title + " · " + tr("旁通", "Bypass")).accessibilityValue(
          fx.bypass ? tr("开启", "On") : tr("关闭", "Off"))
      }
    }
    private var warningBar: some View {
      HStack(alignment: .top, spacing: 6) {
        Image(systemName: "exclamationmark.triangle.fill").font(.caption2).foregroundStyle(skin.accent)
        Text(destinations.isEmpty ? tr("暂无生效发送目标", "No active send destinations") : destinations).font(
          .caption2
        ).foregroundStyle(skin.audioHint).fixedSize(horizontal: false, vertical: true)
      }.padding(.horizontal, 8).padding(.vertical, 5).frame(maxWidth: .infinity, alignment: .leading)
        .background(skin.audioSurface.opacity(0.75), in: RoundedRectangle(cornerRadius: 8))
    }
    private var orderBar: some View {
      HStack(spacing: 6) {
        if fx.graph == nil {
          ForEach(missing, id: \.self) { s in
            pill(name(s), "plus", false, !editable) { if editable { fx.order = stages + [s] } }
              .accessibilityIdentifier(s == .eq ? "send.fx.eq" : "send.fx.compressor").accessibilityLabel(
                tr("添加", "Add") + " " + name(s))
          }
        }
        if stages.count == 2 {
          pill(tr("交换", "Swap"), "arrow.up.arrow.down", false, !editable, swap).accessibilityIdentifier(
            "send.fx.swap"
          ).accessibilityLabel(tr("交换效果器顺序", "Swap processor order"))
        }
        Spacer(minLength: 0)
        pill(tr("效果图", "Graph"), "point.3.connected.trianglepath.dotted", true, false, openGraph)
          .accessibilityIdentifier("send.fx.graph")
          .accessibilityLabel(tr("打开效果图", "Open Graph") + " · " + title)
      }
    }
    private func stageCard(_ stage: SendStage3, idx: Int) -> some View {
      let off = stage == .eq ? fx.eqOff : fx.compOff
      let label = name(stage)
      let canDrag = editable && stages.count == 2
      return VStack(alignment: .leading, spacing: 6) {
        HStack(spacing: 6) {
          Image(systemName: "line.3.horizontal").font(.caption).foregroundStyle(
            canDrag ? skin.audioHint : skin.audioHint.opacity(0.35)
          ).frame(width: 20, height: 20).contentShape(Rectangle()).accessibilityLabel(
            tr("拖动排序", "Drag to reorder")
          )
          .gesture(
            DragGesture(minimumDistance: 4, coordinateSpace: .local).onChanged { _ in
              if canDrag { dragging = stage }
            }.onEnded { v in
              dragging = nil
              if canDrag, (idx == 0 && v.translation.height > 20) || (idx == 1 && v.translation.height < -20)
              {
                swap()
              }
            })
          Text(label).font(.subheadline.weight(.semibold)).foregroundStyle(skin.text).lineLimit(1)
          Spacer(minLength: 4)
          pill(off ? tr("已旁通", "Off") : tr("启用", "On"), nil, off) {
            if stage == .eq { fx.eqOff.toggle() } else { fx.compOff.toggle() }
          }.accessibilityLabel(label + " " + tr("旁通", "Bypass")).accessibilityValue(
            off ? tr("已旁通", "Bypassed") : tr("启用", "Active"))
          pill("", "xmark", false, !editable) { if editable { remove(stage) } }.accessibilityLabel(
            tr("移除", "Remove") + " " + label)
        }
        Group {
          if stage == .eq {
            row(tr("低频", "Low"), $fx.low, -12...12, fmt(fx.low, "%+.1f dB"))
            row(tr("中频", "Mid"), $fx.mid, -12...12, fmt(fx.mid, "%+.1f dB"))
            row(tr("高频", "High"), $fx.high, -12...12, fmt(fx.high, "%+.1f dB"))
          } else {
            row(tr("阈值", "Threshold"), $fx.threshold, -60...0, fmt(fx.threshold, "%.0f dB"))
            row(tr("比率", "Ratio"), $fx.ratio, 1...12, fmt(fx.ratio, "%.1f:1"))
            row(tr("启动", "Attack"), $fx.attack, 1...100, fmt(fx.attack, "%.0f ms"))
            row(tr("释放", "Release"), $fx.release, 20...800, fmt(fx.release, "%.0f ms"))
          }
        }.opacity(off ? 0.5 : 1)
      }.padding(10).background(skin.audioSurface, in: RoundedRectangle(cornerRadius: 10)).overlay {
        RoundedRectangle(cornerRadius: 10).stroke(
          dragging == stage ? skin.audioTint : skin.audioHint.opacity(0.18),
          lineWidth: dragging == stage ? 1.5 : 1)
      }
    }
    private func row(_ label: String, _ value: Binding<Double>, _ range: ClosedRange<Double>, _ text: String)
      -> some View
    {
      HStack(spacing: 6) {
        Text(label).font(.caption).foregroundStyle(skin.text).lineLimit(1).minimumScaleFactor(0.85).frame(
          width: 64, alignment: .leading)
        Slider(value: value, in: range, onEditingChanged: drag).controlSize(.small).accessibilityLabel(label)
          .accessibilityValue(text)
        Text(text).font(.caption.monospacedDigit()).foregroundStyle(skin.audioHint).lineLimit(1).frame(
          width: 56, alignment: .trailing)
      }
    }
    private func pill(
      _ label: String, _ icon: String? = nil, _ active: Bool = false, _ disabled: Bool = false,
      _ action: @escaping () -> Void
    ) -> some View {
      Button(action: action) {
        HStack(spacing: 4) {
          if let icon { Image(systemName: icon).font(.caption2) }
          if !label.isEmpty { Text(label).font(.caption.weight(.medium)).lineLimit(1) }
        }.padding(.horizontal, label.isEmpty ? 6 : 8).padding(.vertical, 4).foregroundStyle(skin.text)
          .background(
            (active ? skin.accent : skin.audioTint).opacity(active ? 0.32 : 0.2),
            in: RoundedRectangle(cornerRadius: 7)
          ).overlay {
            RoundedRectangle(cornerRadius: 7).stroke(
              (active ? skin.accent : skin.audioTint).opacity(0.45), lineWidth: 0.8)
          }
      }.buttonStyle(.plain).disabled(disabled).opacity(disabled ? 0.4 : 1)
    }
    private func remove(_ stage: SendStage3) {
      var next = fx
      next.order.removeAll { $0 == stage }
      if stage == .eq {
        next.eqOff = false
        next.low = 0
        next.mid = 0
        next.high = 0
      } else {
        let neutral = SendFX3()
        next.compOff = false
        next.threshold = neutral.threshold
        next.ratio = neutral.ratio
        next.attack = neutral.attack
        next.release = neutral.release
      }
      fx = next
    }
    private func swap() { if editable, stages.count == 2 { fx.order = [stages[1], stages[0]] } }
    private func name(_ s: SendStage3) -> String { s == .eq ? tr("均衡器", "EQ") : tr("压缩器", "Compressor") }
    private func fmt(_ v: Double, _ f: String) -> String {
      String(format: f, abs(v) < (f.contains(".0") ? 0.5 : 0.05) ? 0 : v)
    }
  }
#endif
