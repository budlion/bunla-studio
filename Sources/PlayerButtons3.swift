#if os(macOS)
import SwiftUI

/// Player commands belong to the source application. A routed, muted or silent
/// channel tells us nothing about whether its transport is playing.
struct PlayerButtons3: View {
  let desk: PlaybackDesk3
  let id: String
  let compact: Bool
  var displayName: String? = nil

  var body: some View {
    if PlayerTransport3.supported(id) {
      PlayerControls3(transport: desk.transport, id: id, name: displayName ?? desk.name(id), compact: compact)
        .id(id)
    }
  }
}

private struct PlayerControls3: View {
  @ObservedObject var transport: PlayerTransport3
  let id: String
  let name: String
  let compact: Bool
  @Environment(\.studioSkin) private var skin
  @Environment(\.consoleWindow3) private var window
  @Environment(\.accessibilityReduceTransparency) private var opaque
  @Environment(\.colorSchemeContrast) private var contrast
  @State private var observing = false

  // Keep discovery alive even while this player is closed. Shared windows
  // and a strip leaving the visible bank must balance their own observations.
  private func watch(_ active: Bool) {
    guard observing != active else { return }
    observing = active
    if active { transport.observe(id) } else { transport.unobserve(id) }
  }

  var body: some View {
    ZStack {
      if transport.available.contains(id) { controls(transport.status(id)) }
    }
    .fixedSize()
    .onAppear { watch(window != .hidden) }
    .onChange(of: window == .hidden) { _, hidden in watch(!hidden) }
    .onDisappear { watch(false) }
  }

  @ViewBuilder private var surface: some View {
    if opaque || contrast == .increased {
      Capsule().fill(skin.base).overlay { Capsule().strokeBorder(skin.text, lineWidth: 1) }
    } else {
      Capsule().fill(skin.base.opacity(0.38)).audioGlass3()
    }
  }

  private func controls(_ state: PlayerStatus3) -> some View {
    let toggle = state.playing.map { $0 ? tr("暂停", "Pause") : tr("播放", "Play") }
      ?? tr("播放或暂停", "Play or pause")
    let symbol = state.playing.map { $0 ? "pause.fill" : "play.fill" } ?? "playpause.fill"
    return HStack(spacing: compact ? 1 : 2) {
      key(.previous, "previous", "backward.end.fill", tr("上一首", "Previous track"), state)
      key(.toggle, "toggle", state.busy ? "ellipsis" : symbol, toggle, state, primary: true)
      key(.next, "next", "forward.end.fill", tr("下一首", "Next track"), state)
    }
    .buttonStyle(StudioPress3())
    .padding(.horizontal, compact ? 2 : 3)
    // Let the main disk sit slightly proud of the glass without shrinking hit areas.
    .background { surface.padding(.vertical, compact ? 4 : 5).allowsHitTesting(false) }
    .disabled(state.busy)
    .overlay(alignment: .topTrailing) {
      if let message = state.message, !state.busy {
        Image(systemName: "exclamationmark.circle.fill")
          .font(.system(size: 12, weight: .bold)).foregroundStyle(skin.accent)
          .background(skin.base, in: Circle()).offset(x: 3, y: -3)
          .accessibilityLabel(message).allowsHitTesting(false)
      }
    }
  }

  private func key(_ action: PlayerAction3, _ key: String, _ symbol: String, _ title: String,
                   _ state: PlayerStatus3, primary: Bool = false) -> some View {
    let height: CGFloat = compact ? 30 : 38
    let width: CGFloat = primary ? height : (compact ? 26 : 34)
    let glyph: CGFloat = primary ? (compact ? 13 : 17) : (compact ? 10 : 12)
    let label = name + " · " + title
    let hint = state.busy ? tr("正在等待播放器响应", "Waiting for player") : state.message
    let tint = state.playing == true ? skin.audioTint : skin.muted
    return Button {
      guard transport.available.contains(id), !transport.status(id).busy else { return }
      transport.perform(action, for: id)
    } label: {
      Image(systemName: symbol)
        .font(.system(size: glyph, weight: primary ? .semibold : .medium))
        .opacity(primary || contrast == .increased ? 1 : 0.83)
        .offset(x: symbol == "play.fill" ? 0.7 : 0)
        .foregroundStyle(primary ? skin.onAccent : skin.text)
        .frame(width: width, height: height)
        .background {
          if primary {
            Circle().fill(tint.gradient)
              .overlay { Circle().strokeBorder(.white.opacity(0.45), lineWidth: 0.75) }
              .shadow(color: .black.opacity(0.22), radius: 2, y: 1).padding(1.5)
          }
        }.contentShape(Rectangle())
    }
    .help(hint.map { label + " · " + $0 } ?? label)
    .accessibilityLabel(label).accessibilityHint(hint ?? "")
    .accessibilityIdentifier("audio.player." + key + "." + id)
  }
}
#endif
