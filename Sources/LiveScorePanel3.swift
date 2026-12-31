import Combine
import SwiftUI
import WebKit
#if os(macOS)
  import AppKit
  import UniformTypeIdentifiers
#endif

/// Only compact, local practice settings cross the lifetime of the private web view.
/// Re-encode the allowlisted fields so a page cannot persist project or PDF contents.
struct StudyResume3: Codable {
  let v: Int
  let id: String
  let inst: String
  let bar: Int
  let loop: Int
  let speed: Double

  static func validID(_ id: String) -> Bool {
    (1...64).contains(id.utf8.count) && id.utf8.allSatisfy {
      (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) || $0 == 45 || $0 == 95
    }
  }

  private struct History: Codable {
    let v: Int
    let items: [StudyResume3]
  }

  private var valid: Bool {
    // The reader checks the catalog's written measures. Bound the zero-based
    // start before subtraction so an untrusted count cannot overflow.
    v == 1 && Self.validID(id) && ["piano", "guitar"].contains(inst) &&
      (0..<512).contains(bar) && (0...(512 - bar)).contains(loop) &&
      [0.5, 0.75, 1, 1.25, 1.5].contains(speed)
  }

  static func sanitized(_ string: String?) -> String? {
    guard let string, string.utf8.count <= 48 * 1024 else { return nil }
    let data = Data(string.utf8)
    let decoder = JSONDecoder()
    if data.count <= 512, let single = try? decoder.decode(Self.self, from: data), single.valid {
      return try? String(decoding: JSONEncoder().encode(single), as: UTF8.self)
    }
    guard let history = try? decoder.decode(History.self, from: data), history.v == 2,
      (2...200).contains(history.items.count), history.items.allSatisfy(\.valid),
      Set(history.items.map(\.id)).count == history.items.count else { return nil }
    return try? String(decoding: JSONEncoder().encode(history), as: UTF8.self)
  }
}

/// Practice passages are measured in quarter-note beats from the selection's
/// start. Keep the arrangement's meter and tempo, including any existing ramps.
@MainActor struct StudyDraft3 {
  private struct Passage: Decodable {
    struct Note: Decodable {
      let pitch: Int
      let start, duration: Double
      let velocity: Int
    }
    let id, title, voice: String
    let startBar, endBar: Int
    let notes: [Note]
  }

  private let revision: UUID
  private let control: UUID
  private let clock: BeatClock3
  private let tail: Bar3
  private let passageEnd: Double
  private let track: Part3
  let summary: String
  var targets: ClosedRange<Int> { 1...min(512, clock.bars.count + 1) }

  struct Placement {
    let bar: Int
    let beat: Double
    let extra: Int

    var feedback: String {
      let extensionText = extra == 0 ? tr("工程长度不变", "No extension")
        : tr("延长 \(extra) 小节", extra == 1 ? "Adds 1 bar" : "Adds \(extra) bars")
      return tr("第 \(bar) 小节起 · \(extensionText)", "Starts at bar \(bar) · \(extensionText)")
    }
  }

  private static func requireAvailable(_ desk: Desk3, revision: UUID, stageReady: Bool) throws {
    guard desk.sheet == .liveScore, desk.revision == revision,
      stageReady, !desk.playing, !desk.rendering, !desk.saving, !desk.importing, !desk.isGrouping,
      desk.error.isEmpty else {
      throw OpusError(tr("工程已更改或正在使用。请结束当前操作并重新打开乐谱。",
        "The project changed or is busy. Finish the current action and reopen Live Score."))
    }
  }

  init(_ message: String, desk: Desk3, revision: UUID, stageReady: Bool) throws {
    try Self.requireAvailable(desk, revision: revision, stageReady: stageReady)
    let invalid = OpusError(tr("无法读取此乐段，请重新选择曲目。", "Choose a valid passage from the repertoire."))
    guard message.utf8.count <= 65536,
      let passage = try? JSONDecoder().decode(Passage.self, from: Data(message.utf8)),
      StudyResume3.validID(passage.id), ["piano", "guitar"].contains(passage.voice),
      (1...512).contains(passage.startBar), (passage.startBar...512).contains(passage.endBar),
      !passage.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
      passage.title.utf8.count <= 256, passage.title.rangeOfCharacter(from: .controlCharacters) == nil,
      (1...512).contains(passage.notes.count) else { throw invalid }

    let next = desk.score
    guard next.parts.count < Opus.trackLimit, next.noteCount + passage.notes.count <= 100000 else {
      throw OpusError(tr("工程已达轨道或音符上限。", "Track or note limit reached."))
    }
    let instrument = passage.voice == "guitar" ? 1 : 0
    let range = passage.startBar == passage.endBar
      ? String(passage.startBar) : "\(passage.startBar)–\(passage.endBar)"
    var part = Part3(name: "\(passage.title) · \(range)", instrument: instrument)
    var end = 0.0
    for note in passage.notes {
      guard (low[instrument]...high[instrument]).contains(note.pitch), (1...127).contains(note.velocity),
        note.start >= 0, note.start + 1e-6 >= end, note.duration >= 1.0 / 3840,
        note.start + note.duration <= 4096 else { throw invalid }
      end = note.start + note.duration
      part.notes.append(Tone3(pitch: note.pitch, start: note.start,
        duration: note.duration, velocity: note.velocity))
    }
    guard let last = next.bars.last, last.validMeter else { throw invalid }
    clock = next.clock
    tail = Bar3(n: last.n, d: last.d, bpm: last.endBPM, endBPM: last.endBPM)
    passageEnd = end
    track = part
    self.revision = revision
    control = desk.controlRevision
    let count = part.notes.count
    let instrumentName = tr(cn[instrument], en[instrument])
    summary = tr("《\(passage.title)》第 \(range) 小节 · \(instrumentName) · \(count) 个音符",
      "\(passage.title) · Bars \(range) · \(instrumentName) · \(count) notes")
    _ = try placement(atBar: 1)
  }

  // The native instrument indices are the first column in engine/instruments.js.
  private static let voices: [String: Int] = [
    "piano": 0, "epiano": 0, "guzheng": 7, "guitar": 1, "bass": 2,
    "strings": 32, "drums": 3, "organ": 5, "harp": 6, "erhu": 8,
    "violin": 9, "viola": 10, "cello": 11, "contrabass": 12, "flute": 13,
    "oboe": 14, "clarinet": 15, "bassoon": 16, "horn": 17, "trumpet": 18,
    "trombone": 19, "tuba": 20, "timpani": 21, "accordion": 22, "harmonica": 23,
    "harpsichord": 26, "celesta": 28, "nylon": 37, "overdrive": 40, "distortion": 41,
    "sax": 51, "vibraphone": 63, "marimba": 64, "kalimba": 76, "guqin": 79,
    "pipa": 80, "yangqin": 85, "xiao": 95, "sheng": 98, "suona": 99,
  ]

  private struct Import: Decodable {
    let kind: String
    let version: Int
    let voice: String
    let name: String?
    let bpm: Int?
    let notes: [Passage.Note]
    let sustain: [Knot3]?
  }

  /// Imported parts and recorded takes share placement and the save-first
  /// transaction. They never use the monophonic repertoire message.
  init(imported message: String, desk: Desk3, revision: UUID, stageReady: Bool) throws {
    try Self.requireAvailable(desk, revision: revision, stageReady: stageReady)
    let invalid = OpusError(tr("声部或演奏文件无效，请检查格式和数值。", "Invalid part or performance file. Check its format and values."))
    guard message.utf8.count <= 2_097_152 else { throw invalid }
    let data = Data(message.utf8)
    guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let payload = try? JSONDecoder().decode(Import.self, from: data), payload.version == 1,
      let instrument = Self.voices[payload.voice] else { throw invalid }
    let take = payload.kind == "bunla.play.take"
    let common: Set<String> = ["kind", "version", "voice", "notes"]
    let allowed = common.union(take ? ["bpm", "sustain", "board"] : ["name"])
    guard take || payload.kind == "bunla.score.part", Set(object.keys).isSubset(of: allowed),
      (1...(take ? 4096 : 16384)).contains(payload.notes.count),
      let events = object["notes"] as? [[String: Any]],
      events.allSatisfy({ Set($0.keys) == ["pitch", "start", "duration", "velocity"] }),
      let last = desk.score.bars.last, last.validMeter else { throw invalid }
    let title = take ? "Bunla Play" : payload.name ?? ""
    guard !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, title.utf8.count <= 256,
      title.rangeOfCharacter(from: .controlCharacters) == nil else { throw invalid }
    guard desk.score.parts.count < Opus.trackLimit, desk.score.noteCount + events.count <= 100000 else {
      throw OpusError(tr("工程已达轨道或音符上限。", "Track or note limit reached."))
    }
    var part = Part3(name: title, instrument: instrument)
    if payload.voice == "epiano" { part.piano = .tines }
    var mappedDrums = false
    var end = 0.0, previous = 0.0
    for note in payload.notes {
      var pitch = note.pitch
      if instrument == 3 {
        // Play pads and GM kits use MIDI numbers. Translate once, just like MIDI import.
        guard (35...81).contains(note.pitch) else { throw invalid }
        mappedDrums = mappedDrums || !drums.contains(note.pitch)
        pitch = Exchange3.drumIndex(note.pitch)
      }
      guard (low[instrument]...high[instrument]).contains(pitch) else {
        throw OpusError(tr("音符超出乐器音域，请先调整音高。", "A note is outside this instrument’s range. Edit the pitch first."))
      }
      guard (1...127).contains(note.velocity), note.start >= previous, note.duration >= 1.0 / 3840,
        note.start + note.duration <= (take ? 256 : 4096) else { throw invalid }
      part.notes.append(Tone3(pitch: pitch, start: note.start, duration: note.duration, velocity: note.velocity))
      previous = note.start
      end = max(end, note.start + note.duration)
    }
    if take {
      guard data.count <= 1_048_576, let bpm = payload.bpm, (40...220).contains(bpm),
        let points = payload.sustain, points.count <= 8192,
        let knots = object["sustain"] as? [[String: Any]],
        knots.allSatisfy({ Set($0.keys) == ["beat", "value", "shape"] }) else { throw invalid }
      if !points.isEmpty {
        guard points.first?.beat == 0, points.last?.value == 0 else { throw invalid }
        var prior = -1.0
        for point in points {
          guard point.beat > prior, point.beat <= 256, point.shape == "hold",
            point.value == 0 || point.value == 1 else { throw invalid }
          prior = point.beat
        }
        part.curves["sustain"] = points
        end = max(end, prior)
      }
      if let board = object["board"] {
        guard JSONSerialization.isValidJSONObject(board),
          let preset = try? FXPreset3.decode(JSONSerialization.data(withJSONObject: board)),
          FXPreset3.withinInstrumentBudget(desk.score.parts.compactMap(\.board) + [preset]) else {
          throw OpusError(tr("效果器编排无效或超出工程上限。", "Invalid board or project effect budget exceeded."))
        }
        part.board = preset
      }
    }
    clock = desk.score.clock
    tail = Bar3(n: last.n, d: last.d, bpm: last.endBPM, endBPM: last.endBPM)
    passageEnd = end
    track = part
    self.revision = revision
    control = desk.controlRevision
    let warning = desk.score.parts.contains(where: \.solo)
      ? tr("已有独奏，新轨暂时无声。", "Existing solo will mute this track. ") : ""
    let instrumentName = payload.voice == "epiano" ? tr("电钢琴", "Electric piano") : tr(cn[instrument], en[instrument])
    let kitWarning = mappedDrums ? tr("部分鼓音使用相近鼓位。", "Some drum sounds use nearby pads. ") : ""
    summary = warning + kitWarning + "\(title) · \(instrumentName) · " + tr("\(events.count) 个音符", "\(events.count) notes")
      + (part.board.map { " · " + $0.name } ?? "")
    _ = try placement(atBar: 1)
  }

  /// A one-based target may be the first bar after the project. Never let
  /// BeatClock3's clamping silently move an invalid request to another bar.
  func placement(atBar bar: Int) throws -> Placement {
    guard targets.contains(bar) else {
      throw OpusError(tr("请输入 1–\(targets.upperBound) 的小节号。",
        "Enter a bar from 1 to \(targets.upperBound)."))
    }
    let beat = clock.start(of: bar - 1)
    let extra = max(0, Int(ceil((beat + passageEnd - clock.length - 1e-6) / tail.beats)))
    guard clock.bars.count + extra <= 512 else {
      throw OpusError(tr("加入后将超过 512 小节。", "The resulting project would exceed 512 bars."))
    }
    guard clock.duration + Double(extra) * tail.beats * 60 / tail.bpm <= 900 else {
      throw OpusError(tr("加入后将超过 15 分钟。", "The resulting project would exceed 15 minutes."))
    }
    return Placement(bar: bar, beat: beat, extra: extra)
  }

  func apply(to desk: Desk3, stageReady: Bool, atBar bar: Int = 1) throws {
    try Self.requireAvailable(desk, revision: revision, stageReady: stageReady)
    let stale = OpusError(tr("选段已更改，请重试。", "The selection changed. Please try again."))
    guard desk.controlRevision == control else { throw stale }
    let target = try placement(atBar: bar)
    var candidate = desk.score
    var part = track
    for index in part.notes.indices { part.notes[index].start += target.beat }
    if var pedal = part.curves["sustain"] {
      for index in pedal.indices { pedal[index].beat += target.beat }
      part.curves["sustain"] = pedal
    }
    candidate.bars.append(contentsOf: repeatElement(tail, count: target.extra))
    candidate.parts.append(part)
    guard try desk.commit(.score(candidate, .addTrack), persistFirst: true) else {
      throw stale
    }
    desk.focus = track.id
    desk.at = target.beat
    desk.tab = 0
    desk.hint = tr("已从第 \(bar) 小节添加音轨，可一步撤销。",
      "Track added at bar \(bar). Undo removes it.")
  }
}

private struct StudyPrompt3: Identifiable {
  let id: UUID
  let draft: StudyDraft3
  let answer: @MainActor (Int?) -> Void
}

private struct StudyConfirmation3: View {
  let prompt: StudyPrompt3
  @State private var text = "1"

  var body: some View {
    #if os(macOS)
      form.frame(width: 380).interactiveDismissDisabled()
    #else
      ScrollView { form }
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        .interactiveDismissDisabled()
        .presentationDetents([.height(300), .large])
    #endif
  }

  private var form: some View {
    let draft = prompt.draft
    let range = draft.targets
    let label = tr("起始小节", "Start bar")
    let bar = text.utf8.count <= 3 && text.first?.isNumber == true ? Int(text) ?? 0 : 0
    let position = Result { try draft.placement(atBar: bar) }
    return VStack(alignment: .leading, spacing: 12) {
      Text(tr("加入编曲？", "Add to arrangement?")).font(.headline)
      Text(draft.summary).lineLimit(4).fixedSize(horizontal: false, vertical: true)
      HStack {
        VStack(alignment: .leading, spacing: 2) {
          Text(label)
          Text("1–\(range.upperBound)").font(.caption).foregroundStyle(.secondary)
        }
        Spacer(minLength: 4)
        TextField("1–\(range.upperBound)", text: $text)
          .studioTextField().multilineTextAlignment(.center)
          .frame(width: 72).accessibilityLabel(label)
          #if os(iOS)
            .keyboardType(.numberPad)
          #endif
        Stepper(label, value: Binding(get: { clip(bar, 1, range.upperBound) },
          set: { text = String($0) }), in: range).labelsHidden()
      }
      switch position {
      case .success(let target):
        Text(target.feedback).font(.subheadline.weight(.medium))
      case .failure(let error):
        Text(error.localizedDescription).font(.subheadline).foregroundStyle(.red)
      }
      Text(tr("按工程速度添加新轨，可一步撤销。", "Uses the project tempo. Undo removes the new track."))
        .font(.caption).foregroundStyle(.secondary)
      HStack {
        Spacer()
        Button(tr("取消", "Cancel"), role: .cancel) { prompt.answer(nil) }.keyboardShortcut(.cancelAction)
        Button(tr("添加音轨", "Add track")) { prompt.answer(bar) }
          .keyboardShortcut(.defaultAction).disabled((try? position.get()) == nil)
      }
    }
    .padding(20)
  }
}

/// The desk owns the arrangement transport. Practice only edits the arrangement
/// when the musician confirms a new track in the native host.
struct LiveScorePanel3: View {
  @ObservedObject var desk: Desk3
  let english: Bool
  let light: Bool
  let stageReady: () -> Bool
  @State private var studyPrompt: StudyPrompt3?
  @Environment(\.scenePhase) private var phase
  @State private var failure: String?

  var body: some View {
    if let failure {
      ContentUnavailableView {
        Label(StudioTool3.liveScore.title, systemImage: StudioTool3.liveScore.icon)
      } description: {
        Text(failure)
      } actions: {
        Button(tr("返回编曲", "Back to arrangement")) {
          if desk.sheet == .liveScore { desk.sheet = nil }
        }.keyboardShortcut(.cancelAction)
      }
    } else {
      LiveScorePage3(desk: desk, english: english, light: light, active: phase != .background,
        stageReady: stageReady, studyPrompt: $studyPrompt, failure: $failure)
        .sheet(item: $studyPrompt) { prompt in StudyConfirmation3(prompt: prompt) }
        .overlay {
          if desk.rendering {
            HStack {
              ProgressView().controlSize(.small)
              Text(tr("正在准备播放", "Preparing playback"))
              Button(tr("取消", "Cancel")) { desk.stop() }
            }.padding().background(.regularMaterial, in: Capsule())
          }
        }
    }
  }
}

#if os(macOS)
  private typealias ScoreHost3 = NSViewRepresentable
#else
  private typealias ScoreHost3 = UIViewRepresentable
#endif

@MainActor private struct LiveScorePage3: ScoreHost3 {
  @ObservedObject var desk: Desk3
  let english: Bool
  let light: Bool
  let active: Bool
  let stageReady: () -> Bool
  @Binding var studyPrompt: StudyPrompt3?
  @Binding var failure: String?

  func makeCoordinator() -> Coordinator { Coordinator(self) }

  #if os(macOS)
    func makeNSView(context: Context) -> WKWebView { context.coordinator.makeView() }
    func updateNSView(_ view: WKWebView, context: Context) { context.coordinator.update(active) }
    static func dismantleNSView(_ view: WKWebView, coordinator: Coordinator) { coordinator.finish() }
  #else
    func makeUIView(context: Context) -> WKWebView { context.coordinator.makeView() }
    func updateUIView(_ view: WKWebView, context: Context) { context.coordinator.update(active) }
    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) { coordinator.finish() }
  #endif

  @MainActor final class Coordinator: NSObject, WKScriptMessageHandler, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    private let panel: LiveScorePage3
    private var desk: Desk3 { panel.desk }
    private let revision: UUID
    private let clock: BeatClock3
    private var active: Bool
    private weak var web: WKWebView?
    #if os(macOS)
      private var recognition: ScoreRecognition3?
    #endif
    private var ready = false
    private var followsProject = false
    private var requestedPlayback = false
    private var practicing = false
    private let preview = LiveScorePreview3()
    private var studyReply: (@MainActor (Any?, String?) -> Void)?
    private static let resumeKey = "bunla.liveScore.study.1"
    private static let preferenceKey = "bunla.liveScore.appearance.1"

    init(_ panel: LiveScorePage3) {
      self.panel = panel
      revision = panel.desk.revision
      clock = panel.desk.score.clock
      active = panel.active
    }

    private static func document() -> String? {
      func source(_ name: String, _ ext: String) -> String? {
        for folder: String? in [nil, "studio", "website/studio", "LiveScore", "Art"] {
          if let url = Bundle.main.url(forResource: name, withExtension: ext, subdirectory: folder),
            let value = try? String(contentsOf: url, encoding: .utf8) { return value }
        }
        return nil
      }
      guard let css = source("live-score", "css"), let engine = source("pdf-engine", "js"),
        let reader = source("live-score-import", "js"), let pdf = source("live-score-pdf", "js"),
        let follow = source("live-score-follow", "js"), let repertoire = source("live-score-repertoire", "js"),
        let score = source("live-score", "js") else { return nil }
      // No imported file, project string, or device name is ever interpolated into this HTML.
      let nonce = UUID().uuidString
      return """
        <!doctype html><html><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none';
          form-action 'none'; script-src 'nonce-\(nonce)'; style-src 'unsafe-inline'; img-src data:; font-src data:">
        <style>html, body {margin:0;height:100%;overflow:hidden;background:#211f40}</style>
        <style data-bunla-score media="not all">\(css)</style></head><body>
        <script nonce="\(nonce)">\(engine)</script>
        <script nonce="\(nonce)">\(reader)</script>
        <script nonce="\(nonce)">\(pdf)</script>
        <script nonce="\(nonce)">\(follow)</script>
        <script nonce="\(nonce)">\(repertoire)</script>
        <script nonce="\(nonce)">\(score)</script></body></html>
        """
    }

    func makeView() -> WKWebView {
      let config = WKWebViewConfiguration()
      config.websiteDataStore = .nonPersistent()
      config.preferences.javaScriptCanOpenWindowsAutomatically = false
      config.userContentController.add(self, name: "liveScore")
      for action in ["addStudy", "addPart"] {
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: action)
      }
      let view = WKWebView(frame: .zero, configuration: config)
      web = view
      #if os(macOS)
        recognition = ScoreRecognition3(view) { [weak self] page in
          guard let self, self.web === page, self.ready, self.desk.sheet == .liveScore,
            self.desk.revision == self.revision else { return false }
          return page.url?.absoluteString == "about:blank"
        }
      #endif
      view.allowsLinkPreview = false
      view.navigationDelegate = self
      view.uiDelegate = self
      #if os(iOS)
        view.scrollView.bounces = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
      #endif
      if let html = Self.document() {
        view.loadHTMLString(html, baseURL: nil)
        // A cancelled initial navigation can omit both WebKit failure callbacks.
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
          if let self, !self.ready { self.fail() }
        }
      } else { DispatchQueue.main.async { [weak self] in self?.fail() } }
      return view
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
      decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
      let local = !ready && action.targetFrame?.isMainFrame == true && action.request.url?.absoluteString == "about:blank"
      decisionHandler(local ? .allow : .cancel)
    }

    #if os(macOS)
      func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard frame.isMainFrame, web === webView, ready, let window = webView.window else {
          completionHandler(nil)
          return
        }
        let picker = NSOpenPanel()
        picker.canChooseDirectories = false
        picker.allowsMultipleSelection = false
        let extensions = ["mid", "midi", "musicxml", "mxl", "xml", "json", "pdf"]
        picker.allowedContentTypes = extensions.compactMap { UTType(filenameExtension: $0) }
        picker.beginSheetModal(for: window) { result in
          guard result == .OK, let file = picker.url, extensions.contains(file.pathExtension.lowercased())
          else { completionHandler(nil); return }
          completionHandler([file])
        }
      }
    #endif

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { fail() }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { fail() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { fail() }
    private func fail(_ reason: String? = nil) {
      guard web != nil, desk.sheet == .liveScore else { return }
      finish()
      panel.failure = reason ?? tr("无法打开本地乐谱面板。", "Couldn’t open the offline score panel.")
    }

    // Seconds and beats are not interchangeable with tempo ramps. Sample the
    // instantaneous BPM at each real output callback for smooth interpolation.
    private var transport: [String: Any] {
      let beat = desk.at
      var bpm = 96.0
      let i = clock.bar(beat)
      if clock.bars.indices.contains(i) {
        let bar = clock.bars[i]
        bpm = bar.bpm + (bar.endBPM - bar.bpm) * clip((beat - clock.start(of: i)) / bar.beats, 0, 1)
      }
      return ["beat": beat, "playing": desk.playing && desk.playbackFeedback.startedAt != nil, "bpm": bpm]
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
      guard web === webView, !ready, desk.sheet == .liveScore, desk.revision == revision else { return }
      let preference = UserDefaults.standard.dictionary(forKey: Self.preferenceKey)
        ?? ["theme": panel.light ? "light" : "ink", "motion": "line"]
      var options: [String: Any] = ["lang": panel.english ? "en" : "zh", "product": "Studio", "preference": preference]
      if let resume = StudyResume3.sanitized(UserDefaults.standard.string(forKey: Self.resumeKey)) {
        options["studyResume"] = resume
      }
      let parts = desk.score.parts.filter { $0.instrument != 4 && !$0.notes.isEmpty }
      if let first = clock.bars.first, !parts.isEmpty {
        guard parts.count <= 64, parts.reduce(0, { $0 + $1.notes.count }) <= 16_384,
          clock.length <= 4096 else {
          fail(tr("灵动乐谱支持最多 64 个声部、16,384 个音符和 4,096 拍。请缩短工程再试。",
            "Live Score supports up to 64 parts, 16,384 notes and 4,096 beats. Try a shorter project."))
          return
        }
        let meter = clock.bars.allSatisfy { $0.beats == first.beats } && first.beats <= 64 ? first.beats : 4
        let tracks: [[String: Any]] = parts.map { part in
          let notes: [[String: Any]] = part.notes.map { note in
            let pitch = part.instrument == 3 && drums.indices.contains(note.pitch) ? drums[note.pitch] : note.pitch
            return ["pitch": pitch, "start": note.start, "duration": note.duration, "velocity": note.velocity]
          }
          return ["name": part.name, "notes": notes, "voice": part.instrument == 1 ? "guitar" : ""]
        }
        options["score"] = ["title": desk.score.title, "bpm": first.bpm, "beatsPerBar": meter,
          "bars": Int(ceil(clock.length / meter)), "barStarts": clock.beats, "tracks": tracks] as [String: Any]
        options["initial"] = transport
        followsProject = true
      } else if desk.playing {
        // An audio-only arrangement opens in import mode with its own transport.
        desk.stop()
      }
      webView.callAsyncJavaScript("""
        document.documentElement.lang = options.lang;
        const send = (action, args = {}) => window.webkit.messageHandlers.liveScore.postMessage({action, ...args});
        if (options.score) options.transport = {
          initial: options.initial, play: () => send('play'), pause: () => send('pause'),
          seek: beat => send('seek', {beat})
        };
        options.onPreference = ({theme,motion}) => send('preference', {theme,motion});
        options.studyResume ??= null;
        options.onStudyResume = value => send('studyResume', {value});
        const repertoire = window.BunlaRepertoire;
        options.addStudy = async ({id, title, voice, startBar, endBar, notes}) => {
          const score = repertoire.score(id, options.lang === 'zh');
          if (score.title !== title || startBar < 1 || endBar >= score.barStarts.length || endBar < startBar)
            throw Error(options.lang === 'zh' ? '请重新选择曲目。' : 'Choose a valid repertoire passage.');
          return window.webkit.messageHandlers.addStudy.postMessage(
            JSON.stringify({id, title, voice, startBar, endBar, notes}));
        };
        const offer = data => window.webkit.messageHandlers.addPart.postMessage(JSON.stringify(data));
        options.addTrack = ({name, voice, notes}) => offer({
          kind: 'bunla.score.part', version: 1, name, voice: voice || 'piano', notes
        });
        options.addTake = offer;
        options.onPractice = enabled => send('practice', {enabled});
        options.sound = (pitch,down,velocity) => send('sound', {pitch,down,velocity:velocity ?? 96});
        options.silence = () => send('silence');
        options.onClose = () => send('close');
        window.reader = window.BunlaLiveScore.open(options);
        return true;
        """, arguments: ["options": options], in: nil, in: .page) { [weak self] result in
          guard let self, self.web != nil else { return }
          if case .failure = result { self.fail(); return }
          self.ready = true
          self.update(self.active)
        }
    }

    func update(_ foreground: Bool) {
      guard let web, desk.sheet == .liveScore else { return }
      guard revision == desk.revision else {
        DispatchQueue.main.async { [weak self] in
          self?.fail(tr("工程已更改，请重新打开乐谱。", "Project changed. Reopen Live Score."))
        }
        return
      }
      if foreground != active {
        active = foreground
        updateInput()
      }
      guard ready, followsProject else { return }
      web.callAsyncJavaScript("window.reader.sync(beat, playing, bpm)", arguments: transport, in: nil, in: .page,
        completionHandler: nil)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
      guard let view = web, view === message.webView, message.frameInfo.isMainFrame, desk.sheet == .liveScore,
        desk.revision == revision, let body = message.body as? [String: Any], let action = body["action"] as? String
      else { return }
      switch action {
      case "close":
        finish()
        desk.sheet = nil
      case "studyResume":
        if body["value"] is NSNull {
          UserDefaults.standard.removeObject(forKey: Self.resumeKey)
        } else if let value = StudyResume3.sanitized(body["value"] as? String) {
          UserDefaults.standard.set(value, forKey: Self.resumeKey)
        }
      case "preference":
        if let theme = body["theme"] as? String, ["light", "ink"].contains(theme),
          let motion = body["motion"] as? String, ["line", "jump"].contains(motion) {
          UserDefaults.standard.set(["theme": theme, "motion": motion], forKey: Self.preferenceKey)
        }
      case "play" where followsProject && active:
        guard !desk.playing, !desk.rendering else { return }
        requestedPlayback = true
        desk.bounce("play")
      case "pause" where followsProject:
        if desk.playing || (requestedPlayback && desk.rendering) { desk.stop() }
      case "seek" where followsProject && active:
        guard let beat = body["beat"] as? Double, beat.isFinite, !desk.rendering || requestedPlayback else { return }
        if desk.rendering {
          // The pending whole-project render reads the playhead only when it
          // starts output. Scrubbing should not restart that expensive work.
          desk.at = clip(beat, 0, max(0, clock.length - 1.0 / 3840))
          return
        }
        let resume = desk.playing
        desk.seek(beat)
        if resume { requestedPlayback = true; desk.bounce("play") }
      case "practice":
        practicing = body["enabled"] as? Bool == true
        updateInput()
      case "sound" where active:
        if let pitch = body["pitch"] as? Int, let down = body["down"] as? Bool {
          preview.play(pitch, down, body["velocity"] as? Int ?? 96, output: desk.device)
        }
      case "silence": preview.silence()
      default: break
      }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
      replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
      guard ["addStudy", "addPart"].contains(message.name), let view = web, message.webView === view, message.frameInfo.isMainFrame,
        view.url?.absoluteString == "about:blank", active, ready, studyReply == nil,
        let body = message.body as? String else {
        replyHandler(nil, tr("暂时无法加入编曲。", "Cannot add a track right now."))
        return
      }
      do {
        let draft = message.name == "addStudy"
          ? try StudyDraft3(body, desk: desk, revision: revision, stageReady: panel.stageReady())
          : try StudyDraft3(imported: body, desk: desk, revision: revision, stageReady: panel.stageReady())
        studyReply = replyHandler
        preview.silence()
        let request = UUID()
        panel.studyPrompt = StudyPrompt3(id: request, draft: draft) { [weak self] bar in
          guard let self, self.panel.studyPrompt?.id == request, let reply = self.studyReply else { return }
          self.studyReply = nil
          self.panel.studyPrompt = nil
          guard let bar, self.ready, self.active, self.web === view,
            view.url?.absoluteString == "about:blank" else { reply(false, nil); return }
          do {
            try draft.apply(to: self.desk, stageReady: self.panel.stageReady(), atBar: bar)
            reply(true, nil)
            self.finish()
            self.desk.sheet = nil
          } catch { reply(nil, error.localizedDescription) }
        }
      } catch { replyHandler(nil, error.localizedDescription) }
    }

    private func updateInput() {
      preview.keyboard(practicing && active, output: desk.device) { [weak self] pitch, down in
        guard let self, self.ready, !down || (self.practicing && self.active) else { return }
        self.web?.callAsyncJavaScript("window.reader.input(pitch,down)",
          arguments: ["pitch": pitch, "down": down], in: nil, in: .page, completionHandler: nil)
      }
    }

    func finish() {
      guard let view = web else { return }
      web = nil
      ready = false
      studyReply?(false, nil)
      studyReply = nil
      for action in ["addStudy", "addPart"] {
        view.configuration.userContentController.removeScriptMessageHandler(forName: action, contentWorld: .page)
      }
      #if os(macOS)
        recognition?.finish()
        recognition = nil
      #endif
      view.configuration.userContentController.removeScriptMessageHandler(forName: "liveScore")
      view.navigationDelegate = nil
      view.uiDelegate = nil
      view.stopLoading()
      preview.stop()
      if requestedPlayback && desk.revision == revision && (desk.playing || desk.rendering) { desk.stop() }
    }
  }
}

/// Never borrow the stage's held notes or its recording path. A practice
/// session subscribes to the saved MIDI input only for its visible lifetime.
@MainActor private final class LiveScorePreview3 {
  private var audio: Audio?
  private var notes = [Int: UUID]()
  private let piano = Song()
  private var input: Keyboard3?
  private var ports: AnyCancellable?
  private var held = Set<Int>()

  func play(_ pitch: Int, _ down: Bool, _ velocity: Int, output: String) {
    guard (low[0]...high[0]).contains(pitch) else { return }
    if let id = notes.removeValue(forKey: pitch) { audio?.mix.off(id) }
    guard down else { return }
    if audio == nil {
      let engine = Audio(output: { try AudioPort3.route($0, to: output) })
      do { try engine.start(); audio = engine } catch { engine.shutdown(); return }
    }
    guard let mix = audio?.mix else { return }
    let note = Note(t: 0, n: pitch, s: -1, d: 1, v: clip(velocity, 1, 127))
    notes[pitch] = note.id
    mix.add(note, mix.now, rate * 180, piano, [])
  }

  func keyboard(_ enabled: Bool, output: String, send: @escaping (Int, Bool) -> Void) {
    guard enabled else { stop(); return }
    let choice = StageMIDIChoice3.load()
    guard input == nil, choice.automatic else { return }
    let keyboard = Keyboard3()
    input = keyboard
    keyboard.stagePreference = choice
    keyboard.onPerformance = { [weak self] kind, _, pitch, value in
      guard let self else { return }
      if kind == 11, pitch == 120 || pitch == 123 {
        self.releaseKeyboard(send)
        return
      }
      guard kind == 8 || kind == 9 else { return }
      let down = kind == 9 && value > 0
      if down { self.held.insert(pitch) } else { self.held.remove(pitch) }
      self.play(pitch, down, value, output: output)
      send(pitch, down)
    }
    keyboard.onDisconnect = { [weak self] in self?.releaseKeyboard(send) }
    ports = keyboard.$ports.sink { [weak keyboard] sources in
      guard let keyboard, !keyboard.connected, !keyboard.connecting, let source = choice.choose(sources) else { return }
      keyboard.connect(source.id, Part3(name: "Piano", instrument: 0), choice.channel)
    }
    keyboard.scan()
  }

  private func releaseKeyboard(_ send: (Int, Bool) -> Void) {
    for pitch in held {
      if let id = notes.removeValue(forKey: pitch) { audio?.mix.off(id) }
      send(pitch, false)
    }
    held.removeAll()
  }

  func silence() {
    notes.removeAll()
    audio?.mix.clear()
  }

  func stop() {
    ports = nil
    input?.shutdown()
    input = nil
    silence()
    audio?.shutdown()
    audio = nil
  }
}
