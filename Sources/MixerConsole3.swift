#if os(macOS)
import SwiftUI

struct MixerStyle3: View {
  @ObservedObject var desk: PlaybackDesk3
  @Environment(\.studioSkin) private var skin

  var body: some View {
    HStack(spacing: 0) {
      choice(false, tr("列表", "List"))
      choice(true, tr("调音台", "Console"))
    }.padding(2).background(skin.grid.opacity(0.07), in: Capsule())
      .overlay { Capsule().strokeBorder(skin.outline.opacity(0.2)).allowsHitTesting(false) }
      .fixedSize().motion3(desk.consoleMode, .selection)
  }

  private func choice(_ console: Bool, _ title: String) -> some View {
    let active = desk.consoleMode == console
    return Button { desk.setConsoleMode(console) } label: {
      Text(title).font(.system(size: 12, weight: active ? .semibold : .medium))
        .foregroundStyle(active ? skin.text : skin.muted)
        .frame(width: console ? 70 : 50, height: 25).background {
          if active {
            Capsule().fill(skin.selected.gradient)
              .overlay { Capsule().strokeBorder(skin.outline.opacity(0.45)) }
          }
        }.contentShape(Capsule())
    }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected : [])
      .accessibilityIdentifier(console ? "audio.mixer.console" : "audio.mixer.list")
  }
}

/// Menu items may outlive the device or route that was visible when the menu
/// opened. A stale Restore must never start playback, or vice versa.
enum ConsoleRoute3: Equatable {
  case wait, choose, route(String), cancel, restore, restoring

  static func action(_ state: PlaybackDesk3.State?, playing: Bool, output: String?) -> Self {
    switch state {
    case .starting: return .cancel
    case .playing, .interrupted: return .restore
    case .stopping: return .restoring
    case nil:
      guard playing else { return .wait }
      guard let output, AppPlayback3.allowsOutput(output) else { return .choose }
      return .route(output)
    }
  }

  var title: String {
    switch self {
    case .wait: return tr("等待应用播放", "Waiting for playback")
    case .choose: return tr("先选择输出设备", "Choose an output first")
    case .route: return tr("接管", "Route")
    case .cancel: return tr("取消", "Cancel")
    case .restore: return tr("还原", "Restore")
    case .restoring: return tr("正在还原", "Restoring")
    }
  }

  var enabled: Bool { self != .wait && self != .choose && self != .restoring }

  @MainActor static func current(_ rack: PlaybackRack3, in session: LoopSession3) -> Self {
    let id = rack.bundleID, desk = session.playback
    let output = session.outputs.first { $0.id == session.outputUID(rack) && $0.channels >= (session.outputPair(rack) + 1) * 2 }
    return action(desk.states[id], playing: desk.canRoute(id), output: output?.id)
  }

  @MainActor func perform(_ rack: PlaybackRack3, routeID: UUID?, in session: LoopSession3) {
    let id = rack.bundleID, desk = session.playback
    guard enabled, session.canAdjustPlayback, desk.rack(id) === rack, desk.routeID(id) == routeID,
      self == Self.current(rack, in: session) else { return }
    desk.select(id)
    if case .route = self { session.redirect(rack) } else { desk.stop(id) }
  }
}

/// In the toolbar this is a shortcut to the selected channel, never a change
/// to the system output. Only an explicit Route action starts a tap.
struct ConsoleOutput3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3
  var toolbar = false
  @Environment(\.studioSkin) private var skin
  private var desk: PlaybackDesk3 { session.playback }
  private var id: String { rack.bundleID }
  private var label: String { session.outputLabel3(rack) }

  var body: some View {
    HStack(spacing: 5) {
      Menu {
        Text(desk.name(id))
        PlayerOutputOptions3(session: session, rack: rack)
      } label: {
        HStack(spacing: 5) {
          if toolbar { Image(systemName: "headphones").font(.system(size: 15)) }
          Text(label).font(.system(size: toolbar ? 13 : 12, weight: .medium))
            .lineLimit(1).truncationMode(.middle)
          Spacer(minLength: 0)
          Image(systemName: rack.profile.automaticOutput ? "arrow.triangle.2.circlepath" : "chevron.down")
            .font(.system(size: 9, weight: .semibold))
        }.padding(.horizontal, toolbar ? 10 : 7)
          .frame(maxWidth: .infinity).frame(height: toolbar ? 30 : 26).contentShape(Rectangle())
      }.menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
        .background(skin.grid.opacity(0.09), in: RoundedRectangle(cornerRadius: toolbar ? 16 : 10))
        .overlay { RoundedRectangle(cornerRadius: toolbar ? 16 : 10).strokeBorder(skin.grid.opacity(0.18)).allowsHitTesting(false) }
        .help(desk.name(id) + " · " + label + tr(" · 输出设置", " · Output settings"))
        .accessibilityLabel(desk.name(id) + tr(" · 输出", " · Output")).accessibilityValue(label)
      if !toolbar { route }
    }.frame(width: toolbar ? 132 : nil)
  }

  private var route: some View {
    let state = desk.states[id]
    let routeID = desk.routeID(id)
    let action = ConsoleRoute3.current(rack, in: session)
    let title = action.title
    return Button {
      action.perform(rack, routeID: routeID, in: session)
    } label: {
      AudioCircle3(symbol: state == nil ? "arrow.up.right" : state == .starting ? "xmark" : "arrow.uturn.backward",
        selected: state == .playing, size: 26)
    }.buttonStyle(.plain).disabled(!action.enabled)
      .accessibilityHint(session.restoreHint(id) ?? "")
      .help(session.restoreHint(id) ?? (state == .playing || (state == nil && action.enabled)
        ? title + tr(" · 还原后可能恢复外放", " · Restoring can resume playback on speakers") : title)).accessibilityLabel(desk.name(id) + " · " + title)
      .accessibilityIdentifier("audio.console.route." + id)
  }
}

private struct MasterNote3: View {
  @Environment(\.consoleWindow3) private var window
  @ObservedObject var desk: PlaybackDesk3
  @Environment(\.accessibilityReduceMotion) private var reduced

  var body: some View {
    if !reduced && window == .front && desk.masterAudible {
      ConsoleSignal3(active: true, app: nil, read: { desk.masterHasSignal }) { signal in
        AudioNote3(signal: signal ? .sounding : .gap)
      }.frame(width: 14, height: 14).allowsHitTesting(false).accessibilityHidden(true)
    }
  }
}

struct ConsoleListMaster3: View {
  @ObservedObject var desk: PlaybackDesk3
  @Environment(\.studioSkin) private var skin

  var body: some View {
    HStack(spacing: 10) {
      Label(tr("主控", "Master"), systemImage: "waveform").font(.headline).fixedSize()
        .overlay(alignment: .topLeading) { MasterNote3(desk: desk).offset(x: -14, y: -4) }
      Button(action: desk.toggleMasterMute) {
        AudioCircle3(symbol: desk.masterMuted ? "speaker.slash.fill" : "speaker.wave.2.fill",
          selected: desk.masterMuted, tint: desk.masterMuted ? skin.track(1) : nil)
      }.help(tr("主控静音", "Mute master")).accessibilityLabel(tr("主控静音", "Mute master"))
      Slider(value: Binding(get: { desk.masterGain }, set: desk.setMasterGain), in: 0...1,
        onEditingChanged: desk.masterDrag).tint(skin.audioTint).accessibilityLabel(tr("主控音量", "Master volume"))
      Text(ConsoleScale3.db(desk.masterGain)).monospacedDigit().frame(width: 76, alignment: .trailing)
      if !desk.soloIDs.isEmpty {
        Button(tr("取消独听", "Clear solos"), action: desk.clearSolos).foregroundStyle(skin.accent)
      }
      ConsoleLimiter3(desk: desk)
      Divider().frame(height: 24)
      SystemVolume3().frame(width: 178)
    }.buttonStyle(.plain).padding(.horizontal, 16).frame(height: 48)
      .background(skin.panel.opacity(0.64), in: RoundedRectangle(cornerRadius: 14))
      .overlay {
        RoundedRectangle(cornerRadius: 14).strokeBorder(skin.audioTint.opacity(desk.masterSelected ? 0.85 : 0))
          .allowsHitTesting(false)
      }
  }
}

struct MixerConsole3: View {
  @ObservedObject var session: LoopSession3
  let openGraph: (PlaybackRack3, FXChannel3) -> Void
  @Environment(\.studioSkin) private var skin
  private var desk: PlaybackDesk3 { session.playback }

  var body: some View {
    GeometryReader { bounds in
      let width = bounds.size.width
      let master = min(254, max(192, width * 0.222))
      let available = max(1, width - master)
      let count = max(1, min(desk.apps.count, Int(available / 132)))
      let height = max(340, bounds.size.height)
      let compact = height < 500
      HStack(spacing: 0) {
        ConsoleChannels3(session: session, width: available, height: height, capacity: count, openGraph: openGraph)
        ConsoleMaster3(session: session, height: height).frame(width: master, height: height)
      }.foregroundStyle(skin.text)
        .background(LinearGradient(colors: [skin.panel.opacity(0.33), skin.panel.opacity(0.09)],
          startPoint: .top, endPoint: .bottom))
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(skin.outline.opacity(0.32)).allowsHitTesting(false) }
        .frame(height: height)
        .frame(maxHeight: .infinity, alignment: .top)
        .modifier(ConsoleOverflow3(scroll: compact && bounds.size.height < height, height: height))
    }.padding(.horizontal, 10).padding(.top, 7).padding(.bottom, 10)
  }
}

/// One continuous bank. Advance by a full viewport, overlapping the last bank
/// if necessary so a partial page never shrinks the faders or wastes space.
private struct ConsoleChannels3: View {
  @ObservedObject var session: LoopSession3
  let width, height: CGFloat
  let capacity: Int
  let openGraph: (PlaybackRack3, FXChannel3) -> Void
  @Environment(\.accessibilityReduceMotion) private var reduced
  @Environment(\.studioSkin) private var skin
  // Menu items use the same bundle IDs. Give only the strips scroll targets.
  private enum Destination: Hashable { case strip(String) }
  @State private var anchorIndex = 0
  private var desk: PlaybackDesk3 { session.playback }
  private var lastStart: Int { max(0, desk.apps.count - capacity) }
  private var first: Int { min(lastStart, anchorIndex) }
  private var selectedIndex: Int? { desk.apps.firstIndex { $0.id == desk.selected?.bundleID } }

  var body: some View {
    let stripHeight = height - (lastStart > 0 ? 36 : 0)
    ScrollViewReader { proxy in
      VStack(spacing: 0) {
        if lastStart > 0 { navigation(proxy) }
        ScrollView(.horizontal) {
          LazyHStack(spacing: 0) {
            ForEach(desk.apps, id: \.id) { app in
              Group {
                if let rack = desk.rack(app.id) {
                  ConsoleStrip3(session: session, rack: rack, height: stripHeight, openGraph: openGraph)
                }
              }
              .frame(width: width / CGFloat(capacity), height: stripHeight)
              .id(Destination.strip(app.id))
            }
          }.scrollTargetLayout()
            .onGeometryChange(for: Int.self) { geometry in
              let x = geometry.frame(in: .scrollView(axis: .horizontal)).minX
              return max(0, Int((-x * CGFloat(capacity) / width).rounded()))
            } action: { index in
              if anchorIndex != index { anchorIndex = index }
            }
        }
          .scrollIndicators(.hidden)
          .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
          .scrollTargetBehavior(.viewAligned)
          .onChange(of: desk.selected?.bundleID, initial: true) { _, id in reveal(id, proxy) }
          .onChange(of: selectedIndex) { _, _ in reveal(desk.selected?.bundleID, proxy) }
          .onChange(of: capacity) { old, _ in
            // Keep an intentional scroll away from the selection across resizes.
            let start = min(anchorIndex, max(0, desk.apps.count - old))
            if let index = selectedIndex, (start..<(start + old)).contains(index) {
              reveal(desk.selected?.bundleID, proxy)
            } else { move(to: start, proxy) }
          }
      }.frame(width: width, height: height)
    }
  }

  private func move(to start: Int, _ proxy: ScrollViewProxy) {
    guard !desk.apps.isEmpty else { return }
    // The range follows the actual viewport after a trackpad scroll. Keep
    // programmatic navigation independent of SwiftUI's lazy target binding.
    let index = min(lastStart, max(0, start))
    // On a partial last page the leading item can already be visible.
    // Align the newly revealed edge, even just after a window resize.
    let forward = index > first
    let edge = forward ? index + capacity - 1 : index
    proxy.scrollTo(Destination.strip(desk.apps[edge].id), anchor: forward ? .trailing : .leading)
  }

  private func reveal(_ id: String?, _ proxy: ScrollViewProxy) {
    guard let id, let index = desk.apps.firstIndex(where: { $0.id == id }),
      !(first..<(first + capacity)).contains(index) else { return }
    move(to: index / capacity * capacity, proxy)
  }

  private func navigation(_ proxy: ScrollViewProxy) -> some View {
    let title = tr("应用", "Apps") + "  \(first + 1)–\(first + capacity) / \(desk.apps.count)"
    return HStack(spacing: 0) {
      arrow(forward: false, proxy)
      Spacer()
      Menu {
        ForEach(desk.apps, id: \.id) { app in
          Button {
            desk.select(app.id)
            withAnimation(StudioMotion3.selection.curve(reduced: reduced)) { reveal(app.id, proxy) }
          } label: {
            if app.id == desk.selected?.bundleID && !desk.masterSelected {
              Label(app.name, systemImage: "checkmark")
            } else { Text(app.name) }
          }
        }
      } label: {
        HStack(spacing: 7) {
          Text(title).monospacedDigit()
          Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold))
        }.font(.system(size: 12, weight: .medium))
          .padding(.horizontal, 12).frame(height: 26).background(skin.grid.opacity(0.08), in: Capsule())
      }.menuStyle(.button).menuIndicator(.hidden).buttonStyle(.plain)
        .help(tr("跳转到应用", "Jump to app")).accessibilityLabel(title)
      Spacer()
      arrow(forward: true, proxy)
    }.padding(.horizontal, 10).frame(height: 36)
  }

  private func arrow(forward: Bool, _ proxy: ScrollViewProxy) -> some View {
    let title = forward ? tr("下一组应用", "Next apps") : tr("上一组应用", "Previous apps")
    return Button {
      withAnimation(StudioMotion3.selection.curve(reduced: reduced)) {
        move(to: first + (forward ? capacity : -capacity), proxy)
      }
    } label: {
      AudioCircle3(symbol: forward ? "chevron.right" : "chevron.left", tint: skin.audioTint, size: 26)
    }.buttonStyle(.plain).disabled(forward ? first >= lastStart : first == 0)
      .help(title).accessibilityLabel(title)
      .accessibilityIdentifier(forward ? "audio.console.next" : "audio.console.previous")
      .keyboardShortcut(forward ? .rightArrow : .leftArrow, modifiers: [.command, .option])
  }
}

private struct ConsoleOverflow3: ViewModifier {
  let scroll: Bool
  let height: CGFloat
  @ViewBuilder func body(content: Content) -> some View {
    if scroll { ScrollView { content.frame(height: height) } }
    else { content }
  }
}


/// Switching player availability must not move a dial or a fader mid-drag.
private struct ConsoleAppTitle3: View {
  let desk: PlaybackDesk3
  @ObservedObject var transport: PlayerTransport3
  let id, name: String
  let selected: Bool
  let height: CGFloat
  let color: Color
  @Environment(\.studioSkin) private var skin
  private var compact: Bool { height < 500 }

  var body: some View {
    let player = transport.available.contains(id) ? transport.status(id) : nil
    let glyphSize = compact ? 32 : min(56, height * 0.081)
    VStack(spacing: 0) {
      Button { desk.select(id) } label: {
        Group {
          if let player {
            HStack(spacing: 6) {
              glyph(compact ? 26 : 32)
              VStack(alignment: .leading, spacing: 1) {
                title
                Text(status(player)).font(.system(size: compact ? 10 : 11, weight: .medium))
                  .foregroundStyle(player.message == nil ? skin.audioHint : skin.accent)
                  .lineLimit(1)
              }
            }.padding(.bottom, compact ? 3 : 5)
          } else {
            VStack(spacing: compact ? 2 : 5) {
              glyph(glyphSize)
              title
            }
          }
        }.frame(maxWidth: .infinity).contentShape(Rectangle())
      }.accessibilityAddTraits(selected ? .isSelected : []).help(player?.message ?? name)
      PlayerButtons3(desk: desk, id: id, compact: compact)
    }.frame(height: compact ? 58 : max(74, glyphSize + 23))
  }

  private var title: some View {
    Text(name).font(.system(size: compact ? 13 : 15, weight: .bold))
      .lineLimit(1).minimumScaleFactor(0.85).truncationMode(.middle)
  }

  private func glyph(_ size: CGFloat) -> some View {
    OverviewSignalGlyph3(symbol: "music.note", color: color, size: size, app: id, desk: desk)
  }

  private func status(_ player: PlayerStatus3) -> String {
    if player.busy { return tr("等待响应", "Waiting") }
    if player.message != nil { return tr("控制失败", "Failed") }
    return player.playing.map { $0 ? tr("播放中", "Playing") : tr("已暂停", "Paused") }
      ?? tr("状态未知", "Unknown")
  }
}

private struct ConsoleStrip3: View {
  @ObservedObject var session: LoopSession3
  @ObservedObject var rack: PlaybackRack3
  let height: CGFloat
  let openGraph: (PlaybackRack3, FXChannel3) -> Void
  @Environment(\.studioSkin) private var skin
  @State private var effects = false
  private var id: String { rack.bundleID }
  private var desk: PlaybackDesk3 { session.playback }
  private var name: String { desk.name(id) }
  private var selected: Bool { desk.selected === rack && !desk.masterSelected }
  private var compact: Bool { height < 500 }
  private var gap: CGFloat { min(18, max(5, (height - 330) / 21)) }
  private var color: Color { skin.audioColor3(for: id) }
  private func edit(_ mutate: (inout PlaybackProfile3) -> Void) {
    desk.select(id)
    rack.edit(mutate)
  }
  private func drag(_ active: Bool) {
    if active { desk.select(id) }
    rack.drag(active)
  }

  var body: some View {
    VStack(spacing: gap) {
      ConsoleAppTitle3(desk: desk, transport: desk.transport, id: id, name: name,
        selected: selected, height: height, color: color)
      Button { desk.select(id); effects = true } label: {
        Group {
          if rack.profile.graph != nil || rack.profile.hasSideFX {
            let title = rack.profile.effectsActive ? tr("效果图", "Graph") : tr("已旁通", "Bypassed")
            Label(title + " · " + rack.profile.boardSummary, systemImage: "point.3.connected.trianglepath.dotted")
              .font(.callout.bold()).lineLimit(1).minimumScaleFactor(0.8)
              .foregroundStyle(rack.profile.effectsActive ? color : skin.audioHint)
          } else {
            ConsoleEQ3(profile: rack.profile, color: color)
          }
        }.frame(maxWidth: .infinity)
          .frame(height: compact ? 32 : min(72, height * 0.10)).contentShape(Rectangle())
      }.help(rack.profile.graphCaption).accessibilityLabel(name + " · " + rack.profile.graphCaption)
        .accessibilityIdentifier("audio.console.effects." + id)
        .popover(isPresented: $effects) {
          PlaybackRackPanel3(rack: rack) { channel in
            effects = false
            DispatchQueue.main.async { openGraph(rack, channel) }
          }.disabled(rack.transitioning)
            .padding(16).frame(width: 560).background(skin.panel).foregroundStyle(skin.text)
            .onDisappear { rack.drag(false) }
        }
      ConsoleOutput3(session: session, rack: rack)
      VStack(spacing: 2) {
        ConsoleControl3(label: name + tr(" · 声像", " · Pan"), value: rack.profile.pan,
          color: color, knob: true, edit: { pan in edit { $0.pan = pan } }, drag: drag)
          .frame(width: compact ? 34 : 50, height: compact ? 34 : 50)
        Text(panLabel).font(.system(size: compact ? 10 : 12, weight: .medium)).monospacedDigit()
      }.disabled(rack.transitioning)
      HStack(spacing: 16) {
        ConsoleControl3(label: name + tr(" · 音量", " · Volume"), value: rack.profile.gain,
          color: color, edit: { gain in edit { $0.gain = gain } }, drag: drag)
          .frame(width: 44).disabled(rack.transitioning)
        ConsolePeaks3(meters: desk.meter(id).map { [$0] } ?? []).frame(width: 26)
      }.frame(maxHeight: .infinity)
      Text(ConsoleScale3.db(rack.profile.gain)).font(.system(size: 14, weight: .medium)).monospacedDigit()
      HStack(spacing: 14) {
        key("M", tr("静音", "Mute"), rack.profile.muted, Color(red: 1, green: 0.52, blue: 0.56)) {
          edit { $0.muted.toggle() }
        }.disabled(rack.transitioning)
        key("S", tr("独听", "Solo"), desk.soloIDs.contains(id), skin.accent) { desk.toggleSolo(id) }
          .disabled(desk.states[id] != .playing)
          .help(desk.states[id] == .playing ? tr("独听", "Solo") : tr("请先接管此应用", "Route this app first"))
      }.frame(height: compact ? 34 : 48)
    }.buttonStyle(.plain).frame(maxWidth: 208)
      .padding(.horizontal, 10).padding(.top, gap * 1.45).padding(.bottom, gap * 1.65)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(color.opacity(selected ? 0.135 : 0), in: RoundedRectangle(cornerRadius: 16))
      .overlay(alignment: .trailing) { Rectangle().fill(skin.outline.opacity(0.18)).frame(width: 1) }
      .overlay {
        RoundedRectangle(cornerRadius: 16).strokeBorder(color.opacity(selected ? 0.91 : 0), lineWidth: 1.6)
          .allowsHitTesting(false)
      }
      .motion3(selected, .selection)
      .contextMenu {
        Button(desk.isFavorite(id) ? tr("取消收藏", "Remove favorite") : tr("添加收藏", "Add favorite"),
          systemImage: desk.isFavorite(id) ? "star.slash" : "star") { desk.toggleFavorite(id) }
        Button(tr("效果器", "Effects"), systemImage: "slider.horizontal.3") { desk.select(id); effects = true }
        Button(tr("重置通道", "Reset channel")) { desk.select(id); rack.reset() }.disabled(rack.transitioning)
      }
  }

  private var panLabel: String {
    let pan = rack.profile.pan
    return abs(pan) < 0.005 ? tr("声像", "Pan") :
      (pan < 0 ? "L " : "R ") + String(Int((abs(pan) * 100).rounded()))
  }

  private func key(_ letter: String, _ title: String, _ active: Bool, _ tint: Color,
                   action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(letter).font(.system(size: compact ? 13 : 15, weight: .semibold))
        .foregroundStyle(active ? skin.onAccent : skin.text)
        .frame(width: compact ? 30 : 38, height: compact ? 30 : 38)
        .background((active ? tint : skin.grid.opacity(0.15)).gradient, in: Circle())
        .overlay { Circle().strokeBorder(skin.grid.opacity(0.20)) }
        .contentShape(Circle()).motion3(active, .press)
    }.accessibilityLabel(name + " · " + title).accessibilityAddTraits(active ? .isSelected : []).help(title)
      .accessibilityIdentifier("audio.console." + letter + "." + id)
  }
}

private struct ConsoleLimiter3: View {
  @ObservedObject var desk: PlaybackDesk3
  @Environment(\.studioSkin) private var skin
  var body: some View {
    Button(action: desk.toggleLimiter) {
      HStack(spacing: 6) {
        Circle().fill(desk.limiterEnabled ? skin.audioTint : skin.audioHint.opacity(0.45)).frame(width: 9, height: 9)
        Text(tr("限幅器", "Limiter")).font(.system(size: 12, weight: .medium))
      }.padding(.horizontal, 9).frame(height: 26)
        .background(skin.grid.opacity(0.09), in: RoundedRectangle(cornerRadius: 10))
        .contentShape(Rectangle())
    }.buttonStyle(.plain).accessibilityAddTraits(desk.limiterEnabled ? .isSelected : [])
      .help(desk.sharedOutputs
        ? tr("每对输出声道混合后限幅至 −1 dBFS", "Limit each stereo output mix to −1 dBFS")
        : tr("每个接管通道限幅至 −1 dBFS", "Limit each routed channel to −1 dBFS"))
  }
}

private struct ConsoleMaster3: View {
  @ObservedObject var session: LoopSession3
  private var desk: PlaybackDesk3 { session.playback }
  let height: CGFloat
  @Environment(\.studioSkin) private var skin
  private var compact: Bool { height < 500 }
  private var gap: CGFloat { min(17, max(5, (height - 330) / 23)) }
  private var meters: [PlaybackMeter3] { desk.apps.compactMap { desk.meter($0.id) } }
  private var destinations: String {
    let live = desk.apps.compactMap { app in
      desk.states[app.id] == .playing ? desk.rack(app.id) : nil
    }
    let ids = Set(live.map { session.outputUID($0) })
    if ids.isEmpty {
      if desk.states.values.contains(.starting) { return tr("正在接管", "Routing") }
      if desk.states.values.contains(.stopping) { return tr("正在还原", "Restoring") }
      return tr("未接管", "No routes")
    }
    if ids.count == 1 {
      guard let device = session.outputs.first(where: { ids.contains($0.id) }) else { return tr("离线", "Offline") }
      let pairs = Set(live.map { $0.profile.outputPair })
      guard pairs.count == 1, let pair = pairs.first else { return session.outputName3(device) }
      return session.outputName3(device) + " · " + outputPairTitle3(pair)
    }
    return tr("\(ids.count) 个输出", "\(ids.count) outputs")
  }

  var body: some View {
    VStack(spacing: gap) {
      Button(action: desk.selectMaster) {
        HStack(spacing: 10) {
          Image(systemName: "waveform").font(.system(size: compact ? 19 : 27, weight: .medium))
            .foregroundStyle(skin.audioTint)
          Text(tr("主控", "Master")).font(.system(size: compact ? 17 : 21, weight: .bold))
        }.frame(height: compact ? 24 : 36)
          .overlay(alignment: .topTrailing) { MasterNote3(desk: desk).offset(x: 14, y: 2) }
      }
      ConsoleSpectrum3(meters: meters).frame(height: compact ? 48 : min(124, height * 0.15))
      HStack {
        routeMenu
        ConsoleLimiter3(desk: desk).fixedSize()
      }
      SystemVolume3()
      HStack(spacing: compact ? 12 : 18) {
        ConsoleControl3(label: tr("主控音量", "Master volume"), value: desk.masterGain,
          color: skin.audioTint, edit: desk.setMasterGain, drag: desk.masterDrag).frame(width: 48)
        ConsolePeaks3(meters: meters, master: true).frame(width: 96)
      }.padding(.top, gap * 0.35).frame(maxHeight: .infinity)
      Text(ConsoleScale3.db(desk.masterGain)).font(.system(size: 14, weight: .semibold)).monospacedDigit()
      controls
    }.buttonStyle(.plain).padding(.horizontal, 12).padding(.vertical, gap * 1.45)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(skin.panel.opacity(0.5), in: RoundedRectangle(cornerRadius: 16))
      .overlay {
        RoundedRectangle(cornerRadius: 16).strokeBorder(desk.masterSelected ? skin.audioTint : skin.outline.opacity(0.25),
          lineWidth: desk.masterSelected ? 1.6 : 1).allowsHitTesting(false)
      }
  }

  private var routeMenu: some View {
    let title = tr("接管或还原应用", "Route or restore an app")
    let summary = destinations
    return Menu {
      ForEach(desk.apps, id: \.id) { app in
        if let rack = desk.rack(app.id) { routeItem(rack, name: app.name) }
      }
      Divider()
      Button(session.readyToEdit ? tr("刷新应用和设备", "Refresh apps and devices") : tr("刷新应用", "Refresh apps"),
        systemImage: "arrow.clockwise") { session.refresh(); desk.scan() }
    } label: {
      HStack(spacing: 4) {
        Text(summary).font(.system(size: 12, weight: .medium)).monospacedDigit()
          .lineLimit(1).truncationMode(.middle)
        Image(systemName: "chevron.down").font(.system(size: 9, weight: .semibold))
      }.padding(.horizontal, 6).frame(maxWidth: .infinity).frame(height: 26)
        .background(skin.grid.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
        .contentShape(Rectangle())
    }.menuStyle(.button).menuIndicator(.hidden).buttonStyle(.plain)
      .help(summary + " · " + title).accessibilityLabel(title).accessibilityValue(summary)
      .accessibilityIdentifier("audio.console.master.routes")
  }

  @ViewBuilder private func routeItem(_ rack: PlaybackRack3, name: String) -> some View {
    let routeID = desk.routeID(rack.bundleID)
    let action = ConsoleRoute3.current(rack, in: session)
    let devices = session.outputs.filter { $0.channels >= 2 && AppPlayback3.allowsOutput($0.id) }
    if action == .choose && !devices.isEmpty {
      Menu(name + " · " + tr("选择输出", "Choose output")) {
        ForEach(devices) { device in
          Button(session.outputName3(device)) {
            guard session.canAdjustPlayback, desk.rack(rack.bundleID) === rack,
              ConsoleRoute3.current(rack, in: session) == .choose,
              session.outputs.contains(where: { $0.id == device.id && $0.channels >= 2 }) else { return }
            session.selectOutput(rack, uid: device.id)
          }
        }
      }
    } else {
      let device = devices.first { $0.id == session.outputUID(rack) }
      let text = action == .choose ? tr("未找到立体声设备", "No stereo devices found") : action.title
      let separator = action == .restore || action == .cancel ? " · " : " → "
      let suffix = action.enabled ? device.map { separator + session.outputName3($0) + " · " + outputPairTitle3(session.outputPair(rack)) } ?? "" : ""
      Button(name + " · " + text + suffix) { action.perform(rack, routeID: routeID, in: session) }
        .disabled(!action.enabled)
        .help(session.restoreHint(rack.bundleID) ?? (action == .restore ? tr("还原后可能恢复外放", "Restoring can resume playback on speakers") : text))
        .accessibilityIdentifier("audio.console.master.route." + rack.bundleID)
    }
  }

  private var controls: some View {
    let small: CGFloat = compact ? 30 : 40
    let mute = tr("主控静音", "Mute master")
    let solo = tr("独听", "Solo")
    let settings = tr("主控设置", "Master settings")
    return HStack(spacing: compact ? 12 : 14) {
      Button(action: desk.toggleMasterMute) {
        AudioCircle3(symbol: "speaker.slash.fill", selected: desk.masterMuted,
          tint: desk.masterMuted ? skin.track(1) : nil, size: small)
      }.accessibilityLabel(mute).accessibilityAddTraits(desk.masterMuted ? .isSelected : []).help(mute)
      Menu {
        if meters.isEmpty { Text(tr("接管应用后即可独听", "Route an app to solo it")) }
        ForEach(desk.apps.filter { desk.states[$0.id] == .playing }, id: \.id) { app in
          Button { desk.toggleSolo(app.id) } label: {
            if desk.soloIDs.contains(app.id) { Label(app.name, systemImage: "checkmark") }
            else { Text(app.name) }
          }
        }
        Divider()
        Button(tr("取消独听", "Clear solos"), action: desk.clearSolos).disabled(desk.soloIDs.isEmpty)
      } label: {
        AudioCircle3(symbol: "headphones", selected: true,
          tint: desk.soloIDs.isEmpty ? skin.audioTint : skin.accent, size: compact ? 38 : 54)
      }.help(solo).accessibilityLabel(solo)
      Menu {
        Button(tr("输出设置…", "Output settings…"), systemImage: "hifispeaker.2") { session.showOutputDesk = true }
        Divider()
        Button(tr("主控恢复至 0 dB", "Reset master to 0 dB")) { desk.setMasterGain(1) }
        Toggle(tr("主控静音", "Mute master"), isOn: Binding(get: { desk.masterMuted }, set: { _ in desk.toggleMasterMute() }))
        Toggle(tr("限幅器", "Limiter"), isOn: Binding(get: { desk.limiterEnabled }, set: { _ in desk.toggleLimiter() }))
      } label: { AudioCircle3(symbol: "slider.horizontal.3", size: small) }
        .help(settings).accessibilityLabel(settings)
    }.menuStyle(.button).menuIndicator(.hidden)
  }
}
#endif
