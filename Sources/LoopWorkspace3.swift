#if os(macOS)
import SwiftUI

/// The two hosts share controls and command scope. Closing the embedded host
/// never changes a score unless the user explicitly accepts a finished take.
struct LoopWorkspace3: View {
  @ObservedObject var session: LoopSession3
  var desk: Desk3?
  var done: (() -> Void)?
  var accepted: (() -> Void)?
  @Environment(\.studioSkin) private var skin
  @State private var publish = false
  private var command: EditTarget3 { session.focusedTarget }
  @State private var save = false
  @State private var name = ""
  @State private var confirmDiscard = false
  @State private var removing: String?
  @State private var busID: UUID?
  @State private var chooseApp = false
  private var bus: UUID {
    session.graph.buses.first(where: { $0.id == busID })?.id ?? session.graph.buses[0].id
  }
  private var ports: [LoopSource3] { session.edits.patch.sources }
  private var active: LoopCable3? {
    session.graph.cables.first { $0.id == session.selected }
  }
  private var waiting: Bool { session.phase == .starting || session.phase == .stopping }
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      header
      if session.ownsWorkspace {
        if session.pane == .playback {
          AppMixerPanel3(session: session).reveal3(x: 6, y: 0)
        } else {
          devices
          if session.pane == .quick { mixer.reveal3(x: 6, y: 0) }
          else { blueprint.reveal3(x: -6, y: 0) }
          outputs
          footer
        }
      } else {
        Spacer()
        Label(session.message, systemImage: "waveform.badge.exclamationmark")
        pad(tr("重试", "Retry"), "arrow.clockwise") { session.open() }
        Spacer()
      }
    }
    .motion3(session.pane, .selection).padding(18)
    .frame(minWidth: 764, idealWidth: 1050, maxWidth: .infinity, minHeight: 600, idealHeight: 760, maxHeight: .infinity)
    .background(skin.panel).tint(skin.accent).preferredColorScheme(skin.scheme)
    .focusedSceneValue(\.graphEdits3, command)
    .onAppear {
      if !session.ownsWorkspace { session.open() }
      if session.pane == .playback && session.ownsWorkspace && session.playback.apps.isEmpty { session.playback.scan() }
    }
    .onChange(of: session.pane) { _, mode in
      session.drag(false)
      session.playback.selected?.drag(false)
      if mode == .playback { session.playback.scan() }
    }
    .onDisappear { session.close() }
    .interactiveDismissDisabled(session.protectsTake)
    .alert(tr("保存接线", "Save patch"), isPresented: $save) {
      TextField(tr("预设名称", "Preset name"), text: $name)
      Button(tr("取消", "Cancel"), role: .cancel) {}
      Button(tr("保存", "Save")) { session.savePreset(name) }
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

  private var header: some View {
    HStack(spacing: 10) {
      ViewThatFits(in: .horizontal) {
        Label(tr("音频路由", "Audio routing"), systemImage: "point.3.connected.trianglepath.dotted")
          .font(.title2.bold()).fixedSize()
        Image(systemName: "point.3.connected.trianglepath.dotted").accessibilityLabel(tr("音频路由", "Audio routing"))
      }
      Picker(tr("音频路由", "Audio routing"), selection: $session.pane) {
        Text(tr("路由画布", "Routing canvas")).tag(LoopSession3.Pane.canvas)
        Text(tr("快速混音", "Quick mix")).tag(LoopSession3.Pane.quick)
        Text(tr("应用混音器", "App mixer") + (session.playback.active ? " •" : "")).tag(LoopSession3.Pane.playback)
      }.labelsHidden().pickerStyle(.segmented).fixedSize()
      Spacer()
      pad("", "arrow.uturn.backward") { command.step(false) }
        .disabled(!command.canUndo).accessibilityLabel(command.undoTitle)
      pad("", "arrow.uturn.forward") { command.step(true) }
        .disabled(!command.canRedo).accessibilityLabel(command.redoTitle)
      if session.pane != .playback { presets }
      if let done {
        pad(tr("完成", "Done"), "", true) { done() }.disabled(session.protectsTake)
      }
    }
  }
  private var presets: some View {
      Menu(tr("预设", "Presets")) {
        Button(tr("另存为…", "Save as…")) { name = ""; save = true }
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
        Button(tr("清空接线", "New patch")) { session.edit { $0 = LoopPatch3() } }
      }.fixedSize().disabled(!session.readyToEdit)
  }
  private var devices: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack {
        Picker(tr("输入", "Input"), selection: Binding(get: { session.graph.device }, set: { id in
          session.edit { next in
            for p in next.sources where p.inputIndex != nil { next.remove(p) }
            next.graph.device = id
          }
        })) {
          Text(tr("未选择", "None")).tag("")
          ForEach(session.inputs) { port in Text(port.description).tag(port.id) }
          if !session.graph.device.isEmpty && !session.inputs.contains(where: { $0.id == session.graph.device }) {
            Text(tr("已离线", "Offline")).tag(session.graph.device)
          }
        }
        Picker(tr("监听", "Monitor"), selection: Binding(get: { session.graph.output },
          set: { id in session.edit { patch in
            patch.graph.output = id
            if id.isEmpty { for i in patch.graph.buses.indices { patch.graph.buses[i].monitor = false } }
          } })) {
          Text(tr("不监听", "None")).tag("")
          ForEach(session.outputs.filter { $0.channels >= 2 }) { port in Text(port.name).tag(port.id) }
          if !session.graph.output.isEmpty && !session.outputs.contains(where: { $0.id == session.graph.output }) {
            Text(tr("已离线", "Offline")).tag(session.graph.output)
          }
        }
        pad("", "arrow.clockwise", false, 28) { session.refresh() }
          .accessibilityLabel(tr("刷新设备", "Refresh devices"))
      }
      HStack {
        Menu(tr("接入通道", "Add input")) {
          if let port = session.inputs.first(where: { $0.id == session.graph.device }) {
            ForEach(0..<min(96, port.channels), id: \.self) { index in
              Button(session.label(.input(index))) { session.add([.input(index)], to: bus) }
            }
          } else { Text(tr("请先选择输入", "Choose an input device first")) }
        }.fixedSize()
        pad(tr("添加应用", "Add app"), "plus", false, 28) {
          session.listApps()
          chooseApp = true
        }.popover(isPresented: $chooseApp) {
          ScrollView {
            VStack(alignment: .leading) {
              Text(tr("选择正在运行的应用", "Choose a running app")).font(.headline)
              ForEach(session.apps, id: \.id) { app in
                Button(app.name) {
                  session.add([.application(app.id,0), .application(app.id,1)], to: bus)
                  chooseApp = false
                }
              }
            }.padding()
          }.frame(width: 270, height: 300)
        }.disabled(session.edits.patch.wholeSystem)
        pad(tr("系统声音", "System audio"), "speaker.wave.2", false, 28) {
          session.add([.system(0), .system(1)], to: bus)
        }.disabled(!session.edits.patch.apps.isEmpty)
        Spacer()
        Picker(tr("接到", "To"), selection: Binding(get: { bus }, set: { busID = $0 })) {
          ForEach(session.graph.buses) { b in Text(b.name).tag(b.id) }
        }.frame(maxWidth: 160)
        pad(tr("总线", "Bus"), "plus", false, 28) {
          let names = Set(session.graph.buses.map(\.name))
          let number = (1...9).first { !names.contains("Mix \($0)") } ?? 1
          let next = LoopBus3(name: "Mix \(number)")
          session.edit { $0.graph.buses.append(next) }
          busID = next.id
        }.disabled(session.graph.buses.count >= 8)
      }
    }.disabled(!session.readyToEdit)
  }
  private var blueprint: some View {
    VStack(alignment: .leading, spacing: 7) {
      ZStack {
        LoopCanvas3(graph: session.graph, sources: ports, label: session.label, selected: $session.selected,
          levels: session.levels, locked: !session.readyToEdit, patch: session.patch)
      }.frame(minHeight: 210)
      if let cable = active { cableRow(cable).reveal3(y: 3) }
      else {
        HStack {
          Text(tr("点选连线可调整音量、声像或断开。", "Select a cable for gain, pan or disconnect."))
            .font(.callout).foregroundStyle(.secondary)
          Spacer()
          if !ports.isEmpty {
            Menu(tr("移除音源", "Remove source")) {
              ForEach(ports, id: \.self) { source in
                Button(session.label(source)) { session.edit { $0.remove(source) } }
              }
            }.fixedSize().disabled(!session.readyToEdit)
          }
        }.frame(height: 34)
      }
    }.motion3(session.selected, .selection)
  }
  private var mixer: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 8) {
        if session.graph.cables.isEmpty {
          Text(tr("通过上方按钮添加音源。", "Add a source above to mix it.")).padding()
        } else {
          Text(tr("音源 · 所有已连接总线", "Sources · All connected buses")).font(.headline)
          Text(tr("应用的左右声道联动。只改变 Bunla 的录音和监听，不改变其他应用的播放音量。",
            "App channels move together. Only Bunla recording and monitoring change. App playback stays the same."))
            .font(.caption).foregroundStyle(.secondary)
          ForEach(session.graph.connectedSources, id: \.self) { source in
            LoopSourceStrip3(session: session, source: source, compact: false)
              .padding(8).background(skin.surface, in: RoundedRectangle(cornerRadius: skin.radius))
          }
          Text(tr("单条连线 · 增益与声像", "Connections · Gain and pan")).font(.headline).padding(.top, 6)
        }
        ForEach(session.graph.cables) { cable in
          cableRow(cable).padding(8).background(skin.surface, in: RoundedRectangle(cornerRadius: skin.radius))
        }
      }
    }.frame(minHeight: 210)
  }
  private func cableRow(_ cable: LoopCable3) -> some View {
    func edit(_ change: (inout LoopCable3) -> Void) {
      session.edit { patch in
        if let i = patch.graph.cables.firstIndex(where: { $0.id == cable.id }) { change(&patch.graph.cables[i]) }
      }
    }
    let destination = session.graph.buses.first { $0.id == cable.bus }?.name ?? ""
    return HStack(spacing: 8) {
      if session.graph.mix(for: cable.source).muted {
        Image(systemName: "speaker.slash.fill").foregroundStyle(skin.accent)
          .help(tr("音源已静音。在快速混音中取消静音。", "Source muted. Unmute it in Quick mix."))
          .accessibilityLabel(tr("音源已静音", "Source muted"))
      }
      Text(session.label(cable.source) + " → " + destination).font(.callout.bold()).lineLimit(1)
        .truncationMode(.middle).frame(maxWidth: .infinity, alignment: .leading)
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
    }.frame(height: 34).disabled(!session.canMix)
  }
  private var outputs: some View {
    ScrollView {
      VStack(spacing: 6) {
        ForEach(Array(session.graph.buses.enumerated()), id: \.element.id) { index, b in
          busRow(index, b)
        }
      }
    }.frame(height: CGFloat(min(2, session.graph.buses.count)) * 42)
  }
  private func busRow(_ index: Int, _ b: LoopBus3) -> some View {
    func edit(_ change: (inout LoopBus3) -> Void) {
      session.edit { patch in
        if let i = patch.graph.buses.firstIndex(where: { $0.id == b.id }) { change(&patch.graph.buses[i]) }
      }
    }
    let peak = session.levels.indices.contains(index) ? session.levels[index] : 0
    return HStack(spacing: 10) {
      Text(b.name).bold().lineLimit(1).frame(width: 68, alignment: .leading)
      ProgressView(value: min(1, max(0, (20 * log10(max(0.001, peak)) + 60) / 60)))
        .tint(peak > 0.98 ? .red : skin.accent).accessibilityLabel(b.name)
      Slider(value: Binding(get: { b.gainDB }, set: { v in edit { $0.gainDB = v } }), in: -60...12,
        onEditingChanged: session.drag).frame(width: 110).accessibilityLabel(tr("总线增益", "Bus gain"))
      Text(String(format: "%+.1f dB", b.gainDB)).monospacedDigit().frame(width: 70)
      pad("", b.muted ? "speaker.slash.fill" : "speaker.wave.2", b.muted, 28) { edit { $0.muted.toggle() } }
        .accessibilityLabel(tr("静音", "Mute"))
      Toggle(tr("录音", "Record"), isOn: Binding(get: { b.record }, set: { value in edit { $0.record = value } }))
        .disabled(!session.readyToEdit)
      Toggle(tr("监听", "Monitor"), isOn: Binding(get: { b.monitor }, set: { value in edit { $0.monitor = value } }))
        .disabled(!session.readyToEdit || session.graph.output.isEmpty && !b.monitor)
      pad("", "minus.circle", false, 27) { session.edit { $0.removeBus(b.id) } }
        .disabled(!session.readyToEdit || session.graph.buses.count == 1)
        .accessibilityLabel(tr("移除总线", "Remove bus"))
    }.frame(height: 36).disabled(!session.canMix)
  }
  private var footer: some View {
    VStack(alignment: .leading, spacing: 6) {
      if session.playback.active {
        Button { session.pane = .playback } label: {
          Label(tr("应用正在改道播放，点此管理或还原输出。", "Playback redirected. Manage or restore outputs."), systemImage: "speaker.wave.2.fill")
        }.buttonStyle(.plain).foregroundStyle(skin.accent)
      }
      if session.playback.active && !session.takes.isEmpty && desk != nil {
        Text(tr("写入工程前，请先还原应用输出。", "Restore app outputs before adding takes to the project.")).font(.caption)
      }
      if !session.message.isEmpty { Text(tr(session.message)).font(.callout).foregroundStyle(skin.accent) }
      HStack(spacing: 10) {
        if !session.takes.isEmpty {
          Menu(tr("导出 WAV", "Export WAV")) {
            ForEach(session.takes) { take in Button(take.name) { session.export(take) } }
          }.fixedSize()
          Text(tr("录音已就绪", "Takes ready") + " · \(session.takes.count)")
          Spacer()
          pad(tr("清除", "Clear"), "trash") { confirmDiscard = true }
          if let desk {
            pad(tr("写入工程", "Add to project"), "plus", true) {
              if !session.playback.active && session.insert(desk) { accepted?() }
            }.disabled(session.playback.active)
          }
        } else {
          let streaming = session.sharedBus != nil && session.edits.patch.recordings == 0
          Text(streaming ? String(format: "%.1f s", session.elapsed) :
            String(format: "%06.2f / %.1f s", session.elapsed, session.seconds(desk)))
            .font(.callout.monospacedDigit()).frame(width: 150, alignment: .leading)
          Text(scope).font(.caption).foregroundStyle(.secondary).lineLimit(3).fixedSize(horizontal: false, vertical: true)
          Spacer()
          if !session.locked {
            pad(tr("虚拟总线", "Virtual bus"), "waveform.and.mic", false, 34) {
              if session.busInstalled { session.listApps() }
              publish = true
            }.popover(isPresented: $publish) { VirtualSendPanel3(session: session, desk: desk) }
          }
          pad(session.locked ? tr("停止", "Stop") : tr("启动", "Start"),
            session.locked ? "stop.fill" : "play.fill", true, 36) {
              if session.locked { session.stop() } else { session.start(desk) }
            }.disabled(session.phase == .stopping || session.graph.cables.isEmpty)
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
      return (patch.recordings > 0 ? action + " · " : "") + bus.name + " → Bunla Virtual Bus"
    }
    if patch.wholeSystem { return action + tr(" · 包括全系统声音、通知和通话。", " · All system audio, including alerts and calls.") }
    if patch.monitored { return action + tr(" · 用耳机监听，约 80 毫秒缓冲。", " · Use headphones. Approx. 80 ms monitor buffer.") }
    return action + tr(" · 只调整本软件内的混音。", " · Levels affect the Bunla Studio mix only.")
  }
}

/// Source trim precedes every cable. Cable trims, pan and individual mutes remain independent.
struct LoopSourceStrip3: View {
  @ObservedObject var session: LoopSession3
  let source: LoopSource3
  let compact: Bool

  private var destinations: String {
    let links = session.graph.cables.filter { $0.source.mixKey == source.mixKey }
    let ids = Set(links.map(\.bus))
    let names = session.graph.buses.filter { ids.contains($0.id) }.map(\.name)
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
      Slider(value: Binding(
        get: { session.graph.mix(for: source).gainDB },
        set: { value in session.editSource(source) { $0.gainDB = value } }
      ), in: -60...12, onEditingChanged: session.drag)
        .frame(width: compact ? 88 : 184)
        .accessibilityLabel(name + " · " + tr("所有总线的音源增益", "Source gain on all buses"))
        .accessibilityValue(level)
      Button(level) { session.editSource(source) { $0.gainDB = 0 } }
        .buttonStyle(.plain).font(.callout.monospacedDigit()).frame(width: 69)
        .help(tr("重置音源增益至 0 dB", "Reset source gain to 0 dB"))
        .accessibilityLabel(name + " · " + tr("重置音源增益", "Reset source gain"))
      pad("", mix.muted ? "speaker.slash.fill" : "speaker.wave.2", mix.muted, 28) {
        session.editSource(source) { $0.muted.toggle() }
      }.help(mute).accessibilityLabel(name + " · " + mute)
    }.disabled(!session.canMix)
  }
}
#endif
