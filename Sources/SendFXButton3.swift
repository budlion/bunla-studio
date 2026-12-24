#if os(macOS)
import SwiftUI

/// Both entry points follow the live patch, including changes made by undo.
struct SendFXButton3: View {
  @ObservedObject var session: LoopSession3
  let cable: LoopCable3
  var onWire = false
  @Environment(\.studioSkin) private var skin
  @State private var showing = false

  private var wire: LoopCable3? { session.graph.cables.first { $0.id == cable.id } }
  private var value: Binding<SendFX3> {
    Binding(get: { wire?.fx ?? SendFX3() }, set: { new in
      session.edit { $0.graph.setFX(new, for: cable) }
    })
  }
  private var title: String {
    let paired = session.graph.cables.contains { $0.sameSend(as: cable) && $0.id != cable.id }
    let name = paired ? session.sourceTitle(cable.source) + " · L/R"
      : cable.source.inputIndex == nil ? session.label(cable.source) : session.sourceTitle(cable.source)
    return name + " → " + (bus?.displayName ?? "")
  }
  private var bus: LoopBus3? { session.graph.buses.first { $0.id == cable.bus } }
  private var destinations: String {
    guard let bus else { return "" }
    var uses = [String]()
    if bus.record { uses.append(tr("录音将包含效果", "Effects will be recorded")) }
    if bus.monitor { uses.append(tr("监听", "Monitor")) }
    if session.sharedBus == bus.id { uses.append(tr("虚拟发送", "Virtual send")) }
    return uses.joined(separator: " · ")
  }
  var body: some View {
    let settings = wire?.fx
    let off = settings?.bypass == true
    let state = off ? tr("已旁通", "Bypassed") : settings == nil ? tr("无效果", "Dry") : tr("已启用", "Active")
    let caption = settings.map { "FX · \($0.graph?.nodes.count ?? $0.order.count)" } ?? "+ FX"
    HStack(spacing: 0) {
      Button {
        session.selected = cable.id
        showing = true
      } label: {
        Text(caption).font(.system(size: 11, weight: .bold, design: .rounded))
          .strikethrough(off).padding(.horizontal, 8).frame(height: 26).contentShape(Capsule())
      }
      .accessibilityIdentifier(onWire ? "send.fx.wire" : "send.fx.open")
      .accessibilityLabel(title + " · " + caption + " · " + state)
      .help(title + " · " + state)
      .popover(isPresented: $showing, arrowEdge: .bottom) {
        SendFXView3(title: title, destinations: destinations, fx: value,
          editable: session.readyToEdit, drag: session.drag) {
            guard let wire else { return }
            let name = title, scope = destinations
            showing = false
            // Let the transient popover return presentation to the host.
            DispatchQueue.main.async { session.openSendEditor(wire, title: name, scope: scope) }
          }
          .disabled(!session.canMix).environment(\.studioSkin, skin)
      }
      if settings != nil {
        Button { value.wrappedValue.bypass.toggle() } label: {
          Image(systemName: "power").font(.system(size: 11, weight: .bold))
            .frame(width: 22, height: 22).background(skin.audioSurface, in: Circle())
            .foregroundStyle(off ? skin.audioHint : skin.audioTint)
        }
        .accessibilityIdentifier(onWire ? "send.fx.power" : "send.fx.rowPower")
        .accessibilityLabel(title + " · " + (off ? tr("启用效果", "Enable effects") : tr("旁通效果", "Bypass effects")))
        .help(off ? tr("启用效果", "Enable effects") : tr("旁通效果", "Bypass effects"))
        .padding(.trailing, 2)
      }
    }
    .fixedSize().buttonStyle(.plain)
    .foregroundStyle(off ? skin.audioHint : skin.onAccent)
    .background(off ? skin.panel : skin.audioTint, in: Capsule())
    .overlay { Capsule().stroke(skin.audioHint.opacity(0.4)) }
    .disabled(!session.canMix)
  }
}

/// Keep the sheet on the workspace, outside a popover or temporary wire badge.
struct SendFXSheet3: View {
  @ObservedObject var session: LoopSession3
  let editor: LoopSession3.SendEditor

  var body: some View {
    let fx = session.graph.cables.first { $0.id == editor.cable.id }?.fx ?? SendFX3()
    let available = session.sendEditorAvailable(editor.id)
    let scope = available ? editor.scope : tr("请检查音源和接线后重新打开效果图。",
      "Check the source and routing, then reopen Graph.")
    FXGraphEditor3(title: editor.title, scope: scope, draftKey: editor.draftKey,
      graph: fx.editorGraph, bypassed: fx.bypass,
      canApplyTopology: session.readyToEdit && available) { graph, bypassed, forward in
        session.applySendGraph(graph, bypassed: bypassed, editor: editor.id, forward: forward)
      }
  }
}
#endif
