import SwiftUI

/// Pitches are MIDI numbers. An unanswered beat and a deliberate rest are
/// different decisions even though both sound silent in a preview.
struct Duet3: Equatable {
  enum Choice: Int, CaseIterable {
    case rest = 0, doNote = 60, fa = 65, sol = 67
    var label: String {
      switch self {
      case .doNote: return "Do"
      case .fa: return "Fa"
      case .sol: return "Sol"
      case .rest: return tr("休止", "Rest")
      }
    }
  }
  enum Step: Int { case call, reply, together }
  enum Edit { case pick(Choice), advance, swap, revise, restart }
  private(set) var step: Step = .call
  private(set) var call: Choice?
  private(set) var reply: Choice?
  private(set) var guzheng = true
  var selection: Choice? { step == .call ? call : reply }
  var choices: [Choice] { step == .call ? [.doNote, .fa, .rest] : [.doNote, .sol, .rest] }

  mutating func apply(_ edit: Edit) {
    switch edit {
    case .pick(let note):
      guard step != .together, choices.contains(note) else { return }
      if step == .call { call = note } else { reply = note }
    case .advance:
      guard selection != nil else { return }
      step = step == .call ? .reply : .together
    case .swap:
      if step == .together { guzheng.toggle() }
    case .revise:
      if step == .together { step = .reply }
    case .restart: self = Self()
    }
  }

  func line(reply second: Bool, original: Bool = false) -> [Int?] {
    second ? [67, 64, 62, original ? nil : reply?.rawValue]
      : [60, 64, original ? nil : call?.rawValue, 67]
  }

  // Preserve the call even when leaving from the reply editor.
  var wholePiece: Opus {
    var both = self
    both.step = .together
    return both.score()
  }

  func score(original: Bool = false) -> Opus {
    var piece = Opus()
    piece.title = tr("小小二重奏", "A little duet")
    piece.bars = []
    piece.parts = []
    let sections = step == .together ? [false, true] : [step == .reply]
    for (bar, second) in sections.enumerated() {
      let label = second ? tr("回答", "Reply") : tr("提问", "Call")
      piece.bars.append(Bar3(bpm: 100, endBPM: 100, label: label,
        keySignature: KeySignature3(fifths: 0, mode: "major")))
      let strings = second && guzheng
      let voice = strings ? tr("古筝", "Guzheng") : tr("钢琴", "Piano")
      var part = Part3(name: voice + " · " + label, instrument: strings ? 7 : 0)
      part.volume = 0.67
      part.sendA = 0.06
      for (beat, pitch) in line(reply: second, original: original).enumerated() {
        guard let pitch, pitch != 0 else { continue }
        part.notes.append(Tone3(pitch: pitch, start: Double(4 * bar + beat),
          duration: 0.82, velocity: beat == 0 ? 83 : 74))
      }
      piece.parts.append(part)
    }
    return piece
  }
}

/// Only musical decisions enter this history. Auditions and saved copies do not.
final class DuetSession3: ObservableObject {
  @Published private(set) var draft = Duet3()
  @Published private(set) var saved: Duet3?
  private(set) var piece = Duet3().score()
  private var history = CommandHistory3<Duet3, Duet3.Edit>(equivalent: ==)
  private var revision = UUID()
  var needsSave: Bool { draft.call != nil && saved != draft }
  var canUndo: Bool { history.undoAction != nil }
  var canRedo: Bool { history.redoAction != nil }

  func discardChanges() {
    history = CommandHistory3(equivalent: ==)
    show(saved ?? Duet3())
  }
  func markSaved(_ value: Duet3) { saved = value }
  func change(_ edit: Duet3.Edit) {
    var next = draft
    next.apply(edit)
    guard next != draft else { return }
    history.record(from: draft, to: next, label: edit)
    show(next)
  }
  private func show(_ next: Duet3) {
    revision = UUID()
    piece = next.score()
    draft = next
  }
  func commands(active: @escaping () -> Bool, stop: @escaping () -> Void) -> EditTarget3 {
    let stamp = revision
    return EditTarget3(undoTitle: tr("撤销二重奏编辑", "Undo duet edit"),
      redoTitle: tr("重做二重奏编辑", "Redo duet edit"), canUndo: canUndo, canRedo: canRedo
    ) { [weak self] forward in
      guard let self, active(), self.revision == stamp,
        let next = self.history.step(forward: forward, current: self.draft, validate: { _ in }) else { return }
      stop()
      self.show(next)
    }
  }
}

struct DuetView3: View {
  @ObservedObject var session: DuetSession3
  let device: String
  let open: ((Opus) -> Void)?
  var protection: PracticeGuard3? = nil
  @State private var quiet = false
  @Environment(\.studioSkin) private var skin
  @Environment(\.scenePhase) private var phase
  @StateObject private var player = Desk3(exercise: Opus())
  @State private var active = false
  @State private var original = false
  @State private var confirmOpen = false
  private var draft: Duet3 { session.draft }
  private var busy: Bool { player.playing || player.progress != nil }
  private var commands: EditTarget3 {
    session.commands(active: { active && phase == .active }, stop: { player.stop() })
  }

  private func play(_ before: Bool = false) {
    player.stop()
    player.error = ""
    original = before
    player.device = device
    player.install(before ? draft.score(original: true) : session.piece)
    player.seek(0)
    if player.error.isEmpty { player.bounce("play") }
  }

  private func change(_ edit: Duet3.Edit) {
    session.change(edit)
    if quiet { player.stop() } else { play() }
  }

  private var title: String {
    switch draft.step {
    case .call: return tr("第三拍，你来选", "What goes on beat three?")
    case .reply: return tr("最后一拍，怎么收尾？", "How will you end it?")
    case .together: return tr("两句合成一首小曲", "Two lines, one little tune")
    }
  }
  private var prompt: String {
    switch draft.step {
    case .call:
      return tr("听一听，钢琴停下来的那一拍，拍一下手。再试试 Do、Fa 或休止。",
        "Clap when the piano rests. Try Do, Fa or a quiet beat.")
    case .reply:
      return tr("和伙伴换个角色。先哼出结尾，再选最后一个音。",
        "Trade turns with a partner. Hum an ending, then choose the last sound.")
    case .together:
      return tr("指一指第二句从哪里开始。只换一件乐器，听听有什么不同。",
        "Point to where the reply begins. Change one instrument and listen again.")
    }
  }

  var body: some View {
    ScrollView {
      VStack(spacing: 15) {
        HStack {
          Label(tr("小小二重奏", "A little duet"), systemImage: "music.note.list")
            .font(.headline).foregroundStyle(skin.accent)
          Spacer()
          pad("", quiet ? "speaker.slash.fill" : "speaker.wave.2", quiet, 44) {
            quiet.toggle()
            if quiet { player.stop() }
          }.accessibilityLabel(quiet ? tr("打开自动试听", "Enable automatic playback")
            : tr("关闭自动试听", "Turn off automatic playback")).accessibilityIdentifier("duet.quiet")
          pad("", "arrow.uturn.backward", false, 44) { commands.step(false) }
            .disabled(!session.canUndo).accessibilityLabel(commands.undoTitle).accessibilityIdentifier("duet.undo")
          pad("", "arrow.uturn.forward", false, 44) { commands.step(true) }
            .disabled(!session.canRedo).accessibilityLabel(commands.redoTitle).accessibilityIdentifier("duet.redo")
        }
        VStack(spacing: 8) {
          Text(title).font(.system(.title, design: skin.heading, weight: .bold)).accessibilityAddTraits(.isHeader)
          Text(prompt).foregroundStyle(skin.muted)
        }.multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
        if draft.step == .together {
          ViewThatFits(in: .horizontal) {
            HStack(spacing: 20) { phrase(false).frame(minWidth: 294); phrase(true).frame(minWidth: 294) }
            VStack(spacing: 14) { phrase(false); phrase(true) }
          }
        } else { phrase(draft.step == .reply) }
        ViewThatFits(in: .horizontal) {
          HStack(spacing: 10) { transport }
          VStack(spacing: 10) { transport }
        }
        if draft.step != .together { answers } else { finish }
        if !player.error.isEmpty {
          Text(displayStatus(player.error)).foregroundStyle(skin.accent)
        } else if let failure = player.playbackFailure {
          Text(displayStatus(failure)).font(.callout)
        }
      }.padding(.horizontal, 4).padding(.bottom, 16)
        .frame(maxWidth: 680).frame(maxWidth: .infinity)
        .motion3(draft.step, .navigation)
    }
    .focusedSceneValue(\.musicEdits3, commands)
    .onAppear { active = true }
    .onDisappear { active = false; player.stop() }
    .onChange(of: phase) { _, value in if value != .active { player.stop() } }
  }

  @ViewBuilder private var transport: some View {
    pad(busy ? tr("停止", "Stop") : draft.step == .together
      ? tr("听两句", "Play both") : tr("听四拍", "Hear four beats"),
      busy ? "stop.fill" : "play.fill", true, 46
    ) { if busy { player.stop() } else { play() } }.accessibilityIdentifier("duet.play")
    if draft.step == .together {
      pad(draft.guzheng ? tr("换成两架钢琴", "Try two pianos") : tr("换回古筝", "Bring back guzheng"),
        "arrow.left.arrow.right", false, 44) { change(.swap) }.accessibilityIdentifier("duet.swap")
    } else if draft.selection != nil {
      pad(tr("听原句", "Original"), "ear", false, 44) { play(true) }.accessibilityIdentifier("duet.original")
    }
  }

  @ViewBuilder private var answers: some View {
    HStack(spacing: 10) {
      ForEach(draft.choices, id: \.rawValue) { note in
        Button {
          change(.pick(note))
        } label: {
          Text(note.label).font(.title3.bold()).frame(maxWidth: .infinity, minHeight: 52)
            .background(draft.selection == note ? skin.accent : skin.surface, in: RoundedRectangle(cornerRadius: skin.radius))
            .foregroundStyle(draft.selection == note ? skin.onAccent : skin.text)
            .contentShape(Rectangle())
        }.buttonStyle(StudioPress3())
          .accessibilityAddTraits(draft.selection == note ? .isSelected : [])
          .accessibilityIdentifier("duet.pick.\(note.rawValue)")
      }
    }.frame(maxWidth: 410)
    if let choice = draft.selection {
      pad(draft.step == .call ? tr("接下一句", "Add a reply") : tr("听我的小曲", "Play my duet"),
        "arrow.right", true, 46) { change(.advance) }.accessibilityIdentifier("duet.next")
      Text(response(choice)).font(.callout).foregroundStyle(skin.muted).multilineTextAlignment(.center)
    }
  }
  private func response(_ choice: Duet3.Choice) -> String {
    switch choice {
    case .rest: return tr("留一拍安静，让旋律喘口气。", "A rest gives the music a breath.")
    case .fa: return tr("Mi、Fa、Sol 一步步向上。", "Trace Mi, Fa, Sol going up.")
    case .sol: return tr("最后一个音跳回了 Sol。", "The last note jumps back to Sol.")
    case .doNote: return tr("又听到了开头的 Do。", "Do brings back the first sound of the duet.")
    }
  }
  @ViewBuilder private var finish: some View {
    KeepPractice3(score: session.piece, title: session.piece.title, onSaved: { [draft] in session.markSaved(draft) },
      protection: protection)
    if session.saved == draft, let open {
      pad(tr("在编曲台打开", "Open in Studio"), "square.and.arrow.up", true, 44) {
        player.stop()
        confirmOpen = true
      }.accessibilityIdentifier("duet.open")
        .confirmationDialog(tr("将保留当前工程的版本，打开二重奏。", "Keep a version of the current project and open the duet?"),
          isPresented: $confirmOpen, titleVisibility: .visible) {
            Button(tr("在编曲台打开", "Open in Studio")) { open(session.piece) }
            Button(tr("取消", "Cancel"), role: .cancel) {}
          }
    }
    HStack {
      Button(tr("改结尾", "Change ending")) { change(.revise) }
      Spacer()
      Button(tr("再做一首", "Start over")) { player.stop(); session.change(.restart) }
    }.buttonStyle(StudioPress3()).frame(maxWidth: 380, minHeight: 44)
  }

  private func phrase(_ second: Bool) -> some View {
    let notes = draft.line(reply: second, original: original && busy)
    let instrument = second && draft.guzheng ? tr("古筝", "Guzheng") : tr("钢琴", "Piano")
    let offset = second && draft.step == .together ? 4 : 0
    return VStack(spacing: 8) {
      HStack {
        Text(instrument).bold()
        Spacer()
        Text(second ? tr("回答", "Reply") : tr("提问", "Call")).foregroundStyle(skin.muted)
      }
      HStack(spacing: 8) {
        ForEach(notes.indices, id: \.self) { i in
          beat(i, pitch: notes[i], current: player.playing && Int(player.at) == offset + i)
        }
      }
    }.padding(6)
  }
  private func beat(_ i: Int, pitch: Int?, current: Bool) -> some View {
    let text = pitch.flatMap { [60: "Do", 62: "Re", 64: "Mi", 65: "Fa", 67: "Sol", 0: "–"][$0] } ?? "?"
    let label = pitch == nil ? tr("空拍", "gap") : pitch == 0 ? tr("休止", "rest") : text
    let hue = skin.track([4, 3, 0, 2][i])
    let shape = RoundedRectangle(cornerRadius: skin.radius)
    return VStack(spacing: 6) {
      Text("\(i + 1)").font(.callout.weight(.bold))
      Text(text).font(.title2.bold()).lineLimit(1).minimumScaleFactor(0.75)
    }.frame(maxWidth: .infinity, minHeight: draft.step == .together ? 76 : 96)
      .foregroundStyle(pitch == nil ? hue : skin.onAccent)
      .background(pitch == nil ? skin.base : hue, in: shape)
      .overlay { shape.strokeBorder(current ? skin.text : hue, style: StrokeStyle(lineWidth: current ? 4 : 2, dash: pitch == nil ? [5,4] : [])) }
      .offset(y: current ? -4 : 0).motion3(current)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(tr("第\(i + 1)拍，", "Beat \(i + 1), ") + label)
  }
}

