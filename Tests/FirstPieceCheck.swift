import SwiftUI

extension IdeasCheck {
  /// The normal suite uses a synthetic score. The focused host also accepts
  /// the original teaching file, wherever the musician has named or kept it.
  static func firstSongChecks(file: URL? = nil, snapshots: Bool = false) throws {
    let root = URL(filePath: FileManager.default.currentDirectoryPath)
      .appending(path: "first-song-" + UUID().uuidString)
    let domain = "studio.first-song.test." + UUID().uuidString
    let preferences = UserDefaults(suiteName: domain)!
    let language = StudioLanguage.shared.english
    defer {
      StudioLanguage.shared.english = language
      preferences.removePersistentDomain(forName: domain)
      try? FileManager.default.removeItem(at: root)
    }
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    let id = UUID(uuidString: "82668036-AC22-4E4D-9807-0D1300612D1A")!
    var first = Opus()
    first.id = id
    first.title = "我的第一首歌 · 练习底稿"
    if let file { first = try Opus.read(Files3.read(file)) }
    try check(first.id == id && first.bars.count >= 7, "Teaching project identity and answer bar")
    let url = file ?? root.appending(path: "renamed.json")
    if file == nil { try first.data3().write(to: url) }
    var other = first
    other.id = UUID()
    let lookalike = root.appending(path: "First-Song-Studio.json")
    func pick(_ desk: Desk3, _ selected: URL?) {
      desk.request("project")
      desk.importing = false
      if let selected { desk.load(selected) }
    }
    let desk = Desk3(vault: nil, preferences: preferences)
    let original = desk.score
    pick(desk, nil)
    try check(desk.firstSong.step == nil && desk.score == original, "Cancelled picker has no guide")
    try Data("{\"id\":\"\(id.uuidString)\"}".utf8).write(to: lookalike)
    pick(desk, lookalike)
    try check(!desk.error.isEmpty && desk.firstSong.step == nil && desk.score == original,
      "Invalid JSON with a matching ID has no guide")
    desk.error = ""
    try other.data3().write(to: lookalike)
    pick(desk, lookalike)
    try check(desk.score == other && desk.firstSong.step == nil, "Neither filename nor title activates hints")
    desk.replaceProject(first)
    try check(desk.score == first && desk.firstSong.step == nil, "Restoring a version skips the guide")
    let revision = desk.controlRevision
    pick(desk, url)
    try check(desk.firstSong.step == .question && !desk.firstSong.presented && desk.controlRevision == revision,
      "Explicit open of identical music can offer a hint without an edit")
    desk.history(false)
    desk.history(true)
    try check(desk.score == first && desk.firstSong.step == nil, "Undo clears pending hints and redo never opens them")

    let failed = Desk3(vault: Vault3(root.appending(path: "full"), byteLimit: 1), preferences: preferences)
    pick(failed, url)
    try spin { !failed.error.isEmpty }
    try check(failed.firstSong.step == nil && !failed.canUndo, "Failed prior archive has no guide")
    let vault = Vault3(root.appending(path: "desk"))
    let active = Desk3(vault: vault, preferences: preferences)
    let guide = active.firstSong
    pick(active, url)
    try check(guide.step == nil, "No hint before the old score is safely archived")
    active.update { $0.title = "Keep my edit" }
    try spin { active.versions.count == 1 }
    try check(guide.step == nil && active.score.title == "Keep my edit", "Stale completion cannot start a guide")
    pick(active, url)
    pick(active, nil)
    try spin { active.versions.count == 2 }
    try check(guide.step == nil && active.score.title == "Keep my edit", "A newer picker supersedes a queued open")
    pick(active, url)
    try spin { active.score.id == id }
    try check(active.score == first && guide.step == .question && !guide.presented,
      "Only successful explicit open offers the first step")
    active.save(now: true)
    let restored = Desk3(vault: vault, preferences: preferences)
    try check(restored.score == first && restored.firstSong.step == nil, "Autosave restore is not a file open")
    pick(restored, url)
    try check(restored.firstSong.step == .question, "A pending guide has not consumed the local preference")

    let host = Studio(restore: false, preferences: preferences)
    host.desk = active
    let view = StudioView3(s: host, d: active)
    let before = active.controlRevision
    if snapshots {
      host.enMode = false
      try snapshot("First-Song-Hidden", view.environment(\.scenePhase, .background), 960, 660)
      try check(!guide.presented, "An inactive Studio cannot mark the guide seen")
      try snapshot("First-Song-1-ZH", view.environment(\.scenePhase, .active), 1180, 760)
    } else { guide.appeared() }
    try check(guide.presented && !active.modal && view.canNavigate && !host.rec && !active.playing,
      "Visible guide leaves editing, playback and recording under user control")
    restored.firstSong.appeared()
    try check(restored.firstSong.step == nil, "A second scene cannot claim the same guide")
    let origin = active.at, focus = active.focus
    active.playing = true
    view.jumpToFirstSongBar(.question)
    try check(active.playing && active.at == origin, "The guide cannot interrupt playback")
    active.playing = false
    host.rec = true
    view.jumpToFirstSongBar(.question)
    try check(host.rec && active.at == origin, "The guide cannot interrupt recording")
    host.rec = false
    active.sheet = .tools
    view.jumpToFirstSongBar(.question)
    try check(active.sheet == .tools && active.at == origin, "The guide cannot seek behind a modal")
    active.sheet = nil
    view.jumpToFirstSongBar(.question)
    try check(active.bar == 2 && active.focus == focus, "Explicit jump goes to bar three without changing tracks")
    guide.advance()
    guide.appeared()
    try check(guide.step == .answer && active.bar == 2, "Advancing and returning retain the current position")
    if snapshots {
      host.enMode = true
      try snapshot("First-Song-2-EN", view.environment(\.scenePhase, .active), 410, 700)
    }
    guide.back()
    try check(guide.step == .question, "Previous returns to the question")
    guide.advance()
    view.jumpToFirstSongBar(.answer)
    view.jumpToFirstSongBar(.question)
    try check(active.bar == 6, "Bar seven is reachable and a stale question cannot seek back")
    guide.advance()
    try check(guide.step == .ending && active.bar == 6 && active.controlRevision == before && active.score == first,
      "All three hints preserve the score and history")
    if snapshots {
      try snapshot("First-Song-3-EN", view.environment(\.scenePhase, .active), 812, 375)
    }
    active.update { $0.title = "My ending" }
    let edited = active.score, token = active.controlRevision
    try check(guide.step == .ending, "Ordinary edits keep the current hint")
    guide.advance()
    try check(guide.step == nil && active.bar == 6 && active.score == edited && active.controlRevision == token,
      "Done keeps the same edited project")
    active.save(now: true)
    pick(desk, url)
    try check(desk.firstSong.step == nil, "A fresh desk respects the seen hint after reopening")
    preferences.removePersistentDomain(forName: domain)
    pick(desk, url)
    desk.firstSong.appeared()
    desk.firstSong.advance()
    desk.update { $0.bars = Array($0.bars.prefix(4)) }
    let shortened = StudioView3(s: host, d: desk)
    let oldPosition = desk.at, oldRevision = desk.controlRevision
    shortened.jumpToFirstSongBar(.answer)
    try check(shortened.firstSongBar(.answer) == nil && desk.at == oldPosition,
      "A shortened project offers no out-of-bounds jump")
    desk.firstSong.dismiss()
    try check(desk.controlRevision == oldRevision && desk.at == oldPosition,
      "Early close preserves edits and position")
    pick(desk, url)
    try check(desk.firstSong.step == nil && desk.score == first, "Early close is also remembered on reopen")
  }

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
