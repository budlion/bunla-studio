#if os(macOS)
import SwiftUI

struct AppMixerPanel3: View {
  @ObservedObject var session: LoopSession3
  @Environment(\.studioSkin) private var skin
  @Environment(\.audioWindow3) private var standalone
  @Environment(\.accessibilityReduceMotion) private var reduced
  private var desk: PlaybackDesk3 { session.playback }

  var body: some View {
    VStack(spacing: 0) {
      if !desk.notice.isEmpty {
        Label(desk.notice, systemImage: "exclamationmark.triangle")
          .font(.callout).foregroundStyle(skin.accent).fixedSize(horizontal: false, vertical: true).padding(12)
      }
      if !AppPlayback3.supported {
        Text(tr("应用混音需要 macOS 14.2 或更高版本。", "App mixer requires macOS 14.2 or later."))
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      } else if desk.apps.isEmpty {
        AudioWelcome3(listening: true) {
          if desk.scanning { ProgressView().controlSize(.small) }
          else {
            Button { session.refresh(); desk.scan() } label: {
              Label(tr("刷新", "Refresh"), systemImage: "arrow.clockwise")
            }.buttonStyle(AudioAction3(color: skin.audioTint))
          }
        }
      } else {
        GeometryReader { bounds in
          let metrics = AppMixColumns3(bounds.size.width, standalone: standalone)
          ScrollViewReader { proxy in
            ScrollView {
              VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 12) {
                  Text(standalone ? tr("应用", "Application") : tr("正在播放", "Playing apps")).frame(width: metrics.name, alignment: .leading)
                  Text(tr("音量", "Volume")).padding(.leading, 36).frame(maxWidth: .infinity, alignment: .leading)
                  Text(tr("输出设备", "Output device")).frame(width: metrics.output + 12 + metrics.action, alignment: .leading)
                  Text(tr("效果", "FX")).frame(width: 42)
                }.font(.system(size: 12, weight: .semibold)).foregroundStyle(skin.audioHint)
                  .padding(.horizontal, 16).padding(.bottom, standalone ? 8 : 9)
                VStack(spacing: 0) {
                  ForEach(Array(desk.apps.enumerated()), id: \.element.id) { i, app in
                    if let rack = desk.rack(app.id) {
                      if i > 0 {
                        Divider().padding(.leading, standalone ? 67 : 16).padding(.trailing, 16)
                      }
                      let row = AppMixRow3(session: session, rack: rack, index: i, metrics: metrics)
                      if standalone { row.id("player.\(app.id)") }
                      else { row }
                    }
                  }
                }
                .background {
                  if standalone {
                    LinearGradient(colors: [.white.opacity(0.055), .clear], startPoint: .top, endPoint: .bottom)
                  }
                }
                .background(skin.panel.opacity(standalone ? (skin.isLight ? 0.84 : 0.42) : 0.92),
                  in: RoundedRectangle(cornerRadius: 16))
                .overlay {
                  RoundedRectangle(cornerRadius: 16).stroke(skin.outline.opacity(standalone ? 0.16 : 0.22))
                    .allowsHitTesting(false)
                }
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .shadow(color: .black.opacity(0.09), radius: 10, y: 5)
                if desk.states.isEmpty {
                  Text(standalone
                    ? tr("设置会自动保存。选择输出后点「接管」才会改变应用声音。", "Settings are saved. Choose an output and click Route to hear them.")
                    : tr("选择输出后点「接管」生效。只改变播放声音。", "Choose an output and click Route to change what you hear."))
                    .font(.callout).foregroundStyle(skin.audioHint).padding(.top, 14).padding(.leading, 5)
                } else {
                  Label(tr("切换设备前先还原输出。拔掉耳机可能恢复外放。",
                    "Restore before switching devices. Unplugging can resume playback on speakers."), systemImage: "headphones")
                    .font(.callout).foregroundStyle(skin.accent).padding(.top, 14).padding(.leading, 5)
                }
              }.padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 16)
            }
            .audioScroll3(standalone: standalone)
            .task(id: desk.effectsID) {
              guard standalone, let id = desk.effectsID else { return }
              // Wait for the rack to reach its final height before exposing its controls.
              do { try await Task.sleep(for: .seconds(StudioMotion3.selection.seconds(reduced: reduced))) }
              catch { return }
              guard !Task.isCancelled, desk.effectsID == id else { return }
              withAnimation(StudioMotion3.navigation.curve(reduced: reduced)) {
                proxy.scrollTo("player.\(id)", anchor: .center)
              }
            }
          }
        }
      }
      if session.locked {
        Divider()
        HStack {
          Label(!session.live ? tr("正在切换设备…", "Switching audio devices…") :
            session.sharedBus == nil ? tr("正在采集音频", "Audio capture active") :
            tr("正在共享虚拟总线", "Virtual bus active"), systemImage: "waveform.circle.fill")
          Spacer()
          Button(tr("停止采集", "Stop capture")) { session.stop() }
            .buttonStyle(AudioAction3(color: skin.track(1))).disabled(session.phase == .stopping)
        }.padding(14)
      }
    }.motion3(desk.effectsID, .selection)
  }
}

private struct AppMixColumns3 {
  let name, output, action: CGFloat
  init(_ width: CGFloat, standalone: Bool) {
    name = min(256, width * 0.217)
    output = min(246, width * (standalone ? 0.24 : 0.208))
    action = standalone ? 70 : 60
  }
}

private struct AppMixRow3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3
  let index: Int
  let metrics: AppMixColumns3
  @Environment(\.studioSkin) private var skin
  @Environment(\.audioWindow3) private var standalone
  @State private var over = false
  private var desk: PlaybackDesk3 { session.playback }
  private var id: String { rack.bundleID }
  private var name: String { desk.name(id) }
  private var color: Color {
    standalone ? skin.audioColor3(for: id) : skin.track([4, 0, 3, 1, 2, 5][index % 6])
  }
  private var opened: Bool { desk.effectsID == id }

  private var devices: [AudioPort3] {
    session.outputs.filter { $0.channels >= 2 && AppPlayback3.allowsOutput($0.id) }
  }
  private var destination: AudioPort3? { devices.first { $0.id == rack.profile.outputUID } }

  @ViewBuilder private var output: some View {
    let uid = rack.profile.outputUID
    let target = destination?.name
    let label = target ?? (uid.isEmpty ? tr("选择设备", "Choose output") : tr("离线", "Offline"))
    let menu = Menu {
      Button(tr("清除选择", "Clear selection")) { choose("") }.disabled(uid.isEmpty)
      Divider()
      if devices.isEmpty { Text(tr("未找到立体声设备", "No stereo devices found")) }
      ForEach(devices) { device in
        Button { choose(device.id) } label: {
          if device.id == uid { Label(device.name, systemImage: "checkmark") }
          else { Text(device.name) }
        }
      }
    } label: {
      HStack(spacing: 6) {
        if standalone {
          Image(systemName: deviceSymbol(target)).font(.system(size: 13, weight: .medium))
            .foregroundStyle(skin.audioHint).frame(width: 16)
        }
        Text(label).font(.callout).lineLimit(1).minimumScaleFactor(standalone ? 0.88 : 1).truncationMode(.middle)
        Spacer(minLength: 0)
        if standalone {
          Image(systemName: rack.outputLocked ? "lock.fill" : "chevron.up.chevron.down")
            .font(.system(size: 10, weight: .semibold)).foregroundStyle(skin.audioHint)
        }
      }
    }
    if standalone {
      menu.menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
        .foregroundStyle(target == nil ? skin.audioHint : skin.text)
        .padding(.horizontal, 10).frame(height: 30)
        .background(skin.grid.opacity(over ? 0.09 : 0.055), in: RoundedRectangle(cornerRadius: 10))
        .disabled(rack.outputLocked)
        .help(rack.outputLocked ? label + tr(" · 先还原才能更换输出", " · Restore first to change output") : label)
        .accessibilityLabel(name + tr(" · 输出", " · Output")).accessibilityValue(label)
    } else {
      menu.menuStyle(.button).buttonStyle(.borderless).menuIndicator(rack.outputLocked ? .hidden : .visible)
        .padding(.horizontal, 8).frame(height: 30)
        .background(skin.base.opacity(0.55), in: RoundedRectangle(cornerRadius: 9))
        .disabled(rack.outputLocked)
        .help(target ?? tr("选择立体声输出", "Choose a stereo output")).accessibilityLabel(name + tr(" · 输出", " · Output"))
    }
  }

  private func deviceSymbol(_ target: String?) -> String {
    guard let target else { return rack.profile.outputUID.isEmpty ? "speaker" : "exclamationmark.triangle" }
    if target.localizedCaseInsensitiveContains("headphone") || target.contains("耳机") { return "headphones" }
    if target.localizedCaseInsensitiveContains("AirPods") { return "airpods" }
    return "speaker.wave.2"
  }

  /// Saved mute and gain have no effect until the host confirms the route.
  private var status: (symbol: String, text: String, tint: Color) {
    switch desk.states[id] {
    case .starting: return ("arrow.triangle.2.circlepath", tr("正在接管", "Connecting"), skin.audioHint)
    case .stopping: return ("arrow.uturn.backward", tr("正在还原", "Restoring"), skin.audioHint)
    case .playing:
      if rack.profile.muted { return ("speaker.slash.fill", tr("已接管 · 静音", "Active · Muted"), skin.accent) }
      return ("waveform", tr("已接管", "Active"), skin.audioTint)
    case nil:
      if rack.profile.outputUID.isEmpty { return ("circle", tr("未接管", "Not routed"), skin.audioHint) }
      if destination == nil { return ("exclamationmark.triangle", tr("输出离线", "Offline"), skin.accent) }
      if rack.profile.muted { return ("speaker.slash", tr("预设静音", "Muted preset"), skin.audioHint) }
      return ("circle", tr("就绪", "Ready"), skin.audioHint)
    }
  }

  private var player: some View {
    Button { desk.select(id) } label: {
      HStack(spacing: 11) {
        AudioGlyph3(symbol: ["music.note", "play.fill", "headphones", "waveform"][index % 4],
          color: color, size: standalone ? 40 : 36, app: id,
          playing: desk.states[id] == .playing && !rack.profile.muted && rack.profile.gain > 0)
        if standalone {
          let info = status
          VStack(alignment: .leading, spacing: 3) {
            Text(name).font(.system(size: 14, weight: .semibold)).truncationMode(.middle)
            HStack(spacing: 5) {
              Image(systemName: info.symbol).font(.system(size: 10, weight: .medium)).accessibilityHidden(true)
              Text(info.text).font(.system(size: 11.5, weight: .medium))
            }.foregroundStyle(info.tint)
          }.lineLimit(1)
        } else {
          Text(name).font(.system(size: 14, weight: .semibold, design: .rounded))
            .lineLimit(1).truncationMode(.middle)
        }
      }.frame(width: metrics.name, alignment: .leading).contentShape(Rectangle())
    }.buttonStyle(.plain).help(name)
      .accessibilityAddTraits(desk.selected === rack ? .isSelected : [])
  }

  private func choose(_ uid: String) {
    desk.select(id)
    rack.edit { $0.outputUID = uid }
  }
  private func toggleFX() {
    desk.toggleEffects(id)
  }
  var body: some View {
    let state = desk.states[id]
    let available = destination != nil
    let title = state == nil ? tr("接管", "Route") : tr("还原", "Restore")
    let effects = tr("效果器", "Effects")
    VStack(spacing: 0) {
      HStack(spacing: 12) {
        player
        PlaybackFader3(rack: rack, title: name, tint: color, select: { desk.select(id) })
          .disabled(rack.transitioning)
        output.frame(width: metrics.output)
        Button {
          desk.select(id)
          if state == nil { session.redirect(rack) } else { desk.stop(id) }
        } label: {
          Text(rack.transitioning ? (state == .starting ? tr("取消", "Cancel") : "…") : title)
            .font(.system(size: 12, weight: .semibold)).lineLimit(1)
            .foregroundStyle(state == nil ? skin.audioTint : skin.onAccent)
            .frame(width: metrics.action, height: standalone ? 28 : 30)
            .background(state == nil ? skin.audioTint.opacity(0.13) : skin.audioTint,
              in: RoundedRectangle(cornerRadius: standalone ? 14 : 9))
        }.buttonStyle(.plain).disabled(state == .stopping || (state == nil && !available))
          .opacity(state == nil && !available ? 0.56 : 1)
          .help(state == nil ? tr("接管此应用的播放，停止后可能恢复外放。",
            "Route this app. Stopping may restore the speakers.") : tr("还原输出", "Restore output"))
          .accessibilityIdentifier("audio.playback.route.\(id)")
        Button(action: toggleFX) {
          if standalone {
            let active = !rack.profile.inserts.isEmpty && !rack.profile.bypassed
            AudioCircle3(symbol: "slider.horizontal.3", selected: opened,
              tint: active || opened ? skin.audioTint : nil, size: 32)
              .frame(width: 42)
          } else {
            HStack(spacing: 5) {
              Image(systemName: "slider.horizontal.3")
                .foregroundStyle(rack.profile.inserts.isEmpty || rack.profile.bypassed ? skin.audioHint : skin.audioTint)
              Image(systemName: "chevron.right").font(.system(size: 10, weight: .bold)).rotationEffect(.degrees(opened ? 90 : 0))
            }.frame(width: 42, height: 32).contentShape(Rectangle())
          }
        }.buttonStyle(.plain).help(effects).accessibilityLabel(name + " · " + effects)
          .accessibilityValue(opened ? tr("已展开", "Expanded") : tr("已收起", "Collapsed"))
      }.frame(height: standalone ? 72 : 68).padding(.horizontal, 16)
        .background {
          if standalone && desk.selected === rack {
            LinearGradient(colors: [color.opacity(0.13), color.opacity(0.035)], startPoint: .leading, endPoint: .trailing)
              .transition(.opacity)
          }
        }
        .background(skin.grid.opacity(over ? 0.045 : 0))
        .motion3(standalone && over, .press).motion3(standalone && desk.selected === rack)
        .onHover { over = $0 }
      if !rack.error.isEmpty {
        Label(rack.error, systemImage: "exclamationmark.triangle")
          .font(.callout).foregroundStyle(skin.accent).padding(.bottom, 10)
      }
      if opened {
        PlaybackRackPanel3(rack: rack).disabled(rack.transitioning)
          .padding(.horizontal, standalone ? 22 : 18).padding(.bottom, standalone ? 12 : 16).reveal3(y: -4)
      }
    }
    .background(opened ? skin.surface.opacity(standalone ? 0.21 : 0.4) : Color.clear)
    .overlay(alignment: .leading) {
      if desk.selected === rack {
        Capsule().fill(color).frame(width: 3, height: standalone ? 32 : 26)
          .frame(maxHeight: standalone ? .infinity : nil, alignment: .top).padding(.top, standalone ? 20 : 0)
          .allowsHitTesting(false)
      }
    }
    .onChange(of: rack.profile) { _, _ in if opened { desk.select(id) } }
    .contextMenu { Button(tr("重置", "Reset")) { desk.select(id); rack.reset() }.disabled(rack.transitioning) }
  }
}

struct PlaybackFader3: View {
  @ObservedObject var rack: PlaybackRack3
  let title: String
  var tint: Color?
  var select: () -> Void = {}
  @Environment(\.studioSkin) private var skin
  var body: some View {
    let gain = rack.profile.gain
    let mute = rack.profile.muted
    let readout = gain.formatted(.percent.precision(.fractionLength(0)))
    HStack(spacing: 7) {
      AudioTool3(icon: mute ? "speaker.slash.fill" : "speaker.wave.2.fill",
        title: title + " · " + (mute ? tr("取消静音", "Unmute") : tr("静音", "Mute")), highlighted: mute) {
          select()
          rack.edit { $0.muted.toggle() }
        }
      AudioFader3(value: gain, range: 0...1, tint: mute ? skin.audioHint : tint ?? skin.audioTint,
        title: title + " · " + tr("播放音量", "Playback volume"), readout: readout, change: { value in
          select()
          rack.edit { $0.gain = value }
        }, drag: { active in
          if active { select() }
          rack.drag(active)
        })
      Text(readout).font(.system(size: 13, weight: .medium).monospacedDigit()).frame(width: 43, alignment: .trailing)
    }
  }
}

/// The selected receiver defines a mix-minus check, never a promise of exclusive access.
struct VirtualSendPanel3: View {
  @ObservedObject var session: LoopSession3
  let desk: Desk3?
  @State private var receiver = ""
  @State private var destination: UUID?
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Label(tr("虚拟总线", "Virtual bus"), systemImage: "waveform.and.mic").font(.title3.bold())
      if session.busInstalled {
        Text(tr("在通话或直播软件中选择 Bunla Virtual Bus 作为麦克风。其他获准使用此输入的应用也能听到声音。",
          "Choose Bunla Virtual Bus as the microphone in your call or stream. Other apps with access to this input can also hear it."))
        Picker(tr("发送总线", "Send bus"), selection: $destination) {
          Text(tr("选择总线", "Select bus")).tag(nil as UUID?)
          ForEach(session.graph.buses) { bus in Text(bus.displayName).tag(Optional(bus.id)) }
        }
        Picker(tr("排除回传", "Exclude return"), selection: $receiver) {
          Text(tr("选择接收应用", "Choose receiving app")).tag("")
          ForEach(session.apps, id: \.id) { app in Text(app.name).tag(app.id) }
        }
        if let destination, let bus = session.graph.buses.first(where: { $0.id == destination }) {
          let sources = session.graph.cables.filter { $0.bus == bus.id }.map { session.label($0.source) }
          Text(bus.displayName + " ← " + sources.joined(separator: ", ")).font(.callout.bold())
        }
        Text(tr("请核对声卡输入，断开所有回传通道。勾选「录音」的总线也会开始录音。停止后需重新确认。",
          "Check interface channels for returns. Armed buses will also record. Each new share needs confirmation."))
          .font(.callout)
      } else {
        Text(tr("未检测到 Bunla Virtual Bus。需单独安装可选的 Mac 音频驱动，安装后请刷新设备。",
          "Bunla Virtual Bus was not detected. It requires the optional Mac audio driver. Refresh devices after installation."))
      }
      HStack {
        Button(tr("取消", "Cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
        Spacer()
        if session.busInstalled {
          Button(tr("启动并共享", "Start and share")) {
            guard let destination else { return }
            session.start(desk, publication: LoopPublish3(bus: destination, excluding: receiver))
            dismiss()
          }.buttonStyle(.borderedProminent).disabled(receiver.isEmpty || destination == nil)
        } else {
          Button(tr("刷新设备", "Refresh devices")) { session.refresh(); dismiss() }
        }
      }
    }.fixedSize(horizontal: false, vertical: true).padding(18).frame(width: 390)
  }
}
#endif
