#if os(macOS)
import SwiftUI

/// The two hosts share controls and command scope. Closing the embedded host
/// never changes a score unless the user explicitly accepts a finished take.
struct LoopWorkspace3: View {
  @ObservedObject var session: LoopSession3
  var windowToolbar = false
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
  private var empty: Bool { session.edits.patch.sources.isEmpty && session.graph.buses.count == 1 && !session.protectsTake }
  private var active: LoopCable3? { session.graph.cables.first { $0.id == session.selected } }
  private var waiting: Bool { session.phase == .starting || session.phase == .stopping }

  var body: some View {
    VStack(spacing: 0) {
      if session.ownsWorkspace {
        if !windowToolbar {
          header
        }
        if session.pane == .playback {
          AppMixerPanel3(session: session).reveal3(x: 6, y: 0)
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
          footer.padding(.horizontal, 20).padding(.vertical, 8)
        }
        if !session.message.isEmpty && (session.pane == .canvas || session.protectsTake) {
          Text(tr(session.message)).font(.callout).foregroundStyle(skin.accent)
            .fixedSize(horizontal: false, vertical: true).padding(10).textSelection(.enabled)
        }
      } else {
        Spacer()
        Label(session.message, systemImage: "waveform.badge.exclamationmark")
        Button(tr("重试", "Retry")) { session.open() }.buttonStyle(AudioAction3(color: skin.audioTint)).padding()
        Spacer()
      }
    }
    .motion3(session.pane, .selection).motion3(empty).motion3(session.selected != nil)
    .frame(minWidth: 720, idealWidth: 880, maxWidth: .infinity, minHeight: 428, idealHeight: windowToolbar ? 436 : 480, maxHeight: .infinity)
    .foregroundStyle(skin.text).background(skin.audioSurface).tint(skin.audioTint).preferredColorScheme(skin.scheme)
    .toolbar {
      if windowToolbar && session.ownsWorkspace {
        if #available(macOS 26, *) {
          ToolbarItem(placement: .navigation) { workspaceTitle }
            .sharedBackgroundVisibility(.hidden)
          ToolbarSpacer(.flexible, placement: .primaryAction)
        } else {
          ToolbarItem(placement: .navigation) { workspaceTitle }
        }
        ToolbarItemGroup(placement: .primaryAction) {
          primary
          more
        }
      }
    }
    .sheet(isPresented: $chooseApp) {
      AudioSources3(session: session, destination: $busID)
    }
    .focusedSceneValue(\.graphEdits3, command)
    .onAppear {
      if !session.ownsWorkspace { session.open() }
      if session.pane == .playback && session.ownsWorkspace && session.playback.apps.isEmpty { session.playback.scan() }
    }
    .onChange(of: session.pane) { _, mode in
      session.drag(false)
      session.playback.selected?.drag(false)
      if mode == .playback && session.ownsWorkspace { session.playback.scan() }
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

  private var routing: Bool { session.pane == .canvas }

  private var workspaceTitle: some View {
    let title = routing ? tr("音频路由", "Audio routing") : tr("应用混音", "App mixer")
    let status = session.audioSummary
    return Menu {
      Picker(tr("音频工作区", "Audio workspace"), selection: $session.pane) {
        Label(tr("音频路由", "Audio routing"), systemImage: "point.3.connected.trianglepath.dotted")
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

  private func toolbarSymbol(_ symbol: String) -> some View {
    Image(systemName: symbol).font(.system(size: 16, weight: .medium))
      .frame(width: windowToolbar ? 28 : 38, height: windowToolbar ? 28 : 34)
      .contentShape(Rectangle())
  }

  private var more: some View {
    Menu {
      if routing {
        Button(tr("添加总线", "Add bus"), systemImage: "plus.square.on.square", action: addBus)
          .disabled(!session.readyToEdit || session.graph.buses.count >= 8)
        Button(tr("刷新设备", "Refresh devices"), systemImage: "arrow.clockwise") {
          session.refresh()
          session.listApps()
        }.disabled(!session.readyToEdit)
        presets
      } else if session.playback.states.count > 1 {
        Button(tr("全部还原", "Restore all"), systemImage: "speaker.wave.2") { session.playback.stopAll() }
      }
      if routing || session.playback.states.count > 1 { Divider() }
      Button(command.undoTitle, systemImage: "arrow.uturn.backward") { command.step(false) }
        .disabled(!command.canUndo)
      Button(command.redoTitle, systemImage: "arrow.uturn.forward") { command.step(true) }
        .disabled(!command.canRedo)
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
  private var footer: some View {
    VStack(alignment: .leading, spacing: 6) {
      if session.playback.active && !session.takes.isEmpty && desk != nil {
        Text(tr("写入工程前，请先还原应用输出。", "Restore app outputs before adding takes to the project.")).font(.caption)
      }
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
          let seconds = Int(session.elapsed)
          HStack(spacing: 9) {
            if session.locked { Circle().fill(skin.track(1)).frame(width: 8, height: 8) }
            Text(String(format: "%02d:%02d", seconds / 60, seconds % 60))
              .font(.system(size: 17, weight: .medium, design: .rounded).monospacedDigit())
              .help(String(format: "%.1f / %.1f s", session.elapsed, session.seconds(desk)))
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
      return (patch.recordings > 0 ? action + " · " : "") + bus.displayName + " → Bunla Virtual Bus"
    }
    if patch.wholeSystem { return action + tr(" · 包括全系统声音、通知和通话。", " · All system audio, including alerts and calls.") }
    if patch.monitored { return action + tr(" · 用耳机监听，约 80 毫秒缓冲。", " · Use headphones. Approx. 80 ms monitor buffer.") }
    return action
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
  @State private var replacement: (device: String, channel: Int)?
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
  private func takeInput(_ device: String, _ channel: Int) {
    session.addInput(device: device, channel: channel, to: bus)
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
      TextField(tr("查找设备或应用", "Find a device or app"), text: $query).textFieldStyle(.roundedBorder)
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 8) {
          ForEach(session.inputs.filter { matches($0.name) }) { port in
            Menu {
              ForEach(0..<min(port.channels, 96), id: \.self) { i in
                let label = port.labels.indices.contains(i) ? port.labels[i] : ""
                Button("IN \(i + 1)" + (label.isEmpty ? "" : " · " + label)) {
                  if session.graph.device != port.id && session.edits.patch.sources.contains(where: { $0.inputIndex != nil }) {
                    replacement = (port.id, i)
                  } else { takeInput(port.id, i) }
                }
              }
            } label: {
              Label(port.description, systemImage: "mic.fill").frame(maxWidth: .infinity, alignment: .leading)
            }.menuStyle(.borderlessButton).padding(.vertical, 5)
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
      .confirmationDialog(tr("更换声卡并移除原声卡的接线？", "Switch interface and remove the previous input cables?"),
        isPresented: Binding(get: { replacement != nil }, set: { if !$0 { replacement = nil } }),
        titleVisibility: .visible, presenting: replacement) { option in
          Button(tr("更换声卡", "Switch interface"), role: .destructive) { takeInput(option.device, option.channel) }
          Button(tr("取消", "Cancel"), role: .cancel) {}
        }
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
  /// Count visible cards, including unpatched sources. A stereo pair shares a card.
  var audioSummary: String {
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

extension StudioSkin {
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
        Capsule().fill(skin.grid.opacity(0.13)).frame(height: 5)
        Capsule().fill(tint.gradient).frame(width: offset + 7, height: 5)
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

struct AudioGlyph3: View {
  let symbol: String
  let color: Color
  var size: CGFloat = 36
  var app: String?
  @Environment(\.studioSkin) private var skin
  @State private var icon: NSImage?

  var body: some View {
    Group {
      if let icon {
        Image(nsImage: icon).resizable().interpolation(.high)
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
    .accessibilityHidden(true)
    .onChange(of: app, initial: true) { _, id in
      icon = id.flatMap { NSRunningApplication.runningApplications(withBundleIdentifier: $0).first?.icon }
    }
  }
}

struct AudioTool3: View {
  let icon: String
  let title: String
  var highlighted = false
  let action: () -> Void
  @Environment(\.studioSkin) private var skin
  @Environment(\.isEnabled) private var enabled
  @State private var over = false

  var body: some View {
    Button(action: action) {
      Image(systemName: icon).font(.system(size: 14, weight: .medium))
        .foregroundStyle(highlighted ? skin.audioTint : skin.text)
        .frame(width: 30, height: 30)
        .background(skin.grid.opacity(over && enabled ? 0.1 : 0), in: RoundedRectangle(cornerRadius: 8))
        .contentShape(Rectangle())
    }.buttonStyle(.plain).onHover { over = $0 }.opacity(enabled ? 1 : 0.37)
      .help(title).accessibilityLabel(title)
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
      Text(listening ? tr("在其他应用中播放声音，然后刷新。", "Play something in another app, then refresh.") :
        tr("接入麦克风、声卡或应用，再开始录音。", "Choose a microphone, interface or app to record."))
        .font(.body).foregroundStyle(skin.audioHint)
      control().padding(.top, 7)
    }.multilineTextAlignment(.center).frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(RadialGradient(colors: [skin.outline.opacity(0.11), .clear], center: .center,
        startRadius: 5, endRadius: 290))
  }
}
#endif
