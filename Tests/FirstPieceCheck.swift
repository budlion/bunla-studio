import SwiftUI

extension IdeasCheck {
  static func firstPieceChecks(snapshots: Bool) throws {
    let root = URL(filePath: FileManager.default.currentDirectoryPath)
      .appending(path: "first-piece-" + UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    let folder = root.appending(path: "Piano practice · 100%")
    let library = PracticeLibrary3(vault: Vault3(folder))
    let userVault = Vault3(root.appending(path: "personal"))
    let session = DuetSession3()
    let user = Desk3(vault: userVault)
    let initial = user.score, base = user.controlRevision
    let lang = StudioLanguage.shared.english
    defer { StudioLanguage.shared.english = lang }
    StudioLanguage.shared.english = true
    try check(user.startsFresh && !user.canUndo && session.piece.noteCount == 3,
      "new workspace offers a duet with an open third beat")
    session.change(.advance)
    session.change(.pick(.sol))
    try check(!session.canUndo && session.draft.step == .call, "unanswered and unavailable choices cannot advance")
    session.change(.pick(.doNote))
    let exitGuard = PracticeGuard3()
    let sample = LessonAttempt3(.place)
    exitGuard.begin(sample.baseline)
    let scratch = sample.desk()
    scratch.change { $0.notes.append(Tone3(pitch: 60, start: 2, duration: 0.5)) }
    let edited = scratch.score
    exitGuard.edit(edited, baseline: sample.baseline)
    try check(exitGuard.changed == edited, "a new answer requires an exit choice")
    scratch.history(false)
    exitGuard.edit(scratch.score, baseline: sample.baseline)
    try check(exitGuard.changed == nil, "undo to the initial score clears the exit prompt")
    exitGuard.kept(edited, baseline: sample.baseline)
    exitGuard.edit(edited, baseline: sample.baseline)
    try check(exitGuard.changed == nil, "a saved answer is safe to leave")
    exitGuard.begin(LessonAttempt3(.record).baseline)
    exitGuard.edit(edited, baseline: sample.baseline)
    try check(exitGuard.changed == nil, "a delayed update cannot capture a later lesson")
    var unfinished = session.draft
    unfinished.apply(.advance)
    try check(unfinished.wholePiece.parts.count == 2 && unfinished.wholePiece.parts[0].notes.count == 4,
      "saving from a reply retains the call")
    let stale = session.commands(active: { true }, stop: {})
    session.change(.pick(.fa))
    stale.step(false)
    try check(session.draft.call == .fa, "older duet menu cannot undo a newer answer")
    let disabled = session.commands(active: { false }, stop: {})
    disabled.step(false)
    try check(session.draft.call == .fa, "closed duet refuses its menu shortcut")
    session.commands(active: { true }, stop: {}).step(false)
    try check(session.draft.call == .doNote && session.canRedo, "undo restores first melodic choice")
    session.commands(active: { true }, stop: {}).step(true)
    try check(session.draft.call == .fa && !session.canRedo, "redo restores Fa without touching the arrangement")
    let original = session.draft.score(original: true)
    try check(original.parts[0].notes.map(\.pitch) == [60,64,67] && original.parts[0].notes.map(\.start) == [0,1,3],
      "listening to the original keeps beat three open")
    session.change(.advance)
    session.change(.pick(.rest))
    session.change(.advance)
    let duet = session.piece
    try check(duet.parts.map(\.instrument) == [0,7] && duet.parts[1].notes.map(\.start) == [4,5,6]
      && duet.parts[0].notes.map(\.pitch) == [60,64,65,67] && duet.duration == 4.8 && session.needsSave,
      "a deliberate final rest produces a complete two-bar duet")
    try library.keep(duet, title: duet.title)
    session.markSaved(session.draft)
    let copies = library.vault.versions()
    try check(copies.count == 1 && !session.needsSave && !Files3.exists(userVault.current)
      && user.score == initial && user.controlRevision == base && !user.canUndo,
      "keeping a practice copy writes neither the production project nor its history")
    guard let file = copies.first else { throw Failure.invalid }
    let copy = try library.read(file)
    try check(copy.id != duet.id && copy.parts == duet.parts && copy.bars == duet.bars,
      "saved copy reopens with a fresh project identity and intact music")
    let other = PracticeLibrary3(vault: Vault3(root.appending(path: "Piano practice · 100% backup")))
    try rejects("a sibling library cannot claim this copy") { _ = try other.read(file) }
    let hinted = PracticeLibrary3(vault: Vault3(root.appending(path: "Piano practice · 100%",
      directoryHint: .isDirectory)))
    let sameCopy = try hinted.read(file)
    try check(sameCopy.parts == copy.parts, "directory hints do not change the practice folder")
    let small = PracticeLibrary3(vault: Vault3(folder, byteLimit: 12))
    try rejects("failed save is visible") { try small.keep(duet, title: "Any title") }
    let recovered = try library.read(file)
    try check(library.vault.versions() == copies && recovered.parts == duet.parts,
      "failed write retains the last valid practice copy")
    let score = try Render3.render(copy)
    try check(score.peakDB.isFinite && score.peakDB > -70, "reopened duet renders non-silent native audio")
    session.change(.swap)
    try check(session.piece.parts.map(\.instrument) == [0,0] && session.needsSave, "two pianos retain the saved guzheng version")
    session.discardChanges()
    try check(!session.needsSave && !session.canUndo && session.draft.guzheng, "discard restores the last saved duet")
    session.change(.revise)
    session.change(.pick(.doNote))
    session.change(.advance)
    try check(session.piece.parts[1].notes.last?.pitch == 60 && session.piece.parts[1].notes.last?.start == 7,
      "change ending affects the last beat of the reply")
    session.change(.restart)
    try check(session.draft == Duet3() && session.canUndo, "restart can be undone")
    session.commands(active: { true }, stop: {}).step(false)
    for first in Duet3().choices {
      var a = Duet3()
      a.apply(.pick(first))
      a.apply(.advance)
      for second in a.choices {
        var b = a
        b.apply(.pick(second))
        b.apply(.advance)
        for _ in 0..<2 {
          let test = try b.score().checked()
          let roundTrip = try Opus.read(test.data3())
          try check(test == roundTrip && test.noteCount == 8 - (first == .rest ? 1 : 0) - (second == .rest ? 1 : 0),
            "duet JSON round trip \(first.label) / \(second.label) / \(test.parts[1].instrument)")
          b.apply(.swap)
        }
      }
    }
    for lesson in Lesson3.allCases {
      try library.keep(LessonAttempt3(lesson).baseline, title: lesson.title)
    }
    try check(library.vault.versions().count == 17, "each lesson can save a separate copy in the same library")
    user.openPracticeCopy(copy, expected: UUID())
    try check(user.score == initial && !user.error.isEmpty && userVault.versions().isEmpty,
      "stale handoff cannot archive or replace the active project")
    user.error = ""
    user.openPracticeCopy(copy, expected: base)
    try spin { user.controlRevision != base || !user.error.isEmpty }
    try check(user.error.isEmpty && user.score.parts == copy.parts && userVault.versions().count == 1,
      "confirmed open archives the previous score and installs a copy")
    user.history(false)
    try check(user.score == initial && user.canRedo, "one undo restores the original production score")
    user.history(true)
    try check(user.score.parts == copy.parts, "redo restores the duet")
    user.save(now: true)
    try check(!Desk3(vault: userVault).startsFresh, "restored work bypasses the first-use invitation")
    let broken = Desk3(vault: Vault3(root.appending(path: "broken"), byteLimit: 10))
    let before = broken.score
    broken.openPracticeCopy(copy, expected: broken.controlRevision)
    try spin { !broken.error.isEmpty }
    try check(broken.score == before && !broken.canUndo, "failed project archive prevents switching away from current work")
    guard snapshots else { return }
    try snapshot("Learn-Invitation", StudioView3(s: Studio(restore: false), d: Desk3(vault: Vault3(root.appending(path: "new")))), 1180, 760)
    try snapshot("Learn-Duet", LearningPath3(device: "", firstDuet: true), 780, 602)
    try snapshot("Learn-Pair", DuetView3(session: session, device: "", open: nil).padding(), 760, 598)
    StudioLanguage.shared.english = false
    try snapshot("Learn-Duet-ZH", DuetView3(session: session, device: "", open: nil).padding(), 350, 720)
    try snapshot("Learn-Index-ZH", LearningPath3(device: "", close: {}, openEarPractice: {}, openPiece: { _ in })
      .environment(\.practiceLibrary3, library), 372, 728)
  }
}
