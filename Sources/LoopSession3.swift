#if os(macOS)
import AVFoundation
import Combine
import SwiftUI
import UniformTypeIdentifiers

struct LoopTake3: Identifiable {
  let id = UUID()
  let name: String
  let wav: Data
  let duration: Double
}

extension Desk3 {
  func insertRoutes(_ takes: [LoopTake3], selection: PhraseSelection3) throws {
    try selection.validate(self)
    guard !takes.isEmpty, !isGrouping, progress == nil else { throw Failure.invalid }
    var next = score
    let remaining = next.clock.duration - next.clock.seconds(selection.at)
    let solo = next.parts.contains(where: \.solo)
    for take in takes {
      guard take.duration > 0 && take.duration <= remaining + 1.0 / 48000 else {
        throw OpusError(tr("请在工程末尾增加小节。", "Add more bars at the end of the project."))
      }
      var part = Part3(name: take.name, instrument: 4)
      part.solo = solo
      part.sendA = 0
      part.clips = [Clip3(name: take.name, audio: take.wav, start: selection.at, duration: take.duration)]
      next.parts.append(part)
    }
    let first = next.parts[score.parts.count].id
    install(try next.checked(), action: .recording)
    guard score == next else { throw OpusError(error) }
    focus = first
    tab = 4
  }
}

/// Only the control actor touches adapters. Audio callback queues see the
/// bounded mixer, never the document, history, preferences or UI.
@MainActor final class LoopSession3: ObservableObject {
  enum Phase { case idle, starting, running, stopping }
  enum Pane { case canvas, playback, overview }
  enum OverviewFocus: Equatable { case routing, app(String), master }
  @Published private(set) var overviewFocus = OverviewFocus.routing
  private var commandRevision = 0
  @Published var pane = Pane.canvas {
    didSet {
      guard oldValue != pane else { return }
      finishGestures()
      commandRevision &+= 1
      if pane == .canvas { playback.clearRoutingSource() }
      if pane == .overview && !overviewFocusValid { overviewFocus = .routing }
    }
  }
  @Published private(set) var sharedBus: UUID?
  @Published private(set) var busInstalled = false
  let playback = PlaybackDesk3()
  private var forwarding: AnyCancellable?
  private let publisher = VirtualBus3()
  @Published private(set) var phase = Phase.idle
  @Published private(set) var ownsWorkspace = false
  @Published private(set) var inputs = [AudioPort3]()
  @Published private(set) var outputs = [AudioPort3]()
  @Published private(set) var apps = [(id: String, name: String)]()
  private var patchRevision = 0
  @Published private(set) var edits = LoopEdits3() {
    didSet {
      commandRevision &+= 1
      if oldValue.patch != edits.patch { patchRevision &+= 1 }
    }
  }
  struct SendEditor: Identifiable {
    let id = UUID()
    let cable: LoopCable3
    let channel: FXChannel3
    let pane: Pane
    let draftKey: String
    let title: String
    let scope: String
    var revision: Int
  }
  @Published var sendEditor: SendEditor? {
    didSet { commandRevision &+= 1 }
  }
  @Published private(set) var levels = [Float]()
  @Published private(set) var elapsed = 0.0
  private(set) var inputLevels = [LoopSource3: LoopMixer3.InputLevel]()
  private var activeLimit: Double?
  @Published private(set) var takes = [LoopTake3]()
  @Published private(set) var savedTakes = [UUID: URL]()
  @Published private(set) var checkingExports = false
  var allTakesSaved: Bool { !takes.isEmpty && takes.allSatisfy { savedTakes[$0.id] != nil } }

  /// Compare the actual audio in bounded reads. Size and date alone can
  /// match a different recording, especially on a removable volume.
  nonisolated private static func matches(_ url: URL, _ wav: Data) -> Bool {
    do {
      guard try url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else { return false }
      let input = try FileHandle(forReadingFrom: url)
      defer { try? input.close() }
      var offset = wav.startIndex
      while offset < wav.endIndex {
        guard let chunk = try input.read(upToCount: min(262144, wav.endIndex - offset)),
          !chunk.isEmpty, chunk == wav[offset..<(offset + chunk.count)] else { return false }
        offset += chunk.count
      }
      return try input.read(upToCount: 1)?.isEmpty ?? true
    } catch { return false }
  }

  func finishSavedTakes() {
    guard allTakesSaved, !checkingExports else { return }
    checkingExports = true
    let pending = takes, files = savedTakes
    Task {
      let verified = await Task.detached(priority: .userInitiated) {
        files.filter { id, url in
          guard let take = pending.first(where: { $0.id == id }) else { return false }
          return Self.matches(url, take.wav)
        }
      }.value
      checkingExports = false
      guard pending.map(\.id) == takes.map(\.id), files == savedTakes else { return }
      if verified.count == files.count { discard() }
      else {
        savedTakes = verified
        message = tr("录音文件已移动或更改，请重新导出。", "An exported file moved or changed. Export it again.")
      }
    }
  }
  @Published var message = ""
  @Published var selected: UUID?
  @Published var presetNames = [String]()
  struct DryPreset {
    let name: String
    let patch: LoopPatch3
    let revision: Int
  }
  @Published private(set) var dryPreset: DryPreset?
  private var lease, workspace: CaptureLease3?
  private var mixer: LoopMixer3?
  private var capturePlan: AudioCapturePlan3?
  private var endpoints: LoopEndpoints3?
  private var monitorSignal: LoopFault3?
  private var monitorShutdown: Task<Void, Never>?
  struct Recovery: Identifiable {
    let id = UUID()
    let reason: String
    let patch: LoopPatch3
    let linked: Set<String>
    let shared: Bool
    let inputs: [AudioPort3]
    var kept = false
  }
  @Published private(set) var recovery: Recovery?
  @Published private(set) var retrying = false
  var monitorInterrupted: Bool { live && recovery != nil }
  var recoveryText: String? {
    guard let recovery else { return nil }
    var parts = [recovery.reason]
    if recovery.patch.recordings > 0 {
      if live { parts.append(tr("录音继续", "Recording continues")) }
      else if !takes.isEmpty {
        parts.append(tr("录音停止，保留 \(takes.count) 段", takes.count == 1
          ? "Recording stopped · 1 take kept" : "Recording stopped · \(takes.count) takes kept"))
      } else if recovery.kept {
        parts.append(tr("录音已处理", "Takes reviewed"))
      } else if !locked {
        parts.append(tr("未录到可用音频", "No usable audio recorded"))
      }
    }
    if recovery.shared {
      parts.append(live ? tr("共享继续", "Sharing continues") : tr("共享已停止", "Sharing stopped"))
    }
    return parts.joined(separator: " · ")
  }
  var canRetry: Bool {
    guard let recovery, readyToEdit, !retrying, !checkingExports, !devices.quitting,
      edits.patch == recovery.patch else { return false }
    return !recovery.shared || edits.patch.recordings > 0 || edits.patch.monitored
  }

  func retryCapture(_ desk: Desk3?) {
    guard canRetry, let request = recovery else { return }
    let window = scan
    retrying = true
    Task {
      await refreshInventory()
      retrying = false
      guard scan == window, !windowHidden, recovery?.id == request.id, canRetry else { return }
      // A replug can legitimately change the object ID or rate. A different
      // channel layout needs a new review, even when the UID is unchanged.
      guard request.inputs.allSatisfy({ old in
        guard let current = LoopEndpoints3.unique(old.id, in: inputs) else { return false }
        return current.channels == old.channels && current.labels == old.labels
      }) else {
        message = tr("请重新连接原输入并检查通道。", "Reconnect the original input and review its channels.")
        return
      }
      // An app captured through Mixer must not become an unrestricted tap.
      guard let plan = try? playback.checkCapture(request.patch), Set(plan.feeds.keys) == request.linked else {
        message = tr("应用接管状态已改变。请先核对混音器。", "Player routing changed. Review the mixer first.")
        return
      }
      start(desk) // Sharing always needs a fresh confirmation.
    }
  }

  func cancelRecovery() {
    guard !locked else { return }
    if message == recovery?.reason { message = "" }
    recovery = nil
  }

  private func loseMonitor() {
    guard live || phase == .starting, let output = endpoints?.monitor, recovery == nil else { return }
    let reason = output.name + tr(" · 监听已停止", " · Monitor off")
    guard live, edits.patch.recordings > 0 || sharedBus != nil else {
      stop(reason)
      return
    }
    monitorSignal?.cancel()
    monitorShutdown = Task.detached { [hardware] in hardware.stopMonitor() }
    recovery = makeRecovery(reason)
  }

  private func makeRecovery(_ reason: String) -> Recovery {
    Recovery(reason: reason, patch: edits.patch, linked: capturePlan.map { Set($0.feeds.keys) } ?? [],
      shared: sharedBus != nil, inputs: endpoints?.inputs ?? [])
  }

  private func checkCaptureDevices(_ scope: DeviceWatch3.Scope) {
    guard live || phase == .starting, let endpoints else { return }
    if let reason = endpoints.inputProblem(inputs) { stop(reason) }
    else if scope == .inputs { return }
    else if sharedBus != nil && !busInstalled { stop(tr("虚拟总线已断开。", "Virtual bus disconnected.")) }
    else if endpoints.monitorLost(outputs) { loseMonitor() }
  }

  private func checkMicrophoneAccess() {
    guard live, edits.patch.needsInput else { return }
    #if BANDROOM_TESTING
      let authorized = fixtureAccess
    #else
      let authorized = AVCaptureDevice.authorizationStatus(for: .audio) == .authorized
    #endif
    if !authorized { stop(tr("麦克风授权已关闭。", "Microphone access revoked.")) }
  }

  private var links = [PlaybackLink3]()
  private var clock: @Sendable () -> UInt64 = { mach_absolute_time() }

  func isLinked(_ id: String) -> Bool {
    #if BANDROOM_TESTING
      if overrideURL != nil && mixer == nil { return live && previewLinks.contains(id) }
    #endif
    return live && capturePlan?.feeds[id] != nil
  }

  var shareReview: AudioShareReview3 {
    let patch = edits.patch
    var owners = [String: UUID]()
    for id in patch.apps { owners[id] = playback.routeID(id) }
    // An unrelated solo can disappear while the panel is open. The player's
    // route ID stays the same, but the outgoing signal may have opened.
    return AudioShareReview3(patch: patch, owners: owners, passing: Set(owners.keys.filter(playback.passesMix)))
  }

  var hasLinks: Bool { capturePlan?.feeds.isEmpty == false }

  func restoreHint(_ id: String) -> String? {
    guard capturePlan?.feeds[id] != nil || (hasLinks && playback.soloIDs == [id]) else { return nil }
    return tr("还原将停止本次录音与共享，可能恢复外放。",
      "Restoring stops this take and send. Playback may resume on speakers.")
  }

  func mixerPlays(_ bus: UUID) -> Bool {
    graph.cables.contains { cable in
      cable.bus == bus && cable.source.app.map { playback.states[$0] == .playing } == true
    }
  }

  var linkedHint: String? {
    guard edits.patch.apps.contains(where: { playback.states[$0] == .playing }) else { return nil }
    if let bus = graph.buses.first(where: { $0.monitor && mixerPlays($0.id) }) {
      return tr("混音器已在播放，请关闭「\(bus.displayName)」的监听。",
        "Mixer already plays this app. Turn off Monitor on \(bus.displayName).")
    }
    return tr("已接管应用的录音与共享跟随混音器音量和静音。",
      "For routed apps, takes and sends follow Mixer levels and mute.")
  }

  private func stopLinkedCapture() {
    stop(tr("混音器路由已改变，录音与共享已停止。", "Mixer routing changed. Recording and sharing stopped."))
  }
  private let hardware = LoopHardware3()
  private var streams = [AppAudioCapture3]()
  private var starting, polling: Task<Void, Never>?
  private var closing = false
  private var windowHidden = false
  private var selection: PhraseSelection3?
  private var scan = UUID()
  let devices = DeviceControl3()
  @Published var pathInspection: PlaybackPathInspection3?
  @Published var showOutputDesk = false {
    didSet {
      if showOutputDesk != oldValue {
        commandRevision &+= 1
        devices.revision &+= 1
      }
    }
  }
  #if BANDROOM_TESTING
    var testDefaultOutput: ((String) -> Bool)?
    var fixtureInventory: DeviceControl3.Inventory?
    var fixtureAccess = true
    /// An already selected graph and in-memory mixer. Never run a HAL adapter.
    func simulateCapture(_ mix: LoopMixer3, sharing: UUID? = nil) throws {
      guard overrideURL != nil, readyToEdit else { throw Failure.invalid }
      endpoints = try LoopEndpoints3(edits.patch, inputs: inputs, outputs: outputs)
      mixer = mix
      sharedBus = sharing
      recovery = nil
      phase = .running
      checkMicrophoneAccess()
    }
  #endif
  var graph: LoopGraph3 { edits.patch.graph }
  var locked: Bool { phase != .idle }
  var live: Bool { phase == .running }
  var busy: Bool { locked || playback.active }
  var protectsTake: Bool { busy || !takes.isEmpty }
  var readyToEdit: Bool { ownsWorkspace && !closing && !locked && takes.isEmpty }
  // Reviewing a saved or pending recording locks the patch, not headphone playback.
  var canAdjustPlayback: Bool { ownsWorkspace && !closing }
  var canMix: Bool { ownsWorkspace && !closing && (live || readyToEdit) }

  private func finishGestures() {
    drag(false)
    playback.selected?.drag(false)
    playback.masterDrag(false)
  }

  /// Overview traces are passive. Only editing a control changes what ⌘Z means.
  func focusOverview(_ focus: OverviewFocus) {
    guard pane == .overview, ownsWorkspace, !closing else { return }
    if case .app(let id) = focus, playback.rack(id) == nil { return }
    guard focus != overviewFocus || !overviewFocusValid else { return }
    finishGestures()
    switch focus {
    case .routing: break
    case .app(let id): playback.select(id)
    case .master: playback.selectMaster()
    }
    commandRevision &+= 1
    overviewFocus = focus
  }

  // An app disappearing during discovery must never transfer Undo to the
  // next visible strip. Wait for the next explicit edit in this view.
  private var overviewFocusValid: Bool {
    switch overviewFocus {
    case .routing: return true
    case .app(let id): return !playback.masterSelected && playback.selected?.bundleID == id
    case .master: return playback.masterSelected
    }
  }

  var focusedTarget: EditTarget3 {
    let expectedPane = pane
    let revision = commandRevision
    let player = pane == .playback || (pane == .overview && overviewFocus != .routing)
    let current = player ? playback.target : target
    let valid = ownsWorkspace && !closing && sendEditor == nil && (pane != .overview || overviewFocusValid)
    return EditTarget3(undoTitle: current.undoTitle, redoTitle: current.redoTitle,
      canUndo: valid && current.canUndo, canRedo: valid && current.canRedo, step: { [weak self] redo in
        guard let self, valid, ownsWorkspace, !closing, pane == expectedPane,
          revision == commandRevision, redo ? current.canRedo : current.canUndo else { return }
        current.step(redo)
      })
  }
  var target: EditTarget3 {
    EditTarget3(undoTitle: tr("撤销路由调整", "Undo routing edit"),
      redoTitle: tr("重做路由调整", "Redo routing edit"),
      canUndo: canMix && edits.canStep(false, live: live),
      canRedo: canMix && edits.canStep(true, live: live),
      step: { [weak self] in self?.history($0) })
  }
  init(initialPane: Pane = .canvas) {
    pane = initialPane
    playback.mainDestination = { [weak self] in self?.mainAppDestination }
    playback.preferred = { [weak self] pair in
      guard let self else { return nil }
      return devices.settings.preferred(in: outputs, pair: pair)
    }
    playback.maySwitch = { [weak self] in
      guard let self else { return false }
      return canAdjustPlayback && !locked && !devices.quitting
    }
    playback.mayApplyGraph = { [weak self] in self?.locked == false }
    playback.readTrims = { [weak self] uid in self?.trims(uid) ?? OutputTrims3() }
    playback.outputPort = { [weak self] uid in LoopEndpoints3.unique(uid, in: self?.outputs ?? []) }
    playback.onOutputFault = { [weak self] in await self?.refreshInventory() }
    playback.onRouteEnding = { [weak self] id in
      guard let self, capturePlan?.feeds[id] != nil else { return }
      stopLinkedCapture()
    }
    playback.onSoloLoss = { [weak self] in
      guard let self, capturePlan?.feeds.isEmpty == false else { return }
      stopLinkedCapture()
    }
    forwarding = playback.objectWillChange.sink { [weak self] _ in
      guard let self else { return }
      if pane == .playback || (pane == .overview && overviewFocus != .routing) { commandRevision &+= 1 }
      objectWillChange.send()
    }
  }

  /// Navigation only. Taking over playback still requires an explicit Route action.
  func openInMixer(_ source: LoopSource3) {
    guard pane == .canvas, readyToEdit, AppPlayback3.supported,
      let id = source.app, AppPlayback3.eligibleApp(id), edits.patch.sources.contains(source)
    else { return }
    // A previous capture error must not reappear when a playback route starts.
    message = ""
    playback.showRoutingSource((id, sourceTitle(source)))
    pane = .playback
  }

  func redirect(_ rack: PlaybackRack3) {
    guard ownsWorkspace, !closing, !devices.quitting, rack === playback.selected, !rack.outputLocked else { return }
    guard !devices.invalidFile else { playback.notice = devices.notice; return }
    do {
      let uid = outputUID(rack)
      guard let port = LoopEndpoints3.unique(uid, in: outputs), port.channels >= (outputPair(rack) + 1) * 2
      else { throw PlaybackError3.output }
      let busPlan = try playback.busPlan(rack)
      for destination in busPlan?.devices.map(\.uid) ?? [uid] {
        try PlaybackDesk3.check(id: rack.bundleID, output: destination, outputs: outputs,
          capturing: locked ? edits.patch : nil)
      }
      try claimAudio()
      playback.onIdle = { [weak self] in self?.releaseAudio() }
      playback.start(rack, busPlan: busPlan)
    } catch { playback.notice = error.localizedDescription }
  }

  private func claimAudio() throws {
    if lease == nil { lease = try CaptureLease3(english: StudioLanguage.shared.english) }
  }

  private func releaseAudio() {
    guard !busy else { return }
    lease = nil
    if closing || (windowHidden && !followSystem) { close() }
  }

  func stopAll() {
    playback.stopAll()
    stop()
  }
  #if BANDROOM_TESTING
    private var overrideURL: URL?
    private var fixtureClock = false
    private var previewLinks: Set<String> = []
    func useCaptureClock(_ fixture: @escaping @Sendable () -> UInt64) {
      guard overrideURL != nil, readyToEdit else { return }
      clock = fixture
      fixtureClock = true
    }
    func previewSession(at url: URL?) {
      guard mixer == nil, !locked else { return }
      scan = UUID()
      devices.inventory = nil
      overrideURL = url
      playback.usePreviewApps(url != nil)
    }
    func previewPendingTake() {
      takes = [LoopTake3(name: "Practice", wav: Data([1, 2, 3]), duration: 1)]
    }
    func previewMeters(_ peaks: [Float], inputs: [LoopSource3: LoopMixer3.InputLevel] = [:],
      elapsed: Double = 0, sharing: UUID? = nil, desk: Desk3? = nil, linked: Set<String> = []) {
      guard overrideURL != nil, mixer == nil else { return }
      let room = room(desk)
      activeLimit = peaks.isEmpty ? nil : LoopMixer3.recordingDuration(
        armed: edits.patch.recordings, seconds: room.seconds, bytes: room.bytes)
      self.elapsed = elapsed
      sharedBus = sharing
      previewLinks = linked
      inputLevels = inputs
      levels = peaks
      phase = peaks.isEmpty ? .idle : .running
    }
    func previewDevices(_ ports: [AudioPort3], virtual: Bool = true, inputs devices: [AudioPort3] = [],
      apps names: [(String, String)] = []) {
      inputs = devices
      apps = names
      outputs = ports
      busInstalled = virtual
    }
    convenience init(testPresetURL: URL, phase: Phase = .idle, takes: [LoopTake3] = [], selection: PhraseSelection3? = nil) {
      self.init()
      self.phase = phase
      self.takes = takes
      self.selection = selection
      overrideURL = testPresetURL
      devices.url = testPresetURL.appendingPathExtension("outputs.json")
      devices.load()
      ownsWorkspace = true
    }
  #endif
  private var presetURL: URL {
    #if BANDROOM_TESTING
      if let overrideURL { return overrideURL }
    #endif
    return URL.applicationSupportDirectory.appending(path: "Bunla Audio/Patches.json")
  }

  /// A versioned envelope prevents an older build from silently deleting all
  /// graph fields when writing an unrelated preset. Legacy banks stay unwrapped.
  private struct PresetBank: Codable {
    var presets = [String: LoopPatch3]()
    let originalVersion: Int
    var version: Int {
      if presets.values.contains(where: { $0.graph.cables.contains { $0.sideFX != nil } }) { return 3 }
      return presets.values.contains(where: { $0.graph.hasAdvancedFX }) ? 2 : 1
    }
    private enum Keys: String, CodingKey { case version, presets }
    init() { originalVersion = 1 }

    init(from decoder: Decoder) throws {
      let container = try decoder.container(keyedBy: Keys.self)
      if let version = try? container.decode(Int.self, forKey: .version) {
        guard version == 2 || version == 3 else { throw Failure.invalid }
        originalVersion = version
        presets = try container.decode([String: LoopPatch3].self, forKey: .presets)
      } else {
        originalVersion = 1
        presets = try [String: LoopPatch3](from: decoder)
      }
    }

    func encode(to encoder: Encoder) throws {
      let version = self.version
      if version > 1 {
        var container = encoder.container(keyedBy: Keys.self)
        try container.encode(version, forKey: .version)
        try container.encode(presets, forKey: .presets)
      } else {
        try presets.encode(to: encoder)
      }
    }
  }

  private func readBank() throws -> PresetBank {
    if !FileManager.default.fileExists(atPath: presetURL.path(percentEncoded: false)) { return PresetBank() }
    let data = try Data(contentsOf: presetURL, options: .mappedIfSafe)
    guard data.count <= 4 * 1024 * 1024 else { throw Failure.invalid }
    do { return try JSONDecoder().decode(PresetBank.self, from: data) }
    catch let problem as DecodingError {
      let context: DecodingError.Context
      switch problem {
      case .typeMismatch(_, let c), .keyNotFound(_, let c), .valueNotFound(_, let c), .dataCorrupted(let c):
        context = c
      @unknown default: throw problem
      }
      var path = context.codingPath
      if path.count >= 6, path[0].stringValue == "presets", path[3].stringValue == "cables" {
        path.removeFirst()
      }
      if path.count >= 5, path[2].stringValue == "cables", let index = path[3].intValue,
        path[4].stringValue == "fx" || path[4].stringValue == "sideFX" {
        let name = path[0].stringValue
        throw OpusError(tr("「\(name)」的第 \(index + 1) 条连线无法读取效果器。原接线已保留。",
          "Could not read effects on connection \(index + 1) in “\(name)”. The current patch is unchanged."))
      }
      throw problem
    }
  }
  func savePreset(_ name: String) {
    guard readyToEdit else { return }
    do {
      try edits.patch.validate()
      let key = name.trimmingCharacters(in: .whitespacesAndNewlines)
      var bank = try readBank()
      guard !key.isEmpty, key.utf8.count <= 100, bank.presets[key] == nil, bank.presets.count < 32 else {
        throw OpusError(tr("名称重复或预设已满。最多 32 个。", "Use a new name. Up to 32 presets are allowed."))
      }
      bank.presets[key] = edits.patch
      try write(bank)
    } catch { message = error.localizedDescription }
  }
  func removePreset(_ name: String) {
    guard readyToEdit else { return }
    do {
      var bank = try readBank()
      bank.presets.removeValue(forKey: name)
      try write(bank)
    } catch { message = error.localizedDescription }
  }
  private func write(_ bank: PresetBank) throws {
    let file = presetURL
    let files = FileManager.default
    try files.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    let data = try JSONEncoder().encode(bank)
    guard data.count <= 4 * 1024 * 1024,
      bank.presets.values.allSatisfy({ $0.graph.invalidSend == nil && $0.graph.withinSendMemoryBudget })
    else { throw Failure.invalid }
    if bank.version > bank.originalVersion && files.fileExists(atPath: file.path(percentEncoded: false)) {
      let backup = file.deletingLastPathComponent()
        .appending(path: file.deletingPathExtension().lastPathComponent + "-v\(bank.originalVersion).json")
      if !files.fileExists(atPath: backup.path(percentEncoded: false)) {
        try files.copyItem(at: file, to: backup)
      }
    }
    try data.write(to: file, options: .atomic)
    presetNames = bank.presets.keys.sorted()
    dryPreset = nil
    message = ""
  }
  func loadPreset(_ name: String) {
    guard readyToEdit else { return }
    dryPreset = nil
    do {
      guard let saved = try readBank().presets[name] else { throw Failure.invalid }
      try saved.validate()
      for (index, wire) in saved.graph.cables.enumerated() where wire.fx != nil || wire.sideFX != nil {
        let bus = saved.graph.buses.first { $0.id == wire.bus }
        if !sendAvailable(wire, in: saved.graph) {
          let path = "\(index + 1) → \(bus?.displayName ?? "?")"
          throw OpusError(tr("无法恢复连线 \(path)。请先连接音源和监听设备。原接线已保留。",
            "Cannot restore send \(path). Check the source and monitor. The current patch is unchanged."))
        }
      }
      focusOverview(.routing)
      try edits.edit(saved, live: false)
      cancelRecovery()
      selected = nil
      message = tr("请核对声音来源和监听设备，再手动启动。", "Check sources and monitoring before starting.")
    } catch {
      message = error.localizedDescription
      dryPreset = try? dryCopy(name)
    }
  }

  /// Extract wiring only, even if an unknown processor prevented decoding.
  /// No partial rack, file write, permission request or device access.
  private func dryCopy(_ name: String) throws -> DryPreset {
    let data = try Data(contentsOf: presetURL, options: .mappedIfSafe)
    guard data.count <= 4 * 1024 * 1024,
      let root = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw Failure.invalid }
    let bank: [String: Any]
    if let version = root["version"] as? Int {
      guard version == 2 || version == 3, let wrapped = root["presets"] as? [String: Any]
      else { throw Failure.invalid }
      bank = wrapped
    } else { bank = root }
    guard var value = bank[name] as? [String: Any], var graph = value["graph"] as? [String: Any],
      var cables = graph["cables"] as? [[String: Any]],
      cables.contains(where: { $0["fx"] != nil || $0["sideFX"] != nil })
    else { throw Failure.invalid }
    for i in cables.indices {
      cables[i]["fx"] = nil
      cables[i]["sideFX"] = nil
    }
    graph["cables"] = cables
    value["graph"] = graph
    let patch = try JSONDecoder().decode(LoopPatch3.self, from: JSONSerialization.data(withJSONObject: value))
    try patch.validate()
    return DryPreset(name: name, patch: patch, revision: patchRevision)
  }

  func openDryCopy(_ preview: DryPreset) {
    guard readyToEdit, preview.revision == patchRevision, dryPreset?.name == preview.name,
      dryPreset?.patch == preview.patch, preview.patch.graph.cables.allSatisfy({ $0.fx == nil && $0.sideFX == nil })
    else { return }
    edit { $0 = preview.patch }
    selected = nil
    message = tr("已打开无效果副本。请核对音源和监听，再手动启动。",
      "Dry copy opened. Check sources and monitoring before starting manually.")
  }
  func open() {
    closing = false
    guard !locked else { return }
    do {
      if workspace == nil { workspace = try CaptureLease3(workspace: true, english: StudioLanguage.shared.english) }
      if !ownsWorkspace { devices.load(); devices.quitting = false }
      ownsWorkspace = true
      message = ""
      watchDevices()
      refresh()
      presetNames = try readBank().presets.keys.sorted()
    } catch { message = error.localizedDescription }
  }
  func refresh() {
    guard canAdjustPlayback else { return }
    Task { [weak self] in await self?.refreshInventory() }
  }

  func refreshInventory(_ scope: DeviceWatch3.Scope = .all) async {
    guard canAdjustPlayback else { return }
    #if BANDROOM_TESTING
      let fixture = fixtureInventory
      if overrideURL != nil && fixture == nil { return }
    #endif
    // Share a full read across faults and notifications. Only a full scan
    // may supersede an input-only scan. Ignore the latter if it finishes late.
    let token = scan
    if devices.inventory?.scope == .inputs && scope == .all {
      devices.inventory = nil
    }
    if devices.inventory == nil {
      let read = Task.detached(priority: .utility) {
        #if BANDROOM_TESTING
          if let fixture { return fixture }
        #endif
        let incoming = AudioPort3.inputs()
        return scope == .inputs ? (incoming, [AudioPort3](), false)
          : (incoming, AudioPort3.outputs(), VirtualBus3.installed)
      }
      devices.inventory = (scope, read)
    }
    guard let (activeScope, read) = devices.inventory else { return }
    let ports = await read.value
    guard scan == token, devices.inventory?.read == read else { return }
    devices.inventory = nil
    updateDevices(ports.0, ports.1, virtual: ports.2, scope: activeScope)
  }

  func updateDevices(_ incoming: [AudioPort3], _ outgoing: [AudioPort3], virtual: Bool,
                     scope: DeviceWatch3.Scope = .all) {
    guard canAdjustPlayback else { return }
    func same(_ a: AudioPort3, _ b: AudioPort3) -> Bool {
      a.id == b.id && a.objectID == b.objectID && a.name == b.name && a.labels == b.labels &&
        a.channels == b.channels && a.sampleRate == b.sampleRate && a.isDefault == b.isDefault
    }
    if !inputs.elementsEqual(incoming, by: same) { inputs = incoming }
    if scope == .inputs {
      checkCaptureDevices(scope)
      return
    }
    if !outputs.elementsEqual(outgoing, by: same) { outputs = outgoing }
    if busInstalled != virtual { busInstalled = virtual }
    checkCaptureDevices(scope)
    applyOutputOrder()
    playback.checkOutputs(outgoing)
  }
  func listApps(reportIfEmpty: Bool = true) {
    guard readyToEdit else { return }
    #if BANDROOM_TESTING
      if fixtureClock { return }
    #endif
    apps = AppAudioCapture3.apps().filter { !$0.id.hasPrefix("studio.rebuilt.bandroom3") }
    if reportIfEmpty && apps.isEmpty { message = tr("请先打开音源应用。", "Open the source app first.") }
  }
  func label(_ source: LoopSource3) -> String {
    switch source {
    case .input(let c), .interface(_, let c):
      let labels = inputs.first(where: { $0.id == source.inputDevice(in: graph) })?.labels ?? []
      return "IN \(c+1)" + (labels.indices.contains(c) && !labels[c].isEmpty ? " · " + labels[c] : "")
    case .system(let c): return tr("系统声音", "System audio") + (c == 0 ? " · L" : " · R")
    case .application(let id, let c):
      return (apps.first(where: { $0.id == id })?.name ?? id) + (c == 0 ? " · L" : " · R")
    }
  }
  func sourceTitle(_ source: LoopSource3) -> String {
    switch source {
    case .input, .interface:
      guard graph.inputDevices.count > 1,
        let device = inputs.first(where: { $0.id == source.inputDevice(in: graph) }) else { return label(source) }
      return device.name + " · " + label(source)
    case .system: return tr("系统声音", "System audio")
    case .application(let id, _): return apps.first(where: { $0.id == id })?.name ?? id
    }
  }
  var monitorOutputs: [AudioPort3] {
    let inputs = graph.inputDevices
    return outputs.filter { $0.channels >= 2 && AppPlayback3.allowsOutput($0.id) && !inputs.contains($0.id) }
  }

  /// The device belongs to the patch. Switching it and enabling a bus undo together.
  func setMonitor(_ bus: UUID, output: String?) {
    guard readyToEdit else { return }
    if output != nil, mixerPlays(bus) {
      message = tr("混音器已在播放此应用，无需重复监听。", "Mixer already plays this app. Leave Monitor off.")
      return
    }
    if let output, !monitorOutputs.contains(where: { $0.id == output }) { return }
    edit { patch in
      guard let i = patch.graph.buses.firstIndex(where: { $0.id == bus }) else { return }
      patch.graph.buses[i].monitor = output != nil
      if let output { patch.graph.output = output }
      else if !patch.monitored { patch.graph.output = "" }
    }
  }

  func editSource(_ source: LoopSource3, _ change: (inout LoopSourceMix3) -> Void) {
    guard canMix, graph.cables.contains(where: { $0.source.mixKey == source.mixKey }) else { return }
    edit { patch in
      var mix = patch.graph.mix(for: source)
      change(&mix)
      patch.graph.setMix(mix, for: source)
    }
  }

  func openSendEditor(_ cable: LoopCable3, title: String, scope: String, channel: FXChannel3 = .stereo) {
    guard sendEditor == nil, pane == .canvas || pane == .overview, canMix, !devices.quitting,
      cable.supportsFX(channel), graph.cables.contains(cable) else { return }
    focusOverview(.routing)
    drag(false)
    let key: String
    if channel == .stereo {
      let ids = graph.cables.filter { $0.sameSend(as: cable) }.map { $0.id.uuidString }.sorted()
      key = "send." + ids.joined(separator: ".")
    } else {
      key = "send.\(cable.id.uuidString).\(channel.rawValue)"
    }
    sendEditor = SendEditor(cable: cable, channel: channel, pane: pane, draftKey: key,
      title: title, scope: scope, revision: patchRevision)
  }

  func sendEditorAvailable(_ id: UUID) -> Bool {
    guard let current = sendEditor, current.id == id, current.revision == patchRevision,
      current.pane == pane, canMix, !devices.quitting,
      let wire = graph.cables.first(where: { $0.id == current.cable.id }),
      wire.source == current.cable.source, wire.bus == current.cable.bus, wire.supportsFX(current.channel)
    else { return false }
    return sendAvailable(wire, in: graph)
  }

  /// The sheet owns a draft for exactly one send. Each successful live update
  /// renews its revision. A stale sheet cannot overwrite undo or a new patch.
  func applySendGraph(_ next: FXGraph3, bypassed: Bool, editor: UUID, forward: Bool? = nil) -> Bool {
    guard sendEditorAvailable(editor), let current = sendEditor,
      let wire = graph.cables.first(where: { $0.id == current.cable.id })
    else {
      message = tr("接线或设备已变化，请核对音源后重新打开效果图。",
        "Routing or devices changed. Check the source and reopen Graph.")
      return false
    }
    guard let settings = wire.sendFX(current.channel).applying(next, bypassed: bypassed, live: live) else {
      message = tr("请检查效果器连接。采集中只能调整参数或旁通。",
        "Check effect connections. During capture, adjust parameters or bypass only.")
      return false
    }
    var patch = edits.patch
    func assign(_ value: SendFX3) {
      if current.channel == .stereo {
        patch.graph.setFX(value, for: wire)
      } else {
        let side = value.graph.map { FXSide3(graph: $0, bypassed: value.bypass) }
        patch.graph.setSideFX(side, for: wire)
      }
    }
    assign(settings)
    // A layout-only edit on a live compact rack has no host representation.
    // Undo it locally without moving a past or future host command.
    if patch == edits.patch { return true }
    if let forward {
      guard let destination = edits.graphDestination(forward, editor: editor),
        let saved = destination.graph.cables.first(where: { $0.id == wire.id }) else { return false }
      let target = saved.sendFX(current.channel)
      guard target.bypass == (!next.nodes.isEmpty && bypassed),
        target.editorGraph.matchesEditor(next) || (current.channel == .stereo && live && target.graph == nil && saved.fx == settings)
      else { return false }
      assign(target)
      guard patch == destination else { return false }
    }
    guard !live || patch.topologyMatches(edits.patch) else {
      message = tr("停止采集后再更改效果器连接。", "Stop capture before changing effect connections.")
      return false
    }
    do {
      if let forward { try edits.step(forward, live: live) }
      else { try edits.edit(patch, live: live, graphEditor: editor) }
      sendEditor?.revision = patchRevision
      changed()
      return true
    } catch {
      message = error.localizedDescription
      return false
    }
  }

  private func sendAvailable(_ wire: LoopCable3, in graph: LoopGraph3) -> Bool {
    let source = wire.source
    guard let bus = graph.buses.first(where: { $0.id == wire.bus }) else { return false }
    if let uid = source.inputDevice(in: graph), let channel = source.inputIndex {
      guard let input = LoopEndpoints3.unique(uid, in: inputs), (0..<input.channels).contains(channel)
      else { return false }
    }
    if let id = source.app, !apps.contains(where: { $0.id == id }) { return false }
    return !bus.monitor || (LoopEndpoints3.unique(graph.output, in: outputs)?.channels ?? 0) >= 2
  }

  func edit(_ change: (inout LoopPatch3) -> Void) {
    guard canMix else { return }
    focusOverview(.routing)
    var next = edits.patch
    change(&next)
    do { try edits.edit(next, live: live); changed() } catch { message = error.localizedDescription }
  }
  private func changed() {
    dryPreset = nil
    if !locked && recovery?.patch != edits.patch { cancelRecovery() }
    if !graph.cables.contains(where: { $0.id == selected }) { selected = nil }
    message = ""
    mixer?.update(graph)
  }
  func drag(_ active: Bool) {
    guard !active || canMix else { return }
    if active { focusOverview(.routing) }
    edits.drag(active)
  }
  func history(_ forward: Bool) {
    guard canMix else { return }
    do { try edits.step(forward, live: live); changed() } catch { message = error.localizedDescription }
  }
  /// A card changes only the sends for one interface. Preserve other UIDs, app
  /// cables and the identity, gain and mute of each retained send.
  typealias InputMap = [UUID: [Int: Double]]
  func inputMap(_ device: String) -> InputMap {
    var map = InputMap()
    for wire in graph.cables where wire.source.inputDevice(in: graph) == device {
      if let channel = wire.source.inputIndex { map[wire.bus, default: [:]][channel] = wire.pan }
    }
    return map
  }
  func configureInputs(_ device: String, _ sends: InputMap) throws {
    guard readyToEdit, !device.isEmpty, let port = inputs.first(where: { $0.id == device }),
      sends.allSatisfy({ bus, routes in
        graph.buses.contains { $0.id == bus } && routes.allSatisfy {
          (0..<min(port.channels, 96)).contains($0.key) && (-1...1).contains($0.value)
        }
      }) else { throw OpusError(tr("声卡或通道不可用。", "Interface or channel unavailable.")) }
    let old = inputMap(device)
    let next = sends.filter { !$0.value.isEmpty }
    guard old != next else { return }
    if !next.isEmpty && edits.patch.monitored && graph.output == device {
      throw OpusError(tr("请先更换监听输出以避免回授。", "Choose a different monitor output first to prevent feedback."))
    }
    var patch = edits.patch
    if !patch.sources.contains(where: { $0.inputIndex != nil }) { patch.graph.device = device }
    let topology = patch.graph
    patch.graph.cables.removeAll { wire in
      guard wire.source.inputDevice(in: topology) == device, let channel = wire.source.inputIndex else { return false }
      return next[wire.bus]?[channel] == nil
    }
    for bus in graph.buses {
      guard let entries = next[bus.id] else { continue }
      for (channel, pan) in entries.sorted(by: { $0.key < $1.key }) {
        let source = topology.inputSource(device: device, channel: channel)
        patch.connect(source, to: bus.id)
        if let i = patch.graph.cables.firstIndex(where: { $0.bus == bus.id && $0.source == source }) {
          patch.graph.cables[i].pan = pan
        }
      }
    }
    for source in topology.connectedSources where source.inputDevice(in: topology) == device {
      if !patch.graph.cables.contains(where: { $0.source == source }) { patch.remove(source) }
    }
    focusOverview(.routing)
    try edits.edit(patch, live: false)
    changed()
  }
  func addInput(device: String, channel: Int, to bus: UUID) {
    var map = inputMap(device)
    guard map[bus]?[channel] == nil else { return }
    map[bus, default: [:]][channel] = 0
    do { try configureInputs(device, map) } catch { message = error.localizedDescription }
  }
  func add(_ sources: [LoopSource3], to bus: UUID) {
    edit { patch in for source in sources { patch.connect(source, to: bus) } }
    selected = graph.cables.first(where: { $0.source == sources.first && $0.bus == bus })?.id
  }
  func patch(_ source: LoopSource3, to bus: UUID) {
    if let link = graph.cables.first(where: { $0.source == source && $0.bus == bus }) {
      selected = link.id
    } else { add([source], to: bus) }
  }
  private func room(_ desk: Desk3?) -> (seconds: Double, bytes: Int) {
    guard edits.patch.recordings > 0, let desk else { return (900, LoopMixer3.maxTakeBytes) }
    let score = desk.score
    let clock = score.clock
    let duration = max(0, min(900, clock.duration - clock.seconds(desk.at)))
    var bytes = score.impulses.reduce(0) { $0 + $1.count }
    for part in score.parts {
      bytes += part.sample?.count ?? 0
      for c in part.clips { bytes += c.audio.count }
      for z in part.zones { bytes += z.audio.count }
    }
    return (duration, max(0, 180 * 1024 * 1024 - bytes))
  }

  /// Freeze the available time at Start. A playhead move during capture
  /// cannot increase the allocated take or move the countdown forward.
  func remainingRecording(_ desk: Desk3?) -> Double? {
    if let activeLimit { return max(0, activeLimit - elapsed) }
    let room = room(desk)
    return LoopMixer3.recordingDuration(armed: edits.patch.recordings, seconds: room.seconds, bytes: room.bytes)
  }

  static func clockText(_ seconds: Double) -> String {
    if seconds > 0 && seconds < 1 { return tr("不足 1 秒", "< 1 s") }
    let whole = Int(seconds)
    return String(format: "%02d:%02d", whole / 60, whole % 60)
  }

  func recordingLabel(_ remaining: Double) -> String {
    let time = Self.clockText(remaining)
    if sharedBus != nil { return tr("录音和共享剩余 \(time)", "Rec & share · \(time) left") }
    return tr("剩余 \(time)", "\(time) left")
  }
  func start(_ desk: Desk3?, publication: LoopPublish3? = nil) {
    guard readyToEdit, !devices.quitting else { return }
    drag(false)
    do {
      let patch = edits.patch
      if !patch.apps.isEmpty || publication != nil { listApps() }
      if let publication {
        guard busInstalled, apps.contains(where: { $0.id == publication.excluding }) else {
          throw OpusError(tr("请检查虚拟总线和接收应用，然后刷新。",
            "Check the virtual device and receiving app, then refresh."))
        }
      }
      let plan = try playback.checkCapture(patch, publication: publication)
      #if BANDROOM_TESTING
        if fixtureClock && (!plan.independent.isEmpty || patch.wholeSystem || patch.needsInput ||
          patch.monitored || publication != nil) { throw Failure.invalid }
      #endif
      try patch.ready(inputs: inputs, outputs: outputs, available: Set(apps.map(\.id)), publication: publication)
      let selectedDevices = try LoopEndpoints3(patch, inputs: inputs, outputs: outputs)
      guard (desk?.score.parts.count ?? 0) + patch.recordings <= Opus.trackLimit else {
        throw OpusError(tr("音轨数超限。", "Not enough tracks available."))
      }
      let room = room(desk)
      let limit = LoopMixer3.recordingDuration(armed: patch.recordings, seconds: room.seconds, bytes: room.bytes)
      guard limit != 0 else {
        throw OpusError(tr("录音空间不足。请增加小节、释放工程空间或减少录音总线。",
          "No room to record. Add bars, free project space or arm fewer buses."))
      }
      try claimAudio()
      devices.cancelChange()
      capturePlan = plan
      endpoints = selectedDevices
      recovery = nil
      sharedBus = publication?.bus
      desk?.stop()
      selection = desk.map(PhraseSelection3.init)
      activeLimit = limit
      phase = .starting
      elapsed = 0
      levels = []
      message = ""
      starting = Task { [weak self] in
        guard let self else { return }
        do {
          if patch.needsInput {
            guard await AVCaptureDevice.requestAccess(for: .audio) else {
              throw OpusError(tr("请允许访问麦克风。", "Allow microphone access in System Settings."))
            }
          }
          try Task.checkCancellation()
          let mix = try await Task.detached { [clock] in
            try LoopMixer3(graph: patch.graph, seconds: room.seconds, bytes: room.bytes,
              publishedBus: publication?.bus, clock: clock)
          }.value
          try Task.checkCancellation()
          mixer = mix
          let failure: @Sendable (String) -> Void = { [weak self, weak mix] reason in
            Task { @MainActor in
              guard let self, let mix, self.mixer === mix else { return }
              self.stop(reason)
            }
          }
          let cue = patch.monitored ? LoopFault3 { [weak self, weak mix] _ in
            Task { @MainActor in
              guard let self, let mix, self.mixer === mix else { return }
              self.loseMonitor()
            }
          } : nil
          monitorSignal = cue
          // An already playing client can be captured directly, without asking
          // ScreenCaptureKit for a list of windows. Never widen an app selection.
          let playing = plan.independent.isEmpty ? [] : await Task.detached {
            AppPlayback3.apps().map(\.id)
          }.value
          let (taps, scoped) = plan.inputs(playing: Set(playing))
          let scopes: [String?] = patch.wholeSystem ? [nil] : scoped.map { $0 }
          for bundle in scopes {
            try Task.checkCancellation()
            let stream = AppAudioCapture3()
            streams.append(stream)
            let left: LoopSource3 = bundle.map { .application($0, 0) } ?? .system(0)
            let right: LoopSource3 = bundle.map { .application($0, 1) } ?? .system(1)
            try await stream.start(bundleID: bundle, receive: { stamp, l, r in
              l.withUnsafeBufferPointer { a in
                r.withUnsafeBufferPointer { b in
                  mix.pushStereo(left, right, host: stamp, left: a, right: b)
                }
              }
            }, failed: failure)
          }
          try Task.checkCancellation()
          // A stop during an OS consent dialog must also cancel the control
          // worker before it can connect another tap, input or monitor.
          guard playback.owns(plan) else { throw PlaybackError3.interrupted }
          try await withThrowingTaskGroup(of: Void.self) { [hardware] group in
            group.addTask {
              try hardware.start(patch.graph, mixer: mix, apps: taps,
                endpoints: selectedDevices, monitorSignal: cue, failed: failure)
            }
            try await group.waitForAll()
          }
          try Task.checkCancellation()
          if publication != nil {
            try await Task.detached { [publisher] in
              try publisher.start(render: { l, r in mix.publish(left: l, right: r) }, failed: failure)
            }.value
            try Task.checkCancellation()
          }
          if !plan.feeds.isEmpty {
            let prepared = try await Task.detached { try plan.prepare(mix, failed: failure) }.value
            try Task.checkCancellation()
            guard playback.owns(plan) else { throw PlaybackError3.interrupted }
            // No suspension through commit. stop() rolls back any partial attach.
            links = prepared
            for link in links { try link.feed.attach(link.stream) }
          }
          mix.begin(at: clock())
          phase = .running
          polling = Task { [weak self] in
            var tick = 0
            while !Task.isCancelled {
              if tick % 8 == 0 { self?.checkMicrophoneAccess() }
              tick &+= 1
              guard !Task.isCancelled else { return }
              let result = mix.status()
              self?.inputLevels = result.inputs
              self?.elapsed = result.elapsed
              self?.levels = result.levels
              if result.full { self?.stop(atLimit: true); return }
              try? await Task.sleep(for: .milliseconds(65))
            }
          }
        } catch {
          if !Task.isCancelled { stop(error.localizedDescription) }
        }
      }
    } catch { message = error.localizedDescription }
  }
  func stop(_ reason: String = "", atLimit: Bool = false) {
    guard phase == .running || phase == .starting else { return }
    let wasRunning = live
    let wasSharing = sharedBus != nil
    let interruption = reason.isEmpty ? nil : makeRecovery(reason)
    drag(false)
    mixer?.stopReceiving()
    monitorSignal?.cancel()
    monitorSignal = nil
    endpoints = nil
    let draining = links
    for link in draining { link.detach() }
    links = []
    capturePlan = nil
    phase = .stopping
    polling?.cancel()
    starting?.cancel()
    Task {
      await starting?.value
      starting = nil
      polling = nil
      await monitorShutdown?.value
      monitorShutdown = nil
      if sharedBus != nil {
        await Task.detached { [publisher] in publisher.stop() }.value
        sharedBus = nil
      }
      for stream in streams { await stream.stop() }
      streams = []
      await Task.detached { [hardware] in
        hardware.stop()
        for link in draining { link.stream.finish() }
      }.value
      if let current = mixer, wasRunning {
        do {
          let completed = try await Task.detached {
            try current.close(interrupted: interruption != nil).map {
              LoopTake3(name: $0.bus.name, wav: $0.wav, duration: $0.duration)
            }
          }.value
          takes.append(contentsOf: completed)
          if atLimit {
            message = wasSharing
              ? tr("录音时间已到，共享已停止。若要再次共享，请重新确认。",
                "Recording limit reached. Sharing stopped. Confirm a new share to send again.")
              : tr("已达到录音时限。", "Recording limit reached.")
          }
        } catch { message = error.localizedDescription }
      }
      if var interruption {
        interruption.kept = !takes.isEmpty
        recovery = interruption
        message = reason
      } else { recovery = nil }
      activeLimit = nil
      inputLevels = [:]
      levels = []
      mixer = nil
      phase = .idle
      releaseAudio()
      applyOutputOrder()
    }
  }
  /// The menu bar keeps the session alive. Do not interrupt redirected players
  /// or drop takes. Stop capture so it never continues unseen.
  func closeWindow() {
    sendEditor = nil
    finishGestures()
    windowHidden = true
    if busy {
      if playback.active { playback.onIdle = { [weak self] in self?.releaseAudio() } }
      stop()
      return
    }
    if !followSystem { close() }
  }
  func showWindow() {
    windowHidden = false
    closing = false
    if !ownsWorkspace { open() }
  }
  func close() {
    sendEditor = nil
    trimDrag(false)
    devices.invalidate()
    closing = true
    scan = UUID()
    drag(false)
    if busy {
      // Keep the lease until the last HAL callback has been drained, including
      // closure of a host while a permission dialog is still pending.
      if playback.active { playback.onIdle = { [self] in releaseAudio() } }
      stopAll()
      return
    }
    playback.onIdle = nil
    playback.clear()
    workspace = nil
    ownsWorkspace = false
  }
  func discard() { savedTakes.removeAll(); takes = []; selection = nil; message = "" }
  func insertionIssue(_ desk: Desk3, reviewed: [UUID]) -> String? {
    guard canAdjustPlayback, !locked, !reviewed.isEmpty, takes.map(\.id) == reviewed, let selection else {
      return tr("录音已变化，请重新查看。", "The takes changed. Review them again.")
    }
    if playback.active {
      return tr("请先还原应用输出。", "Restore app outputs before adding takes.")
    }
    guard (try? selection.validate(desk)) != nil else {
      return tr("工程或光标已变化。录音已保留，可取消并导出 WAV。",
        "The project or cursor changed. Your takes are safe. Cancel to export WAVs.")
    }
    return nil
  }
  func insert(_ desk: Desk3, reviewed: [UUID]) -> Bool {
    if let issue = insertionIssue(desk, reviewed: reviewed) { message = issue; return false }
    guard let selection else { return false }
    do { try desk.insertRoutes(takes, selection: selection); discard(); return true }
    catch { message = error.localizedDescription; return false }
  }
  func export(_ take: LoopTake3) {
    let panel = NSSavePanel()
    panel.allowedContentTypes = [.wav]
    panel.nameFieldStringValue = take.name + ".wav"
    if panel.runModal() == .OK, let url = panel.url {
      do { try export(take, to: url) }
      catch { message = error.localizedDescription }
    }
  }
  func export(_ take: LoopTake3, to url: URL) throws {
    try take.wav.write(to: url, options: .atomic)
    if takes.contains(where: { $0.id == take.id }) {
      let destination = url.standardizedFileURL
      // Reusing a file for another take replaced that export.
      savedTakes = savedTakes.filter { $0.value != destination }
      savedTakes[take.id] = destination
    }
    message = url.lastPathComponent
  }
}

extension LoopSession3 {
  private func checkRecipe(_ patch: LoopPatch3, replacing previous: LoopPatch3) throws {
    guard readyToEdit, pane == .canvas, edits.patch == previous else {
      throw OpusError(tr("接线或录音状态已变化，请重新打开引导。",
        "Routing or recording changed. Reopen Guided setup."))
    }
    try patch.ready(inputs: inputs, outputs: outputs, available: Set(apps.map(\.id)))
    try playback.checkCapture(patch)
  }

  func previewRecipe(_ recipe: StudioRecipe3, replacing previous: LoopPatch3) throws -> LoopPatch3 {
    let patch = try recipe.patch()
    try checkRecipe(patch, replacing: previous)
    return patch
  }

  func applyRecipe(_ preview: LoopPatch3, replacing previous: LoopPatch3) throws {
    try checkRecipe(preview, replacing: previous)
    drag(false)
    try edits.edit(preview, live: false)
    changed()
  }
}
#endif
