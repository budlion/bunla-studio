import SwiftUI

struct FXCompactTool3: ButtonStyle {
  @Environment(\.studioSkin) private var skin
  @Environment(\.isEnabled) private var enabled
  @Environment(\.accessibilityReduceMotion) private var reduce
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.body.weight(.semibold))
      .foregroundStyle(skin.audioTint)
      .frame(width: 36, height: 36)
      .background(skin.audioTint.opacity(configuration.isPressed ? 0.26 : 0.1), in: Circle())
      .scaleEffect(configuration.isPressed && !reduce ? 0.92 : 1)
      .opacity(enabled ? 1 : 0.35)
      .frame(minWidth: 44, minHeight: 44).contentShape(Circle())
  }
}

/// Every socket remains reachable by name at any zoom. Replacing a connection is
/// one transaction, so a cycle or duplicate branch cannot lose the previous wire.
struct FXConnections3: View {
  let graph: FXGraph3
  let assign: (Int, FXGraph3.Port) -> Void
  let warning: String
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    VStack(spacing: 12) {
      HStack {
        Text(tr("按名称接线", "Wire by name")).font(.headline)
        Spacer()
        Button(tr("完成", "Done")) { dismiss() }
      }
      if !warning.isEmpty { Text(warning).font(.callout).foregroundStyle(.orange) }
      ScrollView {
        VStack(spacing: 0) {
          ForEach(graph.ports, id: \.self) { port in
            HStack {
              Text(graph.name(port)).font(.headline)
              Spacer()
              let current = graph.source(port) ?? -1
              Menu {
                Button(tr("断开", "Disconnect")) { assign(-1, port) }.disabled(current == -1)
                Button(graph.name(0)) { assign(0, port) }.disabled(current == 0)
                ForEach(graph.signalOrder.filter { $0.id != port.target }) { node in
                  Button(node.label) { assign(node.id, port) }.disabled(current == node.id)
                }
              } label: {
                Label(graph.name(current), systemImage: "arrow.right.to.line")
              }.accessibilityLabel(graph.name(port)).accessibilityValue(graph.name(current))
            }.frame(minHeight: 48)
            Divider()
          }
        }
      }
    }.padding().labelStyle(.titleAndIcon).buttonStyle(.automatic)
    #if os(macOS)
    .frame(width: 430, height: 420)
    #endif
  }
}
