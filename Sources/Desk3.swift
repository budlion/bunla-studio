import Combine
import Observation
import SwiftUI
import UniformTypeIdentifiers

enum Sheet3: String, Identifiable {
  case capture, take, partImport, sketchImport, insert, rig, board, script, versions, assistant, loop, learn, rigCompare, tools, preferences, strudel, liveScore
  var id: String { rawValue }
}
// Opening a panel must not notify every timeline row, meter and fader.
// SwiftUI tracks only readers of these properties, including focused commands.
@Observable private final class DeskPresentation3 {
  var tab = 0
  var sheet: Sheet3?
  // Command availability only needs the two edges of a render.
  private(set) var rendering = false
  var progress: Double? {
    didSet {
      if (oldValue == nil) != (progress == nil) { rendering = progress != nil }
    }
  }
}

/// Only a completed file open can offer the guide. Keep progress with this
/// desk while visiting Instruments, outside the score, undo stack and vault.
@Observable final class FirstSongGuide3 {
  static let projectID = UUID(uuidString: "82668036-AC22-4E4D-9807-0D1300612D1A")!
  private static let key = "studio.guide.shown." + projectID.uuidString
  enum Step: Int {
    case question = 1, answer, ending
    var bar: Int? {
      switch self {
      case .question: return 3
      case .answer: return 7
      case .ending: return nil
      }
    }
  }
  private let preferences: UserDefaults
  private(set) var step: Step?
  private(set) var presented = false

  init(_ preferences: UserDefaults = .standard) { self.preferences = preferences }

  fileprivate func opened(_ id: UUID) {
    dismiss()
    if id == Self.projectID && !preferences.bool(forKey: Self.key) { step = .question }
  }

  func appeared() {
    guard step != nil, !presented else { return }
    // Another scene may have shown it while this one was covered.
    guard !preferences.bool(forKey: Self.key) else { dismiss(); return }
    preferences.set(true, forKey: Self.key)
    presented = true
  }

  func back() {
    if let step, let previous = Step(rawValue: step.rawValue - 1) { self.step = previous }
  }
  func advance() {
    guard let step else { return }
    if step == .ending { dismiss() } else { self.step = Step(rawValue: step.rawValue + 1) }
  }
  func dismiss() {
    step = nil
    presented = false
  }
}

final class Desk3: ObservableObject {
  @Published private var session: ProjectSession3
  var score: Opus { session.score }
  var revision: UUID { session.scoreRevision }
  var controlRevision: UUID { session.controlRevision }
  var isGrouping: Bool { session.isGrouping }
  var focus: UUID {
    get { session.focus }
    set { session.focus = newValue }
  }
  var at: Double {
    get { session.at }
    set { session.at = newValue }
  }
  var loop: BarLoop3? { session.loop }
  let historyFeedback = HistoryFeedback3()
  let playbackFeedback = PlaybackFeedback3()
  let firstSong: FirstSongGuide3
  private let presentation = DeskPresentation3()
  var tab: Int {
    get { presentation.tab }
    set { if newValue != presentation.tab { presentation.tab = newValue } }
  }
  var sheet: Sheet3? {
    get { presentation.sheet }
    set {
      if newValue != .partImport { incomingPart = nil }
      if newValue != .sketchImport { incomingSketch = nil }
      if newValue != presentation.sheet { presentation.sheet = newValue }
    }
  }
  @Published private(set) var playbackFailure: String?
  @Published var hint = "选择音轨与位置，双击轨名可重命名"
  @Published var error = ""
  // Offline rendering redraws its readout, not the entire arrangement.
  var rendering: Bool { presentation.rendering }
  var progress: Double? {
    get { presentation.progress }
    set { if newValue != presentation.progress { presentation.progress = newValue } }
  }
  @Published var playing = false
  @Published var output = ExportFile3()
  @Published var saving = false
  @Published var importing = false
  @Published var rate = 48000
  @Published var bits = 24
  @Published var wavTail = 0
  @Published var meters = "尚未测量"
  @Published var assetRoot = 60
  @Published var assetVelocity = 127
  @Published var versions = [URL]()
  @Published var storage = [String: Int64]()
  @Published var invitation: Selection3?
  @Published var incomingIdea: Candidate3?
  var inviteDeadline = Date.distantPast
  var kind = "project", filename = ""
  func setLoop(_ next: BarLoop3?) {
    attempt { try commit(.loop(next)) }
  }

  var canUndo: Bool { session.undoAction != nil }
  var canRedo: Bool { session.redoAction != nil }
  var undoTitle: String { tr("撤销", "Undo") + (session.undoAction.map { " " + $0.name } ?? "") }
  var redoTitle: String { tr("重做", "Redo") + (session.redoAction.map { " " + $0.name } ?? "") }
  #if BANDROOM_TESTING
    var undo: [Opus] { session.undo }
    var redo: [Opus] { session.redo }
  #endif

  func beginEdit(_ action: StudioAction3? = nil) { session.begin(action) }
  func endEdit() { session.end() }

  private var pending: DispatchWorkItem?
  private var vault: Vault3?
  private(set) var startsFresh = false
  private var edited = false
  private var render: Task<Void, Never>?
  private var generation = UUID()
  private var cache: Data?
  private var player = Playback3()
  @Published var device = ""
  var part: Part3 { score.parts[index] }
  var index: Int { score.parts.firstIndex { $0.id == focus } ?? 0 }
  var bar: Int { score.clock.bar(at) }
  var modal: Bool { sheet != nil || importing || saving }
  /// A lesson gets an in-memory score with no access to a project vault.
  init(exercise: Opus) {
    session = ProjectSession3(exercise)
    firstSong = FirstSongGuide3()
  }
  init(
    vault: Vault3? = Vault3(URL.applicationSupportDirectory.appending(path: "Bandroom-Studio-3")),
    preferences: UserDefaults = .standard
  ) {
    self.vault = vault
    firstSong = FirstSongGuide3(preferences)
    let restored = vault?.load()
    if let vault {
      startsFresh = restored == nil && !Files3.exists(vault.current) && !Files3.exists(vault.backup)
    }
    let first = restored?.0 ?? (try? Opus.demo()) ?? Opus()
    session = ProjectSession3(first)
    if let restored {
      hint = restored.1
    } else if let vault, Files3.exists(vault.current) {
      error = "会话与备份均无法读取，请从版本库恢复"
    }
    versions = vault?.versions() ?? []
  }
  func attempt(_ block: () throws -> Void) {
    do { try block() } catch { self.error = error.localizedDescription }
  }
  func updateStorage() {
    guard let vault else { return }
    vault.io.async { [weak self] in
      let values = vault.sizes()
      DispatchQueue.main.async { [weak self] in self?.storage = values }
    }
  }
  func closeInvitation() {
    invitation = nil
    incomingIdea = nil
    inviteDeadline = .distantPast
  }
  func adopt(_ candidate: Candidate3, auditioned: String) throws {
    guard revision.uuidString == candidate.selection.base, auditioned == candidate.id else {
      throw OpusError(tr("请基于当前工程重新试听。", "Audition this candidate against the current project."))
    }
    install(candidate.score, action: .proposal)
  }
  func install(_ s: Opus, action: StudioAction3? = nil) {
    attempt { try commit(.score(s, action)) }
  }

  /// Publish the complete transition once, then run document effects once.
  /// Failed validation leaves the live session and its redo branch untouched.
  @discardableResult
  func commit(_ edit: ProjectSession3.Edit, persistFirst: Bool = false) throws -> Bool {
    var next = session
    guard try next.apply(edit) else { return false }
    let musicChanged = next.scoreRevision != revision
    if musicChanged, persistFirst, let vault {
      // The preview must remain a draft on failure. Cancel an older delayed
      // save only after the checked replacement reached the vault.
      let save = pending
      try vault.io.sync {
        try vault.store(next.score)
        save?.cancel()
      }
    }
    stop()
    if next.score.id != score.id { firstSong.dismiss() }
    session = next
    if case .history(let forward) = edit { historyFeedback.moved(forward: forward) }
    if musicChanged {
      cache = nil
      closeInvitation()
      meters = "尚未测量"
      edited = !persistFirst || vault == nil
      if edited { save() }
    }
    return true
  }
  private var boardPreview: Preview3?
  private var boardTask: Task<Void, Never>?

  func stopBoardPreview() {
    boardTask?.cancel()
    boardTask = nil
    boardPreview?.stop()
    boardPreview = nil
  }

  private func boardPart(_ board: FXPreset3?, id: UUID, revision: UUID) throws -> Part3 {
    guard revision == self.revision, focus == id, part.id == id,
      !playing, !rendering, !isGrouping, board?.valid != false
    else { throw OpusError(tr("目标轨已改变或正在使用，请重新打开效果板。",
      "The track changed or is busy. Reopen the board.")) }
    var next = part
    next.board = board
    return next
  }

  func applyBoard(_ board: FXPreset3?, id: UUID, revision: UUID) throws {
    stopBoardPreview()
    var next = score
    next.parts[index] = try boardPart(board, id: id, revision: revision)
    try commit(.score(next, .rig), persistFirst: true)
  }

  /// Audition only the selected instrument's existing notes. No new note,
  /// input permission, transport change or persistent render cache.
  func previewBoard(
    _ board: FXPreset3?, id: UUID, revision: UUID, ended: @escaping () -> Void = {}
  ) throws {
    stopBoardPreview()
    var lane = try boardPart(board, id: id, revision: revision)
    guard let first = lane.notes.map(\.start).min() else {
      throw OpusError(tr("请先在这条轨道添加音符，或在演奏界面试奏。",
        "Add notes to this track or try the board in Performance."))
    }
    let clock = score.clock
    let bar = clock.bar(first)
    let origin = clock.start(of: bar)
    let start = clock.seconds(first) - clock.seconds(origin)
    var audition = Opus()
    audition.bars = Array(score.bars[bar...].prefix(2))
    let limit = audition.length
    lane.notes = lane.notes.compactMap { n in
      var note = n
      note.start -= origin
      note.duration = min(note.duration, limit - note.start)
      return note.duration >= 1.0 / 3840 ? note : nil
    }
    lane.clips = []
    lane.sidechain = nil
    lane.rig = lane.rigCues.last { $0.beat <= origin }?.rig ?? lane.rig
    lane.rigCues = lane.rigCues.compactMap { cue in
      guard cue.beat > origin, cue.beat < origin + limit else { return nil }
      return RigCue3(beat: cue.beat - origin, rig: cue.rig)
    }
    for key in Array(lane.curves.keys) {
      let base = Knot3(beat: 0, value: lane.value(key, at: origin))
      lane.curves[key] = [base] + (lane.curves[key] ?? []).compactMap { point in
        guard point.beat > origin, point.beat < origin + limit else { return nil }
        return Knot3(beat: point.beat - origin, value: point.value, shape: point.shape)
      }
    }
    lane.sendA = 0
    lane.sendB = 0
    lane.curves["sendA"] = nil
    lane.curves["sendB"] = nil
    audition.parts = [lane]
    let player = Preview3()
    boardPreview = player
    let excerpt = audition
    boardTask = Task.detached(priority: .userInitiated) { [weak self, player] in
      do {
        let data = try Render3.render(excerpt, solo: id, tail: 1).wav(rate: 44100, bits: 16)
        try Task.checkCancellation()
        DispatchQueue.main.async { [weak self, player] in
          guard let self, self.boardPreview === player, self.focus == id,
            self.revision == revision else { return }
          let finish = { [weak self, weak player] in
            guard let self, let player, self.boardPreview === player else { return }
            self.stopBoardPreview()
            ended()
          }
          player.run(data, from: start, length: 6, device: self.device, finished: { _ in
            finish()
          }) { [weak self] error in
            guard let self, self.boardPreview === player else { return }
            if let error {
              self.error = error
              finish()
            } else {
              DispatchQueue.main.asyncAfter(deadline: .now() + 6) { finish() }
            }
          }
        }
      } catch is CancellationError {
      } catch {
        let message = error.localizedDescription
        DispatchQueue.main.async { [weak self] in
          guard let self, self.boardPreview === player else { return }
          self.error = message
          self.stopBoardPreview()
          ended()
        }
      }
    }
  }

  func apply(_ part: Part3) {
    guard let i = score.parts.firstIndex(where: { $0.id == part.id }) else { return }
    var s = score
    s.parts[i] = part
    install(s)
  }
  func update(_ f: (inout Opus) -> Void) {
    var s = score
    f(&s)
    install(s)
  }
  func change(_ f: (inout Part3) -> Void) {
    var p = part
    f(&p)
    apply(p)
  }
  func add(_ t: Int) {
    var p = Part3(name: t == 4 ? "音频" : cn[t], instrument: t)
    p.zones = Library3.zones(t)
    append(p)
  }
  func append(_ p: Part3) {
    update { $0.parts.insert(p, at: index + 1) }
    if score.parts.contains(where: { $0.id == p.id }) { focus = p.id }
  }
  func drop() {
    guard score.parts.count > 1 else { return }
    update { s in
      s.parts.remove(at: index)
      for j in s.parts.indices where s.parts[j].sidechain == focus { s.parts[j].sidechain = nil }
    }
  }
  func history(_ forward: Bool) {
    attempt { try commit(.history(forward: forward)) }
  }

  /// Recheck at handoff as well as after archiving. A stale view must not
  /// switch away from music accepted after the learner opened the panel.
  func openPracticeCopy(_ score: Opus, expected: UUID?) {
    guard expected == controlRevision, !isGrouping else {
      error = tr("工程已变化，请重新打开「我的作品」。", "Project changed. Reopen My pieces.")
      return
    }
    var copy = score
    copy.id = UUID()
    replaceProject(copy)
  }

  private var replacement: UUID?
  /// Keep editing available while the old document is archived. An intervening
  /// edit or a newer open request supersedes the queued switch.
  func replaceProject(_ next: Opus, fromFile: Bool = false) {
    replacement = nil
    attempt {
      _ = try next.checked()
      // Explicitly choosing the already restored file needs no archive or
      // history entry, but can still be the first time the guide is seen.
      let accept = { (desk: Desk3) in
        desk.attempt {
          try desk.commit(.score(next, .project))
          if fromFile { desk.firstSong.opened(next.id) } else { desk.firstSong.dismiss() }
        }
      }
      guard vault != nil, next != score else { accept(self); return }
      let request = UUID(), base = controlRevision
      replacement = request
      hint = tr("正在保存当前工程…", "Saving the current project…")
      save(version: true) { [weak self] success in
        guard let self, self.replacement == request else { return }
        self.replacement = nil
        guard success else { return }
        guard self.controlRevision == base, !self.isGrouping else {
          self.hint = tr("工程已有新编辑，请重新打开。", "The project changed. Open it again.")
          return
        }
        accept(self)
      }
    }
  }

  @discardableResult
  func save(version: Bool = false, now: Bool = false, leavingDesk: Bool = false,
    completion: ((Bool) -> Void)? = nil) -> Bool {
    guard let vault, version || edited else { return false }
    if !version { pending?.cancel() }
    let snapshot = score
    let stamp = revision
    let item = DispatchWorkItem { [weak self] in
      do {
        try vault.store(snapshot, version: version)
        let files = vault.versions()
        let sizes = vault.sizes()
        DispatchQueue.main.async {
          guard let self else { return }
          self.versions = files
          self.storage = sizes
          if version && self.revision == stamp {
            self.hint = tr("版本已存入工程库", "Saved a project version.")
          } else if !version && self.revision == stamp {
            self.edited = false
          }
          completion?(true)
        }
      } catch {
        DispatchQueue.main.async {
          self?.error = tr("保存失败 · ", "Save failed · ") + error.localizedDescription
          completion?(false)
        }
      }
    }
    if version {
      vault.io.async(execute: item)
    } else if now {
      vault.io.sync(execute: item)
    } else {
      pending = item
      if leavingDesk {
        vault.io.async(execute: item)
      } else {
        vault.io.asyncAfter(deadline: .now() + 0.55, execute: item)
      }
    }
    return true
  }
  func seek(_ beat: Double) {
    stop()
    at = clip(beat, 0, max(0, score.length - 1.0 / 3840))
  }
  let stopAudition = PassthroughSubject<Void, Never>()
  func stop() {
    stopBoardPreview()
    stopAudition.send()
    generation = UUID()
    render?.cancel()
    render = nil
    player.stop()
    playbackFeedback.cancel()
    if playing { playing = false }
    if progress != nil { progress = nil }
  }
  func play(_ data: Data) {
    let token = generation
    let position = at
    playing = true
    playbackFeedback.prepare()
    hint = "正在连接音频输出"
    player.play(data, from: position, clock: score.clock, device: device, loop: loop) { [weak self] q, e in
      guard let self, token == self.generation else { return }
      if let q {
        self.playbackFeedback.confirm()
        self.at = q
        if self.hint != "播放中" { self.hint = "播放中" }
      } else {
        self.playbackFeedback.cancel()
        self.playing = false
        self.playbackFailure = e
        self.hint = e ?? "播放结束"
        if e == nil { self.at = 0 }
      }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
      guard let self, self.generation == token, self.playing, self.at == position else { return }
      self.stop()
      self.player = Playback3()
      self.hint = "音频未响应，请检查输出或导出 WAV"
      self.playbackFailure = self.hint
    }
  }
  func bounce(_ format: String) {
    stop()
    if format == "play" { playbackFailure = nil }
    if format == "play", let cache {
      play(cache)
      return
    }
    let token = generation
    let snapshot = score
    let id = focus
    // Track selection can change independently of the score while rendering.
    let exportName = format == "stem" ? part.name : format
    let rate = rate
    let bits = bits
    // Playback caches use the score clock. The tail applies to WAVs and their measurements.
    let tail = format == "play" ? 0 : Double(wavTail)
    progress = 0
    hint = "正在离线处理"
    render = Task.detached(priority: .userInitiated) { [weak self] in
      do {
        let data: Data
        var metrics: String?
        if ["wav", "stem", "play", "meter"].contains(format) {
          let b = try Render3.render(snapshot, solo: format == "stem" ? id : nil, tail: tail) { ratio in
            DispatchQueue.main.async { [weak self] in
              if self?.generation == token { self?.progress = ratio }
            }
          }
          metrics = String(format: "%.1f LUFS   ·   %.2f dBTP", b.lufs, b.peakDB)
          data =
            format == "meter"
            ? Data()
            : try b.wav(rate: format == "play" ? 44100 : rate, bits: format == "play" ? 16 : bits)
        } else {
          data = try Files3.deliver(snapshot, format)
        }
        let report = metrics
        DispatchQueue.main.async { [weak self] in
          guard let self, self.generation == token else { return }
          self.progress = nil
          self.hint = "处理完成"
          if let report { self.meters = (format == "stem" ? "分轨 · " : "") + report }
          if format == "play" {
            self.cache = data
            self.play(data)
          } else if format != "meter" {
            self.export(data, format, title: snapshot.title, suffix: exportName)
          }
        }
      } catch {
        DispatchQueue.main.async { [weak self] in
          if self?.generation == token {
            self?.progress = nil
            self?.error = error.localizedDescription
          }
        }
      }
    }
  }
  func export(_ data: Data, _ format: String, title: String, suffix: String) {
    let ext =
      ["staff", "number", "tab"].contains(format) ? "html" : format == "stem" ? "wav" : format
    filename =
      (String(title.prefix(max(1, 63 - suffix.count))) + "-" + String(suffix.prefix(62)))
      .replacingOccurrences(of: "/", with: "-") + "." + ext
    output = ExportFile3(data, suffix: ext)
    saving = true
  }
  private var importRevision: UUID?
  private(set) var incomingSketch: SketchTake3?
  private(set) var incomingPart: ImportedPart3?

  func request(_ type: String) {
    if type == "project" { replacement = nil }
    importRevision = controlRevision
    kind = type
    importing = true
  }
  func load(_ file: URL) {
    let access = file.startAccessingSecurityScopedResource()
    defer { if access { file.stopAccessingSecurityScopedResource() } }
    attempt {
      defer { importRevision = nil }
      if kind == "clip", let hint = try SketchTake3.Hint(file.lastPathComponent) {
        guard let expected = importRevision, expected == controlRevision, !isGrouping, sheet == nil else {
          throw SketchTake3.stale
        }
        let draft = try SketchTake3(file, hint: hint, revision: expected)
        stop()
        incomingSketch = draft
        sheet = .sketchImport
        return
      }
      if kind == "part" {
        guard let expected = importRevision, expected == controlRevision, !isGrouping, sheet == nil else {
          throw ImportedPart3.stale
        }
        let imported = try ImportedPart3.read(file, revision: expected)
        stop()
        incomingPart = imported
        sheet = .partImport
        return
      }
      let data = try Files3.read(file)
      if kind == "project" {
        let incoming = try Opus.open(data, ext: file.pathExtension)
        replaceProject(incoming, fromFile: true)
      } else {
        var s = score
        try s.loadAudio(
          data, file.lastPathComponent, kind: kind, index: index, at: at, root: assetRoot,
          velocity: assetVelocity)
        install(s)
      }
    }
  }
}
