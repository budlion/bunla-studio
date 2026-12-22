import SwiftUI

/// Opening or cancelling the panel never installs a score.
struct TakeInsert3: View {
  @Environment(\.studioSkin) private var skin
  @ObservedObject var s: Studio
  @ObservedObject var d: Desk3
  @Environment(\.dismiss) private var dismiss
  @State private var revision: UUID
  @State private var cursor: Double
  @State private var bar: Int
  @State private var take: PerformanceTake3
  @State private var byBar = false
  @State private var failure = ""

  init(s: Studio, d: Desk3, take: PerformanceTake3) {
    self.s = s
    self.d = d
    _revision = State(initialValue: d.revision)
    _cursor = State(initialValue: d.at)
    _bar = State(initialValue: d.bar)
    _take = State(initialValue: take)
  }

  private var start: Double { byBar ? d.score.clock.start(of: bar) : cursor }
  private var stale: Bool { d.revision != revision || s.lastTake?.id != take.id }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Label(s.l("插入演奏", "Insert take"), systemImage: "waveform.badge.plus")
        .font(.headline).foregroundStyle(skin.accent)
      ScrollView {
        VStack(alignment: .leading, spacing: 10) {
          Text(tr(d.score.title)).font(.title3.bold())
          ForEach(take.parts) { part in
            HStack {
              Text(tr(part.name))
              Spacer()
              if let clip = part.clips.first {
                Text(String(format: "%.2f s", clip.duration))
              } else {
                let count = part.notes.count
                Text(s.l("\(count) 个音符", count == 1 ? "1 note" : "\(count) notes"))
              }
            }.monospacedDigit()
          }
          Divider()
          Picker(s.l("插入位置", "Position"), selection: $byBar) {
            Text(s.l("当前光标", "Cursor")).tag(false)
            Text(s.l("指定小节", "Bar start")).tag(true)
          }.pickerStyle(.segmented)
          if byBar {
            Stepper(s.l("第 \(bar + 1) 小节", "Bar \(bar + 1)"), value: $bar, in: 0...(d.score.bars.count - 1))
          } else {
            let number = d.score.clock.bar(cursor) + 1
            Text(s.l("第 \(number) 小节", "Bar \(number)") + String(format: " · %.2f s", d.score.clock.seconds(cursor)))
              .monospacedDigit()
          }
          if take.parts.contains(where: { !$0.notes.isEmpty }) {
            Text(s.l("演奏速度 \(take.bpm) BPM。音符将跟随工程速度。", "Played at \(take.bpm) BPM. Notes follow project tempo."))
          }
          if take.parts.contains(where: { !$0.clips.isEmpty }) {
            Text(s.l("麦克风原音会嵌入工程，保持原时长。", "The original microphone audio is embedded at its recorded duration."))
          }
          Text(s.l("每件乐器新增一轨。必要时延长工程，可一步撤销。",
            "One new track per instrument. Adds bars if needed. One undo restores the project."))
          if d.score.parts.contains(where: \.solo) {
            Text(s.l("工程中有独奏轨。取消独奏后可听到新轨。", "Turn off Solo to hear the new tracks.")).bold()
          }
          if stale {
            Text(s.l("录音或工程已改变，请重新打开。", "Take or project changed. Reopen the insert panel.")).bold()
          } else if !failure.isEmpty {
            Text(displayStatus(failure)).bold().textSelection(.enabled)
          }
        }.frame(maxWidth: .infinity, alignment: .leading)
          .fixedSize(horizontal: false, vertical: true).font(.callout)
      }
      HStack {
        pad(s.l("取消", "Cancel"), "", false, 36) { dismiss() }.keyboardShortcut(.cancelAction)
        Spacer()
        pad(s.l("写入新轨", "Add tracks"), "waveform.badge.plus", true, 36) {
          do {
            try s.insertTake(take.id, revision: revision, at: start)
            dismiss()
          } catch { failure = error.localizedDescription }
        }.disabled(stale)
      }
    }.padding().background(skin.panel)
      .onChange(of: start) { _, _ in failure = "" }
      #if os(macOS)
        .frame(minWidth: 400, idealWidth: 480, minHeight: 340, idealHeight: 405)
      #endif
  }
}

/// A part file is a v3 score with one note track. Never bring another project's
/// transport, mixer, audio, stage take, plug-ins or script into this edit.
struct ImportedPart3 {
  let revision: UUID
  let part: Part3
  static var stale: OpusError {
    OpusError(tr("工程已改变，请重新选择声部文件。", "Project changed. Choose the part file again."))
  }

  static func read(_ file: URL, revision: UUID) throws -> Self {
    let limit = 8 * 1024 * 1024
    let input = try FileHandle(forReadingFrom: file)
    defer { try? input.close() }
    guard let data = try input.read(upToCount: limit + 1), data.count <= limit else {
      throw OpusError(tr("请选择不超过 8 MiB 的声部文件。", "Choose a part file up to 8 MiB."))
    }
    let source: Opus
    do { source = try Opus.read(data) }
    catch {
      throw OpusError(tr("请选择 Bunla Studio v3 工程 JSON 文件。", "Choose a Bunla Studio v3 project JSON file."))
    }
    guard source.parts.count == 1, let track = source.parts.first, !track.notes.isEmpty,
      track.clips.isEmpty, track.sample == nil, track.zones.isEmpty, source.impulses.allSatisfy(\.isEmpty),
      track.au == nil, track.auInstrument == nil else {
      throw OpusError(tr("请只导出一个含音符的声部，不含录音、采样或音频单元。",
        "Export one part with notes and no audio clips, samples or Audio Units."))
    }
    var clean = Part3(name: track.name, instrument: track.instrument, notes: track.notes)
    clean.piano = track.piano
    for i in clean.notes.indices { clean.notes[i].id = UUID() }
    return Self(revision: revision, part: clean)
  }

  func adding(to original: Opus, bar: Int) throws -> Opus {
    guard original.bars.indices.contains(bar) else { throw Self.stale }
    return try PerformanceTake3.adding([part], to: original, at: original.clock.start(of: bar))
  }

  /// Start the audition at the destination barline, including any initial rest.
  /// Render only this part using the destination clock, without opening an AU.
  func audition(in original: Opus, bar: Int) throws -> Opus {
    let combined = try adding(to: original, bar: bar)
    var solo = Opus()
    solo.parts = [part]
    solo.bars = Array(combined.bars[bar...])
    let clock = solo.clock
    let end = part.notes.map { clock.seconds($0.start + $0.duration) + $0.lag }.max() ?? 0
    if let count = clock.times.firstIndex(where: { $0 >= end }) { solo.bars = Array(solo.bars.prefix(count)) }
    guard solo.duration <= 90 else {
      throw OpusError(tr("试听限 90 秒，可直接插入完整声部。", "Preview is limited to 90 seconds. You can still insert the full part."))
    }
    return try solo.checked()
  }

  func isCurrent(on desk: Desk3) -> Bool {
    desk.controlRevision == revision && !desk.isGrouping && desk.sheet == .partImport &&
      desk.incomingPart?.part.id == part.id
  }

  func insert(on desk: Desk3, bar: Int) throws {
    guard isCurrent(on: desk) else { throw Self.stale }
    let candidate = try adding(to: desk.score, bar: bar)
    desk.install(candidate, action: .addTrack)
    guard desk.score == candidate else { throw OpusError(desk.error) }
    desk.focus = part.id
    desk.seek(candidate.clock.start(of: bar))
    desk.tab = 0
    desk.hint = tr("已插入一个声部，可一步撤销。", "Added one part. Undo removes the new track.")
  }
}

struct PartImportPanel3: View {
  @Environment(\.studioSkin) private var skin
  @Environment(\.dismiss) private var dismiss
  @Environment(\.scenePhase) private var phase
  @ObservedObject var d: Desk3
  let draft: ImportedPart3
  @State private var bar: Int
  @State private var player: Preview3?
  @State private var task: Task<Void, Never>?
  @State private var failure = ""

  init(d: Desk3, draft: ImportedPart3) {
    self.d = d
    self.draft = draft
    _bar = State(initialValue: d.bar)
  }

  var body: some View {
    let current = draft.isCurrent(on: d)
    let part = draft.part
    VStack(alignment: .leading, spacing: 14) {
      Label(ProjectAction3.insertPart.title, systemImage: "music.note.list")
        .font(.headline).foregroundStyle(skin.accent)
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          Text(tr(part.name)).font(.title3.bold())
          Text(tr(cn[part.instrument]) + " · " + tr("\(part.notes.count) 个音符",
            part.notes.count == 1 ? "1 note" : "\(part.notes.count) notes"))
          if d.score.bars.indices.contains(bar) {
            let meter = d.score.bars[bar]
            phrase(meter)
            Text(tr(d.score.title)).fontWeight(.medium)
            HStack {
              Picker(tr("插入位置", "Insert at"), selection: $bar) {
                ForEach(d.score.bars.indices, id: \.self) { i in
                  Text(tr("第 \(i + 1) 小节", "Bar \(i + 1)")).tag(i)
                }
              }.pickerStyle(.menu).disabled(!current)
              Spacer()
              let bpm = meter.bpm == meter.endBPM ? String(format: "%.0f", meter.bpm)
                : String(format: "%.0f → %.0f", meter.bpm, meter.endBPM)
              Text(bpm + " BPM").monospacedDigit().foregroundStyle(skin.muted)
            }
          }
          Text(tr("只插入音符和乐器。保留开头的休止，跟随当前工程速度，必要时延长工程。",
            "Import the instrument and notes only. Leading rests stay in place. Notes follow the project tempo. Extra bars are added if needed."))
          pad(player == nil ? tr("试听声部", "Listen to part") : tr("停止", "Stop"),
            player == nil ? "play.fill" : "stop.fill", false, 40) { listen() }
            .disabled(!current).accessibilityIdentifier("part.listen")
          if d.score.parts.contains(where: \.solo) {
            Text(tr("取消独奏后可听到新轨。", "Turn off Solo to hear the new track in the mix."))
          }
          if !current { Text(ImportedPart3.stale.localizedDescription).bold() }
          else if !failure.isEmpty { Text(displayStatus(failure)).bold().textSelection(.enabled) }
        }.frame(maxWidth: .infinity, alignment: .leading)
          .fixedSize(horizontal: false, vertical: true).font(.callout)
      }
      HStack {
        pad(tr("取消", "Cancel"), "", false, 36) { stop(); dismiss() }.keyboardShortcut(.cancelAction)
        Spacer()
        pad(tr("写入新轨", "Insert track"), "plus", true, 36) {
          stop()
          do { try draft.insert(on: d, bar: bar); dismiss() }
          catch { failure = error.localizedDescription }
        }.disabled(!current).accessibilityIdentifier("part.insert")
      }
    }.padding().background(skin.panel)
      .onChange(of: bar) { _, _ in stop(); failure = "" }
      .onChange(of: phase) { _, value in if value != .active { stop() } }
      .onReceive(d.stopAudition) { stop() }
      .onDisappear { stop() }
      #if os(macOS)
        .frame(minWidth: 380, idealWidth: 450, minHeight: 350, idealHeight: 410)
      #endif
  }

  /// A beat-based thumbnail makes leading space visible even before playback.
  private func phrase(_ meter: Bar3) -> some View {
    let notes = draft.part.notes
    let low = notes.map(\.pitch).min() ?? 0
    let high = notes.map(\.pitch).max() ?? low
    let beats = max(meter.beats, notes.map { $0.start + $0.duration }.max() ?? 0)
    let entry = notes.map(\.start).min() ?? 0
    return Canvas { context, size in
      let scale = size.width / beats
      let step = min(9, (size.height - 12) / Double(high - low + 1))
      let middle = Double(high + low) / 2
      if scale >= 6 {
        for beat in 1...max(1, Int(beats)) {
          context.fill(Path(CGRect(x: Double(beat) * scale, y: 0, width: 1, height: size.height)),
            with: .color(skin.muted.opacity(0.22)))
        }
      }
      for n in notes {
        let y = size.height / 2 + (middle - Double(n.pitch)) * step
        let rect = CGRect(x: n.start * scale, y: y - step * 0.4,
          width: max(1, n.duration * scale - 1), height: max(1, step * 0.8))
        context.fill(Path(roundedRect: rect, cornerRadius: 3), with: .color(skin.track(0)))
      }
    }.frame(height: 62).background(skin.base, in: RoundedRectangle(cornerRadius: 10)).clipped()
      .accessibilityLabel(tr("第一音偏移 \(entry) 拍", "First note offset in beats, \(entry)"))
  }

  private func stop() {
    task?.cancel()
    task = nil
    player?.stop()
    player = nil
  }

  private func listen() {
    if player != nil { stop(); return }
    guard draft.isCurrent(on: d) else { return }
    failure = ""
    let p = Preview3()
    player = p
    task = Task { @MainActor in
      let worker = Task.detached(priority: .userInitiated) { [draft, score = d.score, bar] in
        try Render3.render(draft.audition(in: score, bar: bar)).wav(rate: 44100, bits: 16)
      }
      do {
        let data = try await withTaskCancellationHandler(operation: { try await worker.value },
          onCancel: { worker.cancel() })
        guard !Task.isCancelled, player === p, draft.isCurrent(on: d) else { return }
        p.run(data, device: d.device, finished: { _ in
          if player === p { stop() }
        }) { problem in
          if player === p, let problem { failure = problem; stop() }
        }
      } catch {
        if player === p { failure = error.localizedDescription; stop() }
      }
    }
  }
}
