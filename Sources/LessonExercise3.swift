import SwiftUI

struct LessonExercise3: View {
  let attempt: LessonAttempt3
  var protection: PracticeGuard3?
  let completed, retry, advance: () -> Void
  let allDone: Bool
  @Environment(\.studioSkin) private var skin
  @Environment(\.scenePhase) private var phase
  @StateObject private var d: Desk3
  @StateObject private var before: Desk3
  @StateObject private var session = IdeaSession3()
  @State private var hint = false
  @State private var assessment = LessonAttempt3.Assessment()
  @State private var panel = false
  @State private var zoom = 1
  @State private var pattern = #"s("bd ~ sd ~")"#
  @State private var selection: PhraseSelection3?
  @State private var busy = false
  @State private var gain: Double?
  private var lesson: Lesson3 { attempt.lesson }
  private var passed: Bool { assessment.passed }
  private var ownsHistory: Bool { lesson != .listen && !panel && !d.modal }
  private var commands: EditTarget3 {
    .score(d, active: { ownsHistory }, beforeStep: { session.reset() })
  }

  init(attempt: LessonAttempt3, device: String, completed: @escaping () -> Void,
    retry: @escaping () -> Void, advance: @escaping () -> Void, allDone: Bool, protection: PracticeGuard3? = nil) {
    self.protection = protection
    self.attempt = attempt
    self.completed = completed
    self.retry = retry
    self.advance = advance
    self.allDone = allDone
    _before = StateObject(wrappedValue: attempt.desk(device: device))
    _d = StateObject(wrappedValue: attempt.desk(device: device))
  }

  private func assess() {
    if assessment.update(attempt, in: d) { completed() }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          Text("0\(lesson.level)  ·  " + lesson.stage).font(.subheadline.bold()).foregroundStyle(skin.accent)
          Text(lesson.title).font(.title2.bold())
          if let feedback = assessment.placement.feedback {
            Text(feedback).font(.body).foregroundStyle(skin.accent)
              .fixedSize(horizontal: false, vertical: true).accessibilityIdentifier("learn.placement")
          } else {
            Text(lesson.goal).font(.body)
          }
          if hint && !passed {
            Label(lesson.hint, systemImage: "lightbulb").font(.callout).reveal3(y: -4)
              .foregroundStyle(skin.accent).fixedSize(horizontal: false, vertical: true)
          }
          actions
          if !d.error.isEmpty || !before.error.isEmpty {
            Text(displayStatus(d.error.isEmpty ? before.error : d.error)).foregroundStyle(skin.accent)
          }
          if let failure = d.playbackFailure ?? before.playbackFailure {
            Text(displayStatus(failure) + " " + tr("再点一次播放，或返回课程。", "Try playback again or return to Lessons."))
              .foregroundStyle(skin.accent).font(.callout)
          } else if !passed && (lesson == .select || lesson == .tone) && attempt.achieved(in: d) {
            Text(tr("点播放，听完一小节。", "Press Play and listen through one bar."))
              .foregroundStyle(skin.accent).font(.callout)
          } else if assessment.earned && !passed {
            Text(tr("完成标记还在，你可以继续尝试。",
              "You still have your checkmark. Keep experimenting."))
              .foregroundStyle(skin.accent).font(.callout)
          } else if !passed && d.canUndo && lesson != .undo && lesson != .place && !hint {
            Text(tr("再试一次，或点下方提示。", "Try once more or open the hint below."))
              .foregroundStyle(skin.accent).font(.callout)
          }
          exercise
          KeepPractice3(score: d.score, title: lesson.title, onSaved: { [copy = d.score] in
            protection?.kept(copy, baseline: attempt.baseline)
          }, protection: protection)
          if !passed && lesson != .place {
            Text(lesson.why).font(.callout).fixedSize(horizontal: false, vertical: true)
          }
        }.padding(.trailing, 4).frame(maxWidth: .infinity, alignment: .leading)
      }
      Divider()
      if passed {
        ViewThatFits(in: .vertical) {
          VStack(alignment: .leading, spacing: 4) {
            Label(lesson.why, systemImage: "checkmark.circle.fill").font(.callout)
              .fixedSize(horizontal: false, vertical: true)
            Text(tr("回到制作台 · ", "In Studio · ") + lesson.studioPath)
              .font(.callout.bold()).foregroundStyle(skin.accent)
          }
          Text(lesson.studioPath).font(.caption.bold()).foregroundStyle(skin.accent)
        }.reveal3()
      }
      HStack {
        Button(tr("重来", "Restart"), systemImage: "arrow.counterclockwise", action: retry)
        Spacer()
        if passed {
          pad(allDone ? tr("完成", "Finish") : tr("下一课", "Next lesson"), "checkmark", true, 40, advance)
            .accessibilityIdentifier("learn.next").reveal3(x: 6, y: 0)
        } else {
          Button(hint ? tr("收起提示", "Hide hint") : tr("给我提示", "Show hint"),
            systemImage: "lightbulb") { hint.toggle() }
            .accessibilityIdentifier("learn.hint")
        }
      }.frame(minHeight: 42)
    }
    .focusedSceneValue(\.musicEdits3, ownsHistory ? commands : nil)
    .onChange(of: d.revision) { _, _ in
      before.stop()
      protection?.edit(d.score, baseline: attempt.baseline)
      assess()
    }
    .onChange(of: d.focus) { _, _ in assess() }
    .onChange(of: d.at) { _, _ in if lesson == .listen || lesson == .select || lesson == .tone { assess() } }
    .onChange(of: phase) { _, value in if value == .background { d.stop(); before.stop(); session.stop() } }
    .onDisappear { d.stop(); before.stop(); session.reset() }
    .sheet(isPresented: $panel) {
      Group {
        switch lesson {
        case .compare: RigCompare3(d: d)
        case .pedals:
          RigSheet3(d: d) { panel = false }
        case .strudel:
          VStack {
            Button(tr("关闭", "Close")) { panel = false }.frame(maxWidth: .infinity, alignment: .trailing)
            StrudelPanel3(d: d, code: $pattern)
          }.padding()
        case .record:
          if let selection {
            PhrasePanel3(desk: d, selection: selection, busy: $busy).padding()
              .interactiveDismissDisabled(busy)
          }
        default: EmptyView()
        }
      }
      #if os(macOS)
        .frame(minWidth: 620, idealWidth: 900, minHeight: 490, idealHeight: 600)
      #endif
      .background { skin.base.ignoresSafeArea() }
    }
  }

  private var actions: some View {
    let active = d.playing || d.progress != nil
    let original = before.playing || before.progress != nil
    return HStack(spacing: 8) {
      pad(active ? tr("停止", "Stop") : tr("播放", "Play"), active ? "stop.fill" : "play.fill", true, 40) {
        session.stop()
        before.stop()
        if active { d.stop() } else { d.seek(0); d.bounce("play") }
      }.accessibilityIdentifier("learn.play")
      if d.score != before.score {
        pad(original ? tr("停止原版", "Stop original") : tr("听原版", "Original"),
          original ? "stop.fill" : "ear", false, 40) {
          d.stop()
          session.stop()
          if original { before.stop() } else { before.seek(0); before.bounce("play") }
        }.accessibilityIdentifier("learn.original")
      }
      if let progress = d.progress ?? before.progress {
        ProgressView(value: progress).frame(maxWidth: 72)
      } else {
        let playing = original ? before : d
        ViewThatFits(in: .horizontal) {
          Text(String(format: "%02d · %d", playing.bar + 1, Int(playing.at) % 4 + 1)).monospacedDigit().fixedSize()
          EmptyView()
        }
      }
      Spacer()
      if lesson != .listen {
        let target = commands
        pad(lesson == .undo ? tr("撤销", "Undo") : "", "arrow.uturn.backward", false, 40) {
          target.step(false)
        }.disabled(!target.canUndo).accessibilityLabel(target.undoTitle)
        if target.canRedo {
          pad("", "arrow.uturn.forward", false, 40) {
            target.step(true)
          }.accessibilityLabel(target.redoTitle)
        }
      }
    }
  }

  @ViewBuilder private var exercise: some View {
    switch lesson {
    case .listen:
      HStack(spacing: 8) {
        ForEach(0..<4, id: \.self) { beat in
          let now = d.playing && Int(d.at) % 4 == beat
          Text(String(beat + 1)).font(.title.bold().monospacedDigit())
            .foregroundStyle(now ? skin.onAccent : skin.text)
            .frame(maxWidth: .infinity, minHeight: 60)
            .background(now ? skin.accent : skin.panel, in: RoundedRectangle(cornerRadius: skin.radius))
        }
      }
      LaneBook3(d: d, zoom: $zoom, rename: {}).frame(height: 176)
        .allowsHitTesting(false).accessibilityHidden(true)
    case .select:
      LaneBook3(d: d, zoom: $zoom, rename: {}).frame(height: 202)
    case .place, .undo:
      if lesson == .place {
        HStack(spacing: 10) {
          Text(tr("第 3 拍", "Beat 3")).font(.callout.bold())
          answer(60, "C4")
          answer(62, "D4")
        }.disabled(passed || assessment.placement == .originalChanged)
      }
      NoteEdit3(part: d.part, clock: d.score.clock, at: d.at, apply: d.apply)
        .environmentObject(d).frame(height: 260)
    case .mix, .pan, .reverb:
      Mixer3(desk: d).equatable()
        .frame(height: 280)
    case .tempo:
      TempoPanel3(d: d).frame(height: 280)
    case .automation:
      Automation3(part: d.part, clock: d.score.clock, at: d.at, apply: d.apply).frame(height: 270)
    case .tone:
      Picker(tr("音色", "Voice"), selection: Binding(get: { d.part.piano }, set: { voice in
        d.change { $0.piano = voice }
      })) {
        ForEach(PianoVoice.allCases, id: \.self) { v in Text(tr(v.title(false), v.title(true))).tag(v) }
      }.pickerStyle(.menu).frame(minHeight: 48)
    case .master:
      let db = gain ?? d.score.master.gainDB
      Text(tr("增益 dB", "Gain dB") + String(format: "   %+.1f", db)).monospacedDigit()
      Slider(value: Binding(get: { db }, set: { gain = $0 }), in: -12...0, step: 0.5) { editing in
        if !editing, let value = gain { d.update { $0.master.gainDB = value }; gain = nil }
      }.accessibilityLabel(tr("增益 dB", "Gain dB"))
    case .plugins: plugin
    case .pedals, .compare, .record, .strudel:
      let label = lesson == .pedals ? tr("蓝图", "Blueprint")
        : lesson == .compare ? tr("效果器对比", "Compare rigs")
        : lesson == .record ? tr("四小节跟录", "Record four bars") : "Strudel"
      pad(label, "arrow.up.right.square", false, 44) {
        before.stop()
        d.seek(0)
        if lesson == .record { selection = PhraseSelection3(d) }
        panel = true
      }
    }
  }

  private func answer(_ pitch: Int, _ name: String) -> some View {
    pad(name, "musicnote", false, 44) { attempt.addAnswer(pitch, in: d) }
      .accessibilityLabel(tr("在第 1 小节第 3 拍加上 \(name)", "Add \(name) on beat 3 of bar 1"))
      .accessibilityIdentifier("learn.place." + name)
  }

  private func keep(_ choice: LessonAttempt3.Assessment.Choice) -> some View {
    let original = choice == .original
    let title = original ? tr("保留原版", "Keep original") : tr("保留变奏", "Keep variation")
    return pad(title, "checkmark", false, 44) {
      guard let candidate = session.candidate, session.canKeep, !session.listening else { return }
      d.attempt {
        if try assessment.choose(choice, for: attempt, in: d, candidate: candidate, auditioned: candidate.id) {
          completed()
        }
      }
      session.reset()
    }.disabled(!session.canKeep || session.listening)
      .accessibilityIdentifier(original ? "learn.keepOriginal" : "learn.keepVariation")
  }

  @ViewBuilder private var plugin: some View {
    if passed {
      Text(d.score == attempt.baseline ? tr("你保留了原版。", "You kept the original.")
        : tr("你保留了变奏。", "You kept the variation."))
    } else if session.current == nil {
      pad(tr("生成 Chamber Pulse", "Prepare Chamber Pulse"), "puzzlepiece.extension", false, 44) {
        before.stop()
        d.seek(0)
        d.error = ""
        d.attempt {
          session.generate(d.score, scope: try attempt.scope(d.revision), plugin: try ArrangementPlugin3.example())
        }
      }.disabled(session.busy || d.score != attempt.baseline)
    } else {
      pad(session.listening ? tr("停止", "Stop") : tr("试听变奏", "Listen to variation"), "headphones", false, 44) {
        before.stop()
        d.stop()
        if session.listening { session.stop() } else { session.play(device: d.device) }
      }.accessibilityIdentifier("learn.listenVariation")
      ViewThatFits(in: .horizontal) {
        HStack { keep(.original); keep(.variation) }
        VStack(alignment: .leading) { keep(.original); keep(.variation) }
      }
    }
    if !session.status.isEmpty { Text(session.status).font(.callout) }
  }
}
