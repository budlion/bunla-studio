#if os(macOS)
import SwiftUI

/// A send owns one common insert and up to two independent pre-inserts.
/// Resolve siblings by destination as well as source, never by row order.
struct SendBoardAccess3 {
  let anchor: LoopCable3
  let members: [LoopCable3]
  let title: String
  let destinations: String

  @MainActor init(_ wire: LoopCable3, session: LoopSession3) {
    anchor = wire
    members = session.graph.cables.filter { $0.sameSend(as: wire) }
    let bus = session.graph.buses.first { $0.id == wire.bus }
    title = session.sourceTitle(wire.source) + " → " + (bus?.displayName ?? "")
    var uses = [String]()
    if bus?.record == true { uses.append(tr("录音将包含效果", "Effects will be recorded")) }
    if bus?.monitor == true { uses.append(tr("监听", "Monitor")) }
    if session.sharedBus == wire.bus { uses.append(tr("虚拟发送", "Virtual send")) }
    destinations = uses.joined(separator: " · ")
  }

  var stereoSource: Bool { anchor.source.inputIndex == nil }
  func target(_ channel: FXChannel3) -> LoopCable3? {
    channel == .stereo ? anchor : members.first { $0.supportsFX(channel) }
  }

  @MainActor func open(_ channel: FXChannel3, in session: LoopSession3) {
    guard let wire = target(channel) else { return }
    let label = stereoSource ? channel.name + " · " + title : title
    session.openSendEditor(wire, title: label, scope: destinations, channel: channel)
  }
}

struct SendBoards3: View {
  let access: SendBoardAccess3
  var selected: FXChannel3?
  let open: (FXChannel3) -> Void

  var body: some View {
    FXChannelStrip3(count: { channel in
      guard let cable = access.target(channel) else { return -1 }
      return cable.sendFX(channel).editorGraph.nodes.count
    }, bypassed: { channel in
      access.target(channel)?.sendFX(channel).bypass == true
    }, open: open, selected: selected)
  }
}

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
  var body: some View {
    let access = SendBoardAccess3(wire ?? cable, session: session)
    let title = access.title
    let settings = wire?.fx
    let off = settings?.bypass == true
    let sides = access.members.filter { $0.sideFX != nil }
    let hasFX = settings != nil || !sides.isEmpty
    let active = (settings != nil && !off) || sides.contains { $0.sideFX?.bypassed == false }
    let state = !hasFX ? tr("无效果", "Dry") : active ? tr("已启用", "Active") : tr("已旁通", "Bypassed")
    let count = (settings?.editorGraph.nodes.count ?? 0) + sides.reduce(0) { $0 + ($1.sideFX?.graph.nodes.count ?? 0) }
    let caption = hasFX ? "FX · "+String(count) : "+ FX"
    let dim = hasFX && !active
    HStack(spacing: 0) {
      Button {
        session.selected = cable.id
        showing = true
      } label: {
        Text(caption).font(.system(size: 11, weight: .bold, design: .rounded))
          .strikethrough(dim).padding(.horizontal, 8).frame(height: 26).contentShape(Capsule())
      }
      .accessibilityIdentifier(onWire ? "send.fx.wire" : "send.fx.open")
      .accessibilityLabel(title + " · " + caption + " · " + state)
      .help(title + " · " + state)
      .popover(isPresented: $showing, arrowEdge: .bottom) {
        VStack(spacing: 0) {
          if access.stereoSource {
            let focus: FXChannel3? = session.selected == cable.id ? (cable.supportsFX(.left) ? .left : .right) : nil
            Text(title).font(.headline).lineLimit(1).truncationMode(.middle)
              .frame(maxWidth: .infinity, alignment: .leading).padding([.top, .horizontal], 12)
            SendBoards3(access: access, selected: focus) { channel in
              showing = false
              DispatchQueue.main.async { access.open(channel, in: session) }
            }.padding(12)
            Divider()
          }
          SendFXView3(title: access.stereoSource ? tr("统一效果", "Stereo effects") : title,
            destinations: access.destinations, fx: value, editable: session.readyToEdit, drag: session.drag) {
              showing = false
              DispatchQueue.main.async { access.open(.stereo, in: session) }
            }
        }.frame(width: 342).foregroundStyle(skin.text).background(skin.panel)
          .disabled(!session.canMix).environment(\.studioSkin, skin)
      }
      if settings != nil && sides.isEmpty {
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
    .foregroundStyle(dim ? skin.audioHint : skin.onAccent)
    .background(dim ? skin.panel : skin.audioTint, in: Capsule())
    .overlay { Capsule().stroke(skin.audioHint.opacity(0.4)) }
    .disabled(!session.canMix)
  }
}

/// Keep the sheet on the workspace, outside a popover or temporary wire badge.
struct SendFXSheet3: View {
  @ObservedObject var session: LoopSession3
  let editor: LoopSession3.SendEditor

  var body: some View {
    let fx = session.graph.cables.first { $0.id == editor.cable.id }?.sendFX(editor.channel) ?? SendFX3()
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
