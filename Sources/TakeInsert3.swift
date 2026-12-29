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

/// Only the take number and suggested one-based bar come from the filename.
/// Keep a bounded copy of the chosen excerpt, independent of the picker URL.
struct SketchTake3 {
  struct Hint {
    let take: Int
    let bar: Int

    init?(_ name: String) throws {
      // Browsers can add a parenthesized copy number after repeated downloads.
      let pattern = #/Bunla-Sketch-T([0-9]+)-B([0-9]+)(?: \([1-9][0-9]*\))?\.wav/#
      guard let match = name.wholeMatch(of: pattern) else { return nil }
      guard let take = Int(match.1), (1...99).contains(take), String(take) == match.1,
        let bar = Int(match.2), (1...512).contains(bar), String(bar) == match.2 else {
        throw OpusError(tr("录音编号或小节无效，请从 Sketch 重新导出。",
          "Invalid take number or bar. Export the excerpt from Sketch again."))
      }
      self.take = take
      self.bar = bar
    }
  }

  let hint: Hint
  let clip: Clip3
  private let revision: UUID
  static var stale: OpusError {
    OpusError(tr("工程已改变，请重新选择 Sketch 录音。", "Project changed. Choose the Sketch recording again."))
  }

  init(_ file: URL, hint: Hint, revision: UUID) throws {
    // Sketch writes just fmt and data. Reject truncated frames, extra chunks,
    // inconsistent sizes and trailing material before any decoder sees them.
    let invalid = OpusError(tr("录音无效或超过 90 秒，请从 Sketch 重新导出。",
      "Invalid recording or longer than 90 seconds. Export the excerpt from Sketch again."))
    let limit = 44 + 96000 * 90 * 4
    let input = try FileHandle(forReadingFrom: file)
    defer { try? input.close() }
    guard let data = try input.read(upToCount: limit + 1), data.count > 44, data.count <= limit else {
      throw invalid
    }
    func u16(_ i: Int) -> Int { Int(data[i]) | Int(data[i + 1]) << 8 }
    func u32(_ i: Int) -> Int { u16(i) | u16(i + 2) << 16 }
    let rate = u32(24), channels = u16(22), bytes = data.count - 44
    let stride = channels * 2
    guard data.prefix(4) == Data("RIFF".utf8), u32(4) == data.count - 8,
      data[8..<16] == Data("WAVEfmt ".utf8), u32(16) == 16, u16(20) == 1,
      (1...2).contains(channels), (8000...96000).contains(rate),
      u32(28) == rate * stride, u16(32) == stride, u16(34) == 16,
      data[36..<40] == Data("data".utf8), u32(40) == bytes,
      bytes % stride == 0, bytes / stride <= 90 * rate else { throw invalid }
    self.hint = hint
    self.revision = revision
    clip = Clip3(name: "Sketch T\(hint.take)", audio: data, start: 0,
      duration: Double(bytes / stride) / Double(rate))
  }

  func isCurrent(on desk: Desk3) -> Bool {
    desk.controlRevision == revision && !desk.isGrouping && desk.sheet == .sketchImport &&
      desk.incomingSketch?.clip.id == clip.id
  }

  func insert(on desk: Desk3, bar: Int) throws {
    guard isCurrent(on: desk) else { throw Self.stale }
    var score = desk.score
    guard (1...512).contains(bar), let last = score.bars.last else {
      throw OpusError(tr("请选择第 1 至 512 小节。", "Choose a bar from 1 to 512."))
    }
    // The suggested downbeat can be beyond the current end. Extend only the
    // candidate, using the final meter and the tempo at the end of the ramp.
    if bar > score.bars.count {
      let extra = Bar3(n: last.n, d: last.d, bpm: last.endBPM, endBPM: last.endBPM)
      score.bars.append(contentsOf: repeatElement(extra, count: bar - score.bars.count))
    }
    let beat = score.clock.start(of: bar - 1)
    let part = Part3(name: clip.name, instrument: 4, clips: [clip])
    let candidate = try PerformanceTake3.adding([part], to: score, at: beat)
    desk.install(candidate, action: .addTrack)
    guard desk.score == candidate else { throw OpusError(desk.error) }
    desk.focus = part.id
    desk.seek(beat)
    desk.hint = tr("已将录音插入第 \(bar) 小节。可一步撤销。",
      "Inserted the recording at bar \(bar). Undo removes the new track.")
  }
}

struct SketchImportPanel3: View {
  @Environment(\.studioSkin) private var skin
  @Environment(\.dismiss) private var dismiss
  @Environment(\.scenePhase) private var phase
  @ObservedObject var d: Desk3
  let draft: SketchTake3
  @State private var position: String
  @State private var player: Preview3?
  @State private var failure = ""

  init(d: Desk3, draft: SketchTake3) {
    self.d = d
    self.draft = draft
    _position = State(initialValue: String(draft.hint.bar))
  }

  private var bar: Int? {
    guard let n = Int(position), (1...512).contains(n) else { return nil }
    return n
  }

  var body: some View {
    let current = draft.isCurrent(on: d)
    let label = tr("插入小节", "Start bar")
    VStack(alignment: .leading, spacing: 14) {
      Label(tr("插入 Sketch 录音", "Insert Sketch take"), systemImage: "waveform.badge.plus")
        .font(.headline).foregroundStyle(skin.accent)
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          Text(tr("第 \(draft.hint.take) 次录音", "Take \(draft.hint.take)") +
            String(format: " · %.2f s", draft.clip.duration))
            .font(.title3.bold()).monospacedDigit()
          pad(player == nil ? tr("试听录音", "Listen to take") : tr("停止", "Stop"),
            player == nil ? "play.fill" : "stop.fill", false, 44) { listen() }
            .disabled(!current).accessibilityIdentifier("sketch.listen")
          Divider()
          Text(tr(d.score.title)).fontWeight(.medium)
          Text(tr("新增音轨", "New track") + " · " + draft.clip.name)
          HStack {
            Text(label)
            TextField(label, text: $position).textFieldStyle(.roundedBorder)
              .frame(width: 70).monospacedDigit().accessibilityIdentifier("sketch.bar")
              #if os(iOS)
                .keyboardType(.numberPad)
              #endif
            Stepper(label, value: Binding(get: { bar ?? draft.hint.bar },
              set: { position = String($0) }), in: 1...512).labelsHidden()
          }.disabled(!current)
          Text(tr("按原时长嵌入录音，必要时延长工程。可一步撤销。",
            "The recording keeps its duration. Extra bars are added if needed. One undo restores the project."))
          if d.score.parts.contains(where: \.solo) {
            Text(tr("取消独奏后可听到新轨。", "Turn off Solo to hear the new track in the mix."))
          }
          if !current { Text(SketchTake3.stale.localizedDescription).bold() }
          else if bar == nil { Text(tr("请选择第 1 至 512 小节。", "Choose a bar from 1 to 512.")).bold() }
          else if !failure.isEmpty { Text(displayStatus(failure)).bold().textSelection(.enabled) }
        }.frame(maxWidth: .infinity, alignment: .leading)
          .fixedSize(horizontal: false, vertical: true).font(.callout)
      }
      HStack {
        pad(tr("取消", "Cancel"), "", false, 44) { stop(); dismiss() }.keyboardShortcut(.cancelAction)
        Spacer()
        pad(tr("写入新轨", "Insert track"), "plus", true, 44) {
          guard let bar else { return }
          stop()
          do { try draft.insert(on: d, bar: bar); dismiss() }
          catch { failure = error.localizedDescription }
        }.disabled(!current || bar == nil).accessibilityIdentifier("sketch.insert")
      }
    }.padding().background(skin.panel)
      .onChange(of: position) { _, _ in failure = "" }
      .onChange(of: phase) { _, value in if value != .active { stop() } }
      .onReceive(d.stopAudition) { stop() }
      .onDisappear { stop() }
      #if os(macOS)
        .frame(minWidth: 380, idealWidth: 450, minHeight: 350, idealHeight: 410)
      #endif
  }

  private func stop() {
    player?.stop()
    player = nil
  }

  private func listen() {
    if player != nil { stop(); return }
    guard draft.isCurrent(on: d) else { return }
    failure = ""
    let p = Preview3()
    player = p
    p.run(draft.clip.audio, device: d.device, finished: { [weak p] success in
      guard let p, player === p else { return }
      stop()
      if !success { failure = tr("试听中断。", "Playback was interrupted.") }
    }) { [weak p] problem in
      guard let p, player === p, let problem else { return }
      stop()
      failure = problem
    }
  }
}
