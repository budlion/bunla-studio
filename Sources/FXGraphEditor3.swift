#if os(macOS) || os(iOS)
import SwiftUI
import UniformTypeIdentifiers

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
  var name: String?
  var legacy = false

  // A preset name lives in this sheet. A rename has no rack command to undo.
  func changesRack(from previous: Self) -> Bool {
    graph != previous.graph || bypass != previous.bypass
  }

  var preset: FXPreset3? {
    guard !legacy else { return nil }
    return FXPreset3(name: name ?? tr("我的效果板", "My board"), graph: graph, bypass: bypass)
  }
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

/// Keep the menu outside the editor captured by each step closure.
private struct BoardMenu3: ViewModifier {
  let target: EditTarget3
  let generation: Int
  @StateObject private var menu = BoardCommands3()

  func body(content: Content) -> some View {
    content
      .focusedSceneObject(menu)
      .onChange(of: generation, initial: true) { menu.target = target }
      .onChange(of: target.canUndo) { menu.target = target }
      .onChange(of: target.canRedo) { menu.target = target }
      .onDisappear { menu.target = nil }
  }
}

struct FXGraphEditor3: View {
  typealias Port = FXGraph3.Port
  typealias Kind = FXGraph3.Kind
  let title, scope, draftKey: String
  let canApplyTopology: Bool
  let apply: (FXGraph3, Bool, Bool?) -> Bool
  let instrument: FXInstrumentOwner3?
  @State private var previewing = false
  @State private var importing = false
  @State private var exporting = false
  @State private var naming = false
  @State private var presetName = ""
  @State private var exportFile = ExportFile3()
  @State private var inspectorOpen = false
  @State private var showConnections = false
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

  init(instrument: FXInstrumentOwner3) {
    self.init(title: instrument.title,
      scope: instrument.performance ? tr("乐器演奏", "Performance") : tr("乐器轨", "Instrument track"),
      draftKey: instrument.key, graph: instrument.initial?.graph ?? FXGraph3(),
      bypassed: instrument.initial?.bypass ?? false, canApplyTopology: true,
      instrument: instrument, apply: { _, _, _ in false })
  }

  init(title: String, scope: String, draftKey: String, graph: FXGraph3, bypassed: Bool,
       canApplyTopology: Bool, instrument: FXInstrumentOwner3? = nil, apply: @escaping (FXGraph3, Bool, Bool?) -> Bool) {
    self.title = title
    self.scope = scope
    self.draftKey = draftKey
    self.canApplyTopology = canApplyTopology
    self.apply = apply
    self.instrument = instrument
    let base = FXPatch3(graph: graph, bypass: bypassed,
      name: instrument?.initial?.name, legacy: instrument != nil && instrument?.initial == nil)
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
    if revision.live.changesRack(from: history.current.live) {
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
    if previewing {
      if instrument?.performance == true && graph.valid { audition() } else { stopAudition() }
    }
  }

  private func edit(live: Bool = false, _ change: (inout FXPatch3) throws -> Void) {
    guard gesture == nil else { return }
    var next = history.current
    do {
      next.draft.legacy = false
      try change(&next.draft)
      if next.draft.graph.nodes.isEmpty { next.draft.bypass = false }
      if instrument == nil && live && !history.current.dirty && !next.structural { next.live = next.draft }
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
    else { FXDrafts3.entries[draftKey] = nil; finish() }
  }

  private func finish() {
    stopAudition()
    if let instrument { instrument.close() } else { dismiss() }
  }

  private func stopAudition() {
    if previewing { instrument?.stop() }
    previewing = false
  }

  private func audition() {
    guard let instrument, graph.valid else { return }
    do {
      try instrument.preview(draft.preset) { previewing = false }
      previewing = true
      warning = ""
    } catch {
      stopAudition()
      warning = (error as? OpusError)?.message ?? tr("无法试听。请检查目标乐器、音符和播放状态。", "Unable to preview. Check the instrument, notes and playback state.")
    }
  }

  private func applyDraft() {
    guard let instrument else {
      install(.init(live: draft, draft: draft))
      return
    }
    stopAudition()
    do {
      try instrument.commit(draft.preset)
      FXDrafts3.entries[draftKey] = nil
      finish()
    } catch {
      warning = (error as? OpusError)?.message ?? tr("未应用。请停止录音或播放，确认原轨道没有更改。", "Couldn’t apply. Stop recording or playback and check for changes to the original track.")
    }
  }

  // Imported files enter history as drafts. Neither decoding nor saving a copy
  // is allowed to modify a live destination, even during an audition.
  private func loadPreset(_ result: Result<URL, Error>) {
    do {
      let file = try result.get()
      let access = file.startAccessingSecurityScopedResource()
      defer { if access { file.stopAccessingSecurityScopedResource() } }
      let info = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
      guard info.isRegularFile == true, (info.fileSize ?? 0) <= FXPreset3.maxBytes else { throw FXGraph3.Issue.invalid }
      let handle = try FileHandle(forReadingFrom: file)
      defer { try? handle.close() }
      let data = try handle.read(upToCount: FXPreset3.maxBytes + 1) ?? Data()
      let preset = try FXPreset3.decode(data)
      stopAudition()
      edit { $0 = FXPatch3(graph: preset.graph, bypass: preset.bypass, name: preset.name) }
      selected = graph.signalOrder.first?.id
      inspectorOpen = false
      fit = true
    } catch {
      warning = tr("无法载入。请选择有效且不超过 64 KB 的效果板 JSON 文件。", "Couldn’t load. Choose a valid board JSON file up to 64 KB.")
    }
  }

  private var exportPreset: FXPreset3 {
    FXPreset3(name: presetName.trimmingCharacters(in: .whitespacesAndNewlines), graph: graph, bypass: draft.bypass)
  }

  private func saveCopy() {
    do {
      exportFile = ExportFile3(try exportPreset.encoded(), format: .json)
      warning = ""
      exporting = true
    } catch {
      warning = tr("请检查预设名称和接线。", "Check the preset name and wiring.")
    }
  }

  private func showPalette(_ port: Port?, replace: Int? = nil) {
    replacing = replace
    insertion = port
    palette = true
  }

  private func insert(_ kind: Kind) {
    palette = false
    inspectorOpen = false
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
    if let wiring { return graph.name(wiring) + tr(" → 选择输入端口，再点原端口取消", " → Choose an inlet. Select the same outlet to cancel.") }
    if let issue = graph.issue { return issue.message }
    if locked { return tr("连接已锁定。请在停止录音或路由后应用草稿。", "Connections locked. Stop capture or routing to apply this draft.") }
    if previewing { return instrument?.performance == true
      ? tr("正在试听，弹奏下方乐器可听到效果。", "Preview active. Play the instrument below.")
      : tr("试听所选轨片段，不更改工程。", "Previewing an excerpt of the selected track.") }
    if draft.legacy { return tr("使用原音色。添加或导入效果后，点试听。", "Original sound. Add or load a pedal, then preview.") }
    if history.current.dirty { return tr("正在编辑草稿，当前声音保持不变。", "Editing a draft. The active path is unchanged.") }
    return tr("点线上的 + 插入效果。从输出端口拖到输入端口，或依次点选。", "Use + on a cable to insert. Drag between ports or click them in order.")
  }

  private var scopeLine: String {
    if let name = draft.name { return scope + " · " + name }
    return scope
  }

  private var canApply: Bool { graph.valid && !locked && history.current.dirty && gesture == nil }
  private var canExport: Bool { graph.valid && !draft.legacy && gesture == nil }

  @ViewBuilder private var content: some View {
    #if os(macOS)
    if instrument == nil {
      desktop
        .frame(minWidth: min(1000, (NSScreen.main?.visibleFrame.width ?? 1050) - 60),
          idealWidth: 1060, maxWidth: .infinity, minHeight: 550, idealHeight: 640, maxHeight: .infinity)
    } else {
      GeometryReader { area in
        if area.size.width >= 850 && area.size.height >= 446 { desktop }
        else { compact(area.size) }
      }
    }
    #else
    GeometryReader { area in compact(area.size) }
    #endif
  }

  private var status: some View {
    Text(notice).font(.callout)
      .foregroundStyle(warning.isEmpty && graph.issue == nil && !locked ? skin.audioHint : skin.track(3))
      .accessibilityIdentifier("fx.status")
  }

  var body: some View {
    content
      .foregroundStyle(skin.text).background(skin.audioSurface).tint(skin.audioTint)
      .interactiveDismissDisabled(history.current.dirty)
      .onAppear { alive = true }
      .onDisappear { alive = false; stopAudition() }
      #if os(macOS)
      .onDeleteCommand {
        if !palette, !closePrompt, !naming, !importing, !exporting, gesture == nil, let chosen { remove(chosen.id) }
      }
      .onExitCommand {
        if wiring != nil || !warning.isEmpty { wiring = nil; warning = "" } else { close() }
      }
      #else
      .sheet(isPresented: $palette) {
        ScrollView { FXPalette3(replace: replacing != nil, choose: insert) }
          .presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
          .padding(.top, 12)
      }
      #endif
      .fileImporter(isPresented: $importing, allowedContentTypes: [.json], onCompletion: loadPreset)
      .exportFile3(isPresented: $exporting, item: exportFile, defaultFilename: "Bunla-Board.json") { result in
        if case .failure = result { warning = tr("未能保存预设。", "Couldn’t save this preset.") }
      }
      .alert(tr("保存效果板副本", "Save a board copy"), isPresented: $naming) {
        TextField(tr("预设名称", "Preset name"), text: $presetName).focusedValue(\.nativeText3, true)
        Button(tr("取消", "Cancel"), role: .cancel) {}
        Button(tr("保存", "Save"), action: saveCopy).disabled(!exportPreset.valid)
      }
      .confirmationDialog(tr("保留未应用的接线？", "Keep the unapplied patch?"), isPresented: $closePrompt, titleVisibility: .visible) {
        Button(tr("保留草稿至退出应用", "Keep draft until quit")) {
          FXDrafts3.store(history.current, for: draftKey)
          finish()
        }
        Button(tr("放弃草稿", "Discard draft"), role: .destructive) {
          FXDrafts3.entries[draftKey] = nil
          finish()
        }
        Button(tr("继续编辑", "Keep editing"), role: .cancel) {}
      }
      .modifier(BoardMenu3(target: command, generation: history.generation))
  }

  private var titleBlock: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(title).font(.headline).lineLimit(1).truncationMode(.middle).help(title)
      Text(scopeLine).font(.caption).foregroundStyle(skin.audioHint).lineLimit(1).help(scopeLine)
    }
  }

  private var previewButton: some View {
    Button {
      if previewing { stopAudition() } else { audition() }
    } label: {
      Label(previewing ? tr("停止试听", "Stop preview") : tr("试听", "Preview"),
        systemImage: previewing ? "stop.fill" : "headphones")
    }.disabled(!graph.valid || gesture != nil)
      .accessibilityIdentifier("fx.preview")
  }

  private var optionsMenu: some View {
    Menu {
      Button(tr("载入效果板…", "Load board…"), systemImage: "folder") {
        importing = true
      }.accessibilityIdentifier("fx.import")
      Button(tr("保存副本…", "Save a copy…"), systemImage: "square.and.arrow.up") {
        presetName = draft.preset?.name ?? ""
        naming = true
      }.disabled(!canExport).accessibilityIdentifier("fx.export")
      Divider()
      Button(tr("添加并行路径", "Add parallel path")) {
        insertion = .init(target: 0)
        replacing = nil
        insert(.blend)
      }
      if !graph.nodes.isEmpty {
        Menu(tr("在此之前插入", "Insert before")) {
          ForEach(graph.ports, id: \.self) { port in
            Button(graph.name(port)) { showPalette(port) }
          }
        }
      }
      Button(tr("添加独立节点", "Add unconnected node")) { showPalette(nil) }
      Button(tr("整理布局", "Arrange nodes")) { edit { $0.graph.arrange() }; inspectorOpen = false; fit = true }
        .disabled(graph.nodes.isEmpty)
      Button(tr("按名称接线…", "Wire by name…")) { showConnections = true }
      Divider()
      if instrument != nil {
        Button(tr("还原原有音色", "Use original sound")) {
          edit { $0 = FXPatch3(graph: FXGraph3(), bypass: false, legacy: true) }
        }.disabled(draft.legacy)
      }
      Button(tr("恢复直通", "Clear to dry")) { edit { $0 = FXPatch3(graph: FXGraph3(), bypass: false) } }
    } label: { Image(systemName: "ellipsis.circle").frame(minWidth: 28, minHeight: 30) }
    .accessibilityLabel(tr("接线选项", "Graph options")).accessibilityIdentifier("fx.options")
    .sheet(isPresented: $showConnections) {
      FXConnections3(graph: graph, assign: { source, port in
        edit { patch in
          if patch.graph.source(port) != -1 { try patch.graph.disconnect(port) }
          if source != -1 { try patch.graph.connect(source, to: port) }
        }
      }, warning: warning)
    }
  }

  private var addButton: some View {
    Button { showPalette(.init(target: 0)) } label: {
      Label(tr("添加效果", "Add effect"), systemImage: "plus")
    }.accessibilityIdentifier("fx.add")
      #if os(macOS)
      .popover(isPresented: $palette) { FXPalette3(replace: replacing != nil, choose: insert) }
      #endif
  }

  private var powerButton: some View {
    Button { edit(live: true) { $0.bypass.toggle() } } label: {
      Label(draft.bypass ? tr("恢复效果", "Restore effects") : tr("全部旁通", "Bypass all"),
        systemImage: draft.bypass ? "power.circle.fill" : "power")
    }.disabled(graph.nodes.isEmpty).accessibilityIdentifier("fx.bypass")
  }

  #if os(macOS)
  private var desktop: some View {
    VStack(spacing: 0) {
      HStack(spacing: 9) {
        Image(systemName: "point.3.connected.trianglepath.dotted").font(.title2).foregroundStyle(skin.audioTint)
        titleBlock
        Spacer(minLength: 5)
        AudioTool3(icon: "arrow.uturn.backward", title: tr("撤销", "Undo")) { step(false) }.disabled(!command.canUndo)
        AudioTool3(icon: "arrow.uturn.forward", title: tr("重做", "Redo")) { step(true) }.disabled(!command.canRedo)
        powerButton
        addButton
        optionsMenu.menuStyle(.button).buttonStyle(.borderless).frame(width: 44)
      }.padding(.horizontal, 16).padding(.vertical, 12)
      Divider()
      board
      status.padding(.horizontal).padding(.vertical, 8)
      if let chosen { inspector(chosen).padding(.horizontal, 14) }
      HStack(spacing: 8) {
        AudioTool3(icon: "minus.magnifyingglass", title: tr("缩小", "Zoom out")) { fit = false; zoom = max(0.35, zoom - 0.15) }
        Button(fit ? tr("实际大小", "Actual size") : tr("适应窗口", "Fit")) { fit.toggle(); zoom = 1 }
        AudioTool3(icon: "plus.magnifyingglass", title: tr("放大", "Zoom in")) { fit = false; zoom = min(1.8, zoom + 0.15) }
        Text("\(graph.nodes.count) / \(FXGraph3.limit)").monospacedDigit().foregroundStyle(skin.audioHint)
        Spacer()
        Button(tr("完成", "Done"), action: close).accessibilityIdentifier("fx.done")
        if instrument != nil { previewButton }
        Button(tr("应用草稿", "Apply draft"), action: applyDraft)
          .buttonStyle(.borderedProminent).disabled(!canApply).accessibilityIdentifier("fx.apply")
      }.padding(.horizontal, 16).padding(.vertical, 10)
    }
  }
  #endif

  /// Touch devices and short stage windows share the same topology, history
  /// and pedal hardware. A player can zoom in on a single set of controls
  /// without having to hit a tiny socket on a fitted sixteen-pedal canvas.
  private func compact(_ size: CGSize) -> some View {
    let short = size.height < 355
    let narrow = size.width < 490
    return VStack(spacing: 0) {
      HStack(spacing: 2) {
        titleBlock
        Spacer(minLength: 0)
        if !narrow {
          Button(tr("撤销", "Undo"), systemImage: "arrow.uturn.backward") { step(false) }.disabled(!command.canUndo)
          Button(tr("重做", "Redo"), systemImage: "arrow.uturn.forward") { step(true) }.disabled(!command.canRedo)
        }
        powerButton
        addButton
        optionsMenu
      }.padding(.horizontal, 8).frame(minHeight: 48)
      Divider()
      if inspectorOpen, let chosen {
        ScrollView {
          HStack {
            nodeMenu(chosen).buttonStyle(.bordered)
            Spacer()
            Button(chosen.bypassed ? tr("开启", "Enable") : tr("旁通", "Bypass")) { toggle(chosen.id) }
              .buttonStyle(.bordered)
          }
          ForEach(chosen.values.indices, id: \.self) { i in
            let ranges = chosen.kind.ranges
            let title = chosen.kind.labels[i]
            HStack {
              Text(title).font(.callout).lineLimit(1)
              Slider(value: Binding(get: { chosen.values[i] }, set: { change(chosen.id, i, $0) }),
                in: ranges[i], onEditingChanged: adjust)
                .accessibilityLabel(title).accessibilityValue(chosen.value(i))
              Text(chosen.value(i)).font(.caption.bold()).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.75)
            }.frame(minHeight: 44)
          }
        }.padding(.horizontal).onDisappear { adjust(false) }
      } else {
        board
      }
      if !short || !warning.isEmpty || graph.issue != nil || wiring != nil {
        status.lineLimit(2).minimumScaleFactor(0.78).padding(.horizontal, 8).padding(.vertical, 4)
      }
      Divider()
      HStack(spacing: 2) {
        if !graph.nodes.isEmpty {
          Menu {
            ForEach(graph.signalOrder) { node in
              Button(node.label) { selected = node.id; inspectorOpen = true }
            }
          } label: { Label(tr("选择节点", "Select pedal"), systemImage: "square.stack.3d.up") }
          Button(inspectorOpen ? tr("接线", "Wiring") : tr("参数", "Controls"),
            systemImage: inspectorOpen ? "point.3.connected.trianglepath.dotted" : "slider.horizontal.3") {
            if chosen == nil { selected = graph.signalOrder.first?.id }
            inspectorOpen.toggle()
          }.accessibilityIdentifier("fx.controls")
        }
        compactMenu(narrow: narrow)
        Spacer(minLength: 1)
        previewButton
        Button(tr("完成", "Done"), systemImage: "xmark", action: close)
          .accessibilityIdentifier("fx.done")
        Button(tr("应用", "Apply"), systemImage: "checkmark", action: applyDraft)
          .disabled(!canApply).accessibilityIdentifier("fx.apply")
      }.padding(.horizontal, 4).frame(minHeight: 50)
    }.labelStyle(.iconOnly).buttonStyle(FXCompactTool3())
      .onChange(of: selected) { _, id in if id == nil { inspectorOpen = false } }
      .onChange(of: graph.nodes.isEmpty, initial: true) { _, empty in
        if empty { fit = true }
        else if narrow || short {
          // Start with a playable pedal instead of shrinking all sixteen onto a phone.
          zoom = min(1, max(0.55, (size.height - 138) / 270))
          fit = false
        }
      }
  }

  private func compactMenu(narrow: Bool) -> some View {
    Menu {
      if narrow {
        Button(tr("撤销", "Undo"), systemImage: "arrow.uturn.backward") { step(false) }.disabled(!command.canUndo)
        Button(tr("重做", "Redo"), systemImage: "arrow.uturn.forward") { step(true) }.disabled(!command.canRedo)
        Divider()
      }
      Button(tr("实际大小", "Actual size")) { inspectorOpen = false; fit = false; zoom = 1 }
      Button(tr("适应窗口", "Fit")) { inspectorOpen = false; fit = true }
      Button(tr("放大", "Zoom in")) { inspectorOpen = false; fit = false; zoom = min(1.8, zoom + 0.2) }
      Button(tr("缩小", "Zoom out")) { inspectorOpen = false; fit = false; zoom = max(0.35, zoom - 0.2) }
    } label: {
      Label(tr("视图和编辑", "View and edit"), systemImage: "magnifyingglass")
    }
  }

  private var board: some View {
    FXGraphBoard3(graph: graph.nativeLayout, selected: $selected, wiring: $wiring, bypass: draft.bypass,
      fit: fit, zoom: zoom, insert: { showPalette($0) }, connect: { source, port in
        wiring = nil
        edit { try $0.graph.connect(source, to: port) }
      }, disconnect: { port in edit { try $0.graph.disconnect(port) } },
      place: { id, location in
        edit { patch in
          if let i = patch.graph.nodes.firstIndex(where: { $0.id == id }) {
            patch.graph = patch.graph.nativeLayout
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
    guard let i = candidate.graph.nodes.firstIndex(where: { $0.id == id }),
      candidate.graph.nodes[i].values.indices.contains(index) else { return }
    candidate.graph.nodes[i].values[index] = value
    if gesture != nil { gesture = candidate } else { edit(live: true) { $0 = candidate } }
  }

  private func nodeMenu(_ node: FXGraph3.Node) -> some View {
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
      } label: { Text(node.label).font(.headline) }
  }

  #if os(macOS)
  private func inspector(_ node: FXGraph3.Node) -> some View {
    HStack(spacing: 16) {
      nodeMenu(node).frame(width: 138)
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
      .overlay { RoundedRectangle(cornerRadius: 16).stroke(skin.grid.opacity(0.22)) }
  }
  #endif
}
#endif
