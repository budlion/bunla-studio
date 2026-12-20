import SwiftUI

struct AudioScorePanel3: View {
  @Environment(\.studioSkin) private var skin
  @Environment(\.dismiss) private var dismiss
  let desk: Desk3
  let selection: AudioSelection3
  @State private var review = MelodyReview3()
  private var events: [AudioTranscription3.Event] { review.events }
  @State private var instrument = 0
  @State private var loading = true
  @State private var error = ""
  @State private var player: Preview3?
  @State private var playing: Bool?
  @State private var audition: Task<Void, Never>?

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack {
        Label(tr("音频转音符", "Transcribe"), systemImage: "waveform.badge.magnifyingglass")
          .font(.title2.bold())
        Spacer()
        pad(tr("取消", "Cancel"), "xmark") { dismiss() }
      }
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          Text(selection.clip.name).font(.headline).lineLimit(1)
          Text(tr("适合单旋律独奏。和弦、失真和长混响可能影响识别。", "For a single melody. Chords, distortion and long reverb can obscure the pitch."))
            .font(.callout).foregroundStyle(.secondary)
          if loading {
            ProgressView(tr("正在本机分析音高和起音…", "Listening for notes on this device…")).padding()
          } else if !events.isEmpty {
            roll
            corrections
            HStack {
              Text(String(format: tr("%d 个音符 · %.2f 秒", "%d notes · %.2f s"), events.count, selection.length))
                .monospacedDigit()
              Spacer()
              Picker(tr("音色", "Voice"), selection: $instrument) {
                ForEach([0,1,2,6,7,8,9,11,13,guqinTrack], id: \.self) { index in
                  Text(tr(cn[index], en[index])).tag(index)
                    .disabled(!events.allSatisfy { (low[index]...high[index]).contains($0.pitch) })
                }
              }.fixedSize().onChange(of: instrument) { _, _ in stop() }
            }
            HStack {
              pad(playing == false ? tr("停止", "Stop") : tr("原录音", "Original"),
                playing == false ? "stop.fill" : "waveform", playing == false) { play(false) }
              pad(playing == true ? tr("停止", "Stop") : tr("音符", "Notes"),
                playing == true ? "stop.fill" : "music.note", playing == true) { play(true) }
            }
            Text(tr("点选音符，按 − / + 微调半音。浅色音符请重点核对。两种试听均从所选音附近开始，最长 30 秒。", "Select a note and use − / + to adjust by a semitone. Check paler notes first. Both previews start near the selected note and play up to 30 seconds."))
              .foregroundStyle(.secondary).font(.caption)
          }
          if !error.isEmpty { Text(tr(error)).foregroundStyle(skin.accent) }
        }.frame(maxWidth: .infinity, alignment: .leading)
      }
      HStack {
        Text(tr("保留原录音。可一步撤销。", "Keep the recording. Undo in one step."))
          .font(.caption).foregroundStyle(.secondary)
        Spacer()
        pad(tr("插入新轨", "Add track"), "plus", true, 38) {
          stop()
          do { try selection.insert(events, instrument: instrument, into: desk); dismiss() }
          catch { self.error = error.localizedDescription }
        }.disabled(events.isEmpty).accessibilityIdentifier("transcribe.accept")
      }
    }.padding(18).frame(idealWidth: 640, maxWidth: 760, minHeight: 280, idealHeight: 604, maxHeight: 710)
      .background(skin.panel).preferredColorScheme(skin.scheme).tint(skin.accent)
      .task(id: selection.id) {
        let task = Task.detached(priority: .userInitiated) { [selection] in try selection.detect() }
        defer { loading = false }
        do {
          let found = try await withTaskCancellationHandler(operation: { try await task.value },
            onCancel: { task.cancel() })
          if !Task.isCancelled { review = MelodyReview3(found) }
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
      }
      .onReceive(desk.stopAudition) { _ in stop() }
      .onDisappear { stop() }
  }
  private var guqinTrack: Int { en.firstIndex(of: "Guqin") ?? 5 }
  @ViewBuilder private var corrections: some View {
    if let e = review.current {
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 14) { navigation; adjustPitch(e.pitch) }.fixedSize()
        VStack(alignment: .leading, spacing: 8) { navigation; adjustPitch(e.pitch) }
      }
    }
  }
  private var navigation: some View {
    HStack(spacing: 6) {
      pad("", "chevron.left") { edit { review.select(review.index - 1) } }
        .disabled(review.index == 0).accessibilityLabel(tr("上一个音符", "Previous note"))
      Text("\(review.index + 1) / \(events.count)").monospacedDigit().font(.callout)
      pad("", "chevron.right") { edit { review.select(review.index + 1) } }
        .disabled(review.index + 1 == events.count).accessibilityLabel(tr("下一个音符", "Next note"))
    }
  }
  private func adjustPitch(_ n: Int) -> some View {
    HStack(spacing: 6) {
      pad("", "minus") { edit { review.adjust(-1, instrument: instrument) } }
        .disabled(n <= low[instrument]).accessibilityLabel(tr("降低半音", "Lower one semitone"))
      Text(pitch(n)).font(.headline).frame(minWidth: 42)
      pad("", "plus") { edit { review.adjust(1, instrument: instrument) } }
        .disabled(n >= high[instrument]).accessibilityLabel(tr("升高半音", "Raise one semitone"))
      pad(tr("复原", "Reset"), "arrow.counterclockwise") {
        edit {
          review.reset()
          if let e = review.current, !(low[instrument]...high[instrument]).contains(e.pitch) {
            instrument = 0
          }
        }
      }.disabled(!review.corrected).accessibilityLabel(tr("复原所选音高", "Reset selected pitch"))
    }
  }
  private func edit(_ update: () -> Void) {
    stop()
    error = ""
    update()
  }
  private var roll: some View {
    let pitches = events.map(\.pitch)
    let lo = (pitches.min() ?? 60) - 1, hi = (pitches.max() ?? 60) + 1
    return Canvas { context, size in
      let h = size.height / CGFloat(hi - lo + 1)
      for i in lo...hi {
        let y = CGFloat(hi - i) * h
        if black(i) { context.fill(Path(CGRect(x: 0, y: y, width: size.width, height: h)),
          with: .color(skin.surface.opacity(0.4))) }
      }
      for (i, e) in events.enumerated() {
        let w = size.width / selection.length
        let box = CGRect(x: e.start * w, y: CGFloat(hi - e.pitch) * h + 0.5,
          width: max(1, w * e.duration - 1), height: max(1, h - 1))
        context.fill(Path(roundedRect: box, cornerRadius: 3),
          with: .color(skin.accent.opacity(e.confidence < 0.7 ? 0.54 : 1)))
        if i == review.index {
          let outline = box.insetBy(dx: -1, dy: -1)
          context.stroke(Path(roundedRect: outline, cornerRadius: 3), with: .color(skin.text), lineWidth: 2)
        }
        if box.width > 30 && h > 15 {
          context.draw(Text(pitch(e.pitch)).font(.caption2.bold()).foregroundStyle(skin.base),
            at: CGPoint(x: box.midX, y: box.midY))
        }
      }
    }.frame(height: 168).background(skin.base, in: RoundedRectangle(cornerRadius: 10))
      .overlay {
        GeometryReader { proxy in
          Color.clear.contentShape(Rectangle()).onTapGesture { point in
            edit { review.pick(at: point.x / max(1, proxy.size.width) * selection.length) }
          }
        }
      }
      .accessibilityLabel(events.prefix(32).map { pitch($0.pitch) }.joined(separator: ", "))
  }
  private func stop() {
    audition?.cancel()
    audition = nil
    player?.stop()
    player = nil
    playing = nil
  }
  private func play(_ notes: Bool) {
    let old = playing
    stop()
    guard old != notes else { return }
    error = ""
    playing = notes
    let p = Preview3()
    player = p
    audition = Task { @MainActor in
      do {
        let window = review.window(length: selection.length)
        let seconds = window.upperBound - window.lowerBound
        var data = selection.clip.audio
        if notes {
          let render = Task.detached(priority: .userInitiated) { [selection, review, instrument] in
            try selection.preview(review, instrument: instrument)
          }
          data = try await withTaskCancellationHandler(operation: { try await render.value },
            onCancel: { render.cancel() })
        }
        guard !Task.isCancelled, player === p else { return }
        p.run(data, from: notes ? 0 : selection.fileStart + window.lowerBound, length: seconds,
          device: desk.device) { problem in
          guard player === p else { return }
          if let problem { error = problem; stop(); return }
          audition = Task { @MainActor in
            try? await Task.sleep(for: .seconds(seconds))
            if !Task.isCancelled && player === p { stop() }
          }
        }
      } catch { if player === p { self.error = error.localizedDescription; stop() } }
    }
  }
}
