#if os(macOS)
import SwiftUI
import UniformTypeIdentifiers

/// The two hosts share controls and command scope. Closing the embedded host
/// never changes a score unless the user explicitly accepts a finished take.
struct LoopWorkspace3: View {
  static var routingTitle: String { tr("音频路由", "Audio routing") }

  @ObservedObject var session: LoopSession3
  var windowToolbar = false
  struct WindowHost {
    let discover: Bool
    let presents: () -> Bool
  }
  var windowHost: WindowHost?
  var desk: Desk3?
  var done: (() -> Void)?
  var accepted: (() -> Void)?
  @Environment(\.studioSkin) private var skin
  @State private var publish = false
  private var command: EditTarget3 { session.focusedTarget }
  @State private var save = false
  @State private var reviewDry = false
  @State private var name = ""
  @State private var confirmDiscard = false
  @FocusState private var reviewingTake: Bool
  @State private var removing: String?
  @State private var busID: UUID?
  @State private var chooseApp = false
  @State private var choosePlayer = false
  @State private var wideToolbar = false
  @State private var drawing = ConsoleRefresh3.Window.front
  @State private var monitorChoice = ""
  @State private var setup: RecipeStart?
  @State private var review: TakeReview?
  @State private var inserted = false
  private struct RecipeStart: Identifiable {
    let id = UUID()
    let patch: LoopPatch3
  }
  private struct TakeReview: Identifiable {
    let id = UUID()
    let ids: [UUID]
  }
  private var overview: Bool { windowToolbar && AppPlayback3.supported && session.pane == .overview }
  private var showsPlayers: Bool {
    windowHost?.discover != false && session.ownsWorkspace && AppPlayback3.supported &&
      (session.pane == .playback || overview)
  }
  // Read ownership at presentation and dismissal time. An inactive window's
  // stale binding must never clear another window's live editor.
  private func shared<Value>(_ source: Binding<Value>, idle: Value) -> Binding<Value> {
    guard let windowHost else { return source }
    return Binding(get: { windowHost.presents() ? source.wrappedValue : idle },
      set: { if windowHost.presents() { source.wrappedValue = $0 } })
  }
  private var empty: Bool { session.edits.patch.sources.isEmpty && session.graph.buses.count == 1 && !session.protectsTake }
  private var active: LoopCable3? { session.graph.cables.first { $0.id == session.selected } }
  private var waiting: Bool { session.phase == .starting || session.phase == .stopping }

  var body: some View {
    VStack(spacing: 0) {
      if session.ownsWorkspace {
        if !windowToolbar {
          header
        }
        if overview {
          AudioOverview3(session: session).reveal3(y: 4)
          if !session.playback.notice.isEmpty {
            Label(session.playback.notice, systemImage: "exclamationmark.triangle")
              .font(.callout).foregroundStyle(skin.accent).padding(8)
          }
          if !session.graph.cables.isEmpty || session.locked || session.protectsTake || session.recovery != nil {
            Divider()
            windowTransport.padding(.horizontal, 20).padding(.vertical, 10)
          }
        } else if session.pane == .playback {
          AppMixerPanel3(session: session, choosingApp: $choosePlayer).reveal3(x: 6, y: 0)
          if windowToolbar && !session.takes.isEmpty && session.recovery == nil {
            Divider()
            HStack(spacing: 10) {
              Label(takeStatus, systemImage: "waveform")
              Spacer()
              Button(tr("查看录音", "Review takes")) { session.pane = .canvas }
                .buttonStyle(AudioAction3(color: skin.audioTint))
            }.padding(.horizontal, 20).padding(.vertical, 8)
          }
        } else if empty {
          AudioWelcome3(listening: false) { addButton }.reveal3()
        } else {
          LoopCanvas3(session: session)
            .reveal3(x: -6, y: 0)
          if let cable = active {
            Divider()
            cableRow(cable).padding(.horizontal, 18).padding(.vertical, 6).reveal3(y: 3)
          }
          Divider()
          if windowToolbar {
            windowTransport.padding(.horizontal, 20).padding(.vertical, session.takes.isEmpty ? 4 : 9)
          } else {
            footer.padding(.horizontal, 20).padding(.vertical, 8)
          }
        }
        recoveryBar
        if !session.message.isEmpty && session.message != session.recovery?.reason &&
          (routing || overview || session.protectsTake || session.recovery != nil) {
          Text(tr(session.message)).font(.callout).foregroundStyle(skin.accent)
            .fixedSize(horizontal: false, vertical: true).padding(10).textSelection(.enabled)
          if session.dryPreset != nil && session.readyToEdit {
            Button(tr("预览无效果副本…", "Preview dry copy…")) { reviewDry = true }
              .padding(.bottom, 8).accessibilityIdentifier("send.fx.dryPreview")
          }
        }
      } else {
        Spacer()
        Label(session.message, systemImage: "waveform.badge.exclamationmark")
        if desk != nil {
          Text(tr("若 Bunla Audio 正在使用路由，请先停止采集、还原应用输出并关闭窗口。待处理录音会保留。若仍被占用，请先导出所有录音，点「完成」再退出 Audio。",
            "In Bunla Audio, stop capture, restore app outputs and close the window. Pending takes stay safe. If routing is still busy, export every take, choose Done and quit Audio."))
            .multilineTextAlignment(.center).frame(maxWidth: 430).padding(.top, 6)
        }
        Button(tr("重试", "Retry")) { openWorkspace() }.buttonStyle(AudioAction3(color: skin.audioTint)).padding()
        Spacer()
      }
    }
    .environment(\.audioWindow3, windowToolbar)
    .environment(\.consoleWindow3, drawing)
    .background { ConsoleWindowProbe3(state: $drawing).frame(width: 0, height: 0) }
    .onGeometryChange(for: Bool.self) { $0.size.width >= 820 } action: { wideToolbar = $0 }
    .motion3(session.pane, .selection).motion3(empty).motion3(session.selected != nil)
    .frame(minWidth: 720, idealWidth: 880, maxWidth: .infinity, minHeight: 428, idealHeight: windowToolbar ? 436 : 480, maxHeight: .infinity)
    .foregroundStyle(skin.text)
    .background {
      if windowToolbar {
        AudioWindowSurface3(skin: skin).ignoresSafeArea()
      } else { skin.audioSurface }
    }.tint(skin.audioTint).preferredColorScheme(skin.scheme)
    .toolbar {
      if windowToolbar && session.ownsWorkspace {
        if #available(macOS 26, *) {
          ToolbarItem(placement: .navigation) { AudioWorkspaces3(session: session) }
            .sharedBackgroundVisibility(.hidden)
          ToolbarSpacer(.flexible, placement: .primaryAction)
        } else {
          ToolbarItem(placement: .navigation) { AudioWorkspaces3(session: session) }
        }
        if session.pane == .playback && AppPlayback3.supported {
          if #available(macOS 26, *) {
            ToolbarItem(placement: .principal) { MixerStyle3(desk: session.playback) }
              .sharedBackgroundVisibility(.hidden)
          } else {
            ToolbarItem(placement: .principal) { MixerStyle3(desk: session.playback) }
          }
        }
        if #available(macOS 26, *) {
          ToolbarItem(placement: .primaryAction) { windowActions }
            .sharedBackgroundVisibility(.hidden)
        } else {
          ToolbarItem(placement: .primaryAction) { windowActions }
        }
      }
    }
    .sheet(isPresented: shared($session.showOutputDesk, idle: false)) { OutputDesk3(session: session) }
    .sheet(item: shared($session.pathInspection, idle: nil)) { inspection in
      PlaybackPathSheet3(session: session, rack: inspection.rack).environment(\.studioSkin, skin)
    }
    .sheet(item: shared($session.sendEditor, idle: nil)) { editor in
      SendFXSheet3(session: session, editor: editor).environment(\.studioSkin, skin)
    }
    .sheet(item: $setup) { start in
      StudioRecipeSheet3(session: session, previous: start.patch)
    }
    .sheet(item: $review, onDismiss: {
      if inserted { inserted = false; accepted?() }
    }) { set in
      if let desk {
        StudioTakeReview3(session: session, desk: desk, reviewed: set.ids) {
          inserted = true
          review = nil
        }
      }
    }
    .sheet(isPresented: $chooseApp) {
      AudioSources3(session: session, destination: $busID)
    }
    .fileImporter(isPresented: $choosePlayer, allowedContentTypes: [.applicationBundle]) { result in
      guard session.ownsWorkspace else { return }
      switch result {
      case .success(let url): session.playback.addFavorite(url)
      case .failure(let error): session.playback.notice = error.localizedDescription
      }
    }
    .fileDialogDefaultDirectory(URL(filePath: "/Applications", directoryHint: .isDirectory))
    .focusedSceneValue(\.graphEdits3, command)
    .onAppear(perform: openWorkspace)
    // A switch between Mixer and Overview keeps the same player discovery task.
    .task(id: showsPlayers) {
      guard showsPlayers else { return }
      let desk = session.playback
      if !desk.scanning { desk.scan() }
      while !Task.isCancelled {
        do { try await Task.sleep(for: .seconds(3)) } catch { return }
        if drawing != .hidden && showsPlayers && !desk.scanning { await desk.refreshPlayers() }
      }
    }
    .onDisappear {
      // The standalone window coordinator releases the session on last close.
      guard windowHost == nil else { return }
      session.pathInspection = nil
      if windowToolbar { session.closeWindow() } else { session.close() }
    }
    .interactiveDismissDisabled(!windowToolbar && session.protectsTake)
    .alert(tr("无效果接线预览", "Dry routing preview"), isPresented: $reviewDry,
      presenting: session.dryPreset) { preview in
      Button(tr("取消", "Cancel"), role: .cancel) {}
      Button(tr("打开无效果副本", "Open dry copy")) { session.openDryCopy(preview) }
    } message: { preview in
      let lines = preview.patch.graph.cables.count
      let names = preview.patch.graph.buses.map(\.displayName).joined(separator: " · ")
      Text(tr("「\(preview.name)」有 \(lines) 条连线，通往 \(names)。副本移除所有发送效果，不会修改原预设或启动采集。",
        "“\(preview.name)” has \(lines) connections to \(names). The copy removes all send effects. The saved preset stays intact and capture stays off."))
    }
    .alert(tr("保存接线", "Save patch"), isPresented: $save) {
      TextField(tr("预设名称", "Preset name"), text: $name)
      Button(tr("取消", "Cancel"), role: .cancel) {}
      Button(session.graph.hasAdvancedFX ? tr("另存副本", "Save a copy") : tr("保存", "Save")) {
        session.savePreset(name)
      }
    } message: {
      if session.graph.hasAdvancedFX {
        Text(tr("旧版无法打开含效果图的预设库。请用新名称保存。首次升级时会保留原预设库的副本。",
          "Older versions can’t open a preset library with graphs. Use a new name. The first upgrade keeps a copy of the original library."))
      }
    }
    .confirmationDialog(tr("删除这个预设？", "Delete this preset?"),
      isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible) {
        if let removing { Button(removing, role: .destructive) { session.removePreset(removing) } }
      }
    .confirmationDialog(tr("清除待处理的录音？", "Clear these takes?"), isPresented: $confirmDiscard,
      titleVisibility: .visible) {
        Button(tr("清除录音", "Clear takes"), role: .destructive) { session.discard() }
      }
  }

  @ViewBuilder private var recoveryBar: some View {
    let player = session.playback
    let lost = player.lostOutputs.sorted(by: { $0.key < $1.key }).first
    let text = [session.recoveryText, lost?.value].compactMap { $0 }.joined(separator: "\n")
    if !text.isEmpty {
      Divider()
      HStack(spacing: 10) {
        Label(text, systemImage: "exclamationmark.triangle")
          .font(.callout).foregroundStyle(skin.accent).fixedSize(horizontal: false, vertical: true)
          .accessibilityIdentifier("audio.recovery.status")
          .task(id: text) { AccessibilityNotification.Announcement(text).post() }
        Spacer(minLength: 0)
        Button(tr("检查设备", "Review")) { session.showOutputDesk = true }
          .keyboardShortcut(.defaultAction).accessibilityIdentifier("audio.recovery.review")
        if session.recovery != nil {
          if !session.takes.isEmpty {
            Button(tr("查看录音", "Review take")) {
              session.pane = .canvas
              Task { @MainActor in
                await Task.yield()
                reviewingTake = true
              }
            }.accessibilityIdentifier("audio.recovery.take")
          } else if !session.locked && (session.canRetry || session.retrying) {
            Button(tr("重试", "Retry")) { session.retryCapture(desk) }
              .help(tr("重新核对音源，开始新录音。共享需另行确认。",
                "Recheck sources and start a new take. Confirm sharing separately."))
              .disabled(session.retrying).accessibilityIdentifier("audio.recovery.retry")
          }
          if !session.locked {
            Button(tr("取消", "Cancel")) { session.cancelRecovery() }
              .accessibilityIdentifier("audio.recovery.cancel")
          }
        }
        if let id = lost?.key, let token = player.routeID(id) {
          Button(tr("还原", "Restore")) {
            guard player.routeID(id) == token, player.states[id] == .interrupted else { return }
            player.stop(id)
          }.accessibilityIdentifier("audio.recovery.restore")
            .help(player.lostOutputs[id] ?? "")
            .accessibilityHint(player.lostOutputs[id] ?? "")
        }
      }.padding(.horizontal, 18).padding(.vertical, 8)
    }
  }

  private func openWorkspace() {
    if windowToolbar { session.showWindow() }
    else if !session.ownsWorkspace { session.open() }
  }

  private var routing: Bool { session.pane == .canvas }

  private var workspaceTitle: some View {
    let title = routing ? LoopWorkspace3.routingTitle : tr("应用混音", "App mixer")
    let status = session.audioSummary
    return Menu {
      Picker(tr("音频工作区", "Audio workspace"), selection: $session.pane) {
        Label(LoopWorkspace3.routingTitle, systemImage: "point.3.connected.trianglepath.dotted")
          .tag(LoopSession3.Pane.canvas)
        Label(tr("应用混音", "App mixer"), systemImage: "slider.horizontal.3")
          .tag(LoopSession3.Pane.playback)
      }.pickerStyle(.inline)
    } label: {
      AudioHeading3(title: title, detail: status, canSwitch: true)
    }
    .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
    .help(tr("切换音频工作区", "Switch audio workspace"))
    .accessibilityLabel(title).accessibilityValue(status)
    .accessibilityHint(tr("切换音频路由和应用混音", "Switch between audio routing and app mixer"))
  }

  private var header: some View {
    HStack(spacing: 10) {
      if let done {
        Button(action: done) {
          Image(systemName: "chevron.backward").font(.system(size: 16, weight: .semibold))
            .frame(width: 34, height: 34).contentShape(Circle())
        }
        .buttonStyle(.plain).audioGlass3()
        .disabled(session.protectsTake)
        .accessibilityLabel(tr("返回 Studio", "Back to Studio"))
        .help(session.protectsTake ? tr("先停止音频并处理录音", "Stop audio and resolve takes first")
          : tr("返回 Studio", "Back to Studio"))
      }
      workspaceTitle
      Spacer(minLength: 8)
      if routing && desk != nil {
        Button {
          session.refresh()
          session.listApps(reportIfEmpty: false)
          setup = RecipeStart(patch: session.edits.patch)
        } label: {
          Label(tr("接线引导", "Guided setup"), systemImage: "list.bullet.rectangle")
        }.disabled(!session.readyToEdit).accessibilityIdentifier("studio.audio.setup")
      }
      HStack(spacing: 0) { primary; more }
        .buttonStyle(.plain).padding(.horizontal, 3).audioGlass3()
    }
    .padding(.horizontal, 14).frame(height: 44)
    .background(routing && !empty ? skin.base.opacity(0.66) : .clear)
  }

  @ViewBuilder private var primary: some View {
    if routing {
      let add = tr("添加音源", "Add source")
      Button(action: showSources) {
        toolbarSymbol("waveform.badge.plus")
      }.disabled(!session.readyToEdit).accessibilityLabel(add).help(add)
    } else {
      let refresh = tr("刷新应用", "Refresh apps")
      Button {
        session.refresh()
        session.playback.scan()
      } label: { toolbarSymbol("arrow.clockwise") }
      .disabled(session.playback.scanning).accessibilityLabel(refresh).help(refresh)
    }
  }

  private var windowActions: some View {
    HStack(spacing: 7) {
      if overview {
        overviewActions
      } else if !routing && AppPlayback3.supported {
        // The same output picker remains on each strip at narrow widths.
        if wideToolbar && session.playback.consoleMode, let selected = session.playback.selected {
          ConsoleOutput3(session: session, rack: selected, toolbar: true)
        }
        Button { choosePlayer = true } label: { toolbarSymbol("plus") }
          .help(tr("添加收藏", "Add favorite")).accessibilityLabel(tr("添加收藏", "Add favorite"))
      } else { primary }
      more
    }.buttonStyle(.plain).fixedSize()
  }

  @ViewBuilder private var overviewActions: some View {
    if session.playback.supportsAppMain { NewAppOutput3(session: session) }
    if session.graph.buses.count == 1 && !session.graph.cables.isEmpty {
      overviewOutput
    } else if session.edits.patch.monitored {
      monitorDestination.frame(width: 192)
    }
    Menu {
      Button(tr("添加录音音源", "Add capture source"), systemImage: "waveform.badge.plus", action: showSources)
        .disabled(!session.readyToEdit)
      Button(tr("收藏播放应用", "Add favorite app"), systemImage: "star") { choosePlayer = true }
    } label: { toolbarSymbol("plus") }
      .menuStyle(.button).menuIndicator(.hidden)
      .help(tr("添加音源或收藏应用", "Add source or favorite app"))
      .accessibilityLabel(tr("添加音源或收藏应用", "Add source or favorite app"))
  }

  // With monitoring off, the output choice is only a draft. Never start
  // monitoring or silently substitute another destination when devices change.
  private var overviewDevice: AudioPort3? {
    let uid = session.edits.patch.monitored ? session.graph.output : monitorChoice
    return session.monitorOutputs.first { $0.id == uid }
  }

  private var overviewOutput: some View {
    let title = tr("监听输出", "Monitor output")
    let ports = session.monitorOutputs
    let offline = overviewDevice == nil && (session.edits.patch.monitored || !monitorChoice.isEmpty)
    let name = overviewDevice?.name ?? (offline ? tr("设备离线", "Device offline") : title)
    return Menu {
      Text(title)
      if ports.isEmpty { Text(tr("请连接独立的立体声输出", "Connect a separate stereo output")) }
      ForEach(ports) { port in
        Button {
          guard session.readyToEdit, let bus = session.graph.buses.first, session.graph.buses.count == 1 else { return }
          if bus.monitor { session.setMonitor(bus.id, output: port.id) }
          else { monitorChoice = port.id }
        } label: {
          if port.id == overviewDevice?.id { Label(port.name, systemImage: "checkmark") }
          else { Text(port.name) }
        }
      }
      Divider()
      Button(tr("刷新设备", "Refresh devices")) { session.refresh() }
    } label: {
      HStack(spacing: 6) {
        Image(systemName: "headphones")
        Text(name).lineLimit(1).truncationMode(.middle)
        Spacer(minLength: 0)
        Image(systemName: session.readyToEdit ? "chevron.down" : "lock.fill").font(.caption)
      }
      .font(.system(size: 13, weight: .medium)).foregroundStyle(offline ? skin.accent : skin.text)
      .padding(.horizontal, 10).frame(width: 166, height: 30).contentShape(Capsule())
      .background(skin.grid.opacity(0.09), in: Capsule())
      .overlay { Capsule().strokeBorder(skin.grid.opacity(0.18)) }
    }
    .menuStyle(.button).menuIndicator(.hidden).disabled(!session.readyToEdit)
    .help(title + " · " + name).accessibilityLabel(title).accessibilityValue(name)
    .accessibilityIdentifier("audio.overview.monitorOutput")
  }

  @ViewBuilder private func toolbarSymbol(_ symbol: String) -> some View {
    if windowToolbar {
      AudioCircle3(symbol: symbol, size: 30)
    } else {
      Image(systemName: symbol).font(.system(size: 16, weight: .medium))
        .frame(width: 38, height: 34).contentShape(Rectangle())
    }
  }

  private var more: some View {
    let target = command
    return Menu {
      Button(tr("输出设置…", "Output settings…"), systemImage: "hifispeaker.2") { session.showOutputDesk = true }
        .accessibilityIdentifier("audio.output.settings")
      Divider()
      if routing {
        Button(tr("添加总线", "Add bus"), systemImage: "plus.square.on.square", action: addBus)
          .disabled(!session.readyToEdit || session.graph.buses.count >= 8)
        Button(tr("刷新设备", "Refresh devices"), systemImage: "arrow.clockwise") {
          session.refresh()
          session.listApps()
        }.disabled(!session.readyToEdit)
        presets
      } else {
        if windowToolbar {
          Button(overview ? tr("刷新应用和设备", "Refresh apps and devices") : tr("刷新应用", "Refresh apps"),
            systemImage: "arrow.clockwise") {
            session.refresh()
            session.playback.scan()
          }.disabled(session.playback.scanning)
        }
        if overview {
          Button(tr("编辑接线", "Edit routing"), systemImage: "point.3.connected.trianglepath.dotted") {
            session.pane = .canvas
          }
          if session.playback.active {
            Button(tr("查看接管中的应用", "Show active apps"), systemImage: "slider.vertical.3") {
              session.pane = .playback
            }
          }
        }
        if !overview && session.playback.states.count > 1 {
          Button(session.hasLinks ? tr("停止采集并全部还原", "Stop capture and restore all") : tr("全部还原", "Restore all"), systemImage: "speaker.wave.2") { session.playback.stopAll() }
        }
      }
      Divider()
      Button(target.undoTitle, systemImage: "arrow.uturn.backward") { target.step(false) }
        .disabled(!target.canUndo)
      Button(target.redoTitle, systemImage: "arrow.uturn.forward") { target.step(true) }
        .disabled(!target.canRedo)
    } label: { toolbarSymbol("ellipsis") }
    .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
    .help(tr("更多选项", "More options")).accessibilityLabel(tr("更多选项", "More options"))
  }

  private func showSources() {
    session.refresh()
    session.listApps()
    chooseApp = true
  }
  private var addButton: some View {
    Button(action: showSources) {
      Label(tr("添加音源", "Add source"), systemImage: "plus")
    }.buttonStyle(AudioAction3(color: skin.audioTint)).disabled(!session.readyToEdit)
  }
  private func addBus() {
    let names = Set(session.graph.buses.map(\.name))
    let number = (2...9).first { !names.contains("Mix \($0)") } ?? 2
    let next = LoopBus3(name: "Mix \(number)")
    session.edit { $0.graph.buses.append(next) }
    busID = next.id
  }
  private var presets: some View {
    Menu(tr("预设", "Presets"), systemImage: "folder") {
      Button(tr("另存为…", "Save as…")) { name = ""; save = true }.disabled(empty)
      ForEach(session.presetNames, id: \.self) { value in
        Button(value) { session.loadPreset(value) }
      }
      if !session.presetNames.isEmpty {
        Menu(tr("删除", "Delete")) {
          ForEach(session.presetNames, id: \.self) { value in
            Button(value) { removing = value }
          }
        }
      }
      Divider()
      Button(tr("清空接线", "New patch")) { session.edit { $0 = LoopPatch3() } }.disabled(empty)
    }.disabled(!session.readyToEdit || (empty && session.presetNames.isEmpty))
  }

  private func cableRow(_ cable: LoopCable3) -> some View {
    func edit(_ change: (inout LoopCable3) -> Void) {
      session.edit { patch in
        if let i = patch.graph.cables.firstIndex(where: { $0.id == cable.id }) { change(&patch.graph.cables[i]) }
      }
    }
    let destination = session.graph.buses.first { $0.id == cable.bus }?.displayName ?? ""
    return HStack(spacing: 8) {
      if session.graph.mix(for: cable.source).muted {
        Image(systemName: "speaker.slash.fill").foregroundStyle(skin.accent)
          .help(tr("音源已静音。在音源上取消静音。", "Unmute the source on its card."))
          .accessibilityLabel(tr("音源已静音", "Source muted"))
      }
      Text(session.label(cable.source) + " → " + destination).font(.callout.bold()).lineLimit(1)
        .truncationMode(.middle).frame(maxWidth: .infinity, alignment: .leading)
      SendFXButton3(session: session, cable: cable).id(cable.id)
      pad("", cable.muted ? "speaker.slash.fill" : "speaker.wave.2", cable.muted, 28) {
        edit { $0.muted.toggle() }
      }.accessibilityLabel(tr("静音", "Mute"))
      Slider(value: Binding(get: { cable.gainDB }, set: { v in edit { $0.gainDB = v } }), in: -60...12,
        onEditingChanged: session.drag).frame(width: 118).accessibilityLabel(tr("增益", "Gain"))
      Text(String(format: "%+.1f dB", cable.gainDB)).monospacedDigit().frame(width: 72)
      Slider(value: Binding(get: { cable.pan }, set: { v in edit { $0.pan = v } }), in: -1...1,
        onEditingChanged: session.drag).frame(width: 82).accessibilityLabel(tr("声像", "Pan"))
      Text(abs(cable.pan) < 0.01 ? "C" : (cable.pan < 0 ? "L" : "R") + "\(Int(abs(cable.pan) * 100))")
        .monospacedDigit().frame(width: 40)
      Menu {
        Button(tr("重置音量和声像", "Reset gain and pan")) {
          edit { $0.gainDB = 0; $0.pan = $0.source.defaultPan }
        }
        Button(tr("断开连线", "Disconnect")) {
          session.edit { $0.graph.cables.removeAll { $0.id == cable.id } }
        }.disabled(!session.readyToEdit)
        Button(tr("移除音源", "Remove source")) { session.edit { $0.remove(cable.source) } }
          .disabled(!session.readyToEdit)
      } label: { Image(systemName: "ellipsis.circle") }.fixedSize()
      AudioTool3(icon: "xmark", title: tr("关闭", "Close")) { session.selected = nil }
    }.frame(height: 34).disabled(!session.canMix)
  }
  private var takeStatus: String {
    let total = session.takes.count
    if total == 1 {
      return session.allTakesSaved ? tr("已导出 1 段录音", "1 take exported") : tr("1 段录音待导出", "1 take ready")
    }
    return tr("已导出 \(session.savedTakes.count) / \(total) 段录音", "\(session.savedTakes.count) of \(total) takes exported")
  }

  private var monitorDestination: some View {
    let graph = session.graph
    let current = session.monitorInterrupted ? nil : session.monitorOutputs.first { $0.id == graph.output }
    let name = session.monitorInterrupted ? tr("监听已停止", "Monitor off")
      : current?.name ?? tr("设备离线", "Device offline")
    let buses = graph.buses.filter(\.monitor).map(\.displayName).joined(separator: ", ")
    let title = tr("监听输出", "Monitor output")
    return Menu {
      Text(tr("监听总线", "Monitored buses") + " · " + buses)
      Divider()
      ForEach(session.monitorOutputs) { port in
        Button {
          if let bus = session.graph.buses.first(where: \.monitor) {
            session.setMonitor(bus.id, output: port.id)
          }
        } label: {
          if current?.id == port.id { Label(port.name, systemImage: "checkmark") }
          else { Text(port.name) }
        }
      }
    } label: {
      HStack(spacing: 8) {
        Image(systemName: "headphones").font(.system(size: 15, weight: .medium))
        VStack(alignment: .leading, spacing: 1) {
          Text(graph.buses.filter(\.monitor).count > 1 ? tr("共享监听", "Shared monitor") : title)
            .font(.system(size: 10.5, weight: .medium)).foregroundStyle(skin.audioHint)
          Text(name).font(.system(size: 12.5, weight: .medium)).lineLimit(1).truncationMode(.middle)
        }
        if session.readyToEdit { Image(systemName: "chevron.down").font(.caption.weight(.semibold)) }
      }
      .foregroundStyle(current == nil ? skin.accent : skin.text).frame(maxWidth: 220, alignment: .leading)
        .frame(height: 34).contentShape(Rectangle())
    }.menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
      .help(name + " · " + buses).accessibilityLabel(title).accessibilityValue(name + " · " + buses)
      .disabled(!session.readyToEdit)
  }

  private var transportTime: some View {
    let seconds = session.locked ? Int(session.elapsed) : 0
    return VStack(alignment: .leading, spacing: 0) {
      Text(String(format: "%02d:%02d", seconds / 60, seconds % 60))
        .font(.system(size: 17, weight: .medium).monospacedDigit())
      if let remaining = session.remainingRecording(desk) {
        ZStack(alignment: .leading) {
          // Reserve both formats so the last partial second cannot move nearby controls.
          Text(session.recordingLabel(60)).hidden()
          Text(session.recordingLabel(0.5)).hidden()
          Text(session.recordingLabel(remaining)).accessibilityIdentifier("audio.timeRemaining")
        }
          .font(.system(size: 11, weight: .medium).monospacedDigit())
          .foregroundStyle(remaining <= 10 ? skin.accent : skin.audioHint)
      }
    }.fixedSize()
  }

  private var windowTransport: some View {
    HStack(spacing: 16) {
      if !session.takes.isEmpty {
        Label(takeStatus, systemImage: "waveform").font(.body.monospacedDigit())
        Spacer(minLength: 4)
        if session.playback.active {
          Button(tr("查看接管中的应用", "Show active apps")) { session.pane = .playback }
        }
        Menu(tr("导出 WAV", "Export WAV")) {
          ForEach(session.takes) { take in
            Button { session.export(take) } label: {
              if session.savedTakes[take.id] != nil { Label(take.name, systemImage: "checkmark") }
              else { Text(take.name) }
            }
          }
        }.fixedSize().disabled(session.checkingExports).focused($reviewingTake)
        if session.checkingExports {
          ProgressView().controlSize(.small).accessibilityLabel(tr("核对录音文件", "Checking exported takes"))
        } else if session.allTakesSaved {
          Button(tr("完成", "Done")) { session.finishSavedTakes() }
            .buttonStyle(AudioAction3(color: skin.audioTint))
            .help(tr("保留已导出的文件并清除临时录音", "Keep exported files and clear the temporary takes"))
        } else {
          pad(tr("清除", "Clear"), "trash") { confirmDiscard = true }
        }
      } else if overview && session.graph.cables.isEmpty && !session.locked {
        Label(tr("添加音源即可录音。", "Add a source to record."), systemImage: "waveform")
          .foregroundStyle(skin.audioHint)
        Spacer()
        addButton
      } else {
        let records = session.edits.patch.recordings > 0
        HStack(spacing: 8) {
          Image(systemName: records ? "record.circle" : "waveform")
            .foregroundStyle(session.live ? skin.track(1) : skin.audioHint).font(.system(size: 16))
          transportTime
        }.fixedSize().help(scope)
        Text(windowStatus).font(.system(size: 12)).foregroundStyle(skin.audioHint)
          .fixedSize(horizontal: false, vertical: true).help(scope)
        Spacer(minLength: 2)
        if overview {
          overviewControls
        } else {
          if session.edits.patch.monitored { monitorDestination }
          if !session.locked {
            Button {
              if session.busInstalled { session.listApps() }
              publish = true
            } label: {
              Label(tr("虚拟总线", "Virtual bus"), systemImage: "waveform.and.mic")
                .font(.system(size: 12.5, weight: .medium)).fixedSize()
            }.buttonStyle(.bordered).buttonBorderShape(.capsule).controlSize(.large)
              .popover(isPresented: $publish) { VirtualSendPanel3(session: session, desk: desk) }
          }
          AudioTransport3(locked: session.locked) {
            if session.locked { session.stop() } else { session.start(nil) }
          }.disabled(session.phase == .stopping || session.graph.cables.isEmpty)
        }
      }
    }.frame(minHeight: 34)
  }

  @ViewBuilder private var overviewControls: some View {
    let graph = session.graph
    if graph.buses.count == 1, let bus = graph.buses.first {
      let label = bus.displayName + " · " + tr("监听", "Monitor")
      let output = overviewDevice
      Toggle(isOn: Binding(get: { bus.monitor }, set: { on in
        guard !on || output != nil else { return }
        if !on { monitorChoice = graph.output }
        session.setMonitor(bus.id, output: on ? output?.id : nil)
      })) {
        Text(label).lineLimit(1).truncationMode(.middle).frame(maxWidth: 172, alignment: .trailing)
      }
      .toggleStyle(.switch).controlSize(.small)
      .disabled(!session.readyToEdit || (!bus.monitor && (output == nil || session.mixerPlays(bus.id))))
      .help(output?.name ?? tr("请在工具栏选择监听输出", "Choose a monitor output in the toolbar"))
      .accessibilityLabel(label).accessibilityIdentifier("audio.overview.monitor")
    } else {
      Button { session.pane = .canvas } label: {
        Label(tr("总线监听", "Bus monitors"), systemImage: "headphones")
      }.fixedSize().buttonStyle(.bordered).buttonBorderShape(.capsule)
    }
    let records = session.edits.patch.recordings > 0
    let label = session.locked ? tr("停止", "Stop") : (records ? tr("录音", "Record") : tr("启动", "Start"))
    Button {
      if session.locked { session.stop() } else { session.start(nil) }
    } label: {
      Label(label, systemImage: session.locked ? "stop.fill" : (records ? "circle.fill" : "play.fill"))
        .frame(width: 70)
    }
    .buttonStyle(AudioAction3(color: session.locked || records ? skin.track(1) : skin.audioTint))
    .disabled(session.phase == .stopping || (!session.locked && !records && !session.edits.patch.monitored))
    .help(scope).accessibilityIdentifier("audio.transport")
  }

  private var windowStatus: String {
    let patch = session.edits.patch
    if session.monitorInterrupted { return tr("监听已停止", "Monitor off") }
    if waiting || patch.wholeSystem || session.sharedBus != nil || session.linkedHint != nil { return scope }
    if !patch.monitored && patch.recordings == 0 { return tr("请选择录音或监听", "Choose Record or Monitor") }
    if !patch.monitored { return session.live ? scope : tr("准备录音", "Ready to record") }
    let hint = tr("建议用耳机 · 约 80 毫秒", "Use headphones · ~80 ms")
    if patch.recordings == 0 { return tr("仅监听", "Monitor only") + " · " + hint }
    return session.live ? tr("正在录音", "Recording") + " · " + hint : hint
  }

  private var footer: some View {
    VStack(alignment: .leading, spacing: 6) {
      if desk != nil && session.readyToEdit && !session.graph.recordingFX.isEmpty {
        Label(tr("录音将包含效果", "Effects will be recorded") + " · " +
          session.graph.recordingFX.map(\.displayName).joined(separator: ", "), systemImage: "waveform")
          .font(.callout).foregroundStyle(skin.accent)
      }
      HStack(spacing: 10) {
        if !session.takes.isEmpty {
          Menu(tr("导出 WAV", "Export WAV")) {
            ForEach(session.takes) { take in Button(take.name) { session.export(take) } }
          }.fixedSize().focused($reviewingTake)
          Text(tr("录音已就绪", "Takes ready") + " · \(session.takes.count)")
          Spacer()
          pad(tr("清除", "Clear"), "trash") { confirmDiscard = true }
          if desk != nil {
            pad(tr("查看录音", "Review takes"), "list.bullet", true) {
              review = TakeReview(ids: session.takes.map(\.id))
            }.disabled(session.locked).accessibilityIdentifier("studio.audio.review")
          }
        } else {
          HStack(spacing: 9) {
            if session.locked { Circle().fill(skin.track(1)).frame(width: 8, height: 8) }
            transportTime
            Text(scope).font(.callout).foregroundStyle(skin.audioHint).fixedSize(horizontal: false, vertical: true)
          }
          Spacer(minLength: 4)
          if !session.locked {
            Button {
              if session.busInstalled { session.listApps() }
              publish = true
            } label: {
              Label(tr("虚拟总线", "Virtual bus"), systemImage: "waveform.and.mic")
                .font(.callout.weight(.medium)).fixedSize().padding(.horizontal, 8)
            }.buttonStyle(.plain).popover(isPresented: $publish) { VirtualSendPanel3(session: session, desk: desk) }
          }
          Button {
              if session.locked { session.stop() } else { session.start(desk) }
          } label: {
            Label(session.locked ? tr("停止", "Stop") : tr("启动", "Start"),
              systemImage: session.locked ? "stop.fill" : "play.fill").fixedSize()
          }.buttonStyle(AudioAction3(color: session.locked ? skin.track(1) : skin.audioTint))
            .disabled(session.phase == .stopping || session.graph.cables.isEmpty)
            .accessibilityIdentifier("audio.transport")
        }
      }
    }
  }
  private var scope: String {
    let patch = session.edits.patch
    let action = patch.recordings > 0 ? tr("本地录音", "Local recording") : tr("仅监听", "Monitor only")
    if waiting { return tr("正在切换设备…", "Switching audio devices…") }
    if let bus = session.graph.buses.first(where: { $0.id == session.sharedBus }) {
      return bus.displayName + " → Bunla Virtual Bus"
    }
    if patch.wholeSystem { return action + tr(" · 包括全系统声音、通知和通话。", " · All system audio, including alerts and calls.") }
    if let hint = session.linkedHint { return hint }
    if patch.monitored { return action + tr(" · 用耳机监听，约 80 毫秒缓冲。", " · Use headphones. Approx. 80 ms monitor buffer.") }
    return action
  }
}

/// The sheet owns the draft. Switching activities clears all assignments.
struct StudioRecipeSheet3: View {
  @ObservedObject var session: LoopSession3
  let previous: LoopPatch3
  @Environment(\.dismiss) private var dismiss
  @Environment(\.studioSkin) private var skin
  @State private var draft: StudioRecipe3
  @State private var error = ""
  init(session: LoopSession3, previous: LoopPatch3, draft: StudioRecipe3 = StudioRecipe3()) {
    self.session = session
    self.previous = previous
    _draft = State(initialValue: draft)
  }

  private var practice: Bool { draft.kind == .practice }
  private var outputs: [AudioPort3] {
    session.outputs.filter { $0.channels >= 2 && AppPlayback3.allowsOutput($0.id) }
  }

  private func label(_ port: AudioPort3, _ channel: Int) -> String {
    let peers = session.inputs.filter { $0.name == port.name }.map(\.id).sorted()
    let device = peers.count > 1 ? port.name + " · \((peers.firstIndex(of: port.id) ?? 0) + 1)" : port.name
    let name = port.labels.indices.contains(channel) ? port.labels[channel] : ""
    return device + " · IN \(channel + 1)" + (name.isEmpty ? "" : " · " + name)
  }

  private func available(_ choice: StudioRecipe3.Source) -> Bool {
    switch choice {
    case .channel(let uid, let index):
      return session.inputs.contains { $0.id == uid && index < $0.channels }
    case .app(let id): return session.apps.contains { $0.id == id }
    }
  }

  private func source(_ title: String, _ choice: Binding<StudioRecipe3.Source?>, apps: Bool) -> some View {
    Picker(title, selection: choice) {
      Text(tr("未选择", "Unassigned")).tag(nil as StudioRecipe3.Source?)
      if let selected = choice.wrappedValue, !available(selected) {
        Text(tr("音源离线", "Source offline")).tag(Optional(selected))
      }
      ForEach(session.inputs.filter { AppPlayback3.allowsOutput($0.id) }) { port in
        ForEach(0..<min(96, port.channels), id: \.self) { index in
          Text(label(port, index)).tag(Optional(StudioRecipe3.Source.channel(port.id, index)))
        }
      }
      if apps && !session.apps.isEmpty {
        Divider()
        ForEach(session.apps, id: \.id) { app in
          Text(app.name + " · L/R").tag(Optional(StudioRecipe3.Source.app(app.id)))
        }
      }
    }
  }

  private func names(_ bus: LoopBus3, in graph: LoopGraph3) -> String {
    var seen = Set<LoopSource3>()
    return graph.cables.compactMap { wire -> String? in
      guard wire.bus == bus.id, seen.insert(wire.source.mixKey).inserted else { return nil }
      if let uid = wire.source.inputDevice(in: graph), let index = wire.source.inputIndex,
        let port = session.inputs.first(where: { $0.id == uid }) { return label(port, index) }
      return session.sourceTitle(wire.source) + " · L/R"
    }.joined(separator: " + ")
  }

  private func destinations(_ patch: LoopPatch3) -> some View {
    VStack(alignment: .leading, spacing: 7) {
      ForEach(patch.graph.buses) { bus in
        let action = bus.record ? tr("录音", "Record") : tr("仅监听", "Monitor only")
        let port = outputs.first { $0.id == patch.graph.output }
        let name = bus.monitor ? port.map(session.outputName3) ?? bus.name : bus.name
        Label(action + " · " + names(bus, in: patch.graph) + " → " + name,
          systemImage: bus.record ? "record.circle" : "headphones")
          .foregroundStyle(bus.record ? skin.track(1) : skin.audioTint)
      }
    }
  }
  var body: some View {
    let proposal = Result { try session.previewRecipe(draft, replacing: previous) }
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Text(tr("接线引导", "Guided setup")).font(.title3.bold())
        Spacer()
        Button(tr("刷新设备和应用", "Refresh devices and apps")) {
          session.refresh()
          session.listApps(reportIfEmpty: false)
          error = ""
        }
      }
      Picker(tr("录音方式", "Recording setup"), selection: Binding(get: { draft.kind }, set: {
        draft = StudioRecipe3(kind: $0)
        error = ""
      })) {
        Text(tr("跟随参考音练习", "Practice with a reference")).tag(StudioRecipe3.Kind.practice)
        Text(tr("分轨教学", "Teach two parts")).tag(StudioRecipe3.Kind.teaching)
      }.pickerStyle(.segmented).labelsHidden().accessibilityLabel(tr("录音方式", "Recording setup"))
      ScrollView {
        VStack(alignment: .leading, spacing: 7) {
          if practice {
            source(tr("乐器", "Instrument"), $draft.first, apps: false)
            source(tr("参考音", "Reference"), $draft.second, apps: true)
            Picker(tr("耳机输出", "Headphones"), selection: $draft.output) {
              Text(tr("未选择", "Unassigned")).tag("")
              if !draft.output.isEmpty && !outputs.contains(where: { $0.id == draft.output }) {
                Text(tr("设备离线", "Device offline")).tag(draft.output)
              }
              ForEach(outputs) { port in Text(session.outputName3(port)).tag(port.id) }
            }
            Toggle(tr("用软件监听乐器", "Monitor instrument in software"),
              isOn: $draft.monitorInstrument)
            Text(tr("软件监听缓冲约 80 毫秒。建议用声卡直通监听乐器。只选一种监听方式。",
              "Software monitoring adds about 80 ms. Prefer direct monitoring on your interface. Use only one path.")).font(.callout)
            if case .app = draft.second {
              Text(tr("参考应用仍会在原设备播放。请检查其输出，避免外放或重复监听。",
                "The app still plays on its own output. Check that route to avoid speakers or doubled sound.")).font(.callout)
            }
          } else {
            source(tr("声部一", "Part 1"), $draft.first, apps: true)
            source(tr("声部二", "Part 2"), $draft.second, apps: true)
            Text(tr("请两位参与者各自选择同意录制的音源。两轨同时开始，软件监听关闭。",
              "Each participant chooses a source they agree to record. Both tracks start together with software monitoring off."))
          }
          Divider()
          Text(tr("接线预览", "Patch preview")).font(.headline)
          switch proposal {
          case .success(let patch):
            destinations(patch)
            if !error.isEmpty { Text(error).foregroundStyle(skin.accent) }
          case .failure(let problem): Text(problem.localizedDescription).foregroundStyle(skin.accent)
          }
          Text(tr("替换当前接线，可撤销。虚拟发送关闭。接线后请另按「启动」。",
            "This replaces the current patch in one undoable edit. Virtual send stays off. Choose Start separately."))
            .font(.callout).foregroundStyle(skin.audioHint)
        }.fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
      }
      HStack {
        Spacer()
        Button(tr("取消", "Cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
        Button(tr("替换接线", "Replace patch")) {
          do {
            let patch = try proposal.get()
            if !patch.apps.isEmpty { session.listApps(reportIfEmpty: false) }
            try session.applyRecipe(patch, replacing: previous)
            dismiss()
          } catch { self.error = error.localizedDescription }
        }.disabled((try? proposal.get()) == nil).keyboardShortcut(.defaultAction)
          .accessibilityIdentifier("studio.audio.apply")
      }
    }.padding(20).frame(width: 536, height: 455)
      .onChange(of: draft) { error = "" }
      .foregroundStyle(skin.text).background(skin.audioSurface).preferredColorScheme(skin.scheme)
  }
}

struct StudioTakeReview3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var desk: Desk3
  let reviewed: [UUID]
  let accepted: () -> Void
  @Environment(\.dismiss) private var dismiss
  @Environment(\.studioSkin) private var skin
  @State private var failure = ""

  var body: some View {
    let issue = session.insertionIssue(desk, reviewed: reviewed)
    let clock = desk.score.clock
    let bar = clock.bar(desk.at) + 1
    let seconds = String(format: "%.3f", clock.seconds(desk.at))
    VStack(alignment: .leading, spacing: 12) {
      Text(tr("查看录音", "Review takes")).font(.title3.bold())
      Text(tr("工程光标 · 第 \(bar) 小节 · \(seconds) 秒", "Project cursor · Bar \(bar) · \(seconds) s"))
        .monospacedDigit()
      ScrollView {
        VStack(alignment: .leading, spacing: 8) {
          ForEach(session.takes) { take in
            HStack {
              Label(take.name, systemImage: "waveform")
              Spacer()
              Text(String(format: "%.3f s", take.duration)).monospacedDigit()
            }.accessibilityElement(children: .combine)
          }
        }
      }.frame(maxHeight: 130)
      Text(tr("所有新轨从光标位置开始。工程撤销会一起移除这些轨道，已导出的 WAV 不受影响，录音不会回到待处理列表。",
        "All new tracks start at the cursor. Project Undo removes them together. Exported WAVs stay saved and the takes won’t return to this list."))
      if session.playback.active {
        Button(tr("还原所有应用输出", "Restore all app outputs")) { session.playback.stopAll() }
        Text(tr("还原后可能恢复外放，请先暂停播放。", "Pause playback first. Speakers may resume."))
      }
      if let message = issue ?? (failure.isEmpty ? nil : failure) {
        Text(message).foregroundStyle(skin.accent)
      }
      HStack {
        Spacer()
        Button(tr("取消", "Cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
        Button(tr("写入工程", "Add to project")) {
          if session.insert(desk, reviewed: reviewed) { accepted() } else { failure = session.message }
        }.disabled(issue != nil).keyboardShortcut(.defaultAction)
          .accessibilityIdentifier("studio.audio.insert")
      }
    }.padding(20).frame(width: 480).fixedSize(horizontal: false, vertical: true)
      .foregroundStyle(skin.text).background(skin.audioSurface).preferredColorScheme(skin.scheme)
  }
}

/// Source trim precedes every cable. Cable trims, pan and individual mutes remain independent.
struct LoopSourceStrip3: View {
  @Environment(\.studioSkin) private var skin
  @ObservedObject var session: LoopSession3
  let source: LoopSource3

  private var destinations: String {
    let links = session.graph.cables.filter { $0.source.mixKey == source.mixKey }
    let ids = Set(links.map(\.bus))
    let names = session.graph.buses.filter { ids.contains($0.id) }.map(\.displayName)
    let stereo = source.inputIndex == nil && Set(links.map(\.source)).count == 2
    return (stereo ? "L + R  →  " : "→  ") + names.joined(separator: ", ")
  }

  var body: some View {
    let mix = session.graph.mix(for: source)
    let name = session.sourceTitle(source)
    let routes = destinations
    let mute = mix.muted ? tr("取消音源静音", "Unmute source") : tr("音源静音", "Mute source")
    let level = String(format: "%+.1f dB", mix.gainDB)
    HStack(spacing: 8) {
      VStack(alignment: .leading, spacing: 2) {
        Text(name).font(.callout.bold()).lineLimit(1).truncationMode(.middle)
        Text(routes).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }.frame(maxWidth: .infinity, alignment: .leading).help(name + " " + routes)
      AudioFader3(value: mix.gainDB, range: -60...12, tint: skin.track(4),
        title: name + " · " + tr("所有总线的音源增益", "Source gain on all buses"), readout: level,
        change: { value in session.editSource(source) { $0.gainDB = value } }, drag: session.drag).frame(width: 100)
      Button(level) { session.editSource(source) { $0.gainDB = 0 } }
        .buttonStyle(.plain).font(.callout.monospacedDigit()).frame(width: 69)
        .help(tr("重置音源增益至 0 dB", "Reset source gain to 0 dB"))
        .accessibilityLabel(name + " · " + tr("重置音源增益", "Reset source gain"))
      AudioTool3(icon: mix.muted ? "speaker.slash.fill" : "speaker.wave.2.fill", title: mute, highlighted: mix.muted) {
        session.editSource(source) { $0.muted.toggle() }
      }.help(mute).accessibilityLabel(name + " · " + mute)
    }.disabled(!session.canMix)
  }
}
struct AudioSources3: View {
  @ObservedObject var session: LoopSession3
  @Binding var destination: UUID?
  @State private var query = ""
  @State private var interface: AudioPort3?
  @Environment(\.dismiss) private var dismiss
  @Environment(\.studioSkin) private var skin
  private var bus: UUID {
    session.graph.buses.first(where: { $0.id == destination })?.id ?? session.graph.buses[0].id
  }
  private func add(_ sources: [LoopSource3]) {
    session.add(sources, to: bus)
    session.selected = nil
    dismiss()
  }
  private func matches(_ title: String) -> Bool { query.isEmpty || title.localizedCaseInsensitiveContains(query) }
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack {
        Text(tr("添加音源", "Add source")).font(.title3.bold())
        Spacer()
        if session.graph.buses.count > 1 {
          Picker(tr("接到", "To"), selection: Binding(get: { bus }, set: { destination = $0 })) {
            ForEach(session.graph.buses) { Text($0.displayName).tag($0.id) }
          }.frame(width: 146)
        }
        AudioTool3(icon: "xmark", title: tr("关闭", "Close")) { dismiss() }.keyboardShortcut(.cancelAction)
      }
      TextField(tr("查找设备或应用", "Find a device or app"), text: $query).studioTextField()
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 8) {
          ForEach(session.inputs.filter { matches($0.name) }) { port in
            Button { interface = port } label: {
              HStack {
                AudioGlyph3(symbol: "hifispeaker.2", color: skin.audioTint, size: 24)
                Text(port.description).lineLimit(1)
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(skin.audioHint)
              }.contentShape(Rectangle()).padding(.vertical, 3)
            }.disabled(port.channels == 0)
          }
          if matches(tr("系统声音", "System audio")) {
            Button { add([.system(0), .system(1)]) } label: {
              Label(tr("系统声音（包括通知和通话）", "System audio including notifications and calls"),
                systemImage: "speaker.wave.2.fill")
            }.disabled(!session.edits.patch.apps.isEmpty).padding(.vertical, 5)
          }
          Divider()
          if session.edits.patch.wholeSystem {
            Text(tr("移除系统声音后可添加单个应用。", "Remove system audio to add individual apps."))
          } else {
            let rows = session.apps.filter { matches($0.name) }
            if rows.isEmpty { Text(tr("未找到应用", "No matching apps")).foregroundStyle(skin.audioHint) }
            ForEach(rows, id: \.id) { app in
              Button { add([.application(app.id, 0), .application(app.id, 1)]) } label: {
                HStack {
                  AudioGlyph3(symbol: "music.note", color: skin.audioTint, size: 24, app: app.id)
                  Text(app.name)
                  Spacer()
                  Image(systemName: "plus").foregroundStyle(skin.audioHint)
                }.padding(.vertical, 3).contentShape(Rectangle())
              }
            }
          }
        }.buttonStyle(.plain).padding(.trailing, 6)
      }
    }.padding(18).frame(width: 390, height: 385)
      .foregroundStyle(skin.text).background(skin.audioSurface).preferredColorScheme(skin.scheme)
      .sheet(item: $interface) { port in
        AudioInputs3(session: session, port: port, bus: bus) {
          interface = nil
          dismiss()
        }
      }
  }
}

/// Each bus retains its own selections until Apply commits all changes together.
struct AudioInputs3: View {
  @ObservedObject var session: LoopSession3
  let port: AudioPort3
  let apply: () -> Void
  @Environment(\.dismiss) private var dismiss
  @Environment(\.studioSkin) private var skin
  @State private var bus: UUID
  @State private var draft: LoopSession3.InputMap
  @State private var error = ""

  init(session: LoopSession3, port: AudioPort3, bus: UUID?, apply: @escaping () -> Void) {
    self.session = session
    self.port = port
    self.apply = apply
    _bus = State(initialValue: bus ?? session.graph.buses[0].id)
    _draft = State(initialValue: session.inputMap(port.id))
  }
  private var count: Int { min(96, port.channels) }
  private func row(_ channel: Int) -> some View {
    let label = port.labels.indices.contains(channel) ? port.labels[channel] : ""
    let pan = draft[bus]?[channel]
    return Toggle(isOn: Binding(get: { draft[bus]?[channel] != nil }, set: { enabled in
      draft[bus, default: [:]][channel] = enabled ? 0 : nil
    })) {
      HStack {
        Text("IN \(channel + 1)").font(.body.monospacedDigit().weight(.medium)).frame(width: 52, alignment: .leading)
        Text(label).lineLimit(1).foregroundStyle(skin.audioHint)
        Spacer()
        if let pan, abs(pan) == 1 { Text(pan < 0 ? "L" : "R").bold().foregroundStyle(skin.audioTint) }
      }.contentShape(Rectangle())
    }.toggleStyle(ChannelToggle()).padding(.vertical, 2)
  }
  private struct ChannelToggle: ToggleStyle {
    @Environment(\.studioSkin) private var skin
    func makeBody(configuration: Configuration) -> some View {
      Button { configuration.isOn.toggle() } label: {
        HStack(spacing: 9) {
          Image(systemName: configuration.isOn ? "checkmark.circle.fill" : "circle")
            .font(.system(size: 18, weight: .medium))
            .foregroundStyle(configuration.isOn ? skin.audioTint : skin.audioHint)
            .accessibilityHidden(true)
          configuration.label
        }.frame(minHeight: 25).contentShape(Rectangle())
      }.buttonStyle(.plain).motion3(configuration.isOn, .selection)
        .accessibilityRepresentation { Toggle(isOn: configuration.$isOn) { configuration.label } }
    }
  }
  private func pair(_ i: Int) -> some View {
    let stereo = draft[bus]?[i] == -1 && draft[bus]?[i+1] == 1
    return HStack(spacing: 12) {
      VStack {
        row(i)
        if i+1 < count { row(i+1) }
      }
      if i+1 < count {
        Button {
          draft[bus, default: [:]][i] = stereo ? 0 : -1
          draft[bus, default: [:]][i+1] = stereo ? 0 : 1
        } label: {
          Label(tr("立体声", "Stereo"), systemImage: stereo ? "link" : "link.badge.plus")
            .foregroundStyle(stereo ? skin.audioTint : skin.audioHint)
        }.buttonStyle(.bordered).buttonBorderShape(.capsule)
        .accessibilityValue(stereo ? tr("已配对", "Paired") : tr("独立", "Independent"))
        .help(stereo ? tr("将这两路恢复为居中", "Center both channels") : tr("分别接到左、右声道", "Pan the pair left and right"))
      }
    }.padding(.horizontal, 12).padding(.vertical, 6)
      .background(skin.text.opacity(0.06), in: RoundedRectangle(cornerRadius: 12))
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(port.name).font(.title3.bold()).lineLimit(1)
      HStack {
        Text(tr("输入通道", "Input channels")).foregroundStyle(skin.audioHint)
        Spacer()
        Picker(tr("接到", "To"), selection: $bus) {
          ForEach(session.graph.buses) { Text($0.displayName).tag($0.id) }
        }.fixedSize().labelsHidden().accessibilityLabel(tr("目标总线", "Destination bus"))
      }
      ScrollView {
        LazyVStack(spacing: 8) {
          ForEach(Array(stride(from: 0, to: count, by: 2)), id: \.self) { pair($0) }
        }.padding(.trailing, 5)
      }
      if !error.isEmpty { Text(error).foregroundStyle(skin.accent).fixedSize(horizontal: false, vertical: true) }
      HStack {
        Text(tr("已选 \(draft[bus]?.count ?? 0) 路", "\(draft[bus]?.count ?? 0) selected")).foregroundStyle(skin.audioHint)
        Spacer()
        Button(tr("取消", "Cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
        Button(tr("应用", "Apply")) {
          do { try session.configureInputs(port.id, draft); apply() } catch { self.error = error.localizedDescription }
        }.keyboardShortcut(.defaultAction)
          .disabled(!session.readyToEdit || draft.filter { !$0.value.isEmpty } == session.inputMap(port.id))
      }
    }
    .padding(18).frame(width: 414, height: min(430, 186 + 82 * CGFloat((count+1)/2)))
    .foregroundStyle(skin.text).background(skin.audioSurface).tint(skin.audioTint).preferredColorScheme(skin.scheme)
  }
}

extension LoopBus3 {
  var displayName: String {
    if name == "Mix" { return tr("主混音", "Main mix") }
    if name.hasPrefix("Mix "), let number = Int(name.dropFirst(4)) { return tr("混音 ", "Mix ") + String(number) }
    return name
  }
}

extension LoopSession3 {
  var overviewSummary: String {
    // The toolbar remains visible in every pane. Count unique sources without
    // laying out an entire Overview on every level change.
    let count = Set(graph.connectedSources).union(playback.apps.map { LoopSource3.application($0.id, 0) }).count
    return tr("\(count) 个音源", count == 1 ? "1 source" : "\(count) sources")
  }

  /// Count visible cards, including unpatched sources. A stereo pair shares a card.
  var audioSummary: String {
    if pane == .overview { return overviewSummary }
    if pane == .playback {
      let apps = playback.apps.count, active = playback.states.count
      if playback.scanning && apps == 0 { return tr("正在查找应用…", "Finding apps…") }
      let playing = tr("\(apps) 个应用", apps == 1 ? "1 app" : "\(apps) apps")
      if locked { return playing + tr(" · 正在采集", " · Capture active") }
      if !takes.isEmpty { return playing + tr(" · 录音待处理", " · Takes ready") }
      return active == 0 ? playing : playing + tr(" · \(active) 个已接管", " · \(active) routed")
    }
    let sources = Set(edits.patch.sources.map(\.mixKey)).union(graph.connectedSources).count
    let buses = graph.buses.count
    let inputs = tr("\(sources) 个音源", sources == 1 ? "1 source" : "\(sources) sources")
    if playback.active { return inputs + tr(" · 应用混音中", " · App mixer active") }
    if sources == 0 && buses == 1 { return tr("准备就绪", "Ready") }
    return inputs + " · " + tr("\(buses) 条总线", buses == 1 ? "1 bus" : "\(buses) buses")
  }
}

/// A fixed footprint keeps workspace buttons stationary as their counts change.
/// Use the session directly so shortcuts, card actions and clicks stay in sync.
private struct AudioWorkspaces3: View {
  @ObservedObject var session: LoopSession3
  @Environment(\.studioSkin) private var skin
  @Environment(\.accessibilityReduceTransparency) private var opaque
  @State private var hovered: LoopSession3.Pane?

  private var routingDetail: String {
    if session.locked { return session.live ? tr("运行中", "Live") : tr("切换中", "Working…") }
    if !session.takes.isEmpty { return tr("录音待处理", "Takes ready") }
    let inputs = Set(session.edits.patch.sources.map(\.mixKey)).union(session.graph.connectedSources).count
    let buses = session.graph.buses.count
    if inputs == 0 && buses == 1 { return tr("准备就绪", "Ready") }
    let bus = buses == 1 ? "bus" : "buses"
    return tr("\(inputs) 源 · \(buses) 总线", "\(inputs) in · \(buses) \(bus)")
  }

  private var mixerDetail: String {
    let desk = session.playback
    let count = desk.apps.count
    if desk.scanning && count == 0 { return tr("查找中", "Finding…") }
    if desk.active { return tr("\(desk.states.count) 已接管", "\(desk.states.count) routed") }
    return tr("\(count) 个应用", count == 1 ? "1 app" : "\(count) apps")
  }

  private var highlightOffset: CGFloat {
    if !AppPlayback3.supported { return session.pane == .canvas ? -50 : 50 }
    switch session.pane {
    case .canvas: return -100
    case .playback: return 0
    case .overview: return 100
    }
  }

  var body: some View {
    HStack(spacing: 0) {
      tab(.canvas, title: tr("路由", "Routing"), detail: routingDetail,
        label: LoopWorkspace3.routingTitle, symbol: "point.3.connected.trianglepath.dotted", key: "⌘1")
      tab(.playback, title: tr("混音", "Mixer"), detail: mixerDetail,
        label: tr("应用混音", "App mixer"), symbol: "slider.vertical.3", key: "⌘2")
      if AppPlayback3.supported {
        tab(.overview, title: tr("总览", "Overview"), detail: session.overviewSummary,
          label: tr("音频总览", "Audio overview"), symbol: "waveform", key: "⌘3")
      }
    }
    .background {
      Capsule().fill(skin.audioTint.opacity(skin.isLight ? 0.12 : 0.17))
        .overlay { Capsule().strokeBorder(skin.audioTint.opacity(0.52), lineWidth: 0.8) }
        .frame(width: 100, height: 32)
        .offset(x: highlightOffset)
        .allowsHitTesting(false)
    }
    .padding(2)
    .background(opaque ? skin.surface : skin.base.opacity(0.38), in: Capsule())
    .overlay { Capsule().strokeBorder(skin.grid.opacity(0.15), lineWidth: 0.65).allowsHitTesting(false) }
    .fixedSize().motion3(session.pane, .selection)
    .accessibilityElement(children: .contain)
    .accessibilityLabel(tr("音频工作区", "Audio workspace"))
  }

  private func tab(_ pane: LoopSession3.Pane, title: String, detail: String,
    label: String, symbol: String, key: String) -> some View {
    let selected = session.pane == pane
    let ink = selected ? skin.audioTint : skin.muted
    let summary = selected && pane != .overview ? session.audioSummary : detail
    return Button {
      if !selected { session.pane = pane }
    } label: {
      HStack(spacing: 6) {
        Image(systemName: symbol).font(.system(size: 13, weight: .semibold))
          .foregroundStyle(selected ? skin.onAccent : ink)
          .frame(width: 24, height: 24)
          .background(selected ? ink : skin.grid.opacity(0.08), in: Circle())
        VStack(alignment: .leading, spacing: 0) {
          Text(title).font(.system(size: 12.5, weight: .semibold)).foregroundStyle(skin.text)
          Text(detail).font(.system(size: 10).monospacedDigit())
            .foregroundStyle(selected ? ink : skin.muted).minimumScaleFactor(0.86)
        }.lineLimit(1).frame(width: 61, alignment: .leading)
      }.frame(width: 100, height: 32)
        .background(skin.grid.opacity(hovered == pane && !selected ? 0.08 : 0), in: Capsule())
        .contentShape(Capsule())
    }
    .buttonStyle(.plain)
    .onHover { inside in
      if inside { hovered = pane } else if hovered == pane { hovered = nil }
    }
    .motion3(hovered == pane, .press)
    .help("\(label)  \(key) · \(summary)")
    .accessibilityLabel(label).accessibilityValue(summary)
    .accessibilityAddTraits(selected ? .isSelected : [])
    .accessibilityIdentifier(pane == .canvas ? "audio.workspace.routing" :
      (pane == .playback ? "audio.workspace.mixer" : "audio.workspace.overview"))
  }
}

struct AudioHeading3: View {
  let title: String
  let detail: String
  var canSwitch = false
  @Environment(\.studioSkin) private var skin

  var body: some View {
    VStack(alignment: .leading, spacing: 1) {
      HStack(spacing: 5) {
        Text(title).font(.system(size: 15, weight: .semibold))
        if canSwitch {
          Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold))
            .foregroundStyle(skin.audioHint).accessibilityHidden(true)
        }
      }.foregroundStyle(skin.text)
      Text(detail).font(.system(size: 11.5).monospacedDigit()).foregroundStyle(skin.audioHint)
    }.lineLimit(1).frame(height: 34).contentShape(Rectangle())
  }
}

extension View {
  @ViewBuilder func audioMenu3(standalone: Bool) -> some View {
    if standalone { menuStyle(.button).buttonStyle(.plain) }
    else { menuStyle(.button).buttonStyle(.borderless) }
  }

  @ViewBuilder func audioScroll3(standalone: Bool) -> some View {
    if standalone {
      if #available(macOS 26, *) { scrollEdgeEffectHidden(true, for: .top).clipped() }
      else { clipped() }
    } else { self }
  }

  /// A square capsule is a circle. Each group gets one surface, never one per symbol.
  @ViewBuilder func audioGlass3() -> some View {
    if #available(macOS 26, *) {
      glassEffect(.regular, in: Capsule())
    } else {
      background(.thinMaterial, in: Capsule())
        .overlay(Capsule().strokeBorder(.primary.opacity(0.14)).allowsHitTesting(false))
    }
  }
}

/// Only the native title bar samples the desktop. Keep meters and patch cables
/// on the solid skin, and blend into that exact color at the content boundary.
struct AudioWindowSurface3: NSViewRepresentable {
  let skin: StudioSkin
  @Environment(\.accessibilityReduceTransparency) private var opaque
  @Environment(\.colorSchemeContrast) private var contrast
  final class Host: NSView {
    var skin = StudioSkin.initial
    let backdrop = NSVisualEffectView()
    private let tint = CAGradientLayer()
    private let edge = CALayer()
    override init(frame: NSRect) {
      super.init(frame: frame)
      backdrop.material = .titlebar
      backdrop.blendingMode = .behindWindow
      backdrop.state = .followsWindowActiveState
      backdrop.wantsLayer = true
      addSubview(backdrop)
      tint.locations = [0, 0.08, 0.65, 1]
      backdrop.layer?.addSublayer(tint)
      backdrop.layer?.addSublayer(edge)
    }
    required init?(coder: NSCoder) { nil }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func viewDidMoveToWindow() {
      super.viewDidMoveToWindow()
      apply()
    }
    override func layout() {
      super.layout()
      guard let window else { return }
      let content = convert(window.contentLayoutRect, from: nil)
      let top = max(0, bounds.maxY - content.maxY)
      CATransaction.begin()
      CATransaction.setDisableActions(true)
      backdrop.frame = NSRect(x: 0, y: bounds.maxY - top, width: bounds.width, height: top)
      tint.frame = backdrop.bounds
      tint.startPoint = CGPoint(x: 0.5, y: backdrop.isFlipped ? 1 : 0)
      tint.endPoint = CGPoint(x: 0.5, y: backdrop.isFlipped ? 0 : 1)
      let color = NSColor(skin.base)
      tint.colors = [1, 1, 0.67, 0.52].map { color.withAlphaComponent($0).cgColor }
      // Gradient dithering can vary by one color step even at full opacity.
      // Paint the last three points in the exact canvas color.
      edge.frame = CGRect(x: 0, y: backdrop.isFlipped ? max(0, top - 3) : 0,
        width: bounds.width, height: min(3, top))
      edge.backgroundColor = color.cgColor
      CATransaction.commit()
    }
    func apply() {
      guard let window else { return }
      let color = NSColor(skin.base)
      if window.backgroundColor != color { window.backgroundColor = color }
      if !window.titlebarAppearsTransparent { window.titlebarAppearsTransparent = true }
      if window.titlebarSeparatorStyle != .none { window.titlebarSeparatorStyle = .none }
      needsLayout = true
    }
  }
  func makeNSView(context: Context) -> Host { Host() }
  func updateNSView(_ view: Host, context: Context) {
    view.skin = skin
    view.backdrop.isHidden = opaque || contrast == .increased
    view.apply()
  }
}

/// Icon commands share the same footprint, including hover and selected states.
struct AudioCircle3: View {
  let symbol: String
  var selected = false
  var tint: Color?
  var size: CGFloat = 30
  @Environment(\.studioSkin) private var skin
  @Environment(\.isEnabled) private var enabled
  @State private var hover = false
  @Environment(\.accessibilityReduceTransparency) private var opaque

  @ViewBuilder private func surface(_ ink: Color, over: Bool) -> some View {
    if selected {
      Circle().fill(ink.gradient)
    } else if opaque {
      Circle().fill(over ? skin.outline : skin.surface)
    } else if #available(macOS 26, *) {
      Circle().fill(skin.grid.opacity(over ? 0.11 : 0.025))
        .glassEffect(.regular.interactive(), in: Circle())
    } else {
      Circle().fill(.thinMaterial).overlay { Circle().fill(skin.grid.opacity(over ? 0.15 : 0.04)) }
    }
  }

  var body: some View {
    let over = enabled && hover
    let ink = tint ?? skin.audioTint
    Image(systemName: symbol)
      .font(.system(size: size * 0.46, weight: .medium))
      .foregroundStyle(selected ? skin.onAccent : tint ?? skin.text)
      .frame(width: size, height: size)
      .background {
        surface(ink, over: over)
          .overlay { Circle().strokeBorder(skin.grid.opacity(over ? 0.2 : 0.09), lineWidth: 0.75) }
      }
      .contentShape(Circle()).onHover { hover = $0 }
      .motion3(over, .press).motion3(selected, .selection)
  }
}

// Only the full-size companion panes opt into this presentation.
// The Studio sheet, menu extra and system panels keep their original controls.
private struct AudioWindowKey3: EnvironmentKey {
  static let defaultValue = false
}
extension EnvironmentValues {
  var audioWindow3: Bool {
    get { self[AudioWindowKey3.self] }
    set { self[AudioWindowKey3.self] = newValue }
  }
}

extension StudioSkin {
  /// A device or player keeps its hue across scans and list reordering.
  func audioColor3(for id: String) -> Color {
    switch id {
    case "com.apple.Music": return track(4)
    case "com.spotify.client": return track(2)
    case "com.apple.Safari": return track(3)
    case "com.google.Chrome": return track(5)
    case "com.apple.logic10": return track(1)
    case "com.colliderli.iina": return track(0)
    default: break
    }
    let slot = id.utf8.reduce(UInt32(0)) { $0 &* 31 &+ UInt32($1) }
    return track([1, 3, 4, 0, 2, 5][Int(slot % 6)])
  }

  /// Opaque surfaces keep the patch legible over both the arranger and the standalone window.
  var audioSurface: LinearGradient {
    LinearGradient(colors: [panel, base], startPoint: .topLeading, endPoint: .bottomTrailing)
  }
  var audioTint: Color { track(2) }
  var audioHint: Color { muted.opacity(isLight ? 1 : 0.76) }
}

/// One keyboard and pointer gesture maps to the same audio command as the native sliders.
struct AudioFader3: View {
  let value: Double
  let range: ClosedRange<Double>
  let tint: Color
  let title: String
  let readout: String
  let change: (Double) -> Void
  let drag: (Bool) -> Void
  var increment: Double? = nil
  @Environment(\.studioSkin) private var skin
  @Environment(\.isEnabled) private var enabled
  @FocusState private var focused: Bool
  @State private var moving = false
  @Environment(\.audioWindow3) private var standalone
  @State private var hovering = false

  private var span: Double { range.upperBound - range.lowerBound }
  private func step(_ up: Bool) {
    guard enabled else { return }
    let delta = (increment ?? (span == 1 ? 0.01 : 0.5)) * (up ? 1 : -1)
    change(min(range.upperBound, max(range.lowerBound, value + delta)))
  }
  private func finish() {
    guard moving else { return }
    moving = false
    drag(false)
  }
  var body: some View {
    GeometryReader { bounds in
      let width = max(1, bounds.size.width - 14)
      let offset = width * max(0, min(1, (value - range.lowerBound) / span))
      ZStack(alignment: .leading) {
        Capsule().fill(skin.grid.opacity(standalone ? 0.17 : 0.13)).frame(height: standalone ? 4 : 5)
        Capsule().fill(tint.gradient).frame(width: offset + 7, height: standalone ? 4 : 5)
        if range.contains(0), range.lowerBound < 0 {
          Capsule().fill(skin.text.opacity(0.55)).frame(width: 1.5, height: 9)
            .offset(x: 6 - width * range.lowerBound / span)
        }
        Circle().fill(.white).shadow(color: .black.opacity(0.32), radius: 2, y: 1)
          .overlay { Circle().stroke(.black.opacity(0.12), lineWidth: 0.6) }
          .frame(width: 14, height: 14).scaleEffect(moving || hovering ? 1.14 : 1)
          .offset(x: offset)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity).contentShape(Rectangle())
      .gesture(DragGesture(minimumDistance: 0).onChanged { event in
        guard enabled else { return }
        if !moving { moving = true; drag(true) }
        change(range.lowerBound + span * min(1, max(0, (event.location.x - 7) / width)))
      }.onEnded { _ in finish() })
    }
    .frame(minWidth: 54, idealWidth: 145, maxWidth: .infinity).frame(height: 26)
    .onHover { hovering = $0 }.focusable().focusEffectDisabled().focused($focused)
    .overlay { if focused { Capsule().stroke(tint, lineWidth: 1).allowsHitTesting(false) } }
    .onKeyPress(.leftArrow) { step(false); return .handled }
    .onKeyPress(.rightArrow) { step(true); return .handled }
    .accessibilityElement().accessibilityLabel(title).accessibilityValue(readout)
    .accessibilityAdjustableAction { step($0 == .increment) }
    .onDisappear { finish() }
  }
}

// The compact macOS route indicators can run for hours. Hand a fixed
// bitmap and the same 1.6 s trajectory to Core Animation, so no SwiftUI
// display link wakes up per icon. AppKit clips outside a layer-hosting view.
private struct ConsoleNoteLayer3: NSViewRepresentable {
  private static let face: CGImage? = {
    let renderer = ImageRenderer(content: PlaybackNote3.artwork)
    renderer.scale = 3
    return renderer.cgImage
  }()

  final class Host: NSView {
    override var isFlipped: Bool { true }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
  }

  func makeNSView(context: Context) -> Host {
    let view = Host(frame: CGRect(x: 0, y: 0, width: 40, height: 40))
    view.wantsLayer = true
    let note = CALayer()
    note.frame = CGRect(x: 11, y: 11, width: 18, height: 18)
    note.contents = Self.face
    note.contentsScale = 3
    view.layer?.addSublayer(note)
    let motion = CAKeyframeAnimation(keyPath: "transform")
    motion.duration = 1.6
    motion.values = (0...32).map { index -> NSValue in
      let lift = PlaybackFloat3(elapsed: 1.6 + Double(index) / 20).lift
      let scale = 0.84 + 0.16 * lift
      var t = CATransform3DMakeTranslation(2 + 5 * lift, -8 * lift, 0)
      t = CATransform3DRotate(t, (-14 + 32 * lift) * .pi / 180, 0, 0, 1)
      return NSValue(caTransform3D: CATransform3DScale(t, scale, scale, 1))
    }
    motion.repeatCount = .infinity
    note.add(motion, forKey: "float")
    let fade = CABasicAnimation(keyPath: "opacity")
    fade.fromValue = 0
    fade.toValue = 1
    fade.duration = 0.16
    note.add(fade, forKey: "enter")
    return view
  }
  func updateNSView(_ view: Host, context: Context) {}
}

/// Decorate a confirmed route without changing row measurements or hit targets.
/// Hold across short gaps between notes. Stop and mute always clear immediately.
struct AudioNote3: View {
  enum Signal { case stopped, sounding, gap }
  let signal: Signal
  @Environment(\.consoleWindow3) private var window
  @State private var feedback = PlaybackFeedback3()
  @Environment(\.accessibilityReduceMotion) private var reduced

  var body: some View {
    let current: Signal = reduced || window != .front ? .stopped : signal
    // Lock the overlay to the upper edge. No layout work on animation frames.
    Color.clear.frame(width: 14, height: 14)
      .overlay(alignment: .topTrailing) {
        if current != .stopped && feedback.startedAt != nil {
          ConsoleNoteLayer3().frame(width: 40, height: 40).frame(width: 18, height: 18)
        }
      }
      .allowsHitTesting(false).accessibilityHidden(true)
      .task(id: current) {
        switch current {
        case .sounding:
          if feedback.startedAt == nil { feedback.prepare(); feedback.confirm() }
        case .gap:
          guard feedback.startedAt != nil else { return }
          do { try await Task.sleep(for: .milliseconds(380)) } catch { return }
          if !Task.isCancelled { feedback.cancel() }
        case .stopped: feedback.cancel()
        }
      }
      .onDisappear { feedback.cancel() }
  }
}

struct AudioGlyph3: View {
  let symbol: String
  let color: Color
  var size: CGFloat = 36
  var app: String?
  var playing = false
  var hasLevel = true
  @Environment(\.studioSkin) private var skin
  @Environment(\.audioWindow3) private var standalone
  @State private var icon: NSImage?

  var body: some View {
    Group {
      if let icon {
        Image(nsImage: icon).resizable().interpolation(.high)
      } else if standalone {
        let shape = RoundedRectangle(cornerRadius: size * 0.31, style: .continuous)
        shape.fill(LinearGradient(colors: [color, color.opacity(0.78)],
          startPoint: .topLeading, endPoint: .bottomTrailing))
          .overlay {
            shape.fill(LinearGradient(colors: [.white.opacity(0.28), .clear, skin.base.opacity(0.12)],
              startPoint: .top, endPoint: .bottomTrailing))
          }
          .overlay { shape.strokeBorder(.white.opacity(0.28), lineWidth: 0.65) }
          .overlay {
            Image(systemName: symbol).font(.system(size: size * 0.48, weight: .semibold))
              .symbolRenderingMode(.hierarchical).foregroundStyle(skin.onAccent)
          }
      } else {
        let shape = RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
        shape.fill(LinearGradient(colors: [color, color.opacity(0.78)],
          startPoint: .topLeading, endPoint: .bottomTrailing))
          .overlay { shape.stroke(.white.opacity(0.26), lineWidth: 0.8) }
          .overlay {
            Image(systemName: symbol).font(.system(size: size * 0.48, weight: .semibold))
              .foregroundStyle(skin.onAccent)
          }
      }
    }
    .frame(width: size, height: size).shadow(color: .black.opacity(0.14), radius: 3, y: 2)
    .overlay(alignment: .topTrailing) {
      if standalone && playing { AudioNote3(signal: hasLevel ? .sounding : .gap) }
    }
    .accessibilityHidden(true)
    .onChange(of: app, initial: true) { _, id in
      icon = id.flatMap { bundle in
        NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first?.icon
          ?? NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle)
            .map { NSWorkspace.shared.icon(forFile: $0.path(percentEncoded: false)) }
      }
    }
  }
}

struct AudioTool3: View {
  let icon: String
  let title: String
  var highlighted = false
  let action: () -> Void
  @Environment(\.audioWindow3) private var standalone
  @Environment(\.studioSkin) private var skin
  @Environment(\.isEnabled) private var enabled
  @State private var over = false

  var body: some View {
    Button(action: action) {
      if standalone {
        AudioCircle3(symbol: icon, selected: highlighted)
      } else {
        Image(systemName: icon).font(.system(size: 14, weight: .medium))
          .foregroundStyle(highlighted ? skin.audioTint : skin.text)
          .frame(width: 30, height: 30)
          .background(skin.grid.opacity(over && enabled ? 0.1 : 0), in: RoundedRectangle(cornerRadius: 8))
          .contentShape(Rectangle())
      }
    }.buttonStyle(.plain).onHover { over = $0 }.opacity(enabled ? 1 : 0.37)
      .help(title).accessibilityLabel(title)
  }
}

/// The standalone window keeps one target in place as the action changes.
struct AudioTransport3: View {
  let locked: Bool
  let action: () -> Void
  @Environment(\.studioSkin) private var skin
  @Environment(\.scenePhase) private var scenePhase
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.accessibilityReduceTransparency) private var opaque
  @Environment(\.colorSchemeContrast) private var contrast

  private var title: String { locked ? tr("停止", "Stop") : tr("启动", "Start") }
  private var tint: Color { locked ? skin.track(1) : skin.audioTint }

  @ViewBuilder private var lens: some View {
    if opaque || contrast == .increased {
      Circle().fill(tint)
    } else if scenePhase == .background {
      // Offscreen snapshots have no live backdrop for interactive glass.
      Circle().fill(tint.gradient)
    } else if #available(macOS 26, *) {
      Circle().fill(LinearGradient(colors: [.white.opacity(0.32), tint.opacity(0.22), tint.opacity(0.54)],
        startPoint: .topLeading, endPoint: .bottomTrailing))
        .glassEffect(.regular.tint(tint.opacity(0.62)).interactive(!reduceMotion), in: Circle())
    } else {
      Circle().fill(.regularMaterial).overlay { Circle().fill(tint.opacity(0.84)) }
    }
  }

  var body: some View {
    Button(action: action) {
      Image(systemName: locked ? "stop.fill" : "play.fill")
        .font(.system(size: 17, weight: .semibold))
        .foregroundStyle(skin.onAccent)
        .contentTransition(reduceMotion ? .identity : .symbolEffect(.replace))
        .frame(width: 44, height: 44)
        .background {
          lens.overlay {
            Circle().strokeBorder(LinearGradient(colors: [.white.opacity(0.60), .white.opacity(0.06),
              .white.opacity(0.26)], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1)
          }.padding(1)
        }
        .contentShape(Circle())
        .motion3(locked, .selection)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(title)
    .accessibilityIdentifier("audio.transport")
    .help(title)
  }
}

struct AudioAction3: ButtonStyle {
  let color: Color
  @Environment(\.studioSkin) private var skin
  @Environment(\.isEnabled) private var enabled
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.system(size: 13, weight: .bold, design: .rounded))
      .padding(.horizontal, 17).frame(height: 34).foregroundStyle(skin.onAccent)
      .background(color.gradient, in: Capsule())
      .overlay { Capsule().strokeBorder(.white.opacity(0.22), lineWidth: 1) }
      .scaleEffect(configuration.isPressed ? 0.97 : 1)
      .opacity(enabled ? 1 : 0.46).motion3(configuration.isPressed)
  }
}

/// The only idle content, with an illustration of a stereo pair feeding a mix.
struct AudioWelcome3<Control: View>: View {
  let listening: Bool
  @Environment(\.audioWindow3) private var standalone
  @ViewBuilder var control: () -> Control
  @Environment(\.studioSkin) private var skin
  var body: some View {
    VStack(spacing: 13) {
      ZStack {
        let left = skin.track(4), right = skin.audioTint
        ForEach([0, 1], id: \.self) { i in
          let direction: CGFloat = i == 0 ? -1 : 1
          let path = Path { p in
            p.move(to: CGPoint(x: 27, y: 43 + direction * 10))
            p.addCurve(to: CGPoint(x: 171, y: 43 - direction * 9),
              control1: CGPoint(x: 94, y: 43 + direction * 66),
              control2: CGPoint(x: 104, y: 43 - direction * 66))
          }
          path.stroke(skin.base, lineWidth: 7)
          path.stroke(i == 0 ? left : right, lineWidth: 3)
        }
        HStack {
          AudioGlyph3(symbol: listening ? "music.note" : "mic.fill", color: left, size: 52)
            .rotationEffect(.degrees(-9))
          Spacer()
          AudioGlyph3(symbol: listening ? "headphones" : "waveform", color: right, size: 52)
            .rotationEffect(.degrees(9))
        }
      }.frame(width: 198, height: 86).accessibilityHidden(true)
      Text(listening ? tr("还没有应用在播放", "No apps playing") : tr("从一个音源开始", "Start with a sound"))
        .font(.system(size: 22, weight: .bold, design: .rounded))
      Text(listening ? tr("在其他应用中播放声音，列表将自动刷新。", "Play something in another app to see it here.") :
        tr("接入麦克风、声卡或应用，再开始录音。", "Choose a microphone, interface or app to record."))
        .font(.body).foregroundStyle(skin.audioHint)
      control().padding(.top, 7)
    }.multilineTextAlignment(.center).frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(RadialGradient(colors: [skin.outline.opacity(standalone ? 0 : 0.11), .clear], center: .center,
        startRadius: 5, endRadius: 290))
  }
}
#endif
