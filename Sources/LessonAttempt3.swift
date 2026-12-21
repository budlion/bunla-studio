import Foundation

/// Stable lesson IDs survive reordering. No project contents, device names or audio are retained.
struct LearningProgress3 {
  var completed: Set<Lesson3>
  init(_ stored: String) {
    completed = Set(stored.split(separator: ",").compactMap { Lesson3(rawValue: String($0)) })
  }
  var storage: String { Lesson3.allCases.filter(completed.contains).map { $0.rawValue }.joined(separator: ",") }
  var next: Lesson3? { Lesson3.allCases.first { !completed.contains($0) } }
}

/// Listening and editing take place on a private copy of the immutable exercise.
struct LessonAttempt3 {
  let lesson: Lesson3
  let baseline: Opus

  init(_ lesson: Lesson3) {
    self.lesson = lesson
    var score = Opus()
    score.title = tr("练习 · 四小节", "Four-bar practice")
    score.bars = ["C", "Am", "F", "G"].map { Bar3(bpm: 100, endBPM: 100, label: $0) }
    var piano = Part3(name: tr("钢琴", "Piano"), instrument: 0)
    var guitar = Part3(name: tr("吉他", "Guitar"), instrument: 1)
    guitar.rig = .nylon
    guitar.volume = 0.7
    // Beat three is left open for a learner's answer.
    for (beat, pitch) in [60,64,0,67,69,67,64,60,65,69,67,65,62,67,71,72].enumerated() where pitch > 0 {
      piano.notes.append(Tone3(pitch: pitch, start: Double(beat), duration: 0.8,
        velocity: beat.isMultiple(of: 4) ? 86 : 70))
    }
    for (beat, pitch) in [48,55,57,52,53,60,55,50].enumerated() {
      guitar.notes.append(Tone3(pitch: pitch, start: Double(beat * 2), duration: 1.6, velocity: 75))
    }
    score.parts = [piano, guitar]
    baseline = score
  }

  func desk(device: String = "") -> Desk3 {
    let scratch = Desk3(exercise: baseline)
    scratch.device = device
    if lesson == .undo {
      scratch.change { $0.notes.append(Tone3(pitch: 61, start: 2, duration: 0.5)) }
    }
    if [.pedals, .compare, .mix, .pan].contains(lesson) { scratch.focus = baseline.parts[1].id }
    return scratch
  }

  func scope(_ revision: UUID) throws -> Selection3 {
    try Selection3(baseline, base: revision.uuidString, first: 0, count: 4, tracks: [baseline.parts[0].id])
  }

  enum Placement {
    case waiting, originalChanged, wrongBar, wrongBeat, filled

    var feedback: String? {
      switch self {
      case .waiting, .filled: return nil
      case .originalChanged:
        return tr("原来的音变了。先撤销，或点「重来」。", "An original note changed. Try Undo or Restart.")
      case .wrongBar:
        return tr("小节不对。试试第 1 小节第 3 拍。", "Try a different bar. Aim for beat 3 of bar 1.")
      case .wrongBeat:
        return tr("小节对了。让新音从第 3 拍开始。", "Right bar. Start your note on beat 3.")
      }
    }
  }

  private func placement(in score: Opus) -> Placement {
    guard score.id == baseline.id, score.parts.count >= baseline.parts.count else { return .waiting }
    for (original, part) in zip(baseline.parts, score.parts) {
      guard original.id == part.id, original.notes.allSatisfy({ part.notes.contains($0) })
      else { return .originalChanged }
    }
    let ids = Set(baseline.parts[0].notes.map(\.id))
    var result = Placement.waiting
    for note in score.parts[0].notes where !ids.contains(note.id) {
      // The exercise is in 4/4. Any subdivision of beat three fills the gap.
      if (2.0..<3.0).contains(note.start) { return .filled }
      if note.start < 4 { result = .wrongBeat }
      else if result == .waiting { result = .wrongBar }
    }
    return result
  }

  /// The shortcut uses the same score and command history as the note grid.
  func addAnswer(_ pitch: Int, in desk: Desk3) {
    guard lesson == .place, desk.score.id == baseline.id, desk.focus == baseline.parts[0].id,
      pitch == 60 || pitch == 62 else { return }
    switch placement(in: desk.score) {
    case .waiting, .wrongBeat, .wrongBar:
      desk.change { $0.notes.append(Tone3(pitch: pitch, start: 2, duration: 0.8, velocity: 70)) }
    case .originalChanged, .filled: break
    }
  }

  /// A checkmark is earned once. The current result follows edits, Undo and Redo.
  struct Assessment {
    private(set) var placement = Placement.waiting
    private(set) var passed = false
    private(set) var earned = false
    private var originalRevision: UUID?
    private var chosenVariation: Opus?
    private var heard: Opus?

    enum Choice { case original, variation }

    /// Both choices require a complete audition of this exercise at its current revision.
    /// Choosing the original is a listening decision and consumes no undo step.
    mutating func choose(_ choice: Choice, for attempt: LessonAttempt3, in desk: Desk3,
      candidate: Candidate3, auditioned: String?) throws -> Bool {
      guard attempt.lesson == .plugins, desk.score == attempt.baseline,
        let auditioned, auditioned == candidate.id,
        candidate.selection == (try attempt.scope(desk.revision)),
        candidate.score == (try attempt.variation(desk.revision)) else {
        throw OpusError(tr("请用当前练习曲重新生成变奏，完整试听后再选择。",
          "Prepare the variation again and listen in full before choosing."))
      }
      switch choice {
      case .original:
        originalRevision = desk.revision
      case .variation:
        try desk.adopt(candidate, auditioned: auditioned)
        guard desk.score == candidate.score else { throw OpusError(desk.error) }
        chosenVariation = candidate.score
      }
      return update(attempt, in: desk)
    }

    /// Returns true only when the parent should record completion.
    mutating func update(_ attempt: LessonAttempt3, in desk: Desk3) -> Bool {
      switch attempt.lesson {
      case .place:
        placement = attempt.placement(in: desk.score)
        passed = placement == .filled
      case .listen:
        // Stopping playback does not undo a bar already heard.
        passed = passed || attempt.achieved(in: desk)
      case .select, .tone:
        let ready = attempt.achieved(in: desk)
        if ready && desk.playing && desk.at >= attempt.baseline.clock.start(of: 1) {
          heard = desk.score
        }
        passed = ready && heard == desk.score
      case .plugins:
        if originalRevision != desk.revision { originalRevision = nil }
        passed = (originalRevision != nil && desk.score == attempt.baseline) || chosenVariation == desk.score
      default:
        passed = attempt.achieved(in: desk)
      }
      guard passed && !earned else { return false }
      earned = true
      return true
    }
  }

  private func variation(_ revision: UUID) throws -> Opus {
    try ArrangementHost3.plan(ArrangementPlugin3.example(), source: baseline,
      scope: scope(revision)).score
  }

  func achieved(in d: Desk3) -> Bool {
    let s = d.score
    guard s.id == baseline.id, s.parts.count >= 2, s.parts[0].id == baseline.parts[0].id,
      s.parts[1].id == baseline.parts[1].id, let bar = s.bars.first else { return false }
    let piano = s.parts[0], guitar = s.parts[1]
    switch lesson {
    case .listen: return d.playing && d.at >= baseline.clock.start(of: 1)
    case .select: return guitar.solo && !guitar.mute && !piano.solo
    case .place: return placement(in: s) == .filled
    case .undo: return s == baseline && d.canRedo
    case .mix: return guitar.volume < baseline.parts[1].volume
    case .pan: return guitar.pan > 0 && piano.pan == 0
    case .tempo: return bar.bpm < 100 && bar.endBPM < 100
    case .automation:
      let points = piano.curves["volume"] ?? []
      guard let first = points.first else { return false }
      return points.contains { $0.beat != first.beat && $0.value != first.value }
    case .tone: return piano.piano != baseline.parts[0].piano
    case .reverb: return piano.sendA != baseline.parts[0].sendA
    case .pedals:
      let rig = guitar.rig, before = baseline.parts[1].rig
      return before.pedals.contains { old in
        rig.pedals.contains { $0.id == old.id && $0.values != old.values }
      }
    case .compare: return !guitar.rigCues.isEmpty && piano == baseline.parts[0]
    case .strudel, .record:
      return (s.strudelOriginal != nil) == (lesson == .strudel) && s.parts.dropFirst(2).contains { !$0.notes.isEmpty }
    case .plugins: return s == (try? variation(d.revision))
    case .master: return s.master.gainDB < baseline.master.gainDB
    }
  }
}
