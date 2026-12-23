#if os(macOS)
import AppKit
import AVFoundation
import Foundation

/// Local fixtures only. Never open a workspace, enumerate devices or start audio.
struct LoopRoutingCheck3 {
  @MainActor static func run(_ check: (Bool, String) throws -> Void) throws {
    let input = AudioPort3(id: "interface", name: "Fixture in", channels: 2)
    let out = AudioPort3(id: "headphones", name: "Fixture out", channels: 2)
    let mono = AudioPort3(id: "mono", name: "Mono out", channels: 1)
    let app = "test.bandroom.reference"
    let mic = LoopSource3.input(1)
    let left = LoopSource3.application(app, 0)
    let right = LoopSource3.application(app, 1)
    var patch = LoopPatch3()
    let id = patch.graph.buses[0].id
    patch.graph.device = input.id
    patch.graph.output = out.id
    patch.graph.buses[0].monitor = true
    func ready(_ p: LoopPatch3, available: Set<String> = []) -> Bool {
      (try? p.ready(inputs: [input], outputs: [input, out, mono], available: available)) != nil
    }
    try check(!ready(patch), "An empty routing board cannot start")
    patch.connect(mic, to: id)
    patch.connect(mic, to: id)
    try check(ready(patch) && patch.sources == [mic] && patch.graph.cables.count == 1,
      "Connecting one named hardware channel twice is idempotent")
    var bad = patch
    bad.graph.output = input.id
    try check(!ready(bad), "Shared input and monitor devices cannot feed back")
    bad.graph.output = mono.id
    try check(!ready(bad), "Monitoring requires an available stereo output")
    bad.graph.buses[0].monitor = false
    try check(ready(bad), "Record-only patches do not require a monitor device")
    bad.graph.buses[0].record = false
    try check(!ready(bad), "At least one destination must be active")
    let send = LoopPublish3(bus: id, excluding: "test.call")
    try send.validate(patch, inputs: [input])
    try check((try? send.validate(bad, inputs: [input])) != nil
      && (try? bad.ready(inputs: [input], outputs: [], available: [], publication: send)) != nil,
      "Virtual send is an independent explicit destination")
    var returns = input
    returns.labels = ["Mic", "Loopback Mix 2"]
    try check((try? send.validate(patch, inputs: [returns])) == nil,
      "Hardware mix returns cannot be published")
    bad.connect(.application("test.call", 0), to: id)
    try check((try? send.validate(bad, inputs: [input])) == nil,
      "The receiving application cannot be in its own mix")
    bad = patch
    bad.connect(.system(0), to: id)
    try check((try? send.validate(bad, inputs: [input])) == nil,
      "Shared audio rejects whole-system returns")
    bad = patch
    bad.graph.device = VirtualBus3.uid
    try check((try? send.validate(bad, inputs: [input])) == nil,
      "The published input cannot be a source")
    bad = patch
    bad.graph.device = "missing"
    try check(!ready(bad), "A missing input cannot fall back to a default device")
    bad = patch
    bad.connect(.input(2), to: id)
    try check(!ready(bad), "A third channel cannot be taken from a two-channel device")
    bad = patch
    bad.graph.buses.append(LoopBus3(name: "Unwired"))
    try check(!ready(bad), "Every active bus must have an incoming cable")
    bad.connect(mic, to: bad.graph.buses[1].id)
    try check(ready(bad), "A single source may feed two buses")
    bad.removeBus(bad.graph.buses[1].id)
    bad.removeBus(id)
    try check(bad == patch, "Removing a bus removes its cables and protects the last bus")

    patch.connect(left, to: id)
    patch.connect(right, to: id)
    try check(!ready(patch) && ready(patch, available: [app]) && patch.apps == [app]
      && patch.graph.cables.map(\.pan) == [0, -1, 1],
      "App scope requires the selected app and preserves stereo pan beside hardware")
    bad = patch
    bad.connect(.system(0), to: id)
    try check((try? bad.validate()) == nil, "A preset cannot combine whole-system and per-app scopes")
    bad.remove(left)
    bad.remove(right)
    try check(ready(bad) && bad.wholeSystem && bad.apps.isEmpty, "System audio can accompany hardware")
    bad = patch
    bad.sources.append(.application("unused.reference", 0))
    try check(ready(bad, available: [app]) && bad.apps == [app],
      "An unpatched app requests no capture scope")
    bad = patch
    for i in 0..<8 { bad.connect(.application("test.extra.\(i)", 0), to: id) }
    try check((try? bad.validate()) == nil, "Reject more than eight application streams")
    func invalid(_ change: (inout LoopPatch3) -> Void) -> Bool {
      var p = patch
      change(&p)
      return (try? p.validate()) == nil
    }
    try check(invalid { $0.graph.cables.append(LoopCable3(source: mic, bus: id)) }
      && invalid { $0.graph.cables[1].id = $0.graph.cables[0].id }
      && invalid { $0.sources.append(mic) }
      && invalid { $0.graph.buses.append($0.graph.buses[0]) },
      "Reject duplicate endpoints, cable IDs, sources and bus IDs")
    try check(invalid { $0.graph.cables[0] = LoopCable3(source: .input(1), bus: UUID()) } && invalid { $0.sources.removeFirst() }
      && invalid { $0.graph.cables[0].pan = .nan } && invalid { $0.graph.buses[0].gainDB = 13 }
      && invalid { $0.sources.append(.system(2)) }
      && invalid { $0.sources.append(.application("studio.rebuilt.bandroom3", 0)) }
      && invalid { $0.sources.append(.application("studio.rebuilt.bandroom3.audio", 1)) },
      "Reject dangling connections, invalid gain, pan, channels and self capture")

    // A serialized patch may have been edited outside macOS. Loading into
    // history and requesting I/O must each check Mac endpoint policy.
    var foreign = patch
    let selfID = "studio.rebuilt.bandroom3.audio"
    foreign.connect(.application(selfID, 0), to: id)
    let decoded = try JSONDecoder().decode(LoopPatch3.self, from: JSONEncoder().encode(foreign))
    var rejected = LoopEdits3()
    try rejected.edit(patch, live: false)
    try rejected.step(false, live: false)
    let before = rejected.patch
    try check((try? rejected.edit(decoded, live: false)) == nil
      && rejected.patch == before && rejected.canRedo && !rejected.canUndo
      && !ready(decoded, available: [app, selfID]),
      "A decoded self-capture patch cannot bypass endpoint checks or consume redo")
    try rejected.step(true, live: false)
    try check(rejected.patch == patch, "A failed patch import retains the previous edit")

    var changes = LoopEdits3()
    let empty = changes.patch
    try changes.edit(patch, live: false)
    changes.drag(true)
    var mix = patch
    for step in 1...12 {
      mix.graph.cables[0].gainDB = -Double(step)
      mix.graph.cables[0].pan = Double(step) / 12
      try changes.edit(mix, live: true)
    }
    changes.drag(false)
    try changes.step(false, live: true)
    try check(changes.patch == patch && changes.canRedo, "A continuous live drag undoes in one step")
    changes.drag(true)
    try changes.edit(mix, live: true)
    try changes.edit(patch, live: true)
    changes.drag(false)
    try changes.edit(patch, live: true)
    try check(changes.canRedo && (try? changes.step(false, live: true)) == nil
      && changes.patch == patch && changes.canUndo && changes.canRedo,
      "An unchanged drag and a blocked live topology undo preserve the redo branch")
    try changes.step(true, live: true)
    try check(changes.patch == mix, "Live redo restores all fader and pan changes")
    var rewired = mix
    rewired.remove(right)
    try check((try? changes.edit(rewired, live: true)) == nil && changes.patch == mix,
      "A live edit cannot disconnect a feed")
    try changes.step(false, live: false)
    try changes.step(false, live: false)
    try check(changes.patch == empty && (try? changes.step(true, live: true)) == nil
      && changes.canRedo, "A live topology redo is blocked without consuming history")
    try changes.step(true, live: false)
    try check(changes.patch == patch, "Stopped redo restores wiring without starting audio")

    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
    defer { try? FileManager.default.removeItem(at: folder) }
    try recovery(folder: folder, check)
    try recipes(folder: folder, check)
    try mixerHandoff(folder: folder, check)
    try overviewGeometry(check)
    try overview(folder: folder, check)
    try multiDeviceEdits(folder: folder, check)
    try sourceMix(patch, folder: folder, check)
    try presets(patch, folder: folder, check)
    try recordingTime(folder: folder, check)
    try insert(folder: folder, check)
  }

  @MainActor private static func recovery(folder: URL, _ check: (Bool, String) throws -> Void) throws {
    let original = StudioLanguage.shared.english
    defer { StudioLanguage.shared.english = original }
    StudioLanguage.shared.english = true
    let input = AudioPort3(id: "test.usb", name: "Interface", channels: 2, labels: ["A", "B"],
      sampleRate: 44100, objectID: 7)
    let other = AudioPort3(id: "test.other", name: input.name, channels: 2, labels: input.labels,
      sampleRate: 44100, objectID: 8)
    let monitor = AudioPort3(id: "test.cue", name: "Headphones", channels: 2, sampleRate: 48000, objectID: 9)
    let s = LoopSession3(testPresetURL: folder.appending(path: "Recovery.json"))
    let bus = s.graph.buses[0].id
    s.updateDevices([input], [monitor], virtual: true)
    s.addInput(device: input.id, channel: 1, to: bus)
    s.setMonitor(bus, output: monitor.id)
    let patch = s.edits.patch
    let snapshot = try LoopEndpoints3(patch, inputs: [input], outputs: [monitor])
    var replaced = input
    replaced.objectID = 17
    var relabeled = input
    relabeled.labels.reverse()
    try check(snapshot.inputProblem([other, input]) == nil && snapshot.inputProblem([other]) != nil &&
      snapshot.inputProblem([replaced]) != nil && snapshot.inputProblem([relabeled]) != nil &&
      snapshot.inputProblem([input, replaced]) != nil &&
      (try? LoopEndpoints3(patch, inputs: [input, replaced], outputs: [monitor])) == nil,
      "CR2 · selection survives reordering but rejects ambiguous UIDs, replacement objects and remapped channels")
    let base = AVAudioTime.hostTime(forSeconds: 1)
    func begin(frames: Int = 0, sharing: Bool = false) throws -> LoopMixer3 {
      let mix = try LoopMixer3(graph: s.graph, seconds: 1, bytes: 200000, publishedBus: sharing ? bus : nil,
        clock: { base + AVAudioTime.hostTime(forSeconds: 0.25) })
      mix.begin(at: base)
      if frames > 0 {
        [Float](repeating: 0, count: frames).withUnsafeBufferPointer {
          mix.push(.input(1), host: base, samples: $0)
        }
      }
      try s.simulateCapture(mix, sharing: sharing ? bus : nil)
      return mix
    }
    func drain() throws {
      let deadline = Date().addingTimeInterval(5)
      while s.locked || s.retrying || s.checkingExports {
        guard Date() < deadline else { throw OpusError("Capture recovery timeout") }
        RunLoop.main.run(until: Date().addingTimeInterval(0.005))
      }
    }
    let old = try begin(frames: 4800, sharing: true)
    s.updateDevices([input], [other], virtual: true)
    let warning = s.recovery?.id
    s.updateDevices([input], [monitor], virtual: true)
    try check(warning != nil && s.recovery?.id == warning && s.monitorInterrupted && s.sharedBus == bus &&
      s.edits.patch == patch && !s.followSystem && s.recoveryText?.contains("Recording continues") == true,
      "CR3 · monitor loss preserves recording and send without substituting or resuming a monitor")
    s.updateDevices([], [], virtual: false)
    s.updateDevices([], [], virtual: false)
    try check(s.phase == .stopping, "CR4 · loss of input stops capture immediately despite an earlier monitor fault")
    try drain()
    guard let take = s.takes.first else { throw Failure.invalid }
    let held = s.recovery?.id
    let export = folder.appending(path: "Interrupted.wav")
    try s.export(take, to: export)
    s.updateDevices([input], [monitor], virtual: true)
    s.retryCapture(nil)
    try check(!s.locked && !s.retrying && s.sharedBus == nil && s.takes.count == 1 &&
      s.takes.first?.id == take.id && take.wav.count == 44 + 4800 * 4 && s.savedTakes[take.id] == export &&
      held == s.recovery?.id && s.recoveryText?.contains("1 take kept") == true &&
      s.recoveryText?.contains("Sharing stopped") == true && (try? old.close()) == nil,
      "CR4 · one valid span survives duplicate events, replug and a blocked Retry during export review")
    s.cancelRecovery()
    try check(s.recovery == nil && s.allTakesSaved && !s.busy,
      "CR4 · Cancel dismisses the warning without discarding a take or restarting audio")
    s.finishSavedTakes()
    try drain()
    try check(s.takes.isEmpty && (try? Data(contentsOf: export)) == take.wav,
      "CR4 · verified export retains the exact interrupted recording")
    _ = try begin()
    var changed = input
    changed.sampleRate = 96000
    s.updateDevices([changed], [monitor], virtual: true)
    try drain()
    try check(s.takes.isEmpty && s.recoveryText?.contains("Sample rate changed") == true &&
      s.recoveryText?.contains("No usable audio") == true && s.canRetry,
      "CR5 · an unsafe clock change with no frames creates no WAV and explains the interruption")
    s.updateDevices([], [], virtual: false)
    s.retryCapture(nil)
    try drain()
    try check(!s.busy && s.takes.isEmpty && s.recovery != nil && !s.message.isEmpty,
      "CR5 · Retry revalidates the original inputs and refuses an empty inventory")
    s.updateDevices([relabeled], [monitor], virtual: true)
    s.retryCapture(nil)
    try drain()
    try check(!s.busy && s.recovery != nil && s.message.contains("channels"),
      "CR5 · Retry cannot borrow a newly labeled input from the same UID and index")
    s.updateDevices([input], [monitor], virtual: true)
    StudioLanguage.shared.english = false
    s.fixtureAccess = false
    _ = try begin(frames: 256)
    try drain()
    try check(s.recoveryText?.contains("麦克风授权") == true && s.takes.first?.wav.count == 44 + 256 * 4,
      "CR6 · revoked access closes even a short valid span with localized feedback")
  }

  @MainActor private static func recipes(folder: URL, _ check: (Bool, String) throws -> Void) throws {
    let file = folder.appending(path: "Studio-recipes.json")
    let session = LoopSession3(testPresetURL: file)
    let input = AudioPort3(id: "in", name: "Interface", channels: 2)
    let other = AudioPort3(id: "other", name: "Interface", channels: 1)
    let output = AudioPort3(id: "out", name: "Headphones", channels: 2)
    let app = "test.reference"
    func devices() { session.previewDevices([input, output], inputs: [input, other], apps: [(app, "Player")]) }
    devices()
    let directory = folder.appending(path: "Fixture-ownership")
    let owner = try CaptureLease3(workspace: true, directory: directory)
    try withExtendedLifetime(owner) {
      try check((try? CaptureLease3(workspace: true, directory: directory)) == nil,
        "R54 · a second host cannot claim the same isolated workspace")
    }
    let original = session.edits.patch
    var practice = StudioRecipe3()
    func preview(_ draft: StudioRecipe3) throws -> LoopPatch3 {
      try session.previewRecipe(draft, replacing: original)
    }
    try check((try? preview(practice)) == nil, "R54 · opening a recipe grants no input or output")
    practice.first = .channel(input.id, 1)
    practice.second = .app(app)
    practice.output = input.id
    try check((try? preview(practice)) == nil, "R54 · shared input and monitor device blocked")
    practice.output = output.id
    let dry = try preview(practice)
    let record = dry.graph.buses[0], phones = dry.graph.buses[1]
    try check(record.record && !record.monitor && !phones.record && phones.monitor
      && dry.graph.output == output.id && dry.graph.cables.filter { $0.bus == record.id }.map(\.source) == [.input(1)]
      && dry.graph.cables.filter { $0.bus == phones.id }.map(\.source) == [.application(app, 0), .application(app, 1)]
      && !dry.wholeSystem && dry.graph.cables.allSatisfy { $0.fx == nil }
      && session.edits.patch == original && !session.edits.canUndo && !session.busy,
      "R54 · preview and cancellation leave the patch intact, reference is monitor only")
    practice.monitorInstrument = true
    let software = try preview(practice)
    try check(software.graph.cables.filter { $0.source == .input(1) }.count == 2
      && software.recordings == 1 && software.graph.recordingFX.isEmpty,
      "R54 · optional software monitor has its own instrument send")
    session.previewDevices([output], inputs: [input])
    try check((try? session.applyRecipe(software, replacing: original)) == nil && !session.edits.canUndo,
      "R54 · a vanished app cannot be replaced with system audio")
    session.previewDevices([output], apps: [(app, "Player")])
    try check((try? session.applyRecipe(software, replacing: original)) == nil && !session.edits.canUndo,
      "R54 · a vanished input cannot fall back to another channel")
    session.previewDevices([], inputs: [input], apps: [(app, "Player")])
    try check((try? session.applyRecipe(software, replacing: original)) == nil && !session.edits.canUndo,
      "R54 · losing headphones cannot silently switch the monitor to speakers")
    devices()
    session.playback.populate([(app, "Player")])
    session.playback.previewPlaying(app)
    try check((try? session.applyRecipe(software, replacing: original)) == nil && !session.edits.canUndo,
      "R54 · an active Mixer player cannot be monitored twice")
    session.playback.previewPlaying(nil)
    try session.applyRecipe(software, replacing: original)
    try check(session.edits.patch == software && session.sharedBus == nil && session.phase == .idle
      && (try? session.applyRecipe(dry, replacing: original)) == nil,
      "R54 · apply leaves Start and sharing separate and rejects an obsolete preview")
    session.history(false)
    try check(!session.edits.canUndo && session.edits.patch == original, "R54 · practice undoes in one edit")
    session.history(true)
    try check(session.edits.patch == software && !session.busy, "R54 · redo never captures")
    var printTest = software.graph
    let fx = SendFX3(order: [.eq], mid: 4)
    guard let monitorWire = printTest.cables.first(where: { $0.bus == printTest.buses[1].id }),
      let recordWire = printTest.cables.first(where: { $0.bus == printTest.buses[0].id }) else { throw Failure.invalid }
    printTest.setFX(fx, for: monitorWire)
    try check(printTest.recordingFX.isEmpty, "R54 · headphone effects stay off the dry take")
    printTest.setFX(fx, for: recordWire)
    try check(printTest.recordingFX == [printTest.buses[0]], "R54 · printed effects identify the armed bus")
    var lesson = StudioRecipe3(kind: .teaching)
    lesson.first = .channel(input.id, 0)
    lesson.second = lesson.first
    try check((try? session.previewRecipe(lesson, replacing: software)) == nil,
      "R54 · two participants cannot be assigned the same source")
    lesson.second = .channel(input.id, 1)
    let sameInterface = try session.previewRecipe(lesson, replacing: software)
    try check(sameInterface.graph.cables.map(\.source) == [.input(0), .input(1)]
      && Set(sameInterface.graph.cables.map(\.bus)).count == 2,
      "R54 · channels on one interface can be separate teaching tracks")
    lesson.second = .channel(other.id, 0)
    let pair = try session.previewRecipe(lesson, replacing: software)
    try session.applyRecipe(pair, replacing: software)
    try check(pair.recordings == 2 && !pair.monitored && pair.graph.output.isEmpty
      && pair.graph.cables.map(\.source) == [.input(0), .interface(other.id, 0)]
      && pair.graph.buses.map(\.id) == pair.graph.cables.map(\.bus)
      && pair.apps.isEmpty && !pair.wholeSystem && !session.busy,
      "R54 · independent teaching sources keep distinct UIDs, buses and no inherited monitoring")
    session.history(false)
    try check(session.edits.patch == software, "R54 · teaching undoes to the complete practice patch")
    session.previewPendingTake()
    try check((try? session.applyRecipe(pair, replacing: software)) == nil && session.takes.count == 1,
      "R54 · pending review blocks recipe replacement")
  }

  /// OV-04. The same canvas coordinates drive drawing, tracing and scrolling.
  @MainActor private static func overviewGeometry(_ check: (Bool, String) throws -> Void) throws {
    func fits(_ layout: OverviewLayout3) -> Bool {
      guard let master = layout.outputRect else { return false }
      let bounds = CGRect(origin: .zero, size: layout.size)
      func column(_ cards: [CGRect]) -> Bool {
        cards.allSatisfy { !$0.isEmpty && bounds.contains($0) }
          && cards.indices.dropFirst().allSatisfy { cards[$0 - 1].maxY < cards[$0].minY }
      }
      let destinations = layout.busRects + [master]
      return column(layout.sourceRects) && column(destinations)
        && layout.sourceRects.allSatisfy { source in
          destinations.allSatisfy { source.maxX + 30 <= $0.minX }
        }
    }
    let narrow = CGSize(width: 720, height: 335), wide = CGSize(width: 1220, height: 615)
    let small = OverviewLayout3(viewport: narrow, sources: 3, buses: 1, hasOutput: true)
    let large = OverviewLayout3(viewport: wide, sources: 3, buses: 1, hasOutput: true)
    try check(small.compact && !large.compact && small.size == narrow && large.size == wide
      && fits(small) && fits(large),
      "Overview fits a take, three sources and the master at both window sizes without port overlap")
    let crowded = OverviewLayout3(viewport: narrow, sources: 32, buses: 8, hasOutput: true)
    try check(crowded.sourceRects.count == 32 && crowded.busRects.count == 8
      && crowded.size.width == narrow.width && crowded.size.height > narrow.height && fits(crowded),
      "All 32 players, eight buses and the master fit the vertical scroll extent without horizontal clipping")
    guard let source = crowded.sourceRects.last, let bus = crowded.busRects.first else { throw Failure.invalid }
    let a = CGPoint(x: source.maxX, y: source.midY), b = CGPoint(x: bus.minX, y: bus.midY)
    let forward = OverviewCable3.point(from: a, to: b, fraction: 0.25)
    let reverse = OverviewCable3.point(from: b, to: a, fraction: 0.75)
    try check(hypot(forward.x - reverse.x, forward.y - reverse.y) < 0.001,
      "Forward and reverse traces meet on the curved wire")
    try check(OverviewCable3.contains(forward, from: a, to: b, tolerance: 8),
      "A tap on the long curved wire selects it")
    try check(!OverviewCable3.contains(CGPoint(x: a.x, y: b.y), from: a, to: b, tolerance: 8),
      "A point outside the curved wire hit area is rejected")
    let followsWire = (0...40).allSatisfy { step in
      let p = OverviewCable3.point(from: a, to: b, fraction: CGFloat(step) / 40)
      return OverviewCable3.contains(p, from: a, to: b, tolerance: 0.1)
        && OverviewCable3.contains(p, from: b, to: a, tolerance: 0.1)
    }
    try check(followsWire, "Tracing either direction selects the full centerline in the 32-player layout")
    let end = CGPoint(x: a.x + 100, y: a.y)
    try check(OverviewCable3.contains(CGPoint(x: a.x - 8, y: a.y), from: a, to: end, tolerance: 8)
      && !OverviewCable3.contains(CGPoint(x: a.x - 6, y: a.y + 6), from: a, to: end, tolerance: 8),
      "Cable ends use a round eight-point hit target")
    try check(OverviewCable3.point(from: a, to: b, fraction: -0.5) == a
      && OverviewCable3.point(from: a, to: b, fraction: 1.5) == b
      && OverviewCable3.point(from: a, to: a, fraction: 0.5) == a
      && OverviewCable3.contains(CGPoint(x: a.x + 3, y: a.y + 4), from: a, to: a, tolerance: 5)
      && !OverviewCable3.contains(b, from: a, to: a, tolerance: 5),
      "Cable travel clamps at both ports and a collapsed wire retains a bounded circular hit target")
  }

  /// OV-02/03/04. The recording graph and the app mix share a view. They
  /// retain their own history and meters even when the same row has two sends.
  @MainActor private static func overview(folder: URL, _ check: (Bool, String) throws -> Void) throws {
    var history = OverviewEnvelopeHistory3()
    history.record(peak: 1, elapsed: 0, live: true)
    for index in 1...OverviewEnvelopeHistory3.capacity {
      history.record(peak: 0.25, elapsed: Double(index), live: true)
    }
    history.record(peak: 1, elapsed: Double(OverviewEnvelopeHistory3.capacity), live: true)
    try check(history.levels == Array(repeating: Float(0.25), count: OverviewEnvelopeHistory3.capacity),
      "Overview keeps one reading per meter update and evicts old peaks")
    history.record(peak: .nan, elapsed: 0, live: true)
    history.record(peak: 2, elapsed: 1, live: true)
    try check(history.levels == [0, 1], "A new take resets the envelope and bounds invalid levels")
    history.record(peak: 1, elapsed: 2, live: false)
    try check(history.levels.isEmpty && history.lastElapsed == nil, "Stopping clears the Overview envelope")

    guard AppPlayback3.supported else { return }
    let session = LoopSession3(testPresetURL: folder.appending(path: "Overview.json"))
    let desk = session.playback
    let m4 = AudioPort3(id: "m4", name: "MOTU M4", channels: 4)
    let keys = AudioPort3(id: "keys", name: "Keys", channels: 2)
    let out = AudioPort3(id: "usb", name: "USB Headphones", channels: 2)
    let players: [PlaybackDesk3.App] = (1...6).map { ("test.overview.app\($0)", "Player \($0)") }
    let guest: PlaybackDesk3.App = ("test.overview.guest", "Guest")
    let music = players[0].id
    let first = session.graph.buses[0].id, second = LoopBus3(name: "Practice")
    session.previewDevices([m4, keys, out], inputs: [m4, keys], apps: players + [guest])
    session.edit {
      $0.graph.device = m4.id
      $0.graph.buses.append(second)
      $0.connect(.input(0), to: first)
      $0.connect(.input(0), to: second.id)
      $0.connect(.interface(keys.id, 0), to: second.id)
      $0.connect(.application(guest.id, 0), to: second.id)
      $0.connect(.application(guest.id, 1), to: second.id)
    }
    session.setMonitor(second.id, output: out.id)
    let patch = session.edits.patch
    desk.populate(players + [guest], favorites: [guest])
    session.pane = .overview
    let prepared = session.overviewRows
    try check(!session.busy && prepared.count == 9 && Set(prepared.map(\.id)).count == 9
      && prepared.filter { $0.appID == guest.id }.count == 1,
      "Overview coalesces stereo and favorite duplicates, preserving input 1 on two devices")
    guard let guitar = prepared.first(where: { $0.source == .input(0) }),
      let guestRow = prepared.first(where: { $0.appID == guest.id }),
      let rack = desk.rack(music) else { throw Failure.invalid }
    try check(Set(guitar.buses.map(\.id)) == [first, second.id] && guitar.monitor == out.name && !guitar.monitorAudible
      && !guestRow.playback && guestRow.buses.map(\.id) == [second.id] && !guestRow.shared,
      "Overview names both sends, the shared monitor and the captured app's single recording bus")

    // Both activation orders must reject a captured app or a secondary input UID.
    func rejects(_ id: String, _ device: String) -> Bool {
      (try? PlaybackDesk3.check(id: id, output: device, outputs: session.outputs, capturing: patch)) == nil
    }
    try check(rejects(guest.id, out.id) && rejects(music, keys.id) && !rejects(music, out.id),
      "Capture first blocks the guest app and secondary input device but allows independent headphones")
    var meters: [String: PlaybackMeter3] = [:]
    for app in players {
      desk.rack(app.id)?.edit { $0 = PlaybackProfile3(outputUID: out.id) }
      meters[app.id] = PlaybackMeter3()
    }
    desk.previewRoutes(meters)
    var conflict = patch
    conflict.connect(.application(music, 0), to: first)
    conflict.graph.buses[0].monitor = true
    try check((try? desk.checkCapture(conflict)) == nil, "A routed player cannot also feed a monitored bus")
    rack.edit { $0.outputUID = keys.id }
    try check((try? desk.checkCapture(patch)) == nil, "Playback first blocks a secondary input device collision")
    rack.edit { $0.outputUID = out.id }
    try desk.checkCapture(patch)
    for app in players { desk.rack(app.id)?.outputLocked = true }
    session.previewMeters([0.42, 0.25], elapsed: 36, sharing: second.id)
    guard let song = session.overviewRows.first(where: { $0.appID == music }) else { throw Failure.invalid }
    try check(song.playback && song.isRouted && song.output == out.name && song.buses.isEmpty && !song.shared
      && session.overviewRows.first(where: { $0.appID == guest.id })?.shared == true,
      "A private player has no WAV or share send while the recorded guest is on the shared bus")
    try check(session.overviewRows.first(where: { $0.id == guitar.id })?.monitorAudible == true,
      "The prepared headphone send becomes audible only after capture starts")
    session.edit { $0.graph.buses[1].muted = true }
    guard let dry = session.overviewRows.first(where: { $0.id == guitar.id }) else { throw Failure.invalid }
    try check(dry.audible && !dry.monitorAudible && dry.mutedBusIDs == [second.id],
      "An unmuted recording bus cannot light a separately muted monitor send")
    session.focusedTarget.step(false)
    try check(session.edits.patch == patch && session.live && desk.isAudible(music),
      "Undoing monitor mute restores the live patch without disturbing playback")
    let original = rack.profile
    session.setOverviewGain(guitar, dB: .nan)
    session.setOverviewGain(song, dB: 6)
    try check(session.edits.patch == patch && rack.profile == original && session.overviewFocus == .routing,
      "Invalid Overview levels preserve the original controls and focused history")
    session.overviewDrag(song, true)
    for step in 1...6 { session.setOverviewGain(song, dB: -Double(step)) }
    session.overviewDrag(song, false)
    let edited = rack.profile
    try check(abs(edited.gain - pow(10.0, -6.0 / 20)) < 0.00001 && session.edits.patch == patch,
      "Lowering accompaniment by 6 dB leaves both recording buses intact")
    session.focusedTarget.step(false)
    try check(rack.profile == original, "One Overview undo restores the complete app fader gesture")
    session.focusedTarget.step(true)
    let staleApp = session.focusedTarget
    session.toggleOverviewMute(guitar)
    staleApp.step(false)
    try check(session.graph.mix(for: .input(0)).muted && rack.profile == edited,
      "Switching to a guitar invalidates the previous app command")
    session.focusedTarget.step(false)
    try check(session.edits.patch == patch && rack.profile == edited, "Routing undo leaves the player at its new level")
    session.focusOverview(.master)
    desk.toggleMasterMute()
    try check(desk.masterMuted && session.edits.patch == patch && rack.profile == edited,
      "Overview master mute leaves capture and saved app controls alone")
    session.focusedTarget.step(false)
    try check(!desk.masterMuted && desk.isAudible(music), "Overview master has its own undo target")

    let staleMaster = session.focusedTarget
    let modes: [LoopSession3.Pane] = [.canvas, .playback, .overview]
    for index in 0..<50 { session.pane = modes[index % modes.count] }
    session.pane = .overview
    staleMaster.step(true)
    try check(staleMaster.canRedo && !desk.masterMuted && session.focusedTarget.canRedo,
      "Returning to Overview invalidates the old master command while retaining the current redo")
    session.setMonitor(second.id, output: nil)
    try check(session.live && session.edits.patch == patch && session.sharedBus == second.id
      && session.levels == [0.42, 0.25] && session.elapsed == 36 && desk.states.count == 6
      && desk.rack(music) === rack && meters.allSatisfy { desk.meter($0.key) === $0.value },
      "Fifty simulated workspace changes keep six meters and two live buses, with monitor wiring locked")
    session.openOverviewMixer(song)
    try check(session.pane == .playback && desk.selected === rack && session.edits.patch == patch
      && desk.states.count == 6 && session.live, "Opening the exact mixer strip leaves both paths active")
    session.pane = .overview
    session.previewMeters([])
    session.edit { $0 = conflict }
    guard let held = session.overviewRows.first(where: { $0.appID == music }) else { throw Failure.invalid }
    try check(held.playback && held.isRouted && held.audible && held.buses.map(\.id) == [first]
      && !held.shared && !held.monitorAudible,
      "A routed player keeps its prepared patch visible without lighting a stopped monitor")
    desk.previewRoutes([:])
    session.setOverviewGain(held, dB: -30)
    try check(session.edits.patch == conflict && rack.profile == edited && !session.busy
      && session.overviewRows.first(where: { $0.appID == music })?.playback == false,
      "A late app drag after Restore cannot change a prepared capture source or restart a route")
    guard let restored = session.overviewRows.first(where: { $0.appID == music }) else { throw Failure.invalid }
    desk.previewRoutes(meters)
    session.toggleOverviewMute(restored)
    try check(session.edits.patch == conflict && rack.profile == edited && desk.isAudible(music),
      "A late capture mute cannot change the same app after it moves into playback")
    desk.previewRoutes([:])
    session.edit { $0.graph.device = "replacement" }
    let replacement = session.edits.patch
    session.setOverviewGain(guitar, dB: -12)
    try check(replacement.graph.device == "replacement" && session.edits.patch == replacement,
      "A stale IN 1 fader cannot change channel 1 on a replacement interface")
    session.previewPendingTake()
    let pending = session.takes.map(\.id)
    guard let player = session.overviewRows.first(where: { $0.playback }),
      let id = player.appID, let channel = desk.rack(id) else { throw Failure.invalid }
    let oldGain = channel.profile.gain
    session.setOverviewGain(player, dB: -19)
    try check(channel.profile.gain != oldGain && session.focusedTarget.canUndo &&
      session.overviewRows.filter { !$0.playback }.allSatisfy { !$0.canEdit },
      "A pending take locks recording inputs but keeps independent playback adjustable")
    session.focusedTarget.step(false)
    try check(channel.profile.gain == oldGain && session.takes.map(\.id) == pending && session.edits.patch == replacement,
      "Undoing a playback adjustment preserves the pending take and its recording patch")
    for app in players {
      desk.rack(app.id)?.outputLocked = false
      desk.rack(app.id)?.reset()
    }
  }

  @MainActor private static func mixerHandoff(folder: URL, _ check: (Bool, String) throws -> Void) throws {
    guard AppPlayback3.supported else { return }
    let session = LoopSession3(testPresetURL: folder.appending(path: "Handoff.json"))
    let desk = session.playback
    let source = "test.handoff.player"
    let favorite = ("test.handoff.other", "Other")
    let right = LoopSource3.application(source, 1)
    let bus = session.graph.buses[0].id
    session.previewDevices([], apps: [(source, "Reference")])
    session.edit { $0.connect(right, to: bus) }
    let patch = session.edits.patch
    let saved = desk.savedFavorites
    desk.populate([], favorites: [favorite])
    desk.selectMaster()
    session.message = "Previous capture error"
    session.openInMixer(.system(0))
    session.openInMixer(.application("test.handoff.stale", 0))
    try check(session.pane == .canvas && desk.masterSelected,
      "System audio and stale source cards cannot open an unrelated player")
    session.openInMixer(right)
    let rack = desk.selected
    try check(session.pane == .playback && session.message.isEmpty && rack?.bundleID == source && !desk.masterSelected
      && desk.routingIndex == 1 && desk.name(source) == "Reference" && !desk.canRoute(source)
      && desk.waitingForSource == "Reference" && !desk.isFavorite(source),
      "A right-only app source opens the exact idle channel with a playback hint")
    desk.populate([(source, "Reference")], favorites: [favorite])
    try check(desk.canRoute(source) && desk.waitingForSource == nil && desk.selected === rack
      && desk.apps.map(\.id) == [favorite.0, source],
      "The exact client replaces the idle row without a duplicate or an automatic route")
    desk.populate([], favorites: [favorite])
    try check(desk.selected === rack && desk.waitingForSource != nil && !session.busy
      && session.edits.patch == patch && desk.savedFavorites == saved,
      "Refreshing the source keeps the channel and preserves the patch and favorites")
    session.pane = .canvas
    desk.populate([], favorites: [favorite])
    try check(desk.apps.map(\.id) == [favorite.0] && desk.routingIndex == nil,
      "Leaving the mixer releases the temporary row")
    session.previewMeters([0.1])
    session.openInMixer(right)
    try check(session.pane == .canvas && session.live && !desk.active,
      "A capture in progress cannot be silently handed over or stopped")
  }

  @MainActor private static func recordingTime(folder: URL, _ check: (Bool, String) throws -> Void) throws {
    let session = LoopSession3(testPresetURL: folder.appending(path: "Recording-time.json"))
    let desk = Desk3(exercise: try Opus().checked())
    desk.at = 1.25
    let original = desk.score
    let previous = StudioLanguage.shared.english
    defer { StudioLanguage.shared.english = previous }
    StudioLanguage.shared.english = true
    let available = session.remainingRecording(desk) ?? 0
    let timeline = desk.score.clock.duration - desk.score.clock.seconds(desk.at)
    try check(available > 0 && abs(available - timeline) < 1 / 48000.0
      && LoopSession3.clockText(session.remainingRecording(nil) ?? 0) == "08:44",
      "The embedded window starts at the cursor and the standalone window starts with the full budget")
    session.previewMeters([0.1], elapsed: 0.5, sharing: session.graph.buses[0].id, desk: desk)
    desk.at = 0
    try check(session.remainingRecording(desk) == available - 0.5
      && session.recordingLabel(65) == "Rec & share · 01:05 left",
      "The active countdown follows the frozen recording window, including a shared send")
    StudioLanguage.shared.english = false
    try check(session.recordingLabel(65) == "录音和共享剩余 01:05" && LoopSession3.clockText(0.1) == "不足 1 秒",
      "The Chinese countdown distinguishes the last partial second from zero")
    session.previewMeters([])
    session.edit { $0.graph.buses[0].record = false }
    try check(session.remainingRecording(desk) == nil && session.sharedBus == nil,
      "An unarmed patch has no countdown and does not retain a share")
    session.history(false)
    try check(session.remainingRecording(desk) != nil && session.sharedBus == nil && !session.live
      && desk.score == original, "Undo restores the deadline without resuming sharing or changing the score")
    desk.at = desk.score.length - 1.0 / 3840
    try check(session.remainingRecording(desk) == 0 && !session.live,
      "A cursor with less than the minimum take left shows no recording room before permission requests")
  }

  @MainActor private static func multiDeviceEdits(folder: URL, _ check: (Bool, String) throws -> Void) throws {
    let session = LoopSession3(testPresetURL: folder.appending(path: "Cards.json"))
    let main = session.graph.buses[0].id
    let m4 = AudioPort3(id: "test.m4", name: "M4", channels: 4)
    let usb = AudioPort3(id: "test.usb", name: "USB", channels: 4)
    session.previewDevices([m4, usb], inputs: [m4, usb])
    let solo: LoopSession3.InputMap = [main: [0: 0]]
    let pair: LoopSession3.InputMap = [main: [0: -1, 1: 1]]
    let trimmed: LoopSession3.InputMap = [main: [0: 0.25]]
    try session.configureInputs(m4.id, solo)
    try session.configureInputs(usb.id, pair)
    try check(session.inputMap(m4.id) == solo && session.inputMap(usb.id) == pair,
      "Both cards keep IN 1 and the second card keeps its stereo pair")
    try check(session.monitorOutputs.isEmpty, "Exclude every input interface from monitor choices")
    let paired = session.edits.patch
    try session.configureInputs(usb.id, trimmed)
    try check(session.inputMap(usb.id) == trimmed && session.inputMap(m4.id) == solo,
      "Changing one card drops its stereo partner without modifying the other card")
    let reconfigured = session.edits.patch
    let invalid: [LoopSession3.InputMap] = [[main: [0: 0.75, 1: .nan]], [main: [0: 0.75, 99: 1]],
      [main: [0: 0.75], UUID(): [1: 1]]]
    for bad in invalid {
      try check((try? session.configureInputs(usb.id, bad)) == nil && session.edits.patch == reconfigured,
        "A bad channel, pan or unknown bus cannot partially change a card")
    }
    session.history(false)
    try check(session.edits.patch == paired, "Undo skips rejected edits and restores the stereo pair")
    session.history(true)
    try check(session.edits.patch == reconfigured, "Redo restores the USB configuration only")
  }

  @MainActor private static func sourceMix(
    _ patch: LoopPatch3, folder: URL, _ check: (Bool, String) throws -> Void
  ) throws {
    let left = patch.sources[1], right = patch.sources[2]
    let legacy = try JSONEncoder().encode(patch)
    let restored = try JSONDecoder().decode(LoopPatch3.self, from: legacy)
    try check(!String(decoding: legacy, as: UTF8.self).contains("sourceMix")
      && restored.graph.mix(for: left) == LoopSourceMix3(),
      "Older patches without source controls open at unity")
    var edits = LoopEdits3()
    try edits.edit(restored, live: false)
    try check(!edits.canStep(false, live: true), "Live undo is disabled at a wiring boundary")
    edits.drag(true)
    for db in 1...8 {
      var next = edits.patch
      next.graph.setMix(LoopSourceMix3(gainDB: -Double(db)), for: right)
      try edits.edit(next, live: true)
    }
    edits.drag(false)
    let adjusted = edits.patch
    try check(adjusted.graph.mix(for: left).gainDB == -8 && adjusted.graph.cables == patch.graph.cables
      && adjusted.graph.connectedSources == [.input(1), left], "One app control leaves the cable mix intact")
    try edits.step(false, live: true)
    try check(edits.patch == restored && edits.canStep(true, live: true),
      "One live undo restores every stereo route after a drag")
    try edits.step(true, live: true)
    try check(edits.patch == adjusted, "One live redo restores the grouped level")
    var removed = adjusted
    removed.remove(left)
    try check(removed.graph.mix(for: right).gainDB == -8, "A right-only app keeps its source control")
    removed.remove(right)
    try removed.validate()
    try check(removed.graph.sourceMix == nil, "Removing the last app port clears its source control")
    var bad = adjusted
    bad.graph.setMix(LoopSourceMix3(gainDB: .nan), for: left)
    try check((try? bad.validate()) == nil, "Nonfinite source gain is rejected")
    bad.graph.setMix(LoopSourceMix3(gainDB: -1), for: left)
    bad.graph.setMix(LoopSourceMix3(muted: true), for: .system(0))
    try check((try? bad.validate()) == nil, "A stale source control cannot target a missing port")
    let file = folder.appending(path: "Source-controls.json")
    let session = LoopSession3(testPresetURL: file)
    session.edit { $0 = adjusted }
    session.editSource(right) { $0.muted = true }
    let muted = session.edits.patch
    session.savePreset("Reference")
    session.history(false)
    try check(session.edits.patch == adjusted, "Source mute is a separate undo action")
    session.loadPreset("Reference")
    try check(session.edits.patch == muted && session.graph.mix(for: left).muted && !session.protectsTake,
      "Saved stereo source mute and gain return without starting a session")
    session.close()
    session.editSource(right) { $0.muted = false }
    try check(!session.canMix && !session.ownsWorkspace && session.edits.patch == muted,
      "The menu cannot edit a closed workspace")
  }

  @MainActor private static func presets(
    _ patch: LoopPatch3, folder: URL, _ check: (Bool, String) throws -> Void
  ) throws {
    let file = folder.appending(path: "Test-presets.json")
    let first = LoopSession3(testPresetURL: file)
    first.edit { $0 = patch }
    first.savePreset("  Lesson  ")
    let saved = try Data(contentsOf: file)
    first.edit { $0.graph.buses[0].name = "Modified" }
    first.savePreset("Lesson")
    try check(first.presetNames == ["Lesson"] && !first.message.isEmpty
      && (try? Data(contentsOf: file)) == saved, "Duplicate preset names preserve saved data")
    let session = LoopSession3(testPresetURL: file)
    let before = session.edits.patch
    session.loadPreset("Lesson")
    try check(session.edits.patch == patch && !session.locked && session.inputs.isEmpty
      && session.outputs.isEmpty && session.apps.isEmpty && session.takes.isEmpty,
      "Loading a saved preset restores routing without opening devices or apps")
    session.history(false)
    try check(session.edits.patch == before && session.edits.canRedo, "Preset load is one undo step")
    var invalid = patch
    invalid.graph.cables[0] = LoopCable3(source: .input(1), bus: UUID())
    try JSONEncoder().encode(["Broken": invalid]).write(to: file, options: .atomic)
    session.loadPreset("Broken")
    try check(!session.message.isEmpty && session.edits.patch == before && session.edits.canRedo,
      "Invalid stored wiring preserves the current graph and redo")
    session.history(true)
    try check(session.edits.patch == patch && !session.locked, "Redo uses saved state without rereading the preset")
    session.removePreset("Broken")
    let bank = try JSONDecoder().decode([String: LoopPatch3].self, from: Data(contentsOf: file))
    try check(bank.isEmpty && session.edits.patch == patch, "Removing a preset leaves the active graph intact")
    var effected = LoopPatch3()
    effected.graph.device = "fx-input"
    effected.graph.buses[0].name = "Phones"
    effected.connect(.input(0), to: effected.graph.buses[0].id)
    effected.graph.setFX(SendFX3(order: [.eq], low: 2), for: effected.graph.cables[0])
    let valid = try JSONEncoder().encode(["Lesson": effected])
    try valid.write(to: file)
    session.loadPreset("Lesson")
    try check(session.edits.patch == patch && session.message.contains("Phones") && (try? Data(contentsOf: file)) == valid,
      "FX5 · Missing input leaves the active patch and the saved send intact")
    session.previewDevices([], inputs: [AudioPort3(id: "fx-input", name: "Test input", channels: 1)])
    session.loadPreset("Lesson")
    try check(session.edits.patch == effected && !session.live, "FX4 · Reopen restores controls without capture")
    session.history(false)
    let corrupt = Data(String(decoding: valid, as: UTF8.self).replacingOccurrences(of: "\"eq\"", with: "\"unknown\"").utf8)
    try corrupt.write(to: file)
    session.loadPreset("Lesson")
    try check(session.edits.patch == patch && session.message.contains("Lesson") && session.message.contains("1")
      && session.edits.canRedo && (try? Data(contentsOf: file)) == corrupt,
      "FX5 · Unknown effect identifies the saved send without consuming redo or writing the bank")
  }

  @MainActor private static func quit(
    _ takes: [LoopTake3], folder: URL, _ check: (Bool, String) throws -> Void
  ) throws {
    let previous = StudioLanguage.shared.english
    defer { StudioLanguage.shared.english = previous }
    let file = folder.appending(path: "Quit-fixture.json")
    let idle = LoopSession3(testPresetURL: file)
    let normal = AudioTermination3()
    try check(normal.requestQuit() == .terminateNow, "Studio quits normally without a routing sheet")
    normal.attach(idle, embedded: true)
    try check(normal.requestQuit() == .terminateNow && idle.message.isEmpty, "An idle sheet allows Quit")

    for embedded in [true, false] {
      for phase in [LoopSession3.Phase.starting, .running, .stopping] {
        let gate = AudioTermination3()
        let session = LoopSession3(testPresetURL: file, phase: phase)
        gate.attach(session, embedded: embedded)
        gate.attach(idle, embedded: embedded)
        try check(gate.requestQuit() == .terminateCancel && session.phase == phase && !session.message.isEmpty,
          "A second view cannot bypass active routing protection")
      }
      let gate = AudioTermination3()
      let session = LoopSession3(testPresetURL: file, takes: takes)
      gate.attach(session, embedded: embedded)
      StudioLanguage.shared.english = true
      try check(gate.requestQuit() == .terminateCancel && session.message.contains("Clear")
        && session.message.contains("project") == embedded, "Pending takes explain the available English actions")
      StudioLanguage.shared.english = false
      try check(gate.requestQuit() == .terminateCancel && session.message.contains("清除")
        && session.message.contains("写入工程") == embedded, "Pending takes explain the available Chinese actions")
      for take in takes {
        let wav = folder.appending(path: take.name + ".wav")
        try session.export(take, to: wav)
        try check((try? Data(contentsOf: wav)) == take.wav && gate.requestQuit() == .terminateCancel
          && session.takes.count == takes.count, "Export keeps pending takes protected until explicitly finished")
      }
      session.discard()
      try check(gate.requestQuit() == .terminateNow && session.takes.isEmpty, "Clear releases Quit protection")
    }
    let hiddenPlayer = LoopSession3(testPresetURL: file)
    hiddenPlayer.playback.previewPlaying("test.lesson")
    hiddenPlayer.closeWindow()
    try check(hiddenPlayer.ownsWorkspace && hiddenPlayer.busy, "A closed window keeps the menu player active")
    hiddenPlayer.showWindow()
    hiddenPlayer.playback.previewPlaying(nil)
    hiddenPlayer.playback.onIdle?()
    try check(hiddenPlayer.ownsWorkspace, "Reopening before the player drains retains the workspace")
    hiddenPlayer.playback.previewPlaying("test.lesson")
    hiddenPlayer.closeWindow()
    hiddenPlayer.playback.previewPlaying(nil)
    hiddenPlayer.playback.onIdle?()
    try check(!hiddenPlayer.ownsWorkspace, "Restoring the final hidden player releases the workspace")
    let hidden = LoopSession3(testPresetURL: file, takes: takes)
    let background = AudioTermination3()
    background.attach(hidden, embedded: false)
    hidden.pane = .playback
    hidden.closeWindow()
    try check(!hidden.ownsWorkspace && hidden.takes.map(\.id) == takes.map(\.id)
      && hidden.takes.map(\.wav) == takes.map(\.wav) && background.requestQuit() == .terminateCancel,
      "Window close from App mixer preserves WAVs and Quit protection")
    let review = LoopSession3(testPresetURL: file, takes: takes)
    let gate = AudioTermination3()
    gate.attach(review, embedded: false)
    func finish() -> Bool {
      review.finishSavedTakes()
      let deadline = Date().addingTimeInterval(5)
      while review.checkingExports && Date() < deadline {
        RunLoop.current.run(until: Date().addingTimeInterval(0.01))
      }
      return review.takes.isEmpty
    }
    review.playback.previewPlaying("test.audio")
    StudioLanguage.shared.english = true
    try check(gate.requestQuit() == .terminateCancel && review.message.contains("App mixer"),
      "During playback Quit points to the mixer even when takes are pending")
    review.playback.previewPlaying(nil)
    let first = folder.appending(path: "first.wav")
    let second = folder.appending(path: "second.wav")
    try check((try? review.export(takes[0], to: folder)) == nil && review.savedTakes.isEmpty
      && !finish(), "Failed WAV writes do not count as exports")
    try review.export(takes[0], to: first)
    try check(!finish() && review.takes.count == 2, "Partial export retains all temporary takes")
    try review.export(takes[1], to: first)
    try check(!review.allTakesSaved && review.savedTakes[takes[0].id] == nil,
      "Overwriting another take does not count the same WAV twice")
    try review.export(takes[0], to: second)
    try takes[0].wav.write(to: first, options: .atomic)
    try check(!finish() && review.takes.count == 2 && review.savedTakes.count == 1,
      "An externally replaced WAV of the same size still needs export")
    try review.export(takes[1], to: first)
    let date = try first.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate!
    let output = try FileHandle(forWritingTo: first)
    try output.write(contentsOf: takes[0].wav)
    try output.close()
    try FileManager.default.setAttributes([.modificationDate: date], ofItemAtPath: first.path(percentEncoded: false))
    try check(!finish() && review.savedTakes[takes[1].id] == nil && gate.requestQuit() == .terminateCancel,
      "Changing WAV bytes in place with the original timestamp keeps Quit protection")
    try review.export(takes[1], to: first)
    try FileManager.default.removeItem(at: second)
    try check(!finish() && review.savedTakes[takes[0].id] == nil,
      "A missing export cannot silently clear a take")
    try review.export(takes[0], to: second)
    StudioLanguage.shared.english = true
    try check(review.allTakesSaved && gate.requestQuit() == .terminateCancel && review.message.contains("Done"),
      "The companion explains how to finish after exporting every take")
    try check(finish() && !review.allTakesSaved && review.savedTakes.isEmpty
      && gate.requestQuit() == .terminateNow && (try? Data(contentsOf: first)) == takes[1].wav
      && (try? Data(contentsOf: second)) == takes[0].wav, "Done releases Quit protection and keeps both WAVs")
    weak var released: LoopSession3?
    do {
      let sheet = LoopSession3(testPresetURL: file)
      released = sheet
      normal.attach(sheet, embedded: true)
    }
    try check(released == nil && normal.requestQuit() == .terminateNow, "The delegate never retains a dismissed sheet")
  }

  private final class QuitDriver: AppPlaybackDriver3 {
    var cleanup = [String]()
    func createTap(_ bundleID: String) throws {}
    func createAggregate(_ outputUID: String) throws {}
    func install(_ factory: (Double) -> AppPlayback3.Process, _ failed: @escaping AppPlayback3.Failure) throws {
      _ = factory(44100)
    }
    func begin() throws {}
    func end() { cleanup.append("stop") }
    func removeIO() { cleanup.append("io") }
    func destroyAggregate() { cleanup.append("device") }
    func destroyTap() { cleanup.append("tap") }
  }

  /// Supply the AppKit reply and alert callbacks. No real termination, dialog or audio device.
  @MainActor private static func autoQuit(
    _ takes: [LoopTake3], folder: URL, _ check: (Bool, String) throws -> Void
  ) throws {
    let file = folder.appending(path: "Quit-automatic.json")
    func wait(_ condition: () -> Bool) throws {
      let deadline = Date().addingTimeInterval(5)
      while !condition() {
        guard Date() < deadline else { throw OpusError("D3 · Quit did not finish") }
        RunLoop.main.run(until: Date().addingTimeInterval(0.005))
      }
    }
    let gate = AudioTermination3()
    var replies = [Bool](), prompts = 0, reopened = 0
    gate.reopen = { reopened += 1 }
    func quit(_ choice: NSApplication.ModalResponse = .alertSecondButtonReturn,
              timeout: Duration = .seconds(2)) -> NSApplication.TerminateReply {
      gate.beginQuit(timeout: timeout, review: { prompts += 1; return choice }, reply: { replies.append($0) })
    }
    let idle = LoopSession3(testPresetURL: file)
    gate.attach(idle, embedded: false)
    try check(quit() == .terminateNow && replies.isEmpty && prompts == 0,
      "D3 · idle Quit needs no confirmation or delayed reply")
    let studio = LoopSession3(testPresetURL: file, phase: .running)
    gate.attach(studio, embedded: true)
    try check(quit() == .terminateCancel && studio.live && replies.isEmpty,
      "D3 · embedded Studio retains its independent recording guard")
    studio.stop()
    try wait { !studio.busy }
    for phase in [LoopSession3.Phase.starting, .running] {
      let running = LoopSession3(testPresetURL: file, phase: phase)
      gate.attach(running, embedded: false)
      replies.removeAll()
      try check(quit() == .terminateLater && running.phase == .stopping && quit() == .terminateLater,
        "D3 · repeated Quit shares one cleanup during \(phase)")
      try wait { !replies.isEmpty }
      try check(replies == [true] && !running.busy && prompts == 0,
        "D3 · Quit waits for routing to stop and replies once")
    }
    if AppPlayback3.supported {
      let hidden = LoopSession3(testPresetURL: file)
      let desk = hidden.playback, driver = QuitDriver()
      let id = "test.audio.quit"
      desk.usePreviewApps(true)
      desk.fixtureDriver = driver
      desk.populate([(id: id, name: "Fixture")])
      guard let rack = desk.rack(id) else { throw Failure.invalid }
      rack.edit { $0 = PlaybackProfile3(outputUID: "fixture.dac") }
      desk.start(rack)
      try wait { desk.states[id] == .playing }
      hidden.closeWindow()
      gate.attach(hidden, embedded: false)
      replies.removeAll()
      try check(hidden.busy && quit() == .terminateLater, "D3 · menu bar Quit restores a hidden route")
      try wait { !replies.isEmpty }
      try check(replies == [true] && !hidden.busy && !hidden.ownsWorkspace && prompts == 0 &&
        driver.cleanup == ["stop", "io", "device", "tap"], "D3 · Quit waits for complete owned HAL teardown")
    }
    let pending = LoopSession3(testPresetURL: file, phase: .running)
    gate.attach(pending, embedded: false)
    replies.removeAll()
    try check(quit() == .terminateLater, "D3 · Quit reserves time to finalize a take")
    pending.previewPendingTake()
    let take = pending.takes[0], saved = folder.appending(path: "verified-quit.wav")
    try wait { !replies.isEmpty }
    try check(replies == [false] && prompts == 1 && !pending.busy && pending.takes.first?.id == take.id,
      "D3 · Cancel keeps the take that appeared during cleanup without restarting audio")
    try pending.export(take, to: saved)
    try Data([3, 2, 1]).write(to: saved)
    pending.pane = .playback
    replies.removeAll()
    try check(quit(.alertFirstButtonReturn) == .terminateLater, "D3 · Quit verifies previously exported audio")
    try wait { !replies.isEmpty }
    try check(replies == [false] && prompts == 2 && pending.takes.first?.id == take.id &&
      !pending.allTakesSaved && pending.pane == .canvas && reopened == 1,
      "D3 · Review opens Routing and keeps a take whose WAV changed")
    try pending.export(take, to: saved)
    replies.removeAll()
    try check(quit() == .terminateLater, "D3 · a repaired export can be checked again")
    try wait { !replies.isEmpty }
    try check(replies == [true] && prompts == 2 && pending.takes.isEmpty &&
      (try? Data(contentsOf: saved)) == take.wav, "D3 · byte-verified files survive a one-step Quit")
    let discard = LoopSession3(testPresetURL: file, takes: takes)
    gate.attach(discard, embedded: false)
    replies.removeAll()
    _ = gate.beginQuit(review: {
      discard.previewPendingTake()
      return .alertThirdButtonReturn
    }, reply: { replies.append($0) })
    try wait { !replies.isEmpty }
    try check(replies == [false] && !discard.takes.isEmpty, "D3 · stale confirmation cannot discard a new take")
    replies.removeAll()
    _ = quit(.alertThirdButtonReturn)
    try wait { !replies.isEmpty }
    try check(replies == [true] && discard.takes.isEmpty, "D3 · explicit discard clears only the reviewed takes")
    let stalled = LoopSession3(testPresetURL: file, phase: .stopping, takes: takes)
    gate.attach(stalled, embedded: false)
    replies.removeAll()
    _ = quit(timeout: .zero)
    try wait { !replies.isEmpty }
    try check(replies == [false] && !stalled.message.isEmpty && stalled.takes.map(\.id) == takes.map(\.id),
      "D3 · stalled teardown cancels Quit without discarding or forcing termination")
  }

  @MainActor private static func insert(folder: URL, _ check: (Bool, String) throws -> Void) throws {
    var score = Opus()
    score.parts[0].solo = true
    let desk = Desk3(exercise: try score.checked())
    desk.at = 1.25
    let before = desk.score
    let selection = PhraseSelection3(desk)
    let takes = ["Dry", "Reference"].enumerated().map { i, name in
      var wav = Bounce3.wavHeader(frames: 4800, rate: 48000, bits: 16)
      wav.append(Data(repeating: UInt8(i + 1), count: 4800 * 4))
      return LoopTake3(name: name, wav: wav, duration: 0.1)
    }
    let tooLong = LoopTake3(name: "Too long", wav: takes[0].wav, duration: 901)
    try check((try? desk.insertRoutes([], selection: selection)) == nil
      && (try? desk.insertRoutes([takes[0], tooLong], selection: selection)) == nil
      && desk.revision == selection.revision && !desk.canUndo,
      "Empty and partially invalid takes install nothing")
    try quit(takes, folder: folder, check)
    try autoQuit(takes, folder: folder, check)
    let session = LoopSession3(testPresetURL: folder.appending(path: "Pending.json"), takes: takes, selection: selection)
    let gate = AudioTermination3()
    gate.attach(session, embedded: true)
    let reviewed = takes.map(\.id)
    try check(session.insertionIssue(desk, reviewed: reviewed) == nil && session.takes.map(\.id) == reviewed
      && desk.score == before && !desk.canUndo, "R54 · opening and cancelling review is read-only")
    session.playback.previewPlaying("test.lesson")
    try check(!session.insert(desk, reviewed: reviewed) && session.takes.map(\.id) == reviewed && desk.score == before,
      "R54 · routed players must be restored before insertion")
    session.playback.previewPlaying(nil)
    try check(!session.insert(desk, reviewed: [reviewed[0]]) && session.takes.map(\.id) == reviewed
      && !desk.canUndo, "R54 · a stale review cannot add a different set")
    desk.at += 1
    try check(!session.insert(desk, reviewed: reviewed) && desk.score == before && gate.requestQuit() == .terminateCancel,
      "A moved cursor invalidates insertion and keeps pending takes protected")
    desk.at = selection.at
    let export = folder.appending(path: "Before-insert.wav")
    try session.export(takes[0], to: export)
    try check(session.insert(desk, reviewed: reviewed) && gate.requestQuit() == .terminateNow,
      "Successful insertion allows Studio to quit")
    let after = desk.score
    try check(!session.insert(desk, reviewed: reviewed) && desk.score == after && session.takes.isEmpty,
      "R54 · one review can only insert once")
    let parts = Array(after.parts.dropFirst(before.parts.count))
    try check(parts.count == takes.count && parts.map(\.name) == takes.map(\.name)
      && parts.allSatisfy { $0.solo && $0.instrument == 4 && $0.clips.count == 1 }
      && parts.flatMap(\.clips).map(\.audio) == takes.map(\.wav)
      && parts.flatMap(\.clips).allSatisfy { $0.start == selection.at && $0.duration == 0.1 }
      && desk.focus == parts.first?.id, "Insert two aligned solo-aware audio tracks with exact WAV bytes")
    let file = folder.appending(path: "Fixture.json")
    try after.data3().write(to: file, options: .atomic)
    let read = try Opus.read(Files3.read(file))
    try check(read == after, "Routed audio survives project save and reload")
    desk.history(false)
    try check(desk.score == before && !desk.canUndo && desk.canRedo,
      "One undo removes both inserted tracks")
    try check((try? desk.insertRoutes(takes, selection: selection)) == nil
      && desk.score == before && desk.canRedo, "Stale selection cannot overwrite the redo branch")
    desk.history(true)
    try check(desk.score == after && !desk.canRedo, "Redo restores original audio without recording")
    try check(session.takes.isEmpty && !session.busy && (try? Data(contentsOf: export)) == takes[0].wav,
      "R54 · project history never recreates pending audio or changes exported files")
  }
}
#endif
