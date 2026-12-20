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

/// All assessments compare a real edit against the immutable exercise, never the user's desk.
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

  /// A checkmark is earned once. Undoing a note can still reopen the gap.
  struct Assessment {
    private(set) var placement = Placement.waiting
    private(set) var passed = false
    private var earned = false

    /// Returns true only when the parent should record completion.
    mutating func update(_ attempt: LessonAttempt3, in desk: Desk3) -> Bool {
      if attempt.lesson == .place {
        placement = attempt.placement(in: desk.score)
        passed = placement == .filled
      } else if !passed {
        passed = attempt.achieved(in: desk)
      }
      guard passed && !earned else { return false }
      earned = true
      return true
    }
  }

  func achieved(in d: Desk3) -> Bool {
    let s = d.score
    guard s.id == baseline.id, s.parts.count >= 2, s.parts[0].id == baseline.parts[0].id,
      s.parts[1].id == baseline.parts[1].id, let bar = s.bars.first else { return false }
    let piano = s.parts[0], guitar = s.parts[1]
    switch lesson {
    case .listen: return d.playing && d.at >= baseline.clock.start(of: 1)
    case .select: return d.focus == guitar.id && guitar.solo && !guitar.mute && !piano.solo
    case .place: return placement(in: s) == .filled
    case .undo: return s == baseline && d.canRedo
    case .mix: return guitar.volume < baseline.parts[1].volume
    case .pan: return guitar.pan > 0 && piano.pan == 0
    case .tempo: return bar.bpm < 100 && bar.endBPM < 100
    case .automation: return !(piano.curves["volume"] ?? []).isEmpty
    case .tone: return piano.piano != baseline.parts[0].piano
    case .reverb: return piano.sendA != baseline.parts[0].sendA
    case .pedals:
      let rig = guitar.rig, before = baseline.parts[1].rig
      return before.pedals.contains { old in
        rig.pedals.contains { $0.id == old.id && $0.values != old.values }
      }
    case .compare: return !guitar.rigCues.isEmpty && piano == baseline.parts[0]
    case .strudel: return s.parts.count == 3 && s.strudelOriginal != nil && s.parts.dropFirst(2).contains { !$0.notes.isEmpty }
    case .record: return s.parts.count == 3 && s.strudelOriginal == nil && !s.parts[2].notes.isEmpty
    case .plugins:
      guard let candidate = try? ArrangementHost3.plan(ArrangementPlugin3.example(), source: baseline,
        scope: scope(d.revision)) else { return false }
      return s == candidate.score
    case .master: return s.master.gainDB < baseline.master.gainDB
    }
  }
}
