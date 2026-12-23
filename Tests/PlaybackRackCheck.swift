#if os(macOS)
import Foundation

/// Local tone tests. No applications, hardware or privacy prompts.
@MainActor enum PlaybackRackCheck {
  static func run() throws {
    try audio()
    try console()
    try settings()
    try favorites()
    try feedback()
    if ProcessInfo.processInfo.environment["BUNLA_RACK_BENCHMARK"] == "1" { benchmark() }
  }

  private static func check(_ ok: Bool, _ label: String) throws {
    guard ok else { throw OpusError("Playback rack · " + label) }
    print("PASS Playback rack", label)
  }

  private static func favorites() throws {
    let suite = "test.mixer." + UUID().uuidString
    guard let preferences = UserDefaults(suiteName: suite) else { throw Failure.invalid }
    defer { preferences.removePersistentDomain(forName: suite) }
    let desk = PlaybackDesk3(preferences: preferences)
    let music = (id: "test.offline.music", name: "Music")
    let video = (id: "test.offline.video", name: "Video")
    let browser = (id: "test.online.browser", name: "Browser")
    desk.populate([], favorites: [music, video, music, ("studio.rebuilt.bandroom3", "Studio")])
    try check(desk.apps.map(\.id) == [music.id, video.id] && !desk.active && !desk.canRoute(music.id),
      "PLAY-03 · favorites stay visible without players, duplicates or the host")
    guard let rack = desk.selected, rack.bundleID == music.id else { throw Failure.invalid }
    var released = false
    desk.onIdle = { released = true }
    desk.start(rack)
    try check(released && !desk.active && !rack.outputLocked, "PLAY-03 · an idle app cannot start a route")
    desk.toggleEffects(music.id)
    desk.populate([browser, music, browser], favorites: [music, video])
    try check(desk.apps.map(\.id) == [music.id, video.id, browser.id] && desk.canRoute(music.id)
      && !desk.canRoute(video.id) && desk.selected === rack && !desk.active,
      "PLAY-03 · a matching player becomes available without auto-routing or replacing the rack")
    desk.toggleFavorite(browser.id)
    desk.toggleFavorite(video.id)
    try check(desk.savedFavorites == [music.id, browser.id]
      && PlaybackDesk3(preferences: preferences).savedFavorites == [music.id, browser.id],
      "PLAY-03 · persist ordered favorites across launches")
    desk.populate([], favorites: [music, browser])
    try check(desk.apps.map(\.id) == [music.id, browser.id] && !desk.canRoute(music.id)
      && desk.selected === rack && desk.effectsID == music.id, "PLAY-03 · retain controls across idle transitions")
    desk.previewPlaying(music.id)
    desk.toggleFavorite(music.id)
    try check(desk.rack(music.id) === rack && desk.active, "PLAY-03 · removing a favorite preserves Restore")
    desk.previewPlaying(nil)
    desk.clear()
    try check(desk.apps.isEmpty && desk.selected == nil && desk.savedFavorites == [browser.id],
      "PLAY-03 · closing clears only transient rows")
  }

  private static func feedback() throws {
    guard AppPlayback3.supported else { return }
    var patch = LoopPatch3()
    let bus = patch.graph.buses[0].id
    patch.graph.device = "first"
    patch.connect(.input(0), to: bus)
    patch.connect(.interface("second", 0), to: bus)
    let desk = PlaybackDesk3()
    let key = "test.mixer.feedback"
    desk.populate([(key, "Fixture")])
    guard let rack = desk.selected else { throw Failure.invalid }
    let output = AudioPort3(id: "second", name: "Second interface", channels: 2)
    try check((try? PlaybackDesk3.check(id: key, output: output.id, outputs: [output], capturing: patch)) == nil,
      "PLAY-04 · a secondary capture interface cannot become the playback destination")
    let original = rack.profile
    rack.drag(true)
    defer { rack.edit { $0 = original }; rack.drag(false) }
    rack.edit { $0.outputUID = output.id }
    desk.previewPlaying(key)
    try check((try? desk.checkCapture(patch)) == nil, "PLAY-04 · capture refuses an existing secondary feedback path")
    patch.remove(.interface("second", 0))
    try desk.checkCapture(patch)
    try PlaybackDesk3.check(id: key, output: output.id, outputs: [output], capturing: patch)
    try check(rack.profile.outputUID == output.id, "PLAY-04 · an unrelated stereo playback destination stays available")
  }

  private static func render(_ dsp: PlaybackRackDSP3, _ input: [Float]) -> [Float] {
    var l = input
    var r = input.map { -0.5 * $0 }
    l.withUnsafeMutableBufferPointer { left in
      r.withUnsafeMutableBufferPointer { right in dsp.process(left, right) }
    }
    precondition(zip(l, r).allSatisfy { $0.isFinite && abs($0) <= 1 && abs(0.5 * $0 + $1) < 1e-6 })
    return l
  }

  private static func audio() throws {
    let plain = PlaybackProfile3()
    for hz in [32_000.0, 44_100, 48_000, 88_200, 96_000, 176_400, 192_000] {
      let wave = (0..<Int(hz / 8)).map { Float(0.08 * sin(2 * .pi * 1200 * Double($0) / hz)) }
      let b = PlaybackRackDSP3(sampleRate: hz, profile: plain)
      var p = plain
      p.inserts = [.eq]
      p.eq.midDB = 9
      let a = PlaybackRackDSP3(sampleRate: hz, profile: p)
      let wet = render(a, wave)
      func db(_ values: [Float]) -> Double {
        let power = values.suffix(2048).reduce(0.0) { $0 + Double($1 * $1) }
        return 10 * log10(power / 2048)
      }
      let boost = db(wet) - db(wave)
      try check(abs(boost - 9) < 0.05 && render(b, wave) == wave,
        "FX-01 · \(Int(hz)) Hz · EQ at 1200 Hz \(boost) dB, second source dry")
      let spectrum = b.meter.read().bands
      try check(spectrum.count == 32 && spectrum.allSatisfy { (0...1).contains($0) }
        && spectrum[19] > 0.5 && spectrum[19] > spectrum[10] && spectrum[19] > spectrum[29],
        "PLAY-05 · \(Int(hz)) Hz · 1200 Hz in the expected spectrum band")
      p.inserts.append(.compressor)
      p.compressor.thresholdDB = -36
      p.compressor.ratio = 6
      let first = render(PlaybackRackDSP3(sampleRate: hz, profile: p), wave)
      p.inserts.reverse()
      let last = render(PlaybackRackDSP3(sampleRate: hz, profile: p), wave)
      try check(db(wet) - db(first) > 10 && db(last) - db(first) > 5,
        "FX-02 · compression \(db(wet) - db(first)) dB, order changes level by \(db(last) - db(first)) dB")
      p.bypassed = true
      a.update(p)
      try check(render(a, wave).suffix(2048) == wave.suffix(2048), "FX-01 · exact dry after bypass")
      p.bypassed = false
      p.eq.bypassed = true
      p.compressor.bypassed = true
      try check(render(PlaybackRackDSP3(sampleRate: hz, profile: p), wave) == wave,
        "FX-01 · individual bypass")
    }
    let signal = [Float](repeating: 0.2, count: 1024)
    var p = plain
    p.inserts = [.eq]
    p.eq.lowDB = -12
    let live = PlaybackRackDSP3(sampleRate: 48_000, profile: p)
    let previous = render(live, signal)
    p.bypassed = true
    live.update(p)
    let bypass = render(live, signal)
    let joined = previous.suffix(1) + bypass
    try check(zip(joined, joined.dropFirst()).allSatisfy { abs($0 - $1) < 0.002 }
      && bypass.last == 0.2, "FX-03 · bypass ramps across the block boundary")
    p.muted = true
    live.update(p)
    let muted = render(live, signal)
    try check(muted[0] > muted[100] && muted[100] > 0 && muted.last == 0,
      "PLAY-01 · mute glides to silence")
    p.gain = 0.5
    p.muted = false
    live.update(p)
    let half = render(live, signal)
    try check(half[0] < half[100] && half.last == 0.1, "PLAY-01 · unmute restores the selected level")
    let short = [Float](repeating: 0.8, count: 64)
    let rapid = PlaybackRackDSP3(sampleRate: 48_000, profile: plain)
    var changed = PlaybackProfile3(inserts: [.eq])
    changed.eq.lowDB = 12
    rapid.update(changed)
    let start = render(rapid, short)
    changed.muted = true
    rapid.update(changed)
    let end = render(rapid, Array(signal.prefix(384)))
    try check(start.max()! <= 1 && end.last == 0, "FX-03 · mute within 8 ms during an EQ transition")
    p.gain = .nan
    live.update(p)
    try check(render(live, [.nan, .infinity, 0.5]) == [0, 0, 0.25], "FX-04 · invalid input and settings")
  }

  private static func console() throws {
    let meter = PlaybackMeter3()
    var profile = PlaybackProfile3(gain: 0.5)
    let dsp = PlaybackRackDSP3(sampleRate: 48_000, profile: profile, meter: meter)
    func stereo(_ input: [Float]) -> ([Float], [Float]) {
      var l = input, r = input.map { -$0 }
      l.withUnsafeMutableBufferPointer { left in
        r.withUnsafeMutableBufferPointer { right in dsp.process(left, right) }
      }
      return (l, r)
    }
    let low = (0..<2048).map { Float(sin(2 * .pi * Double($0) / 128)) }
    let high = (0..<2048).map { Float(sin(2 * .pi * Double($0) / 8)) }
    try check(meter.read().bands.allSatisfy { $0 == 0 }, "PLAY-05 · idle meters are silent")
    _ = stereo(low)
    let snapshot = meter.read()
    try check(snapshot.left == 0.5 && snapshot.right == 0.5 && snapshot.bands[13] > 0.9
      && snapshot.bands[27] < 0.01 && meter.read(includeSpectrum: false).bands.isEmpty,
      "PLAY-05 · post-fader peaks and anti-phase 375 Hz tone")
    profile.pan = 1
    dsp.update(profile)
    let (l, r) = stereo(.init(repeating: 1, count: 512))
    try check(l[0] > 0.49 && abs(l[191] - 0.25) < 1e-6 && l[383] == 0 && r.allSatisfy { $0 == -0.5 },
      "PLAY-05 · hard right in 8 ms without crossfeed")
    profile.pan = -1
    dsp.update(profile)
    let (left, right) = stereo(high)
    _ = stereo(high)
    let treble = meter.read()
    try check(left[386] == 0.5 && right.suffix(1024).allSatisfy { $0 == 0 }
      && treble.left > treble.right && treble.bands[27] > 0.85 && treble.bands[13] < 0.01,
      "PLAY-05 · hard left moves the peak and shows 6 kHz on one side")
    _ = stereo(.init(repeating: 0, count: 48_000))
    let quiet = meter.read()
    try check(quiet.left < 0.001 && quiet.right < 0.001 && quiet.bands.allSatisfy { $0 == 0 },
      "PLAY-05 · silence releases the peak and clears the spectrum")

    let hot = [Float](repeating: 2, count: 1024)
    let processor = PlaybackRackDSP3(sampleRate: 48_000, profile: PlaybackProfile3(), limiter: true)
    let limit = Float(pow(10.0, -1.0 / 20.0))
    try check(render(processor, hot).allSatisfy { abs($0 - limit) < 1e-6 }
      && abs(processor.meter.read().right - Double(limit) / 2) < 1e-6,
      "PLAY-05 · linked −1 dBFS limiting preserves the stereo ratio")
    processor.update(PlaybackProfile3(), limiter: false)
    try check(render(processor, hot).last == 1, "PLAY-05 · disabled limiter retains the 0 dBFS guard")
  }

  /// Optional, release-optimized wall time. Hardware and HAL overhead are excluded.
  private static func benchmark() {
    var settings = PlaybackProfile3(inserts: [.eq, .compressor])
    settings.eq.midDB = 6
    for rate in [32_000.0, 44_100, 48_000, 88_200, 96_000, 176_400, 192_000] {
      for frames in [128, 512, 1024] {
        let dsp = PlaybackRackDSP3(sampleRate: rate, profile: settings)
        let wave = (0..<frames).map { Float(0.25 * sin(2 * .pi * 1200 * Double($0) / rate)) }
        let budget = 1e9 * Double(frames) / rate
        var times = [Double]()
        for i in -16..<256 {
          var l = wave, r = wave
          l.withUnsafeMutableBufferPointer { left in
            r.withUnsafeMutableBufferPointer { right in
              let start = DispatchTime.now().uptimeNanoseconds
              dsp.process(left, right)
              let elapsed = Double(DispatchTime.now().uptimeNanoseconds - start)
              if i >= 0 { times.append(elapsed) }
            }
          }
        }
        print(String(format: "DSP %.0f Hz %d frames · mean %.3f%% of block · p99 %.2f µs · late %d/%d",
          rate, frames, times.reduce(0, +) / Double(times.count) * 100 / budget,
          times.sorted()[253] / 1000, times.filter { $0 > budget }.count, times.count))
      }
    }
  }

  private static func settings() throws {
    let directory = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: directory) }
    let file = directory.appending(path: "profiles.json")
    let key = "org.bunla.fixture"
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let legacy = PlaybackProfile3(gain: 0.75, outputUID: "legacy")
    let encoded = try JSONEncoder().encode(legacy)
    guard var object = try JSONSerialization.jsonObject(with: encoded) as? [String: Any] else { throw Failure.invalid }
    for key in ["pan", "automaticOutput", "outputPair"] { object.removeValue(forKey: key) }
    try JSONSerialization.data(withJSONObject: ["version": 1, "profiles": [key: object]]).write(to: file)
    let migrated = PlaybackRack3(bundleID: key, url: file)
    try check(migrated.profile == legacy && migrated.error.isEmpty, "PLAY-05 · legacy profiles retain centered balance")
    migrated.drag(true)
    migrated.edit { $0.pan = 0.5 }
    migrated.edit { $0.pan = -0.75 }
    migrated.drag(false)
    migrated.history(false)
    try check(migrated.profile == legacy && !migrated.canUndo, "PLAY-05 · one undo for a balance drag")
    migrated.history(true)
    migrated.edit { $0.pan = .nan }
    migrated.edit { $0.pan = 1.1 }
    try check(migrated.profile.pan == -0.75 && PlaybackRack3(bundleID: key, url: file).profile == migrated.profile,
      "PLAY-05 · redo persists and invalid balance is rejected")
    migrated.reset()
    let rack = PlaybackRack3(bundleID: key, url: file)
    var updates = [PlaybackProfile3]()
    rack.onChange = { updates.append($0) }
    rack.edit { p in
      p.outputUID = "usb-1"
      p.gain = 0.7
      p.pan = 0.3
      p.muted = true
      p.inserts = [.eq, .compressor]
      p.eq.lowDB = -7
    }
    let original = rack.profile
    rack.edit { $0.inserts.reverse() }
    let moved = rack.profile
    rack.history(false)
    try check(original != moved && rack.profile == original && rack.canRedo, "FX-02 · undo reorder")
    rack.drag(true)
    rack.edit { $0.gain = 0.1 }
    rack.edit { $0.gain = original.gain }
    rack.drag(false)
    rack.edit { $0.inserts.append(.eq) }
    rack.edit { $0.eq.lowDB = .nan }
    rack.edit { $0.compressor.ratio = 0 }
    try check(rack.canRedo && rack.profile == original, "FX-02 · rejected and reverted edits preserve redo")
    rack.history(true)
    try check(PlaybackRack3(bundleID: key, url: file).profile == moved
      && PlaybackRack3(bundleID: "org.bunla.other", url: file).profile == PlaybackProfile3(),
      "FX-02 · per-app settings survive relaunch")
    rack.drag(true)
    for i in 1...5 { rack.edit { $0.gain = Double(i) / 10 } }
    rack.drag(false)
    rack.history(false)
    try check(rack.profile == moved && updates.last == moved, "FX-02 · one drag, one undo, live update")
    rack.history(false)
    rack.outputLocked = true
    rack.transitioning = true
    rack.edit { $0.muted.toggle() }
    rack.history(true)
    try check(!rack.canUndo && !rack.canRedo && rack.profile == original,
      "PLAY-02 · a pending route keeps the exact gain, mute and inserts requested")
    rack.transitioning = false
    try check(rack.canRedo, "PLAY-02 · pending route leaves history intact")
    rack.edit { $0.outputUID = "usb-2" }
    rack.edit { $0.outputPair = 1 }
    rack.edit { $0.outputUID = ""; $0.automaticOutput = true }
    rack.history(false)
    try check(rack.profile == original && !rack.canUndo, "PLAY-02 · active output cannot change via history")
    rack.reset()
    try check(rack.profile.outputUID == "usb-1" && rack.profile.inserts.isEmpty
      && rack.profile.muted && rack.profile.gain == original.gain && rack.profile.pan == original.pan,
      "PLAY-02 · active reset preserves the route, mute, level and balance")
    rack.history(false)
    rack.outputLocked = false
    rack.reset()
    try check(rack.profile == PlaybackProfile3() && PlaybackRack3(bundleID: key, url: file).profile == rack.profile,
      "FX-02 · full reset clears saved profile")
    let invalid = PlaybackRack3(bundleID: "../../unknown", url: file)
    invalid.edit { $0.muted = true }
    try check(!invalid.error.isEmpty && !invalid.profile.muted, "FX-04 · refuse invalid identity")
    let other = PlaybackRack3(bundleID: key, url: file)
    other.edit { $0.outputUID = "usb-2" }
    rack.edit { $0.muted = true }
    try check(!rack.error.isEmpty && PlaybackRack3(bundleID: key, url: file).profile == other.profile
      && !rack.profile.muted, "FX-04 · stale editor cannot overwrite a newer profile")
    let damaged = Data("malformed".utf8)
    try damaged.write(to: file)
    rack.history(false)
    rack.drag(true)
    rack.edit { $0.gain = 0.1 }
    rack.drag(false)
    let bytes = try Data(contentsOf: file)
    try check(!rack.error.isEmpty && rack.profile == PlaybackProfile3() && rack.canUndo
      && bytes == damaged && updates.last == rack.profile, "FX-04 · failed save restores live state and cursor")
  }
}
#endif
