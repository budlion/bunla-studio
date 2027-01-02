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

// MARK: - App master and independent outputs

struct OverviewOutput3: View {
  @ObservedObject var session: LoopSession3
  let output: AppOutput3
  let players: [AudioOverviewRow3]
  let tint: Color
  let compact: Bool
  let showSpectrum: Bool
  let trace: () -> Void

  @Environment(\.studioSkin) private var skin
  private var desk: PlaybackDesk3 { session.playback }
  private var canAdjust: Bool { session.pane == .overview && session.canEditOutput(output) }

  var body: some View {
    let muted = session.visibleOutputMuted(output)
    let gain = session.visibleOutputGain(output)
    let meters = activeMeters(muted: muted, gain: gain)

    HStack(spacing: compact ? 8 : 13) {
      VStack(alignment: .leading, spacing: compact ? 5 : 8) {
        Button(action: trace) {
          HStack(spacing: 8) {
            OverviewSignalGlyph3(symbol: output.isMain ? "headphones" : "hifispeaker.2",
              color: tint, size: compact ? 31 : 38, app: nil, desk: desk, groupMeters: meters)
              .id(meters.map(ObjectIdentifier.init))
              .accessibilityHidden(true)
            OverviewHeading3(title: output.name, detail: summary)
            Spacer(minLength: 0)
          }
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(tr("追踪应用音源", "Trace playback sources"))
        .help(detail)

        if showSpectrum {
          ConsoleSpectrum3(meters: meters)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .opacity(muted ? 0.35 : 1)
        }

        OutputNodeMenu3(session: session, output: output)
        HStack(spacing: 4) {
          if output.isMain {
            limiter
          } else {
            Text(tr("独立输出", "Independent output"))
              .font(.caption).foregroundStyle(skin.muted).lineLimit(1)
          }
          Spacer(minLength: 0)
          AudioTool3(icon: muted ? "speaker.slash.fill" : "speaker.wave.2.fill",
            title: output.name + (muted ? tr(" · 取消静音", " · Unmute") : tr(" · 静音", " · Mute")),
            highlighted: muted) {
              guard canAdjust else { return }
              session.toggleVisibleOutputMute(output)
            }.disabled(!canAdjust)
        }
      }

      VStack(spacing: 5) {
        HStack(spacing: 4) {
          ConsoleControl3(label: output.name + tr("音量", " volume"), value: gain, color: tint,
            edit: { value in
              guard canAdjust else { return }
              session.setVisibleOutputGain(output, value)
            }, drag: { active in
              guard !active || canAdjust else { return }
              session.outputDrag(output, active)
            })
            .disabled(!canAdjust)
            .frame(width: 42)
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
          .frame(width: compact ? 20 : 27)
          .opacity(muted ? 0.35 : 1)
        }
        Text(muted ? tr("已静音", "Muted") : ConsoleScale3.db(gain))
          .font(.system(size: 12, weight: .semibold, design: .rounded).monospacedDigit())
          .foregroundStyle(muted ? skin.accent : skin.text)
          .lineLimit(1).minimumScaleFactor(0.85)
      }
      .frame(width: compact ? 66 : 73)
    }
    .padding(.horizontal, 17)
    .padding(.vertical, compact ? 10 : 12)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .accessibilityElement(children: .contain)
  }

  // Meter each output from its own audible members. Never invent a summed
  // signal or light up an empty device when another output is playing.
  private func activeMeters(muted: Bool, gain: Double) -> [PlaybackMeter3] {
    guard output.available, !muted, gain > 0 else { return [] }
    return players.filter { $0.isRouted && $0.audible }.compactMap { row in
      guard let id = row.appID else { return nil }
      return desk.meter(id)
    }
  }

  private var summary: String {
    let count = players.count
    let assigned = tr("\(count) 个应用", count == 1 ? "1 app" : "\(count) apps")
    guard output.available else { return assigned + tr(" · 离线", " · Offline") }
    let routed = players.filter(\.isRouted).count
    return assigned + tr(" · \(routed) 个已接管", " · \(routed) routed")
  }

  private var detail: String {
    var parts = [output.name, output.detail, summary]
    for row in players {
      let status = row.isRouted ? (row.audible ? "" : tr("（无声）", " (silent)")) : tr("（未接管）", " (not routed)")
      parts.append(row.title + status)
    }
    if session.edits.patch.monitored, session.graph.output == output.uid, output.pair == 0 {
      parts.append(session.live ? tr("独立监听", "Separate monitor") : tr("监听待启动", "Monitor on start"))
    }
    return parts.joined(separator: "\n")
  }

  private var limiter: some View {
    Button {
      guard session.pane == .overview, session.canAdjustPlayback else { return }
      session.focusOverview(.master)
      desk.toggleLimiter()
    } label: {
      HStack(spacing: 5) {
        Image(systemName: desk.limiterEnabled ? "checkmark.circle.fill" : "circle")
        Text(tr("全局限幅", "Global limiter"))
          .lineLimit(1)
      }
      .font(.system(size: 11, weight: .medium))
      .foregroundStyle(desk.limiterEnabled ? tint : skin.muted)
      .padding(.horizontal, 8).frame(height: 26)
      .background(tint.opacity(0.1), in: RoundedRectangle(cornerRadius: 9))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .disabled(!session.canAdjustPlayback)
    .accessibilityAddTraits(desk.limiterEnabled ? .isSelected : [])
    .help(tr("限幅器影响所有接管的应用", "The limiter applies to all routed apps"))
  }
}

// MARK: - Shared pieces

struct OverviewSignalGlyph3: View {
  @Environment(\.consoleWindow3) private var window
  let symbol: String
  let color: Color
  let size: CGFloat
  let app: String?
  let desk: PlaybackDesk3
  var groupMeters: [PlaybackMeter3]? = nil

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
    if let groupMeters { return !groupMeters.isEmpty }
    guard let app else { return desk.masterAudible }
    return desk.isAudible(app)
  }

  @MainActor
  private var hasLevel: Bool {
    if let groupMeters {
      return groupMeters.contains { meter in
        let reading = meter.read(includeSpectrum: false)
        return max(reading.left, reading.right) > 0.001
      }
    }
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
