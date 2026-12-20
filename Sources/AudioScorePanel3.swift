import SwiftUI

struct AudioScorePanel3: View {
  @Environment(\.studioSkin) private var skin
  @Environment(\.dismiss) private var dismiss
  let desk: Desk3
  let selection: AudioSelection3
  @State private var events = [AudioTranscription3.Event]()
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
            Text(tr("亮色为稳定音，浅色请重点核对。试听最长 30 秒。", "Check the paler notes first. Previews play up to 30 seconds."))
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
    }.padding(18).frame(idealWidth: 640, maxWidth: 760, minHeight: 280, idealHeight: 518, maxHeight: 710)
      .background(skin.panel).preferredColorScheme(skin.scheme).tint(skin.accent)
      .task(id: selection.id) {
        let task = Task.detached(priority: .userInitiated) { [selection] in try selection.detect() }
        defer { loading = false }
        do {
          events = try await withTaskCancellationHandler(operation: { try await task.value },
            onCancel: { task.cancel() })
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
      }
      .onDisappear { stop() }
  }
  private var guqinTrack: Int { en.firstIndex(of: "Guqin") ?? 5 }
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
      for e in events {
        let w = size.width / selection.length
        let box = CGRect(x: e.start * w, y: CGFloat(hi - e.pitch) * h + 0.5,
          width: max(1, w * e.duration - 1), height: max(1, h - 1))
        context.fill(Path(roundedRect: box, cornerRadius: 3),
          with: .color(skin.accent.opacity(e.confidence < 0.7 ? 0.54 : 1)))
        if box.width > 30 && h > 15 {
          context.draw(Text(pitch(e.pitch)).font(.caption2.bold()).foregroundStyle(skin.base),
            at: CGPoint(x: box.midX, y: box.midY))
        }
      }
    }.frame(height: 168).background(skin.base, in: RoundedRectangle(cornerRadius: 10))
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
        let seconds = min(30, selection.length)
        var data = selection.clip.audio
        if notes {
          let render = Task.detached(priority: .userInitiated) { [selection, events, instrument] in
            try selection.preview(events, instrument: instrument)
          }
          data = try await withTaskCancellationHandler(operation: { try await render.value },
            onCancel: { render.cancel() })
        }
        guard !Task.isCancelled, player === p else { return }
        p.run(data, from: notes ? 0 : selection.fileStart, length: seconds, device: desk.device) { problem in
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
