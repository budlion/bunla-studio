import AVFoundation
import SwiftUI
import UniformTypeIdentifiers

/// A short pitch exercise with optional timing hints, local to this Stage session.
struct Practice3 {
  /// A direct visit borrows only the Stage's piano and remembers the controls
  /// it displaced. A session opened on Stage has no return destination.
  struct Origin {
    let learning: Bool
    let track: Int
    let mode: Int
    let page: Int
    let full: Bool
  }
  var origin: Origin?
  private struct ExportedEnding: Equatable {
    let notes: [Int?]
    let bpm: Double
  }
  private var exported: ExportedEnding?
  private var currentEnding: ExportedEnding? {
    answer.map { ExportedEnding(notes: $0, bpm: bpm) }
  }
  var hasUnexportedEnding: Bool { currentEnding != nil && currentEnding != exported }
  mutating func didExport() { exported = currentEnding }
  enum Hint: String { case direction, note }
  enum Ending: Equatable { case listening, choosing, rest, note(Int) }
  enum Playback { case original, answer }
  enum Input: Equatable { case surface, keyboard, midi(Int), accessible }
  enum Timing: Equatable { case reference, steady, short(Int), long(Int) }
  private(set) var length = 4
  private(set) var high = false
  private(set) var matched = 0
  private(set) var difference: Int?
  private(set) var hint: Hint?
  private(set) var ending = Ending.listening
  var playback: Playback? {
    didSet {
      clearTiming()
      // MIDI packets from the demonstration may still be queued on the main thread.
      inputStart = mach_absolute_time()
    }
  }
  private(set) var inputStart = mach_absolute_time()
  var beat = 0
  var showKeys = false
  var slow = false { didSet { clearTiming() } }
  var timingEnabled = false { didSet { clearTiming() } }
  private(set) var timing: Timing?
  private var previous: (input: Input, stamp: UInt64)?
  var adaptive = false
  private var misses = 0

  // Opening violin phrase of Jade Steps, then its erhu answer an octave up.
  // Use even quarter notes for practice independent of the project's tempo.
  var pitches: [Int] { [66, 64, 62, 61, 59].prefix(length).map { $0 + (high ? 12 : 0) } }
  var register: Int { length == 5 && !high ? 4 : 5 }
  var bpm: Double { slow ? 60 : 80 }
  var next: Int? { ending == .listening && matched < length ? pitches[matched] : nil }
  var answer: [Int?]? {
    var notes = pitches.map(Optional.some)
    switch ending {
    case .rest: notes[length - 1] = nil
    case .note(let n): notes[length - 1] = n
    default: return nil
    }
    return notes
  }
  var illuminated: Int? {
    if let playback {
      guard (0..<length).contains(beat) else { return nil }
      return playback == .original ? pitches[beat] : answer?[beat]
    }
    return hint == .note ? next : nil
  }
  mutating func reset(length: Int? = nil, high: Bool? = nil) {
    self.length = clip(length ?? self.length, 3, 5)
    self.high = high ?? self.high
    matched = 0
    misses = 0
    ending = .listening
    playback = nil
    hideHint()
  }
  mutating func hideHint() {
    hint = nil
    difference = nil
  }
  // A local selector can only request a direction or one pitch. Unavailable
  // and unknown suggestions use the same deterministic, offline fallback.
  mutating func requestHint(_ suggestion: String? = nil) {
    guard next != nil, playback == nil else { return }
    let proposed = suggestion.flatMap(Hint.init(rawValue:))
    let fallback: Hint = difference != nil && hint == nil ? .direction : .note
    let choice = adaptive ? proposed ?? fallback : fallback
    hint = choice == .direction && difference == nil ? .note : choice
  }
  mutating func clearTiming() {
    previous = nil
    timing = nil
  }
  // Only adjacent, correct onsets from one input form a pair. A long pause
  // starts a new pair. Out-of-order packets cannot supply a reliable anchor.
  private mutating func measure(_ input: Input, at stamp: UInt64) {
    let last = previous
    previous = (input, stamp)
    timing = .reference
    guard let last, last.input == input else { return }
    guard stamp > last.stamp else { clearTiming(); return }
    let elapsed = AVAudioTime.seconds(forHostTime: stamp - last.stamp)
    let beat = 60 / bpm
    guard elapsed <= 2 * beat else { return }
    let targetMS = Int((beat * 1000).rounded())
    let delta = Int((elapsed * 1000).rounded()) - targetMS
    if abs(delta) <= targetMS / 10 {
      timing = .steady
    } else {
      timing = delta < 0 ? .short(-delta) : .long(delta)
    }
  }
  mutating func play(_ n: Int, input: Input = .keyboard, at stamp: UInt64 = mach_absolute_time()) {
    guard playback == nil, (21...108).contains(n) else { return }
    if ending == .choosing {
      ending = .note(n)
      return
    }
    guard let next else { return }
    if n == next {
      if timingEnabled { measure(input, at: stamp) }
      matched += 1
      misses = 0
      hideHint()
    } else {
      clearTiming()
      misses += 1
      difference = next - n
      if adaptive { requestHint(misses > 1 ? "note" : "direction") }
    }
  }
  mutating func rewrite(rest: Bool = false) {
    guard playback == nil else { return }
    clearTiming()
    hideHint()
    ending = rest ? .rest : .choosing
  }
  func midi() throws -> Data {
    guard let answer else { throw Failure.invalid }
    var part = Part3(name: "Piano", instrument: 0)
    for (i, n) in answer.enumerated() {
      if let n { part.notes.append(Tone3(pitch: n, start: Double(i), duration: 0.8)) }
    }
    var score = Opus()
    score.title = "Jade Steps - My ending"
    score.bars = [Bar3(n: length, d: 4, bpm: bpm, endBPM: bpm)]
    score.parts = [part]
    return try Exchange3.midi(score.checked())
  }
}

extension Studio {
  func openPianoPractice(fromLearning: Bool) {
    guard producing, readyForPractice else { return }
    let origin = Practice3.Origin(learning: fromLearning, track: track, mode: mode, page: page, full: full)
    openInstruments(0)
    openPractice()
    practice?.origin = origin
  }
  func closePractice(discardEnding: Bool = false) {
    guard let lesson = practice, !rec, !running, recorder == nil, !busy, !exporting, !opening,
          !lesson.hasUnexportedEnding || discardEnding else { return }
    guard let origin = lesson.origin else { pausePractice(exit: true); return }
    returnToStudio()
    guard producing else { return }
    select(origin.track, bar)
    mode = origin.mode
    full = origin.full
    page = origin.page
    if origin.learning, let desk, !desk.modal, desk.error.isEmpty { desk.sheet = .learn }
  }
  func openPractice() {
    guard track == 0, mode == 0, readyForPractice else { return }
    releaseAll()
    audio.mix.clear()
    practice = Practice3()
  }
  func pausePractice(exit: Bool = false) {
    guard practice != nil else { return }
    practiceTimer?.invalidate()
    practiceTimer = nil
    releaseAll()
    audio.mix.clear()
    if exit {
      practice = nil
      audio.mix.setRoom(song)
      audio.mix.setGuitar(song)
    } else {
      practice?.playback = nil
    }
  }
  func hearPhrase(_ version: Practice3.Playback) {
    guard practice != nil, !exporting else { return }
    pausePractice()
    do {
      try audio.start()
      silent = audio.silent
    } catch { silent = true }
    queuePhrase(version)
  }
  // Playback goes straight to the mixer, never through a learner input path.
  func queuePhrase(_ version: Practice3.Playback) {
    guard var lesson = practice, lesson.playback == nil, !rec, !running else { return }
    let notes: [Int?]
    if version == .original { notes = lesson.pitches.map(Optional.some) }
    else if let answer = lesson.answer { notes = answer }
    else { return }
    lesson.playback = version
    lesson.beat = 0
    practice = lesson
    let start = audio.mix.now
    let interval = sampleFrame(60 / lesson.bpm)
    for (i, n) in notes.enumerated() {
      guard let n else { continue }
      audio.mix.add(Note(t: 0, n: n, s: -1, d: 1, v: 85), start + i * interval,
        interval * 4 / 5, song, [])
    }
    let clock = Timer(timeInterval: 0.03, repeats: true) { [weak self] clock in
      guard let self, self.practiceTimer === clock else { clock.invalidate(); return }
      let index = (self.audio.mix.now - start) / interval
      if index >= notes.count {
        self.pausePractice()
      } else if self.practice?.beat != index {
        self.practice?.beat = index
      }
    }
    practiceTimer = clock
    RunLoop.main.add(clock, forMode: .common)
  }
  func exportAnswer() {
    guard let lesson = practice, lesson.answer != nil else { return }
    pausePractice()
    do {
      file = ExportFile3(try lesson.midi(), format: .mid)
      filename = "Jade Steps - My ending.mid"
      exporting = true
    } catch { alert = l("无法导出答句", "Could not export your ending") }
  }
  func previewKey(_ n: Int, answer: Bool = false) {
    guard track == 0, (21...108).contains(n), practice?.playback == nil, !exporting else { return }
    let stamp = mach_absolute_time()
    do {
      try audio.start()
      silent = audio.silent
      auditionKey(n, answer: answer, at: stamp)
    } catch { alert = error.localizedDescription }
  }
  // A bounded one-shot does not need key-up, ignores Hold, and never records.
  func auditionKey(_ n: Int, answer: Bool, at stamp: UInt64 = mach_absolute_time()) {
    guard track == 0, (21...108).contains(n), practice?.playback == nil else { return }
    audio.mix.add(Note(t: 0, n: n, s: -1, d: 1, v: 80), audio.mix.now, sampleFrame(0.28), song, [])
    if answer && !rec && !running { practice?.play(n, input: .accessible, at: stamp) }
  }
}

struct PracticePanel3: View {
  @ObservedObject var s: Studio
  let lesson: Practice3
  @State private var confirmLeave = false
  private var backTitle: String {
    guard let origin = lesson.origin else { return s.l("返回", "Done") }
    return origin.learning ? s.l("学习中心", "Learn") : s.l("制作台", "Studio")
  }
  @Environment(\.studioSkin) private var skin
  private var playing: Bool { lesson.playback != nil }
  private var timingStatus: String {
    let finished = lesson.next == nil
    let progress = finished
      ? s.l("音高全对", "Pitches matched")
      : s.l("第 \(lesson.matched) 音", "Note \(lesson.matched)")
    switch lesson.timing {
    case .short(let ms): return progress + s.l(" · 间隔短了 \(ms) 毫秒", " · Gap \(ms) ms too short")
    case .long(let ms): return progress + s.l(" · 间隔长了 \(ms) 毫秒", " · Gap \(ms) ms too long")
    case .steady: return progress + s.l(" · 间隔接近示范", " · Spacing matches")
    case .reference:
      return finished ? progress : s.l("以这个音为起点，一拍后再弹。", "Play the next note one beat from this one.")
    case nil:
      if finished { return progress }
      return lesson.matched == 0
        ? s.l("先听示范，再试着每拍弹一个音。", "Listen, then try one note per beat.")
        : s.l("从下一个正确音重新计时。", "Timing restarts on the next correct note.")
    }
  }
  private var status: String {
    if playing {
      return lesson.playback == .answer
        ? s.l("听听你的新结尾", "Listen to your ending")
        : s.l("先听一遍，等琴声停下再弹", "Listen first. Play when the phrase ends.")
    }
    switch lesson.ending {
    case .choosing: return s.l("弹一个音，给这句旋律收尾", "Play one note to finish the phrase.")
    case .rest: return s.l("最后一拍留白。听听两个版本。", "A rest on the last beat. Compare both versions.")
    case .note(let n): return s.l("你用 \(pitch(n)) 收尾。听听两个版本。", "Your ending is \(pitch(n)). Compare both versions.")
    case .listening: break
    }
    if lesson.timingEnabled && lesson.hint == nil && lesson.difference == nil { return timingStatus }
    guard let next = lesson.next else {
      return s.l("这句弹对了！试试换个八度或自己写结尾。", "You played it! Try another octave or write an ending.")
    }
    if lesson.hint == .note {
      let alias = PerformanceKeys(track: 0).pianoHints(octave: lesson.register)[next] ?? ""
      return s.l("下一音是 \(pitch(next))，电脑键 \(alias)", "Next note · \(pitch(next))    Key · \(alias)")
    }
    if let delta = lesson.difference {
      if lesson.hint == .direction {
        let count = abs(delta)
        let unit = count == 1 ? "semitone" : "semitones"
        return delta > 0
          ? s.l("往上试 \(count) 个半音", "Try \(count) \(unit) higher")
          : s.l("往下试 \(count) 个半音", "Try \(count) \(unit) lower")
      }
      return s.l("再试一次，或看看提示", "Try again or ask for a hint.")
    }
    return lesson.matched == 0
      ? s.l("听一句，自己弹。只练音高，节奏随你。", "Listen, then play at your own pace. Pitch only.")
      : s.l("继续弹第 \(lesson.matched + 1) 个音", "Play note \(lesson.matched + 1) when ready.")
  }
  private var settings: some View {
    Menu {
      Section(s.l("乐句长度", "Phrase length")) {
        ForEach(3...5, id: \.self) { length in
          Button {
            s.pausePractice()
            s.practice?.reset(length: length)
          } label: {
            let name = s.l("\(length) 个音", "\(length) notes")
            if length == lesson.length { Label(name, systemImage: "checkmark") }
            else { Text(name) }
          }
        }
      }
      Toggle(s.l("慢速示范 · 60 BPM", "Slow playback · 60 BPM"), isOn: Binding(
        get: { lesson.slow }, set: { value in
          s.pausePractice()
          s.practice?.slow = value
        }))
      Toggle(s.l("相邻音间隔提示", "Note timing hints"), isOn: Binding(
        get: { lesson.timingEnabled }, set: { s.practice?.timingEnabled = $0 }))
      Toggle(s.l("本机自动提示", "Automatic hints · on device"), isOn: Binding(
        get: { lesson.adaptive }, set: { value in
          s.practice?.hideHint()
          s.practice?.adaptive = value
        }))
    } label: {
      let length = s.l("\(lesson.length) 个音", "\(lesson.length) notes")
      face("\(length) · \(Int(lesson.bpm)) BPM", "slider.horizontal.3", false, 29)
    }.fixedSize().accessibilityLabel(s.l("乐句长度、速度、间隔和音高提示", "Length, tempo, timing and pitch hints"))
  }
  private func slot(_ i: Int) -> some View {
    let current = playing ? lesson.beat == i : lesson.next != nil && i == lesson.matched
    let done = i < lesson.matched && lesson.ending == .listening
    let editing = lesson.ending != .listening
    let note: Int? = {
      if playing && lesson.beat == i { return lesson.illuminated }
      if editing && lesson.playback == .original { return lesson.pitches[i] }
      if editing && i == lesson.length - 1 { return lesson.answer?[i] }
      if done || editing { return lesson.pitches[i] }
      return current && lesson.hint == .note ? lesson.next : nil
    }()
    let rest = i == lesson.length - 1 && lesson.ending == .rest && lesson.playback != .original
    let label = note.map(pitch) ?? (rest ? s.l("休止", "Rest") : "·")
    return VStack(spacing: 4) {
      if done {
        Image(systemName: "checkmark.circle.fill").foregroundStyle(skin.accent)
      } else {
        Text("\(i + 1)").font(.caption.bold()).foregroundStyle(.secondary)
      }
      Text(label).font(.system(size: 19, weight: .bold, design: .rounded))
        .lineLimit(1).minimumScaleFactor(0.72)
    }.frame(maxWidth: 86, minHeight: 59)
      .background(skin.isLight ? skin.surface : Color.black.opacity(0.32), in: RoundedRectangle(cornerRadius: 10))
      .overlay {
        RoundedRectangle(cornerRadius: 10).strokeBorder(
          current ? skin.accent : Color.clear, lineWidth: 2)
      }
      .motion3(done)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(s.l("第 \(i + 1) 音", "Note \(i + 1)"))
      .accessibilityValue(done ? s.l("\(label)，已弹对", "\(label), matched") : label)
  }
  private var controls: some View {
    HStack(spacing: 6) {
      if playing {
        pad(s.l("停止", "Stop"), "stop.fill", true) { s.pausePractice() }
      } else if lesson.answer != nil {
        pad(s.l("A 原句", "A Original"), "play.fill") { s.hearPhrase(.original) }
        pad(s.l("B 答句", "B My ending"), "play.fill", true) { s.hearPhrase(.answer) }
      } else {
        pad(s.l("示范", "Listen"), "play.fill", true) { s.hearPhrase(.original) }
        if lesson.next != nil {
          if lesson.hint != .note {
            pad(s.l("提示", "Hint"), "lightbulb") { s.practice?.requestHint() }
          }
          if lesson.hint != nil {
            pad(s.l("隐藏", "Hide"), "eye.slash") { s.practice?.hideHint() }
          }
        }
      }
    }
  }
  private var editing: some View {
    HStack(spacing: 6) {
      pad(s.l("重试", "Retry"), "arrow.counterclockwise") {
        s.pausePractice()
        s.practice?.reset()
      }
      Menu {
        Button(s.l("自己弹最后一音", "Play the last note")) {
          s.pausePractice()
          s.practice?.rewrite()
        }
        Button(s.l("最后一拍休止", "Rest on the last beat")) {
          s.pausePractice()
          s.practice?.rewrite(rest: true)
        }
      } label: {
        face(s.l("改结尾", "Ending"), "pencil", lesson.ending != .listening, 32)
      }.fixedSize()
      if lesson.answer != nil {
        pad(s.l("导出 MIDI", "Export MIDI"), "", false) { s.exportAnswer() }
      }
    }.disabled(playing)
  }
  var body: some View {
    VStack(spacing: 10) {
      HStack {
        pad(backTitle, "chevron.left", false, 29) {
          if lesson.hasUnexportedEnding {
            s.pausePractice()
            confirmLeave = true
          } else { s.closePractice() }
        }
        .accessibilityIdentifier("practice.back")
        .confirmationDialog(s.l("离开前保留你的结尾？", "Keep your ending before leaving?"),
          isPresented: $confirmLeave, titleVisibility: .visible) {
          Button(s.l("导出 MIDI", "Export MIDI")) { s.exportAnswer() }
          Button(s.l("放弃结尾并返回", "Discard ending and leave"), role: .destructive) {
            s.closePractice(discardEnding: true)
          }
          Button(s.l("继续练习", "Keep practicing"), role: .cancel) {}
        }
        Spacer()
        settings
      }
      Text(s.l("玉阶听泉 · 练一句", "Jade Steps · Ear practice"))
        .font(.system(size: 20, weight: .bold, design: skin.heading))
        .foregroundStyle(skin.accent).accessibilityAddTraits(.isHeader)
      HStack(spacing: 7) { ForEach(0..<lesson.length, id: \.self) { slot($0) } }
      Text(status).font(.callout).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
        .contentTransition(.opacity).motion3(lesson.hint)
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 9) { controls; editing }.fixedSize().frame(minWidth: 520)
        VStack(spacing: 7) { controls; editing }
      }
      HStack(spacing: 7) {
        pad(lesson.high ? s.l("回到原八度", "Lower octave") : s.l("高八度挑战", "Octave up"),
          "arrow.up.arrow.down", lesson.high, 28) {
          s.pausePractice()
          s.practice?.reset(high: !lesson.high)
        }.disabled(playing)
        Text(s.l("仅本机 · 不录音", "On device · No recording")).font(.caption).foregroundStyle(.secondary)
      }
    }.padding(.horizontal, 5).padding(.vertical, 6)
  }
}

/// Virtual children give the Canvas operable semantics without intercepting
/// touch, drag or multi-finger events from the existing PlaySurface.
struct AccessiblePiano3: View {
  @ObservedObject var s: Studio
  let zones: [Zone]
  let mapping: [Int: String]
  static func label(_ n: Int, key: String?, english: Bool) -> String {
    let name = CandyScale.names[CandyScale.step(n)]
    let degree = black(n) ? (english ? name + " sharp" : "升" + name) : name
    let alias = key?.replacingOccurrences(of: "/", with: english ? " or " : " 或 ")
    return pitch(n) + ", " + degree + (alias.map { (english ? ", key " : "，电脑键 ") + $0 } ?? "")
  }
  var body: some View {
    ZStack(alignment: .topLeading) {
      ForEach(zones.indices, id: \.self) { index in
        let zone = zones[index]
        let n = zone.n
        let r = zone.rect
        let name = Self.label(n, key: mapping[n], english: s.enMode)
        let canAnswer = s.practice?.next != nil || s.practice?.ending == .choosing
        let key = Button(name) { s.previewKey(n) }
          .frame(width: r.width, height: black(n) ? r.height : r.height * 0.39)
          .position(x: r.midX, y: black(n) ? r.midY : r.maxY - r.height * 0.195)
          .accessibilityLabel(name)
          .accessibilityHint(canAnswer
            ? s.l("双击试音，上下轻扫选择作为回答。", "Double-tap to preview. Swipe up or down to choose Play as my answer.")
            : s.l("短暂试音，不录入", "Preview briefly without recording"))
          .accessibilitySortPriority(Double(108 - n))
          .disabled(s.practice?.playback != nil)
        if canAnswer {
          key.accessibilityAction(named: Text(s.l("作为回答", "Play as my answer"))) {
            s.previewKey(n, answer: true)
          }
        } else {
          key
        }
      }
    }
  }
}
