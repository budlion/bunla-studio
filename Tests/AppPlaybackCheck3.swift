#if os(macOS)
import CoreAudio
import AVFAudio
import os
import Foundation

/// Synthetic process IDs and buffers only. Never open a device or request a permission.
enum AppPlaybackCheck3 {
  private enum Injected: Error { case stopped }

  private final class Driver: AppPlaybackDriver3 {
    let reject: String?
    var log = [String]()
    init(_ reject: String? = nil) { self.reject = reject }
    private func step(_ name: String) throws {
      log.append(name)
      if reject == name { throw Injected.stopped }
    }
    func createTap(_ bundleID: String) throws { try step("tap") }
    func createAggregate(_ outputUID: String) throws { try step("device") }
    func install(_ makeProcess: (Double) -> AppPlayback3.Process,
                 _ failed: @escaping AppPlayback3.Failure) throws {
      try step("prepare")
      _ = makeProcess(48000)
    }
    func begin() throws { try step("start") }
    func end() { log.append("stop") }
    func removeIO() { log.append("remove") }
    func destroyAggregate() { log.append("release device") }
    func destroyTap() { log.append("release tap") }
  }

  private static func lifecycle(_ check: (Bool, String) throws -> Void) throws {
    let route = AppPlayback3()
    var preparations = [Double]()
    func start(_ driver: Driver) throws {
      try route.connect(driver, bundleID: "example.lesson", outputUID: "USB-1", makeProcess: { rate in
        preparations.append(rate)
        return { _, _, _, _ in }
      }, failed: { _ in })
    }
    let begin = ["tap", "device", "prepare", "start"]
    let end = ["stop", "remove", "release device", "release tap"]
    for i in begin.indices {
      let failing = Driver(begin[i])
      do {
        try start(failing)
        try check(false, "Expected a simulated playback startup failure")
      } catch Injected.stopped {}
      route.stop()
      try check(failing.log == Array(begin[...i]) + end,
        "Playback releases partial state once after a failed \(begin[i])")
    }
    preparations.removeAll()
    let driver = Driver()
    try start(driver)
    let duplicate = Driver()
    let accepted = (try? start(duplicate)) != nil
    try check(!accepted && duplicate.log.isEmpty && preparations == [48000] && driver.log == begin,
      "A live route rejects duplicate I/O and prepares its processor once before starting")
    route.stop()
    route.stop()
    try check(driver.log == begin + end, "Playback restores the original route before releasing the tap")
  }

  private static func usb(_ check: (Bool, String) throws -> Void) throws {
    let rate = 44_100.0
    let pcm = AudioStreamBasicDescription(mSampleRate: rate, mFormatID: kAudioFormatLinearPCM,
      mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
      mBytesPerPacket: 8, mFramesPerPacket: 1, mBytesPerFrame: 8, mChannelsPerFrame: 2,
      mBitsPerChannel: 32, mReserved: 0)
    if #available(macOS 14.2, *) {
      var tap = pcm
      tap.mSampleRate = 48_000
      tap.mFormatFlags = kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked
      var converted = tap
      converted.mSampleRate = rate
      try check(PlaybackHAL3.matches(tap, tap) && !PlaybackHAL3.matches(tap, converted) &&
        !PlaybackHAL3.matches(pcm, converted), "A route rejects clock and same-width encoding changes on a stable stream ID")
      try check(PlaybackHAL3.tapReady([tap]) && !PlaybackHAL3.tapReady([pcm]) &&
        PlaybackPCM3(tap, rate: rate) == nil, "A compensated tap can report 48 kHz but the DAC must match 44.1 kHz")
      tap.mChannelsPerFrame = 1
      tap.mBytesPerFrame = 4
      tap.mBytesPerPacket = 4
      var skewed = tap
      skewed.mSampleRate = rate
      try check(PlaybackHAL3.tapReady([tap, tap]) && !PlaybackHAL3.tapReady([tap, skewed]) &&
        !PlaybackHAL3.tapReady([tap]) && !PlaybackHAL3.tapReady([]),
        "A split tap rejects missing, mismatched or unknown streams")
    }
    var invalid = pcm
    invalid.mBitsPerChannel = 24
    try check(PlaybackPCM3(pcm, rate: rate) == .signed32 &&
      PlaybackPCM3(invalid, rate: rate) == nil && PlaybackPCM3(pcm, rate: 48_000) == nil,
      "USB playback recognizes only the exact signed 32-bit virtual format at the selected clock")
    invalid = pcm
    invalid.mFormatFlags |= kAudioFormatFlagIsBigEndian
    try check(PlaybackPCM3(invalid, rate: rate) == nil, "USB playback refuses swapped integer samples")
    let src = AudioBufferList.allocate(maximumBuffers: 1)
    let out = AudioBufferList.allocate(maximumBuffers: 1)
    defer { free(src.unsafeMutablePointer); free(out.unsafeMutablePointer) }
    src.unsafeMutablePointer.pointee.mNumberBuffers = 1
    out.unsafeMutablePointer.pointee.mNumberBuffers = 1
    let renderer = try PlaybackRender3(taps: [0], inputCount: 1, outputWidth: 2, rate: rate,
      encoding: .signed32, process: { _, _, _, _ in })
    let samples: [Float] = [0, 0.5, -0.5, 1, -1, .nan, 1.2, -.infinity]
    var result = [Int32](repeating: 5, count: samples.count)
    let success = samples.withUnsafeBytes { source in
      result.withUnsafeMutableBytes { dest in
        src[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(source.count),
          mData: UnsafeMutableRawPointer(mutating: source.baseAddress))
        out[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(dest.count), mData: dest.baseAddress)
        return renderer.render(src.unsafePointer, out.unsafeMutablePointer)
      }
    }
    try check(success && result == [0, 1 << 30, -(1 << 30), .max, .min, 0, .max, 0],
      "Output-only 44.1 kHz USB stereo preserves L/R and saturates packed signed Int32 safely")
    var attempts = 0
    let ready: Int = try PlaybackStartup3.resolve(attempts: 4, pause: {}) {
      attempts += 1
      if attempts == 1 { throw PlaybackError3.clock }
      if attempts < 4 { throw PlaybackError3.streams }
      return 2
    }
    try check(ready == 2 && attempts == 4, "A late DAC output can settle after the tap and clock")
    attempts = 0
    do {
      try PlaybackStartup3.resolve(attempts: 3, pause: {}) { () -> Void in
        attempts += 1
        throw PlaybackError3.streams
      }
      throw Failure.invalid
    } catch PlaybackError3.streams {
      try check(attempts == 3, "A missing stereo output fails after bounded control-queue retries")
    }
  }

  private static func render(_ check: (Bool, String) throws -> Void) throws {
    let frames = 257
    let src = AudioBufferList.allocate(maximumBuffers: 3)
    let out = AudioBufferList.allocate(maximumBuffers: 2)
    let storage = UnsafeMutableBufferPointer<Float>.allocate(capacity: frames * 6)
    defer {
      storage.deallocate()
      free(src.unsafeMutablePointer)
      free(out.unsafeMutablePointer)
    }
    func buffer(_ channels: Int, _ channel: Int?) -> AudioBuffer {
      AudioBuffer(mNumberChannels: UInt32(channels), mDataByteSize: UInt32(frames * channels * 4),
        mData: channel.map { UnsafeMutableRawPointer(storage.baseAddress! + $0 * frames) })
    }
    let stamps = OSAllocatedUnfairLock(initialState: [UInt64]())
    let processor: AppPlayback3.Process = { l, r, rate, time in
      stamps.withLock { $0.append(time.mHostTime) }
      for i in l.indices {
        l[i] *= rate == 48000 ? 0.5 : 0
        r[i] *= 0.25
      }
    }
    let io = try PlaybackRender3(taps: [1], inputCount: 2, outputWidth: 4, rate: 48000, process: processor)
    src.unsafeMutablePointer.pointee.mNumberBuffers = 2
    out.unsafeMutablePointer.pointee.mNumberBuffers = 1
    src[0] = buffer(8, nil)
    src[1] = buffer(2, 0)
    out[0] = buffer(4, 2)
    storage.initialize(repeating: 0)
    for i in 0..<frames {
      storage[2*i] = 0.375
      storage[2*i + 1] = -0.25
    }
    let ok = io.render(src.unsafePointer, out.unsafeMutablePointer)
    let isolated = (0..<frames).allSatisfy { i in
      let offset = 2 * frames + 4 * i
      return storage[offset] == 0.1875 && storage[offset + 1] == -0.0625 &&
        storage[offset + 2] == 0 && storage[offset + 3] == 0 &&
        storage[2*i] == 0.375 && storage[2*i + 1] == -0.25
    }
    try check(ok && isolated, "A 257-frame stereo tap writes only USB outputs 1–2 and preserves input samples")
    var explicit = AudioTimeStamp()
    explicit.mFlags = .hostTimeValid
    explicit.mHostTime = mach_absolute_time() + AVAudioTime.hostTime(forSeconds: 1)
    let expectedHost = explicit.mHostTime
    let stamped = io.render(src.unsafePointer, out.unsafeMutablePointer, at: explicit)
    let predicted = io.render(src.unsafePointer, out.unsafeMutablePointer)
    let span = AVAudioTime.hostTime(forSeconds: Double(frames) / 48000)
    try check(stamped && predicted && stamps.withLock { $0.count == 3 && $0[0] > 0 &&
      $0[1] == expectedHost && $0[2] == expectedHost + span },
      "UA5 · missing callback stamps follow the frame clock after a valid HAL stamp")
    // A MOTU M4 can return storage for a disabled eight-channel input stream.
    let m4 = try PlaybackRender3(taps: [1], inputCount: 2, widths: [8, 2],
      outputWidth: 4, rate: 48000, process: processor)
    let hardware = UnsafeMutableBufferPointer<Float>.allocate(capacity: frames * 8)
    defer { hardware.deallocate() }
    hardware.initialize(repeating: 0.875)
    src[0] = buffer(8, nil)
    src[0].mData = UnsafeMutableRawPointer(hardware.baseAddress!)
    for i in (frames * 2)..<(frames * 6) { storage[i] = 0 }
    let rendered = m4.render(src.unsafePointer, out.unsafeMutablePointer)
    try check(rendered && hardware.allSatisfy { $0 == 0.875 } && (0..<frames).allSatisfy { i in
      let o = frames * 2 + i * 4
      return storage[o] == 0.1875 && storage[o+1] == -0.0625 && storage[o+2] == 0 && storage[o+3] == 0
    }, "M4 ignores disabled eight-channel storage and sends only the app tap to outputs 1–2")
    src[0].mNumberChannels = 4
    try check(!m4.render(src.unsafePointer, out.unsafeMutablePointer),
      "A changed hardware channel layout stops the M4 route")
    src[0] = buffer(2, 0)
    try check(!m4.render(src.unsafePointer, out.unsafeMutablePointer),
      "An ambiguous non-null stereo input is never accepted as M4 padding")
    try check(!io.render(src.unsafePointer, out.unsafeMutablePointer),
      "An enabled hardware input interrupts playback before processing")
    src[0] = buffer(8, nil)
    out[0].mDataByteSize -= 4
    try check(!io.render(src.unsafePointer, out.unsafeMutablePointer),
      "An output layout change interrupts playback before processing")
    src.unsafeMutablePointer.pointee.mNumberBuffers = 3
    out.unsafeMutablePointer.pointee.mNumberBuffers = 2
    storage.update(repeating: 0)
    src[0] = buffer(1, 0)
    src[1] = buffer(2, nil)
    src[2] = buffer(1, 1)
    out[0] = buffer(1, 2)
    out[1] = buffer(1, 3)
    let planar = try PlaybackRender3(taps: [0, 2], inputCount: 3, outputWidth: 1,
      rate: 48000, process: processor)
    storage[1] = .nan
    storage[2] = -0.5
    storage[frames + 1] = .infinity
    storage[frames + 2] = 20
    let planarOK = planar.render(src.unsafePointer, out.unsafeMutablePointer)
    try check(planarOK && storage[2*frames + 1] == 0 && storage[2*frames + 2] == -0.25 &&
      storage[3*frames + 1] == 0 && storage[3*frames + 2] == 1,
      "Planar tap output contains faults and never passes a microphone plane")
    src[0].mData = nil
    try check(!planar.render(src.unsafePointer, out.unsafeMutablePointer), "A missing tap plane fails closed")
  }

  @MainActor private static func console(_ check: (Bool, String) throws -> Void) throws {
    let suite = "test.playback.console." + UUID().uuidString
    guard let preferences = UserDefaults(suiteName: suite) else { throw Failure.invalid }
    defer { preferences.removePersistentDomain(forName: suite) }
    let desk = PlaybackDesk3(preferences: preferences)
    let music = "test.console.music", player = "test.console.player", idle = "test.console.idle"
    desk.populate([(music, "Music"), (player, "Player")], favorites: [(idle, "Idle")])
    desk.toggleEffects(music)
    guard let rack = desk.selected, let second = desk.rack(player) else { throw Failure.invalid }
    let temporary = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: temporary) }
    let usb = PlaybackRack3(bundleID: music, url: temporary)
    usb.edit { $0.outputUID = "first" }
    desk.routeFailure("USB", for: usb)
    usb.edit { $0.muted = true }
    try check(desk.notice.hasSuffix("USB"), "A mute edit keeps the route error visible")
    usb.edit { $0.outputUID = "second" }
    try check(desk.notice.isEmpty, "Switching DAC clears a stale error without routing")
    desk.routeFailure("USB", for: usb)
    usb.history(false)
    try check(desk.notice.isEmpty, "Undoing a DAC selection clears that output failure")
    desk.routeFailure("USB", for: usb)
    desk.notice = "Other"
    usb.history(true)
    try check(desk.notice == "Other", "A new notification survives an unrelated device edit")
    desk.notice = ""
    let original = rack.profile, other = second.profile
    try check(desk.consoleMode && !desk.active && desk.masterGain == 1 && !desk.masterMuted
      && !desk.limiterEnabled && desk.soloIDs.isEmpty && desk.meter(music) == nil,
      "Fresh preferences open the console at unity without starting audio")
    let firstMeter = PlaybackMeter3(), secondMeter = PlaybackMeter3()
    desk.previewRoutes([music: firstMeter, player: secondMeter])
    desk.setConsoleMode(false)
    try check(!desk.consoleMode && !PlaybackDesk3(preferences: preferences).consoleMode
      && desk.effectsID == nil && desk.selected === rack && desk.rack(player) === second
      && desk.meter(music) === firstMeter && desk.meter(player) === secondMeter,
      "List closes the inspector, remembers its layout and keeps the same racks and routes")
    desk.toggleSolo(idle)
    try check(desk.soloIDs.isEmpty && !desk.isAudible(idle), "Idle favorites cannot suppress live routes")
    desk.toggleSolo(music)
    var muted = PlaybackProfile3()
    muted.muted = true
    try check(desk.isAudible(music) && !desk.isAudible(player) && desk.mixedProfile(muted, for: music).muted,
      "Solo isolates routed apps without overriding a channel mute")
    desk.toggleSolo(player)
    try check(desk.isAudible(music) && desk.isAudible(player), "Multiple solos form a listening group")
    desk.toggleSolo(player)
    desk.masterDrag(true)
    desk.setMasterGain(0.75)
    desk.setMasterGain(0.25)
    desk.setMasterGain(.nan)
    try check(!desk.target.canUndo && desk.masterGain == 0.25, "Master drag rejects nonfinite input and groups edits")
    desk.setConsoleMode(true)
    var test = PlaybackProfile3()
    test.gain = 0.5
    try check(PlaybackDesk3(preferences: preferences).consoleMode && desk.target.canUndo
      && desk.mixedProfile(test, for: music).gain == 0.125 && desk.mixedProfile(test, for: player).muted
      && desk.meter(music) === firstMeter && desk.meter(player) === secondMeter,
      "Returning to the console closes the drag without resetting the mix or reconnecting")
    desk.target.step(false)
    try check(desk.masterGain == 1 && !desk.target.canUndo && desk.target.canRedo,
      "A master drag rolls back to unity in one command")
    desk.target.step(true)
    let stale = desk.target
    desk.toggleMasterMute()
    stale.step(false)
    try check(desk.masterMuted && !desk.isAudible(music) && desk.masterGain == 0.25,
      "Master mute silences even a soloed channel and stale commands cannot undo a later edit")
    desk.target.step(false)
    desk.toggleLimiter()
    let master = desk.target
    desk.select(player)
    master.step(false)
    try check(!desk.masterSelected && desk.limiterEnabled && desk.isAudible(music) && !desk.isAudible(player),
      "Reselecting the same channel restores channel undo focus and invalidates a master command")
    desk.selectMaster()
    desk.target.step(false)
    try check(!desk.limiterEnabled && rack.profile == original && second.profile == other,
      "Undoing the limiter keeps both saved profiles intact")
    desk.previewRoutes([player: secondMeter])
    try check(desk.soloIDs.isEmpty && desk.isAudible(player) && desk.meter(music) == nil,
      "A restored app releases its solo and meter without muting the remaining routes")
    desk.toggleSolo(player)
    desk.clearSolos()
    desk.setMasterGain(-1)
    try check(desk.soloIDs.isEmpty && desk.masterGain == 0 && !desk.isAudible(player),
      "Clear solo releases the listening group and master gain clamps at silence")
    desk.setMasterGain(1.5)
    try check(desk.masterGain == 1 && desk.isAudible(player),
      "Master gain never amplifies routed applications above unity")
    desk.toggleMasterMute()
    desk.toggleLimiter()
    desk.clear()
    try check(desk.masterMuted && desk.limiterEnabled && desk.meter(player) === secondMeter,
      "Temporarily hiding a workspace with a live route keeps its mixer controls intact")
    desk.previewPlaying(nil)
    desk.populate([(music, "Music")])
    try check(desk.masterSelected && desk.target.canUndo && desk.selected === rack,
      "A player disappearing during a refresh leaves master undo in focus")
    desk.setConsoleMode(false)
    desk.clear()
    desk.selectMaster()
    try check(!desk.masterMuted && !desk.limiterEnabled && desk.masterGain == 1
      && !desk.target.canUndo && !desk.target.canRedo && !desk.consoleMode,
      "Releasing an idle workspace clears the master controls and their history but keeps the layout")
    let next = PlaybackDesk3(preferences: preferences)
    try check(!next.consoleMode && next.masterGain == 1 && !next.active && !next.masterMuted && next.soloIDs.isEmpty,
      "A new session remembers only the layout, not live audio overrides")
  }

  @MainActor static func run(_ check: (Bool, String) throws -> Void) throws {
    try check(!AppPlayback3.allowsOutput("") &&
      !AppPlayback3.allowsOutput("app.bunla-studio.virtualbus.v1") &&
      !AppPlayback3.allowsOutput("app.bunla-studio.playback.test") &&
      AppPlayback3.allowsOutput("USB-1"), "Playback pins a non-Bunla device UID")
    try check(!AppPlayback3.eligible("studio.rebuilt.bandroom3", pid: 123) &&
      !AppPlayback3.eligible("studio.rebuilt.bandroom3.audio", pid: 456) &&
      !AppPlayback3.eligible("example.lesson", pid: getpid()) &&
      !AppPlayback3.eligible("", pid: 56), "Playback excludes Studio, its companion, itself and unknown apps")
    if #available(macOS 14.2, *) {
      let device: [String: Any] = [kAudioAggregateDeviceIsPrivateKey: true,
        kAudioAggregateDeviceMainSubDeviceKey: "M4",
        kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: "M4"]]]
      let config = PlaybackComposition3.attaching("player", to: device)
      let reported = (config as NSDictionary) as! [String: Any]
      try check(PlaybackComposition3.confirms("player", in: reported) &&
        reported[kAudioAggregateDeviceIsPrivateKey] as? Bool == true &&
        reported[kAudioAggregateDeviceMainSubDeviceKey] as? String == "M4" &&
        reported[kAudioAggregateDeviceSubDeviceListKey] as? [[String: String]] == [[kAudioSubDeviceUIDKey: "M4"]] &&
        device[kAudioAggregateDeviceTapListKey] == nil,
        "M4 keeps the private hardware clock and subdevice while attaching one synchronized tap")
      let off: [String: Any] = [kAudioSubTapUIDKey: "player", kAudioSubTapDriftCompensationKey: false]
      let on: [String: Any] = [kAudioSubTapUIDKey: "player", kAudioSubTapDriftCompensationKey: 1]
      try check(PlaybackComposition3.confirms("player", in: [kAudioAggregateDeviceTapListKey: [on]]) &&
        !PlaybackComposition3.confirms("player", in: device) &&
        !PlaybackComposition3.confirms("other", in: reported) &&
        !PlaybackComposition3.confirms("player", in: [kAudioAggregateDeviceTapListKey: [off]]) &&
        !PlaybackComposition3.confirms("player", in: [kAudioAggregateDeviceTapListKey: [on, on]]),
        "Missing, wrong, unsynchronized or multiple taps cannot reach playback")
      let empty = try? AppPlayback3.tapDescription([])
      let tap = try AppPlayback3.tapDescription([314, 159])
      try check(empty == nil && tap.processes == [314, 159] && !tap.isExclusive &&
        tap.isMixdown && !tap.isMono && tap.isPrivate && tap.muteBehavior == .mutedWhenTapped,
        "The private stereo tap includes only selected process objects and mutes only while read")
    }
    try check(PlaybackRender3.tapIndices(before: [1], after: [1, 2]) == [1] &&
      PlaybackRender3.tapIndices(before: [1], after: [2, 1, 3]) == [0, 2] &&
      PlaybackRender3.tapIndices(before: [1], after: [1]) == nil &&
      PlaybackRender3.tapIndices(before: [1], after: [2, 3]) == nil &&
      PlaybackRender3.tapIndices(before: [1], after: [1, 2, 2]) == nil,
      "Playback isolates newly attached streams and refuses changed or ambiguous ports")
    try usb(check)
    try check(ConsoleRoute3.action(nil, playing: true, output: "USB") == .route("USB") &&
      ConsoleRoute3.action(nil, playing: true, output: nil) == .choose &&
      ConsoleRoute3.action(nil, playing: false, output: "USB") == .wait &&
      ConsoleRoute3.action(.starting, playing: true, output: "USB") == .cancel &&
      ConsoleRoute3.action(.playing, playing: false, output: nil) == .restore &&
      ConsoleRoute3.action(.stopping, playing: true, output: "USB") == .restoring,
      "Master offers per-app routing, waiting, cancellation and restoration without a global route")
    try lifecycle(check)
    try render(check)
    try console(check)
  }
}
#endif
