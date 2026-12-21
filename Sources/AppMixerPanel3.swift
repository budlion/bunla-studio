#if os(macOS)
import SwiftUI

struct AppMixerPanel3: View {
  @ObservedObject var session: LoopSession3
  @Environment(\.studioSkin) private var skin
  private var desk: PlaybackDesk3 { session.playback }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Label(tr("正在播放", "Playing apps"), systemImage: "speaker.wave.2").font(.headline)
        if desk.scanning { ProgressView().controlSize(.small) }
        Spacer()
        if desk.active {
          pad(tr("全部还原", "Restore all"), "stop.fill", false, 30) { desk.stopAll() }
        }
        pad(tr("刷新", "Refresh"), "arrow.clockwise", false, 30) {
          session.refresh()
          desk.scan()
        }.disabled(!AppPlayback3.supported || desk.scanning)
      }
      if !desk.notice.isEmpty {
        Label(desk.notice, systemImage: "exclamationmark.triangle").font(.callout)
          .foregroundStyle(skin.titleInk).fixedSize(horizontal: false, vertical: true)
      }
      if let rack = desk.selected {
        HStack(alignment: .top, spacing: 14) {
          ScrollView {
            VStack(spacing: 5) {
              ForEach(desk.apps, id: \.id) { item in
                let current = item.id == rack.bundleID
                let live = desk.states[item.id] != nil
                Button { desk.select(item.id) } label: {
                  HStack(spacing: 8) {
                    Image(systemName: live ? "waveform" : "app").frame(width: 18)
                    Text(item.name).font(.callout.weight(.semibold)).lineLimit(2)
                    Spacer(minLength: 0)
                    if current { Image(systemName: "chevron.right") }
                  }.padding(10).frame(minHeight: 44)
                    .foregroundStyle(current ? skin.onAccent : skin.text)
                    .background(current ? skin.accent : skin.surface, in: RoundedRectangle(cornerRadius: 10))
                }.buttonStyle(.plain).help(item.id)
                  .accessibilityValue(live ? tr("正在路由", "Routed") : tr("原始输出", "Original output"))
                  .accessibilityAddTraits(current ? .isSelected : [])
              }
            }.padding(.trailing, 4)
          }.frame(width: 170)
          ScrollView {
            VStack(alignment: .leading, spacing: 14) {
              AppPlaybackControls3(session: session, rack: rack)
              PlaybackRackPanel3(rack: rack).disabled(rack.transitioning)
                .padding(14).background(skin.surface, in: RoundedRectangle(cornerRadius: skin.radius))
            }.padding(.trailing, 6).id(rack.bundleID)
          }
        }.motion3(rack.bundleID, .selection)
      } else {
        VStack(spacing: 14) {
          Image(systemName: "hifispeaker.2").font(.system(size: 40)).foregroundStyle(skin.accent)
          Text(AppPlayback3.supported ? tr("先在另一个应用播放声音，再点「刷新」。",
            "Play audio in another app, then choose Refresh.") :
            tr("应用混音器需要 macOS 14.2 或更高版本。", "App mixer requires macOS 14.2 or later."))
            .font(.headline)
          Text(tr("录音和监听仍可在「路由画布」中使用。", "Recording and monitoring are available in Routing canvas."))
            .foregroundStyle(skin.muted)
        }.multilineTextAlignment(.center).frame(maxWidth: .infinity, maxHeight: .infinity)
          .background(skin.surface, in: RoundedRectangle(cornerRadius: skin.radius))
      }
      if session.locked {
        HStack {
          Label(!session.live ? tr("正在切换设备…", "Switching audio devices…") :
            session.sharedBus == nil ? tr("正在采集音频", "Audio capture active") :
            tr("正在共享虚拟总线", "Virtual bus active"), systemImage: "waveform.circle.fill")
          Spacer()
          pad(tr("停止采集", "Stop capture"), "stop.fill", true, 30) { session.stop() }
        }
      }
    }
  }
}

private struct AppPlaybackControls3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3
  @Environment(\.studioSkin) private var skin
  private var desk: PlaybackDesk3 { session.playback }
  private var outputs: [AudioPort3] {
    session.outputs.filter { $0.channels >= 2 && AppPlayback3.allowsOutput($0.id) }
  }

  var body: some View {
    let id = rack.bundleID
    let state = desk.states[id]
    let paused = state == .starting || state == .stopping
    let available = outputs.contains { $0.id == rack.profile.outputUID }
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Text(desk.name(id)).lineLimit(1).font(.title2.bold()).foregroundStyle(skin.titleInk)
        Spacer()
        if paused { ProgressView().controlSize(.small) }
        Button(tr("重置", "Reset")) { rack.reset() }.disabled(paused)
        pad(state == nil ? tr("开始路由", "Route audio") : tr("还原输出", "Restore output"),
          state == nil ? "play.fill" : "stop.fill", state != nil) {
          if state == nil { session.redirect(rack) } else { desk.stop(id) }
        }.disabled(state == .stopping || (state == nil && !available))
          .accessibilityIdentifier("audio.playback.route")
      }
      Picker(tr("输出 1–2", "Output 1–2"), selection: Binding(
        get: { rack.profile.outputUID }, set: { value in rack.edit { $0.outputUID = value } })) {
        Text(tr("选择设备", "Choose a device")).tag("")
        ForEach(outputs) { port in Text(port.name).tag(port.id) }
        if !available && !rack.profile.outputUID.isEmpty { Text(tr("离线", "Offline")).tag(rack.profile.outputUID) }
      }.disabled(rack.outputLocked)
      PlaybackFader3(rack: rack, title: desk.name(id)).disabled(paused)
      Text(tr("只改变此应用的播放。停止路由或设备断开时，应用可能恢复外放。切换设备前请先还原输出。",
        "Only this app’s playback changes. Stopping or unplugging may restore speakers. Restore output before switching devices."))
        .font(.caption).foregroundStyle(skin.muted).fixedSize(horizontal: false, vertical: true)
    }.padding(14).background(skin.surface, in: RoundedRectangle(cornerRadius: skin.radius))
  }
}

struct PlaybackFader3: View {
  @ObservedObject var rack: PlaybackRack3
  let title: String
  var body: some View {
    let gain = rack.profile.gain
    let mute = rack.profile.muted
    HStack {
      pad("", mute ? "speaker.slash.fill" : "speaker.wave.2.fill", mute, 30) {
        rack.edit { $0.muted.toggle() }
      }.accessibilityLabel(title + " · " + (mute ? tr("取消静音", "Unmute") : tr("静音", "Mute")))
      Slider(value: Binding(get: { rack.profile.gain }, set: { value in rack.edit { $0.gain = value } }),
        in: 0...1, onEditingChanged: rack.drag)
        .accessibilityLabel(title + " · " + tr("播放音量", "Playback volume"))
      Text(gain.formatted(.percent.precision(.fractionLength(0))))
        .monospacedDigit().frame(minWidth: 48, alignment: .trailing)
    }.onDisappear { rack.drag(false) }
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
          ForEach(session.graph.buses) { bus in Text(bus.name).tag(Optional(bus.id)) }
        }
        Picker(tr("排除回传", "Exclude return"), selection: $receiver) {
          Text(tr("选择接收应用", "Choose receiving app")).tag("")
          ForEach(session.apps, id: \.id) { app in Text(app.name).tag(app.id) }
        }
        if let destination, let bus = session.graph.buses.first(where: { $0.id == destination }) {
          let sources = session.graph.cables.filter { $0.bus == bus.id }.map { session.label($0.source) }
          Text(bus.name + " ← " + sources.joined(separator: ", ")).font(.callout.bold())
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
