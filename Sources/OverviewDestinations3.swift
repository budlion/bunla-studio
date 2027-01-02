#if os(macOS)
import SwiftUI

// MARK: - Bus destination

struct OverviewBus3: View {
  @ObservedObject var session: LoopSession3
  let bus: LoopBus3
  let peak: Float
  let detail: String
  let compact: Bool
  let trace: () -> Void

  @Environment(\.studioSkin) private var skin

  var body: some View {
    VStack(alignment: .leading, spacing: compact ? 6 : 10) {
      HStack(spacing: 10) {
        Button(action: trace) {
          HStack(spacing: 10) {
            Image(systemName: bus.record ? "record.circle.fill" : "waveform")
              .font(.system(size: compact ? 22 : 25, weight: .semibold))
              .foregroundStyle(bus.record ? skin.track(1) : skin.audioTint)
              .frame(width: 34, height: 34)
              .accessibilityHidden(true)

            OverviewHeading3(title: bus.displayName, detail: detail)

            Spacer(minLength: 0)
          }
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help(detail)
        .accessibilityHint(tr("追踪总线音源", "Trace bus sources"))

        AudioTool3(
          icon: "arrow.up.forward",
          title: tr("在路由中打开", "Open in Routing")
        ) {
          session.pane = .canvas
        }
      }

      OverviewEnvelope3(
        peak: peak,
        elapsed: session.elapsed,
        live: session.live,
        tint: skin.track(1)
      )
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .modifier(AnalyzerGrid3())
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(tr("总线电平", "Bus level"))
      .accessibilityValue(levelSummary)
    }
    .padding(.horizontal, 17)
    .padding(.vertical, 12)
    .frame(
      minWidth: 275,
      maxWidth: .infinity,
      maxHeight: .infinity
    )
    .accessibilityElement(children: .contain)
  }


  private var levelSummary: String {
    [bus.displayName, detail, ConsoleScale3.db(Double(peak))]
      .filter { !$0.isEmpty }
      .joined(separator: tr("，", ", "))
  }
}

// MARK: - Playback (master) destination

struct OverviewMaster3: View {
  @ObservedObject var session: LoopSession3
  let title: String
  let detail: String
  let compact: Bool
  let trace: () -> Void

  @Environment(\.studioSkin) private var skin

  private var desk: PlaybackDesk3 { session.playback }

  var body: some View {
    // The bars show the highest post-fader peak per side across routed apps.
    let meters = desk.states.keys
      .filter { desk.isAudible($0) }
      .compactMap { desk.meter($0) }
    let muted = desk.masterMuted
    let readout = muted
      ? tr("已静音", "Muted")
      : ConsoleScale3.db(desk.masterGain)

    VStack(alignment: .leading, spacing: compact ? 6 : 10) {
      HStack(spacing: 10) {
        Button(action: trace) {
          HStack(spacing: 10) {
            OverviewSignalGlyph3(symbol: "headphones", color: skin.audioTint,
              size: compact ? 34 : 40, app: nil, desk: desk)
            .accessibilityHidden(true)

            OverviewHeading3(title: title, detail: detail)

            Spacer(minLength: 0)
          }
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(tr("追踪应用音源", "Trace playback sources"))
        .help(detail.isEmpty ? title : "\(title)\n\(detail)")

        AudioTool3(
          icon: muted ? "speaker.slash.fill" : "speaker.wave.2.fill",
          title: muted
            ? tr("取消主输出静音", "Unmute master")
            : tr("静音主输出", "Mute master"),
          highlighted: muted
        ) {
          guard canAdjust else { return }
          session.focusOverview(.master)
          desk.toggleMasterMute()
        }.disabled(!canAdjust)
      }

      HStack(alignment: .center, spacing: 10) {
        VStack(alignment: .leading, spacing: compact ? 4 : 6) {
          ConsoleSpectrum3(meters: meters)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .opacity(muted ? 0.35 : 1)

          HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(tr("应用主输出", "App master"))
              .font(.system(size: 10, weight: .medium))
              .foregroundStyle(skin.muted)
              .lineLimit(1)
              .truncationMode(.tail)

            Spacer(minLength: 0)

            Text(readout)
              .font(.system(size: 11, weight: .semibold, design: .rounded).monospacedDigit())
              .foregroundStyle(muted ? skin.accent : skin.text)
              .lineLimit(1)
              .fixedSize()
              .padding(.horizontal, muted ? 6 : 0)
              .padding(.vertical, muted ? 1 : 0)
              .background {
                Capsule().fill(skin.accent.opacity(muted ? 0.18 : 0))
              }
          }
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(tr("应用主输出", "App master"))
          .accessibilityValue(readout)
        }

        ConsoleControl3(
          label: tr("主音量", "Master"),
          value: desk.masterGain,
          color: skin.audioTint,
          edit: { gain in
            guard canAdjust else { return }
            session.focusOverview(.master)
            desk.setMasterGain(gain)
          },
          drag: { active in
            guard !active || canAdjust else { return }
            if active { session.focusOverview(.master) }
            desk.masterDrag(active)
          }
        )
        .disabled(!canAdjust)
        .frame(width: 44)
        .frame(maxHeight: .infinity)

        VStack(spacing: 4) {
          ConsolePeaks3(meters: meters)
          if !compact {
            HStack(spacing: 3) {
              Text("L").frame(maxWidth: .infinity)
              Text("R").frame(maxWidth: .infinity)
            }
            .font(.system(size: 10, weight: .medium))
            .foregroundStyle(skin.muted).accessibilityHidden(true)
          }
        }
        .frame(width: compact ? 30 : 48)
        .opacity(muted ? 0.35 : 1)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .padding(.horizontal, 17)
    .padding(.vertical, 12)
    .frame(
      minWidth: 275,
      maxWidth: .infinity,
      maxHeight: .infinity
    )
    .accessibilityElement(children: .contain)
  }

  private var canAdjust: Bool { session.pane == .overview && session.canAdjustPlayback }
}

// MARK: - Shared pieces

struct OverviewSignalGlyph3: View {
  @Environment(\.consoleWindow3) private var window
  let symbol: String
  let color: Color
  let size: CGFloat
  let app: String?
  let desk: PlaybackDesk3

  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    let audible = window == .front && !reduceMotion && isAudible
    ConsoleSignal3(active: audible, app: app, read: { hasLevel }) { signal in
      AudioGlyph3(
        symbol: symbol,
        color: color,
        size: size,
        app: app,
        playing: audible,
        hasLevel: signal
      )
    }
  }

  @MainActor
  private var isAudible: Bool {
    guard let app else { return desk.masterAudible }
    return desk.isAudible(app)
  }

  @MainActor
  private var hasLevel: Bool {
    guard let app else { return desk.masterHasSignal }
    guard let reading = desk.meter(app)?.read(includeSpectrum: false) else { return false }
    return max(reading.left, reading.right) > 0.001
  }
}

private struct OverviewHeading3: View {
  let title: String
  let detail: String

  @Environment(\.studioSkin) private var skin

  var body: some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(title)
        .font(.system(size: 16, weight: .semibold, design: .rounded))
        .foregroundStyle(skin.text)
        .lineLimit(1)
        .truncationMode(.tail)

      if !detail.isEmpty {
        Text(detail)
          .font(.system(size: 12))
          .foregroundStyle(skin.muted)
          .lineLimit(1)
          .truncationMode(.tail)
      }
    }
  }
}

#endif
