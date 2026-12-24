#if os(macOS)
import SwiftUI

/// A kept draft never activates itself. Discard stale drafts when another editor
/// changes the rack. Scope this short lived cache to a single process.
@MainActor private enum FXDrafts3 {
  static var entries: [String: FXRevision3] = [:]
  static func store(_ value: FXRevision3, for key: String) {
    if entries.count >= 32, let oldest = entries.keys.first { entries[oldest] = nil }
    entries[key] = value
  }
}

struct FXPatch3: Equatable {
  var graph: FXGraph3
  var bypass: Bool
}
struct FXRevision3: Equatable {
  var live, draft: FXPatch3
  var dirty: Bool { live != draft }
  var structural: Bool { !live.graph.sameTopology(as: draft.graph) }
}

/// No draft is handed to the audio owner until valid. Treat a slider drag as
/// one gesture and use separate history steps for editing and committing.
struct FXHistory3 {
  var current: FXRevision3
  var past = [FXRevision3](), future = [FXRevision3]()
  var generation = 0

  mutating func accept(_ next: FXRevision3, forward: Bool? = nil) {
    guard next != current else { return }
    if forward == false {
      past.removeLast()
      future.append(current)
    } else {
      if forward == true { future.removeLast() } else { future.removeAll() }
      past.append(current)
      if past.count > 40 { past.removeFirst() }
    }
    generation += 1
    current = next
  }
}

struct FXGraphEditor3: View {
  typealias Port = FXGraph3.Port
  typealias Kind = FXGraph3.Kind
  let title, scope, draftKey: String
  let canApplyTopology: Bool
  let apply: (FXGraph3, Bool, Bool?) -> Bool
  @Environment(\.dismiss) private var dismiss
  @Environment(\.studioSkin) private var skin
  @State private var history: FXHistory3
  @State private var selected: Int?
  @State private var wiring: Int?
  @State private var palette = false
  @State private var insertion: Port?
  @State private var replacing: Int?
  @State private var closePrompt = false
  @State private var warning = ""
  @State private var zoom = 1.0
  @State private var fit = true
  @State private var gesture: FXPatch3?
  @State private var alive = false
  private var draft: FXPatch3 { gesture ?? history.current.draft }
  private var graph: FXGraph3 { draft.graph }
  private var chosen: FXGraph3.Node? { graph.nodes.first { $0.id == selected } }
  private var locked: Bool { history.current.structural && !canApplyTopology }

  init(title: String, scope: String, draftKey: String, graph: FXGraph3, bypassed: Bool,
       canApplyTopology: Bool, apply: @escaping (FXGraph3, Bool, Bool?) -> Bool) {
    self.title = title
    self.scope = scope
    self.draftKey = draftKey
    self.canApplyTopology = canApplyTopology
    self.apply = apply
    var arranged = graph
    if graph.nodes.contains(where: { $0.x == 0 && $0.y == 0 }) { arranged.arrange() }
    let base = FXPatch3(graph: arranged, bypass: bypassed)
    let kept = FXDrafts3.entries[draftKey]
    let value = FXRevision3(live: base, draft: kept?.live == base ? kept!.draft : base)
    _history = State(initialValue: FXHistory3(current: value))
    _selected = State(initialValue: value.draft.graph.signalOrder.first?.id)
  }

  private func allowed(_ revision: FXRevision3?) -> Bool {
    guard let revision, gesture == nil else { return false }
    return canApplyTopology || history.current.live.graph.sameTopology(as: revision.live.graph)
  }

  private func install(_ revision: FXRevision3, forward: Bool? = nil) {
    if history.current.live != revision.live {
      let next = revision.live
      guard allowed(revision), next.graph.valid, apply(next.graph, next.bypass, forward) else {
        warning = tr("未能应用。请检查录音、音源和设置，原线路已保留。",
          "Couldn’t apply. Check capture, source and settings. The previous path is intact.")
        return
      }
    }
    history.accept(revision, forward: forward)
    warning = ""
    wiring = nil
    if chosen == nil { selected = graph.signalOrder.first?.id }
  }

  private func edit(live: Bool = false, _ change: (inout FXPatch3) throws -> Void) {
    var next = history.current
    do {
      try change(&next.draft)
      if next.draft.graph.nodes.isEmpty { next.draft.bypass = false }
      if live && !history.current.dirty && !next.structural { next.live = next.draft }
      install(next)
    } catch let issue as FXGraph3.Issue {
      warning = issue.message
    } catch { warning = FXGraph3.Issue.invalid.message }
  }

  private func step(_ redo: Bool) {
    if let next = redo ? history.future.last : history.past.last, allowed(next) {
      install(next, forward: redo)
    }
  }
  private var command: EditTarget3 {
    let revision = history.generation
    return EditTarget3(undoTitle: tr("撤销效果图编辑", "Undo graph edit"), redoTitle: tr("重做效果图编辑", "Redo graph edit"),
      canUndo: allowed(history.past.last), canRedo: allowed(history.future.last),
      step: { if alive && revision == history.generation { step($0) } })
  }

  private func close() {
    if history.current.dirty { closePrompt = true }
    else { FXDrafts3.entries[draftKey] = nil; dismiss() }
  }

  private func showPalette(_ port: Port?, replace: Int? = nil) {
    replacing = replace
    insertion = port
    palette = true
  }

  private func insert(_ kind: Kind) {
    palette = false
    edit { patch in
      let old = patch.graph
      if let replacing { try patch.graph.replace(replacing, with: kind) }
      else if let insertion {
        selected = try patch.graph.insert(kind, at: insertion)
      } else {
        selected = try patch.graph.add(kind)
      }
      patch.graph.arrange(preserving: old)
    }
  }

  private func toggle(_ id: Int) {
    edit(live: true) { patch in
      if let i = patch.graph.nodes.firstIndex(where: { $0.id == id }) {
        patch.graph.nodes[i].bypassed.toggle()
      }
    }
  }

  private func remove(_ id: Int) { edit { try $0.graph.remove(id) } }

  private var notice: String {
    if !warning.isEmpty { return warning }
    if let wiring { return graph.name(wiring) + tr(" → 选择输入端口，Esc 取消", " → Choose an inlet. Esc cancels.") }
    if let issue = graph.issue { return issue.message }
    if locked { return tr("连接已锁定。请在停止录音或路由后应用草稿。", "Connections locked. Stop capture or routing to apply this draft.") }
    if history.current.dirty { return tr("正在编辑草稿，当前声音保持不变。", "Editing a draft. The active path is unchanged.") }
    return tr("点线上的 + 插入效果。从输出端口拖到输入端口，或依次点选。", "Use + on a cable to insert. Drag between ports or click them in order.")
  }

  var body: some View {
    VStack(spacing: 0) {
      toolbar
      Divider()
      board
      Text(notice).font(.callout)
        .foregroundStyle(warning.isEmpty && graph.issue == nil && !locked ? skin.audioHint : skin.track(3))
        .padding(.horizontal).padding(.vertical, 8).accessibilityIdentifier("fx.status")
      if let chosen { inspector(chosen).padding(.horizontal, 14) }
      footer
    }
    .frame(minWidth: min(1000, (NSScreen.main?.visibleFrame.width ?? 1050) - 60), idealWidth: 1060, maxWidth: .infinity, minHeight: 550, idealHeight: 640, maxHeight: .infinity)
    .foregroundStyle(skin.text).background(skin.audioSurface).tint(skin.audioTint)
    .focusedValue(\.graphEdits3, command)
    .interactiveDismissDisabled(history.current.dirty)
    .onAppear { alive = true }
    .onDisappear { alive = false }
    .onDeleteCommand {
      if !palette, !closePrompt, gesture == nil, let chosen { remove(chosen.id) }
    }
    .onExitCommand {
      if wiring != nil || !warning.isEmpty { wiring = nil; warning = "" } else { close() }
    }
    .confirmationDialog(tr("保留未应用的接线？", "Keep the unapplied patch?"), isPresented: $closePrompt, titleVisibility: .visible) {
      Button(tr("保留草稿至退出应用", "Keep draft until quit")) {
        FXDrafts3.store(history.current, for: draftKey)
        dismiss()
      }
      Button(tr("放弃草稿", "Discard draft"), role: .destructive) {
        FXDrafts3.entries[draftKey] = nil
        dismiss()
      }
      Button(tr("继续编辑", "Keep editing"), role: .cancel) {}
    }
  }

  private var toolbar: some View {
    HStack(spacing: 9) {
      Image(systemName: "point.3.connected.trianglepath.dotted").font(.title2).foregroundStyle(skin.audioTint)
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.headline).lineLimit(1).truncationMode(.middle).help(title)
        Text(scope).font(.caption).foregroundStyle(skin.audioHint).lineLimit(2).help(scope)
      }
      Spacer(minLength: 5)
      AudioTool3(icon: "arrow.uturn.backward", title: tr("撤销", "Undo")) { step(false) }.disabled(!command.canUndo)
      AudioTool3(icon: "arrow.uturn.forward", title: tr("重做", "Redo")) { step(true) }.disabled(!command.canRedo)
      Button { edit(live: true) { $0.bypass.toggle() } } label: {
        Label(draft.bypass ? tr("恢复效果", "Restore effects") : tr("全部旁通", "Bypass all"), systemImage: "power")
      }.disabled(graph.nodes.isEmpty)
      Button { showPalette(.init(target: 0)) } label: {
        Label(tr("添加效果", "Add effect"), systemImage: "plus")
      }.accessibilityIdentifier("fx.add")
        .popover(isPresented: $palette) { FXPalette3(replace: replacing != nil, choose: insert) }
      Menu {
        Button(tr("添加并行路径", "Add parallel path")) {
          insertion = .init(target: 0)
          replacing = nil
          insert(.blend)
        }
        Button(tr("添加独立节点", "Add unconnected node")) { showPalette(nil) }
        Button(tr("整理布局", "Arrange nodes")) { edit { $0.graph.arrange() }; fit = true }
        Divider()
        Button(tr("恢复直通", "Clear to dry")) { edit { $0 = FXPatch3(graph: FXGraph3(), bypass: false) } }
      } label: { Image(systemName: "ellipsis.circle") }
      .menuStyle(.borderlessButton).frame(width: 38).accessibilityLabel(tr("接线选项", "Graph options"))
    }.padding(.horizontal, 16).padding(.vertical, 12)
  }

  private var footer: some View {
    HStack(spacing: 8) {
      AudioTool3(icon: "minus.magnifyingglass", title: tr("缩小", "Zoom out")) { fit = false; zoom = max(0.35, zoom - 0.15) }
      Button(fit ? tr("实际大小", "Actual size") : tr("适应窗口", "Fit")) { fit.toggle(); zoom = 1 }
      AudioTool3(icon: "plus.magnifyingglass", title: tr("放大", "Zoom in")) { fit = false; zoom = min(1.8, zoom + 0.15) }
      Text("\(graph.nodes.count) / \(FXGraph3.limit)").monospacedDigit().foregroundStyle(skin.audioHint)
      Spacer()
      Button(tr("完成", "Done"), action: close).accessibilityIdentifier("fx.done")
      Button(tr("应用草稿", "Apply draft")) {
        install(.init(live: draft, draft: draft))
      }.buttonStyle(.borderedProminent).disabled(!graph.valid || locked || !history.current.dirty || gesture != nil)
        .accessibilityIdentifier("fx.apply")
    }.padding(.horizontal, 16).padding(.vertical, 10)
  }

  private var board: some View {
    FXGraphBoard3(graph: graph, selected: $selected, wiring: $wiring, bypass: draft.bypass,
      fit: fit, zoom: zoom, insert: { showPalette($0) }, connect: { source, port in
        wiring = nil
        edit { try $0.graph.connect(source, to: port) }
      }, disconnect: { port in edit { try $0.graph.disconnect(port) } },
      place: { id, location in
        edit { patch in
          if let i = patch.graph.nodes.firstIndex(where: { $0.id == id }) {
            patch.graph.nodes[i].x = min(6000, max(0, location.x))
            patch.graph.nodes[i].y = min(6000, max(0, location.y))
          }
        }
      }, move: { id, port in edit { try $0.graph.move(id, to: port); $0.graph.arrange() } },
      toggle: toggle, adjust: change, adjusting: { id, start in
        if start { selected = id }
        adjust(start)
      }, report: { warning = $0 })
  }

  private func adjust(_ start: Bool) {
    if start { gesture = draft }
    else if let last = gesture { gesture = nil; edit(live: true) { $0 = last } }
  }

  private func change(_ id: Int, _ index: Int, _ value: Double) {
    var candidate = draft
    guard let i = candidate.graph.nodes.firstIndex(where: { $0.id == id }) else { return }
    candidate.graph.nodes[i].values[index] = value
    if gesture != nil { gesture = candidate } else { edit(live: true) { $0 = candidate } }
  }

  private func inspector(_ node: FXGraph3.Node) -> some View {
    HStack(spacing: 16) {
      Menu {
        Button(tr("替换", "Replace")) { showPalette(nil, replace: node.id) }.disabled(node.kind == .blend)
        Button(tr("复制节点", "Duplicate")) {
          edit {
            let old = $0.graph
            selected = try $0.graph.duplicate(node.id)
            $0.graph.arrange(preserving: old)
          }
        }.disabled(node.kind == .blend)
        Menu(tr("移动到", "Move before")) {
          ForEach(graph.ports.filter { $0.target != node.id }, id: \.self) { port in
            Button(graph.name(port)) { edit { try $0.graph.move(node.id, to: port); $0.graph.arrange() } }
          }
        }.disabled(node.kind == .blend)
        Button(tr("移除节点", "Remove node"), role: .destructive) { remove(node.id) }
      } label: { Text(node.label).font(.headline) }.frame(width: 138)
      ForEach(node.values.indices, id: \.self) { i in
        VStack(alignment: .leading, spacing: 2) {
          HStack(spacing: 4) {
            Text(node.kind.labels[i])
            Spacer(minLength: 0)
            Text(node.value(i)).foregroundStyle(node.kind.tint(skin)).monospacedDigit()
          }.font(.caption).lineLimit(1).minimumScaleFactor(0.75)
          AudioFader3(value: node.values[i], range: node.kind.ranges[i], tint: node.kind.tint(skin),
          title: node.kind.labels[i], readout: node.value(i),
          change: { change(node.id, i, $0) }, drag: adjust, increment: node.kind.ranges[i].upperBound <= 1 ? 0.01 : 0.5)
        }
      }
      AudioTool3(icon: "trash", title: tr("移除节点", "Remove node")) { remove(node.id) }
    }.padding(14).background(skin.panel, in: RoundedRectangle(cornerRadius: 16))
      .overlay(RoundedRectangle(cornerRadius: 16).stroke(skin.grid.opacity(0.22)))
  }
}
#endif
