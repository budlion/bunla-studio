import SwiftUI

extension IdeasCheck {
  private static func checkPlacement(_ task: LessonAttempt3, _ d: Desk3) throws {
    var assessment = LessonAttempt3.Assessment()
    var completions = 0
    func add(_ pitch: Int, at start: Double) {
      d.change { $0.notes.append(Tone3(pitch: pitch, start: start, duration: 0.5)) }
    }
    func expect(_ result: LessonAttempt3.Placement, _ reason: String) throws {
      if assessment.update(task, in: d) { completions += 1 }
      try check(d.error.isEmpty && assessment.placement == result
        && assessment.passed == (result == .filled) && task.achieved(in: d) == assessment.passed, reason)
    }

    let previous = LearningProgress3("listen,select,place")
    try check(previous.storage == "listen,select,place" && previous.next == .tone,
      "historical completion of Add a note still counts")
    try expect(.waiting, "a fresh exercise starts with an open third beat")
    for pitch in [60, 62] {
      let scratch = task.desk()
      task.addAnswer(pitch, in: scratch)
      task.addAnswer(pitch, in: scratch)
      let note = scratch.part.notes.last
      try check(task.achieved(in: scratch) && note?.start == 2 && note?.pitch == pitch && scratch.undo.count == 1,
        "one accessible beat-three answer at pitch \(pitch), even after a double tap")
      scratch.history(false)
      try check(scratch.score == task.baseline, "one undo removes the shortcut answer")
    }
    for start in [0.0, 1.75, 3.0] {
      add(62, at: start)
      try expect(.wrongBeat, "a note starting at \(start) does not fill beat three")
      d.history(false)
    }
    add(62, at: 2.5)
    try expect(.filled, "D4 halfway through beat three is valid")
    d.update { $0.parts[1].notes[0].velocity = 81 }
    try expect(.originalChanged, "the original guitar part must also be intact")
    d.history(false)
    d.change { $0.notes[0].start = 2 }
    try expect(.originalChanged, "moving an original note invalidates an otherwise correct answer")
    d.history(false)
    try expect(.filled, "undo restores the complete original part")
    d.change { $0.notes.removeFirst() }
    try expect(.originalChanged, "deleting an original note invalidates the answer")
    let damaged = d.score
    task.addAnswer(60, in: d)
    try check(d.score == damaged, "the shortcut cannot cover up a missing original note")
    d.history(false)
    d.history(false)
    try expect(.waiting, "undoing the answer clears the current result")

    add(60, at: 6)
    try expect(.wrongBar, "wrong bar does not count")
    add(60, at: 2)
    try expect(.filled, "C4 at the start of beat three corrects a wrong bar")
    d.history(false)
    try expect(.wrongBar, "undo restores feedback on the remaining note")
    d.history(true)
    try expect(.filled, "redo restores the answer")
    try check(completions == 1, "corrections, undo and redo award completion only once")
  }

  private static func checkOriginal(_ task: LessonAttempt3) throws {
    let d = task.desk()
    var result = LessonAttempt3.Assessment()
    func plan() throws -> Candidate3 {
      try ArrangementHost3.plan(ArrangementPlugin3.example(), source: d.score, scope: task.scope(d.revision))
    }
    let stale = try plan()
    for choice in [LessonAttempt3.Assessment.Choice.original, .variation] {
      try rejects("no \(choice) without a complete audition") {
        _ = try result.choose(choice, for: task, in: d, candidate: stale, auditioned: nil)
      }
    }
    d.change { $0.notes[0].velocity = 59 }
    d.history(false)
    try rejects("an edit followed by undo invalidates the old audition") {
      _ = try result.choose(.original, for: task, in: d, candidate: stale, auditioned: stale.id)
    }
    let candidate = try plan()
    try rejects("hearing a different version cannot unlock Keep original") {
      _ = try result.choose(.original, for: task, in: d, candidate: candidate, auditioned: stale.id)
    }
    try check(!result.update(task, in: d) && !result.earned && !result.passed, "an unchanged score earns nothing")
    let revision = d.revision, undo = d.undo, redo = d.redo
    try check(try result.choose(.original, for: task, in: d, candidate: candidate, auditioned: candidate.id),
      "an explicit vote for the original earns completion")
    try check(result.passed && d.score == task.baseline && d.revision == revision && d.undo == undo && d.redo == redo,
      "Keep original preserves the entire score and command history")
    try check(!result.update(task, in: d) && result.passed, "the same choice cannot award a second checkmark")
    d.history(true)
    try check(!result.update(task, in: d) && !result.passed && result.earned, "editing invalidates the current choice")
    d.history(false)
    try check(!result.update(task, in: d) && !result.passed, "returning to the baseline is not a new choice")
  }

  static func learningChecks() throws {
    let expected = ["listen", "select", "tone", "tempo", "undo", "place", "record", "mix",
      "pan", "reverb", "automation", "master", "pedals", "compare", "strudel", "plugins"]
    try check(Lesson3.allCases.map(\.id) == expected && Lesson3.allCases.enumerated().allSatisfy {
      $0.element.level == 1 + $0.offset / 4
    }, "four groups of four, from listening to independent musical choices")
    let migrated = LearningProgress3("listen,select,place,undo,mix,pan,tempo,automation,tone,reverb,pedals,compare")
    try check(migrated.completed.count == 12 && migrated.next == .record
      && LearningProgress3(migrated.storage).completed == migrated.completed, "resume earlier progress without losing IDs")
    let progress = LearningProgress3("obsolete,select,listen,listen")
    try check(progress.storage == "listen,select" && progress.next == .tone, "resume across removed or repeated lessons")
    try check(LearningProgress3(Lesson3.allCases.map(\.id).joined(separator: ",")).next == nil, "all lessons complete")
    try check(Lesson3.related(tab: 5, instrument: 1) == .pedals && Lesson3.related(tab: 2, instrument: 0) == .mix,
      "route the current Studio tool to practice")
    let independent = Desk3(vault: nil)
    let original = independent.score, revision = independent.revision
    for lesson in Lesson3.allCases {
      let task = LessonAttempt3(lesson)
      let d = task.desk()
      var result = LessonAttempt3.Assessment()
      _ = try d.score.checked()
      try check(!result.update(task, in: d) && !result.passed && !result.earned, "no initial credit for \(lesson.id)")
      try check(!task.achieved(in: d) && !task.achieved(in: independent), "no automatic pass for \(lesson.id)")
      switch lesson {
      case .listen:
        d.at = 4
        try check(!task.achieved(in: d), "seeking alone does not count as playback")
        d.playing = true
      case .select:
        d.focus = d.score.parts[1].id
        d.update { $0.parts[0].solo = true; $0.parts[1].solo = true }
        try check(!task.achieved(in: d), "soloing both is not isolating guitar")
        d.update { $0.parts[0].solo = false }
      case .place: try checkPlacement(task, d)
      case .undo: d.history(false)
      case .mix: d.change { $0.volume = 0.55 }
      case .pan:
        d.change { $0.pan = -0.25 }
        try check(!task.achieved(in: d), "panning left does not move guitar right")
        d.change { $0.pan = 0.25 }
      case .tempo: d.update { $0.bars[0].bpm = 90; $0.bars[0].endBPM = 90 }
      case .automation:
        d.change { $0.curves["volume"] = [Knot3(beat: 1, value: 0.45), Knot3(beat: 3, value: 0.45)] }
        try check(!task.achieved(in: d), "a flat volume curve does not shape the phrase")
        d.change { $0.curves["volume"] = [Knot3(beat: 1, value: 0.45), Knot3(beat: 3, value: 0.82)] }
      case .tone: d.change { $0.piano = .felt }
      case .reverb: d.change { $0.sendA = 0.46 }
      case .pedals:
        d.change { $0.rig.output = 0.3 }
        try check(!task.achieved(in: d), "changing master output is not a pedal adjustment")
        d.change { $0.rig.pedals[0].values[0] = 0.72 }
      case .compare:
        let request = RigRequest3(revision: d.revision, track: d.focus, cursor: 0, first: 0, a: 0, b: 2)
        d.install(try request.projects(d.score)[1])
      case .strudel:
        let candidate = try Strudel3.read(Data(#"s("bd ~ sd ~")"#.utf8), cycles: 1, into: d.score)
        let layers = try Strudel3.read(Data(#"stack(note("c4 e4").s("piano"), s("bd ~ sd ~"))"#.utf8),
          cycles: 1, into: d.score)
        d.install(layers)
        try check(d.score.parts.count == 4 && task.achieved(in: d), "a layered Strudel answer counts")
        d.history(false)
        d.install(candidate)
      case .plugins:
        try checkOriginal(task)
        d.change { $0.notes[0].velocity = 56 }
        try check(!task.achieved(in: d), "an arbitrary piano edit is not Chamber Pulse")
        d.history(false)
        let candidate = try ArrangementHost3.plan(ArrangementPlugin3.example(), source: d.score,
          scope: task.scope(d.revision))
        try check(try result.choose(.variation, for: task, in: d, candidate: candidate, auditioned: candidate.id)
          && d.undo.count == 1, "Keep variation is an explicit one-step edit")
      case .record:
        let recorder = try PhraseRecording3(selection: PhraseSelection3(d), instrument: 0, playbackStart: 1)
        recorder.touch(1, pitch: 60, at: recorder.origin)
        let take = try recorder.finish(at: recorder.end)
        try d.insertPhrase(take, auditioned: take.id)
      case .master: d.update { $0.master.gainDB = -3 }
      }
      try check(d.error.isEmpty && task.achieved(in: d), "goal reached \(lesson.id)")
      if lesson == .select || lesson == .tone {
        try check(!result.update(task, in: d) && !result.passed, "editing alone earns no listening credit")
        d.playing = true
        d.at = 3
        try check(!result.update(task, in: d), "wait for the fourth beat to finish")
        d.at = 4
      }
      let credit = result.update(task, in: d)
      try check(credit == (lesson != .plugins) && result.passed && result.earned, "one checkmark for \(lesson.id)")
      if lesson == .listen {
        d.stop()
        try check(!result.update(task, in: d) && result.passed, "stopping playback preserves listening credit")
      } else {
        d.history(lesson == .undo)
        try check(!result.update(task, in: d) && !result.passed && result.earned,
          "history reopens \(lesson.id) without losing earned credit")
        d.history(lesson != .undo)
        try check(!result.update(task, in: d) && result.passed && result.earned,
          "history restores \(lesson.id) without awarding duplicate credit")
      }
      if lesson == .record {
        let recorder = try PhraseRecording3(selection: PhraseSelection3(d), instrument: 0, playbackStart: 1)
        recorder.touch(2, pitch: 64, at: recorder.origin)
        let take = try recorder.finish(at: recorder.end)
        try d.insertPhrase(take, auditioned: take.id)
        try check(!result.update(task, in: d) && result.passed && d.score.parts.count == 4,
          "a second recorded answer keeps the first achievement")
      }
      let retry = LessonAttempt3(lesson)
      try check(!retry.achieved(in: d) && !retry.achieved(in: retry.desk()), "fresh retry \(lesson.id)")
      d.save(version: true, now: true)
      d.stop()
    }
    try check(independent.score == original && independent.revision == revision && independent.undo.isEmpty,
      "practice does not edit the active desk")
  }

  static func learningSnapshots() throws {
    let original = StudioLanguage.shared.english
    defer { StudioLanguage.shared.english = original }
    StudioLanguage.shared.english = true
    try snapshot("Learn-Path", LearningPath3(device: "", openEarPractice: {}), 820, 640)
    StudioLanguage.shared.english = false
    try snapshot("Learn-ZH", LearningPath3(device: "", related: .pan), 670, 620)
    StudioLanguage.shared.english = true
    for lesson in [Lesson3.listen, .place, .mix, .tempo, .automation, .plugins] {
      let view = LessonExercise3(attempt: LessonAttempt3(lesson), device: "", completed: {},
        retry: {}, advance: {}, allDone: false)
      try snapshot("Learn-" + lesson.id, view.padding(), 760, 560)
    }
  }
}
