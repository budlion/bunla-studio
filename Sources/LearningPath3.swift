import SwiftUI

extension Lesson3 {
  static func related(tab: Int, instrument: Int) -> Lesson3 {
    switch tab {
    case 1: return .automation
    case 2: return .mix
    case 3: return .tempo
    case 4: return .record
    case 5: return [1,4].contains(instrument) ? .pedals : .tone
    case 6: return .reverb
    case 7: return .master
    default: return .place
    }
  }

  var stage: String {
    switch level {
    case 1: return tr("听声音，找节拍", "Hear the pulse")
    case 2: return tr("接一句旋律", "Play an answer")
    case 3: return tr("为音乐搭个舞台", "Shape the sound")
    default: return tr("自由探索", "Studio explorations")
    }
  }
}

/// No access to the production desk. A saved copy can leave this view only
/// through an explicit, confirmed handoff.
struct LearningPath3: View {
  let device: String
  var related: Lesson3 = .place
  var close: (() -> Void)? = nil
  var openEarPractice: (() -> Void)? = nil
  @State var firstDuet = false
  var openPiece: ((Opus) -> Void)? = nil
  @StateObject private var duet = DuetSession3()
  @State private var confirmExit = false
  @State private var exitToStudio = false
  @Environment(\.studioSkin) private var skin
  @Environment(\.dismiss) private var dismiss
  @AppStorage("studio.learn.v1.done") private var done = ""
  @AppStorage("studio.learn.v1.current") private var recent = ""
  @State private var attempt: LessonAttempt3?
  private var progress: LearningProgress3 { LearningProgress3(done) }
  private var resume: Lesson3? {
    if let last = Lesson3(rawValue: recent), !progress.completed.contains(last) { return last }
    return progress.next
  }

  private func open(_ lesson: Lesson3) {
    recent = lesson.id
    attempt = LessonAttempt3(lesson)
  }
  private func leave(closePanel: Bool) {
    if firstDuet && duet.needsSave {
      exitToStudio = closePanel
      confirmExit = true
    } else { exit(closePanel) }
  }
  private func exit(_ closePanel: Bool) {
    if closePanel {
      if let close { close() } else { dismiss() }
    } else {
      firstDuet = false
      attempt = nil
    }
  }

  var body: some View {
    VStack(spacing: 12) {
      HStack {
        if attempt != nil || firstDuet {
          Button(tr("课程", "Lessons"), systemImage: "chevron.left") { leave(closePanel: false) }
            .accessibilityIdentifier("learn.back")
        } else {
          Label(tr("学习中心", "Learning center"), systemImage: "book.fill").font(.headline)
        }
        Spacer()
        if !firstDuet {
          Text("\(progress.completed.count) / \(Lesson3.allCases.count)").monospacedDigit()
            .accessibilityLabel(tr("已完成 \(progress.completed.count) 课", "\(progress.completed.count) lessons completed"))
        }
        Button(tr("关闭", "Close")) { leave(closePanel: true) }
          .accessibilityIdentifier("learn.close")
          .keyboardShortcut(.cancelAction)
      }.frame(minHeight: 34)
      if !firstDuet {
        ProgressView(value: Double(progress.completed.count), total: Double(Lesson3.allCases.count))
          .tint(skin.accent).motion3(progress.completed.count)
      }
      StudioLayers3(key: firstDuet ? "duet" : attempt?.baseline.id.uuidString, kind: .navigation) {
        if firstDuet {
          DuetView3(session: duet, device: device, open: openPiece).workspaceTransition3()
        } else if let attempt {
          LessonExercise3(attempt: attempt, device: device, completed: {
            var record = progress
            record.completed.insert(attempt.lesson)
            done = record.storage
          }, retry: { open(attempt.lesson) }, advance: {
            if let next = progress.next { open(next) } else { self.attempt = nil }
          }, allDone: progress.next == nil)
          .id(attempt.baseline.id).workspaceTransition3()
        } else {
          index.workspaceTransition3()
        }
      }
    }.foregroundStyle(skin.text).padding(16)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    #if os(macOS)
      .frame(minWidth: close == nil ? 570 : nil, idealWidth: 820, minHeight: close == nil ? 470 : nil, idealHeight: 640)
    #endif
    .background { skin.base.ignoresSafeArea() }
    .interactiveDismissDisabled(firstDuet && duet.needsSave)
    .confirmationDialog(tr("这一版还没保存。", "This version is unsaved."), isPresented: $confirmExit,
      titleVisibility: .visible) {
        Button(tr("继续练习", "Keep playing"), role: .cancel) {}
        Button(tr("放弃修改", "Discard changes"), role: .destructive) {
          duet.discardChanges()
          exit(exitToStudio)
        }
      }
  }

  @ViewBuilder private var starters: some View {
    pad(tr("小小二重奏", "A little duet"), "music.note.list", true, 46) {
      firstDuet = true
    }.accessibilityIdentifier("learn.duet")
    if let openEarPractice {
      pad(tr("练一句", "Ear practice"), "ear", false, 46, openEarPractice)
        .accessibilityIdentifier("learn.ear")
    }
  }

  private var index: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 10) {
        Text(tr("一起玩音乐", "Make music together")).font(.title2.bold())
        ViewThatFits(in: .horizontal) {
          HStack(spacing: 10) { starters }
          VStack(alignment: .leading, spacing: 8) { starters }
        }
        if let openPiece { PracticeShelf3(open: openPiece) }
        Text(tr("课程从练习谱开始。只记住课次和完成进度，离开前可另存一份作品。",
          "Lessons start with a fresh score. We remember your place and checks. Save a copy to keep your music."))
          .font(.callout).fixedSize(horizontal: false, vertical: true)
        if let resume {
          pad((done.isEmpty && recent.isEmpty ? tr("开始", "Start") : tr("接着练", "Next practice"))
            + " · " + resume.title, "play.fill", true, 40) { open(resume) }
        } else {
          Label(tr("课程全部完成。选一课再练一次吧。", "All lessons complete. Pick any lesson to revisit."),
            systemImage: "checkmark.seal.fill").foregroundStyle(skin.accent)
        }
        if resume != related {
          Button(tr("当前工具练习 · ", "For this tool · ") + related.title) { open(related) }
            .buttonStyle(StudioPress3()).foregroundStyle(skin.accent).frame(minHeight: 36)
        }
        ForEach(1...4, id: \.self) { level in
          let lessons = Lesson3.allCases.filter { $0.level == level }
          Text("0\(level)   " + (lessons.first?.stage ?? ""))
            .font(.headline).foregroundStyle(skin.accent).padding(.top, 8)
          VStack(spacing: 0) {
            ForEach(lessons) { lesson in
              let earned = progress.completed.contains(lesson)
              Button { open(lesson) } label: {
                HStack(spacing: 12) {
                  Image(systemName: earned ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(earned ? skin.accent : skin.text.opacity(0.65))
                  Text(lesson.title)
                  Spacer()
                  Image(systemName: "chevron.right").font(.caption)
                }.padding(.horizontal, 12).frame(minHeight: 44).contentShape(Rectangle())
              }.buttonStyle(StudioPress3())
                .accessibilityValue(earned ? tr("已完成", "Complete") : tr("待练习", "To practice"))
                .accessibilityIdentifier("learn." + lesson.id)
              if lesson != lessons.last { Divider().padding(.leading, 38) }
            }
          }.background(skin.panel, in: RoundedRectangle(cornerRadius: skin.radius))
        }
      }.frame(maxWidth: .infinity, alignment: .leading).padding(.trailing, 5)
    }
  }
}
