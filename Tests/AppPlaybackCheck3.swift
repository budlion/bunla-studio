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
    try outputPairs(check)
    let rate = 44_100.0
    let pcm = AudioStreamBasicDescription(mSampleRate: rate, mFormatID: kAudioFormatLinearPCM,
      mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
      mBytesPerPacket: 8, mFramesPerPacket: 1, mBytesPerFrame: 8, mChannelsPerFrame: 2,
      mBitsPerChannel: 32, mReserved: 0)
    if #available(macOS 14.2, *) {
      let clients: [UInt32: pid_t] = [91: 402, 92: 403]
      try check(PlaybackHAL3.matchesClients(clients, expected: nil) &&
        PlaybackHAL3.matchesClients(clients, expected: clients) &&
        !PlaybackHAL3.matchesClients([91: 402, 92: 404], expected: clients) &&
        !PlaybackHAL3.matchesClients([91: 402], expected: clients) &&
        !PlaybackHAL3.matchesClients([:], expected: nil),
        "D2 · re-routing requires the same full set of live object IDs and process identities")
      var tap = pcm
      tap.mSampleRate = 48_000
      tap.mFormatFlags = kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked
      var converted = tap
      converted.mSampleRate = rate
      try check(PlaybackHAL3.matches(tap, tap) && !PlaybackHAL3.matches(tap, converted) &&
        !PlaybackHAL3.matches(pcm, converted), "A route rejects clock and same-width encoding changes on a stable stream ID")
      try check(PlaybackHAL3.tapReady([tap]) && !PlaybackHAL3.tapReady([pcm]) &&
        PlaybackPCM3(tap, rate: rate) == nil, "A compensated tap can report 48 kHz but the DAC must match 44.1 kHz")
      let direct = try AppPlayback3.tapDescription([91, 92], nativeUID: "test.dac")
      try check(direct.isPrivate && !direct.isMixdown && !direct.isExclusive &&
        direct.processes == [91, 92] && direct.deviceUID == "test.dac" && direct.stream == 0 &&
        direct.muteBehavior == .mutedWhenTapped, "D1 · only the selected processes on USB stream zero are intercepted")
      try check(PlaybackHAL3.sharesDAC(3, routes: [[3], [3]], format: pcm) &&
        PlaybackHAL3.sharesDAC(3, routes: [[3]], format: tap) &&
        !PlaybackHAL3.sharesDAC(3, routes: [[3], [4]], format: pcm) &&
        !PlaybackHAL3.sharesDAC(3, routes: [nil], format: pcm) &&
        !PlaybackHAL3.sharesDAC(3, routes: [[3, 4]], format: pcm),
        "D1 · foreign devices, unknown outputs and multi-routes cannot use a shared-clock tap")
      let same = PlaybackComposition3.attaching("dac", to: [:], compensate: false)
      try check(PlaybackComposition3.confirms("dac", in: same, compensate: false) &&
        !PlaybackComposition3.confirms("dac", in: same), "D1 · a shared DAC clock avoids a second drift conversion")
      try check(PlaybackHAL3.nativeEncoding([pcm], tap: converted, rate: rate) == .signed32 &&
        PlaybackHAL3.nativeEncoding([converted], tap: pcm, rate: rate) == .float32 &&
        PlaybackHAL3.nativeEncoding([converted], tap: tap, rate: rate) == nil &&
        PlaybackHAL3.nativeEncoding([tap], tap: converted, rate: rate) == nil,
        "D1 · sample decoder follows the virtual stream and refuses a mixed clock on the same DAC")
      tap.mChannelsPerFrame = 1
      tap.mBytesPerFrame = 4
      tap.mBytesPerPacket = 4
      var skewed = tap
      skewed.mSampleRate = rate
      try check(PlaybackHAL3.tapReady([tap, tap]) && !PlaybackHAL3.tapReady([tap, skewed]) &&
        !PlaybackHAL3.tapReady([tap]) && !PlaybackHAL3.tapReady([]),
        "A split tap rejects missing, mismatched or unknown streams")
    }
    var invalidFloat = pcm
    invalidFloat.mFormatFlags = kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked
    invalidFloat.mBytesPerPacket = 4
    var invalidPacket = pcm
    invalidPacket.mFramesPerPacket = 2
    try check(PlaybackPCM3(invalidFloat, rate: rate) == nil && PlaybackPCM3(invalidPacket, rate: rate) == nil,
      "D1 · inconsistent virtual packet sizes cannot reach the DAC")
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
    for hz in [44_100.0, 48_000.0] {
      let neutral = PlaybackRackDSP3(sampleRate: hz, profile: PlaybackProfile3(), limiter: false, meter: PlaybackMeter3())
      let route = try PlaybackRender3(taps: [0], inputCount: 1, outputWidth: 2, rate: hz,
        encoding: .signed32, inputEncoding: .signed32, process: { l, r, _, _ in neutral.process(l, r) })
      // Exact multiples of 256 avoid rounding in Float. Asymmetric lanes
      // expose a wrong interleave, byte interpretation, or repeated gain ramp.
      let words = (0..<512).map { Int32($0 - 256) * 4_194_304 }
      var moved = [Int32](repeating: 0, count: words.count)
      var good = true
      for block in 0..<2048 {
        var clock = AudioTimeStamp()
        clock.mFlags = .sampleTimeValid
        // Simulate a duplicate or backward device timestamp followed by a
        // normal catch-up. No input or output block is actually missing.
        let lag = block % 32 == 8 ? 1 : block % 32 == 24 ? 2 : 0
        clock.mSampleTime = Double((block - lag) * 256)
        let ok = words.withUnsafeBytes { samples in
          moved.withUnsafeMutableBytes { dest in
            src[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(samples.count),
              mData: UnsafeMutableRawPointer(mutating: samples.baseAddress))
            out[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(dest.count), mData: dest.baseAddress)
            return route.render(src.unsafePointer, out.unsafeMutablePointer, outputTime: clock)
          }
        }
        if !ok || (block != 0 && moved != words) { good = false; break }
      }
      try check(good, "D1 · signed stereo through neutral DSP survives repeated and backward timestamps over 2,048 blocks at \(hz)")
    }
    let size = 256
    let constant = [Float](repeating: 0.5, count: size * 2)
    var signed = [Int32](repeating: 0, count: size * 2)
    func render(_ start: Int) -> Bool {
      var stamp = AudioTimeStamp()
      stamp.mFlags = .sampleTimeValid
      stamp.mSampleTime = Double(start)
      return constant.withUnsafeBytes { source in
        signed.withUnsafeMutableBytes { dest in
          src[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(source.count),
            mData: UnsafeMutableRawPointer(mutating: source.baseAddress))
          out[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(dest.count), mData: dest.baseAddress)
          return renderer.render(src.unsafePointer, out.unsafeMutablePointer, outputTime: stamp)
        }
      }
    }
    try check(render(0) && signed[0] == 0 && signed[1] == 0 && signed[442] == 1 << 30 &&
      zip(signed, signed.dropFirst()).allSatisfy { $0 <= $1 } &&
      render(size) && signed.allSatisfy { $0 == 1 << 30 },
      "D1 · a 44.1 kHz signed stereo output ramps once across 221 frames, then stays at unity")
    try check(render(3 * size) && signed[0] == 0 && render(5 * size) && signed[0] == 1 << 30 &&
      render(7 * size) && signed[0] == 1 << 30, "D1 · repeated clock gaps cannot pump the playback level")
    for i in 8...18 { _ = render(i * size) }
    try check(render(20 * size) && signed[0] == 0 && signed.last == 1 << 30,
      "D1 · an isolated stall after a healthy run fades in again")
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

  private static func outputPairs(_ check: (Bool, String) throws -> Void) throws {
    try check(PlaybackOutput3(pair: 1, widths: [2]) == nil &&
      PlaybackOutput3(pair: -1, widths: [2]) == nil && PlaybackOutput3(pair: 48, widths: [128]) == nil &&
      PlaybackOutput3(pair: 47, widths: [96])?.right.offset == 95,
      "D5 · unsupported pairs are refused, never remapped to 1–2")
    let frames = 128
    let src = AudioBufferList.allocate(maximumBuffers: 1)
    let out = AudioBufferList.allocate(maximumBuffers: 3)
    let input = UnsafeMutableBufferPointer<Float>.allocate(capacity: frames * 2)
    let data = UnsafeMutableBufferPointer<Float>.allocate(capacity: frames * 4)
    defer {
      input.deallocate()
      data.deallocate()
      free(src.unsafeMutablePointer)
      free(out.unsafeMutablePointer)
    }
    src.unsafeMutablePointer.pointee.mNumberBuffers = 1
    src[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(frames * 8), mData: input.baseAddress!)
    input.initialize(repeating: 0.5)
    data.initialize(repeating: 0)
    for i in 0..<frames { input[i * 2 + 1] = -0.25 }
    let intact = OSAllocatedUnfairLock(initialState: true)
    for widths in [[4], [2, 2], [2, 1, 1], [3, 1]] {
      guard let output = PlaybackOutput3(pair: 1, widths: widths) else { throw Failure.invalid }
      out.unsafeMutablePointer.pointee.mNumberBuffers = UInt32(widths.count)
      var start = 0
      for (index, width) in widths.enumerated() {
        out[index] = AudioBuffer(mNumberChannels: UInt32(width), mDataByteSize: UInt32(width * frames * 4),
          mData: data.baseAddress! + start)
        start += frames * width
      }
      let io = try PlaybackRender3(taps: [0], inputCount: 1, output: output, rate: 48_000,
        process: { l, r, _, _ in
          if l[0] != 0.5 || r[0] != -0.25 { intact.withLock { $0 = false } }
        })
      var stamp = AudioTimeStamp()
      stamp.mFlags = .sampleTimeValid
      func render(_ first: Int) -> Bool {
        data.update(repeating: 0)
        stamp.mSampleTime = Double(first)
        return io.render(src.unsafePointer, out.unsafeMutablePointer, outputTime: stamp)
      }
      func value(_ channel: Int, _ frame: Int) -> Float {
        var start = 0
        for width in widths {
          if channel < start + width { return data[start * frames + frame * width + channel - start] }
          start += width
        }
        return .nan
      }
      let started = render(0) && value(2, 0) == 0 && value(2, 127) > 0 && value(2, 127) < 0.5
      let continued = render(128) && value(2, 0) > 0 && value(2, 127) == 0.5
      try check(started && continued && render(256) && (0..<frames).allSatisfy {
        value(0, $0) == 0 && value(1, $0) == 0 && value(2, $0) == 0.5 && value(3, $0) == -0.25
      }, "D5 · only 3–4 sound after a smooth start, output streams \(widths)")
      try check(render(512) && value(2, 0) == 0 && value(2, 127) > 0 && intact.withLock { $0 },
        "D1 · a lost output block fades in again without attenuating the shared feed")
      out[0].mNumberChannels += 1
      try check(!render(640) && data.allSatisfy { $0 == 0 },
        "D5 · reject changed stream widths before writing any channel")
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

  @MainActor private static func pathDiagnostics(_ check: (Bool, String) throws -> Void) throws {
    let port = AudioPort3(id: "dac", name: "USB", channels: 4, sampleRate: 48_000, objectID: 22)
    let clocked = AppPlayback3.OutputInfo(device: 22, sampleRate: 48_000, sameClock: false, tapRate: 44_100)
    let native = AppPlayback3.OutputInfo(device: 22, sampleRate: 48_000, sameClock: true, tapRate: 48_000)
    func path(_ state: PlaybackDesk3.State?, _ ports: [AudioPort3], _ info: AppPlayback3.OutputInfo?,
              pair: Int = 1) -> PlaybackPath3 {
      .resolve(state: state, uid: "dac", pair: pair, info: info, ports: ports)
    }
    func verified(_ path: PlaybackPath3, sameClock: Bool, tap: Double) -> Bool {
      guard case .playing(let output, let pair, let info) = path else { return false }
      return output.id == "dac" && outputPairTitle3(pair) == "3–4" && info.sameClock == sameClock
        && info.tapRate == tap && info.sampleRate == 48_000
    }
    try check(verified(path(.playing, [port], clocked), sameClock: false, tap: 44_100)
      && verified(path(.playing, [port], native), sameClock: true, tap: 48_000),
      "Diagnostics show the active stereo pair and both negotiated rates")
    var changed = port
    changed.sampleRate = 44_100
    var reattached = port
    reattached.objectID = 42
    let invalid = [path(.playing, [], native), path(.playing, [port], nil), path(.playing, [changed], native),
      path(.playing, [reattached], native), path(.playing, [port, port], native), path(.playing, [port], native, pair: 2)]
    try check(invalid.allSatisfy { if case .unverified = $0 { return true }; return false },
      "Missing, ambiguous and stale hardware cannot establish a live path")
    let idle = path(nil, [port], native)
    let interrupted = path(.interrupted, [port], native)
    let starting = path(.starting, [port], native)
    let stopping = path(.stopping, [port], native)
    if case (.idle, .interrupted, .starting, .stopping) = (idle, interrupted, starting, stopping) {
      try check(true, "Saved targets and interrupted routes do not imply playback")
    } else { try check(false, "Route states must override a previous output snapshot") }

    var profile = PlaybackProfile3()
    func signal(_ peak: Double?, master: Bool = false, solo: Bool = false) -> PlaybackPath3.Signal {
      PlaybackPath3.signal(profile: profile, masterMuted: master, excludedBySolo: solo, peak: peak)
    }
    try check(signal(nil) == .unknown && signal(.nan) == .unknown && signal(0) == .quiet && signal(1) == .peak(0),
      "Absent meters are unknown, silent meters are quiet, unity is 0 dBFS")
    try check(signal(1, master: true) == .masterMuted && signal(1, solo: true) == .excludedBySolo,
      "Master mute and solo exclusion override stale peaks")
    profile.muted = true
    try check(signal(1) == .appMuted, "Application mute overrides stale peaks")
    profile.inserts = [.eq, .compressor]
    profile.compressor.bypassed = true
    let original = profile
    let chain = PlaybackPath3.effects(profile)
    try check(chain.contains(" → ") && chain.contains(tr("（旁通）", " (off)")) && profile == original,
      "Legacy insert order and bypass remain read-only in diagnostics")
    profile.graph = FXGraph3(nodes: [
      .init(id: 1, kind: .delay, a: 0, values: FXGraph3.Kind.delay.defaults),
      .init(id: 2, kind: .blend, a: 0, b: 1, values: FXGraph3.Kind.blend.defaults)
    ], output: 2)
    let branches = PlaybackPath3.effects(profile)
    try check(branches.contains(tr("含并联", "Branched")) && !branches.contains(" → "),
      "Parallel effects are not described as serial")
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

  @available(macOS 14.2, *)
  private static func isolatedOutput(_ check: (Bool, String) throws -> Void) throws {
    // Exercise the production callbacks without opening a device or a process tap.
    let fault = DispatchSource.makeUserDataAddSource()
    fault.activate()
    defer { fault.cancel() }
    let stamps = OSAllocatedUnfairLock(initialState: [UInt64]())
    let route = try IsolatedPlaybackOutput3(device: 0, pair: 1, channels: 4,
      inputRate: 48_000, outputRate: 48_000, process: { _, _, _, stamp in
        stamps.withLock { $0.append(stamp.mHostTime) }
      }, fault: fault)
    let frames = 128
    let input = AudioBufferList.allocate(maximumBuffers: 1)
    let output = AudioBufferList.allocate(maximumBuffers: 4)
    defer { free(input.unsafeMutablePointer); free(output.unsafeMutablePointer) }
    input.unsafeMutablePointer.pointee.mNumberBuffers = 1
    output.unsafeMutablePointer.pointee.mNumberBuffers = 4
    let packet = (0..<(2 * frames)).map { $0.isMultiple(of: 2) ? Float(0.25) : Float(-0.5) }
    var hardware = [Float](repeating: 1, count: frames * 4)
    func pull() -> Bool {
      hardware.withUnsafeMutableBufferPointer { data in
        for i in 0..<4 {
          output[i] = AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(frames * 4),
            mData: data.baseAddress! + i * frames)
        }
        return route.fill(output.unsafeMutablePointer, frames: frames) == noErr
      }
    }
    for _ in 0..<3 {
      packet.withUnsafeBytes { data in
        input[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: UInt32(data.count),
          mData: UnsafeMutableRawPointer(mutating: data.baseAddress))
        route.receive(input.unsafePointer, time: AudioTimeStamp())
      }
      try check(pull(), "Isolated output accepts planar callback")
    }
    let times = stamps.withLock { $0 }
    try check(times.count == 3 && times[0] > 0 && times[0] < times[1] && times[1] < times[2],
      "A process tap without a hardware timestamp still feeds linked recording")
    try check(hardware.prefix(2 * frames).allSatisfy { $0 == 0 } &&
      hardware[(frames * 2)..<(frames * 3)].allSatisfy { $0 == 0.25 } &&
      hardware.suffix(frames).allSatisfy { $0 == -0.5 }, "Only the selected stereo pair receives tap samples")
    fault.cancel()
    try check(pull() && hardware.allSatisfy { $0 == 0 }, "Cancellation silences every output channel")
  }

  private static func bufferCases(_ check: (Bool, String) throws -> Void) throws {
    do {
      func write(_ fifo: IsolatedPlaybackBuffer3, _ count: Int, _ value: Float) -> Bool {
        var a = [Float](repeating: value, count: count)
        var b = [Float](repeating: -value, count: count)
        return a.withUnsafeMutableBufferPointer { l in
          b.withUnsafeMutableBufferPointer { r in fifo.push(l, r) }
        }
      }
      func readBlock(_ fifo: IsolatedPlaybackBuffer3, _ count: Int, _ value: Float) -> Bool {
        var a = [Float](repeating: .nan, count: count)
        var b = a
        let ok = a.withUnsafeMutableBufferPointer { l in
          b.withUnsafeMutableBufferPointer { r in fifo.pull(l, r) }
        }
        return ok && a.allSatisfy { abs($0 - value) < 0.00001 } && b.allSatisfy { abs($0 + value) < 0.00001 }
      }
      for (input, output, n, m) in [(44_100.0, 44_100.0, 128, 128), (48_000, 48_000, 256, 256),
          (44_100, 48_000, 147, 160), (48_000, 44_100, 160, 147),
          (32_000, 192_000, 128, 768), (192_000, 32_000, 768, 128)] {
        let fifo = IsolatedPlaybackBuffer3(inputRate: input, outputRate: output)
        var ok = (0..<2).allSatisfy { _ in write(fifo, n, 0.25) && readBlock(fifo, m, 0) }
        for _ in 1...512 {
          ok = ok && write(fifo, n, 0.25) && readBlock(fifo, m, 0.25)
        }
        try check(ok, "Isolated playback · steady stereo and ring wrap at \(input) → \(output)")
      }
      for skew in [-1, 1] {
        let fifo = IsolatedPlaybackBuffer3(inputRate: 48_000, outputRate: 48_000)
        var ok = (0..<2).allSatisfy { _ in write(fifo, 128, 0.5) && readBlock(fifo, 128, 0) }
        for block in 1...4000 {
          ok = ok && write(fifo, 128 + (block % 12 == 0 ? skew : 0), 0.5) && readBlock(fifo, 128, 0.5)
        }
        try check(ok, "Isolated playback · 650 ppm drift \(skew) stays primed")
      }
      let late = IsolatedPlaybackBuffer3(inputRate: 48_000, outputRate: 48_000)
      var clean = (0..<2).allSatisfy { _ in write(late, 128, 0.125) && readBlock(late, 128, 0) }
      for i in 1...3200 {
        clean = clean && (i % 1400 == 0 || write(late, 128, 0.125)) && readBlock(late, 128, 0.125)
      }
      try check(clean, "Isolated playback · clock skew can cost a complete callback")
      let idle = IsolatedPlaybackBuffer3(inputRate: 48_000, outputRate: 48_000)
      try check(write(idle, 256, 0.5) && readBlock(idle, 256, 0) && readBlock(idle, 256, 0) &&
        readBlock(idle, 256, 0) && write(idle, 256, -0.25) && readBlock(idle, 256, 0) &&
        write(idle, 256, -0.25) && readBlock(idle, 256, 0) && write(idle, 256, -0.25) &&
        readBlock(idle, 256, -0.25) && readBlock(idle, 256, -0.25) && readBlock(idle, 256, 0) &&
        write(idle, 256, 0.25) && readBlock(idle, 256, 0) && write(idle, 256, 0.25) &&
        readBlock(idle, 256, 0) && write(idle, 256, 0.25) &&
        readBlock(idle, 256, 0.25), "Isolated playback · idle and underrun discard stale frames")
      let wide = IsolatedPlaybackBuffer3(inputRate: 192_000, outputRate: 32_000)
      for tick in 0..<4 {
        try check((0..<6).allSatisfy { _ in write(wide, 8192, 0.25) } &&
          readBlock(wide, 8192, tick < 2 ? 0 : 0.25),
          "Isolated playback · 192 kHz to 32 kHz primes at maximum callback size")
      }
      var clock = PlaybackInputClock3()
      let initial = clock.resolve(AudioTimeStamp(), frames: 128, rate: 48_000)
      var zero = AudioTimeStamp()
      zero.mFlags = .hostTimeValid
      let following = clock.resolve(zero, frames: 128, rate: 48_000)
      try check(initial.mFlags.contains(.hostTimeValid) && initial.mHostTime > 0 &&
        following.mHostTime == initial.mHostTime + AVAudioTime.hostTime(forSeconds: 128.0 / 48_000),
        "App recording timestamps advance when HAL omits host time or returns zero")
      let full = IsolatedPlaybackBuffer3(inputRate: 48_000, outputRate: 48_000)
      try check((0..<4).allSatisfy { _ in write(full, 8192, 0) } && !write(full, 1, 0),
        "Isolated playback · a stalled output fails closed before overwrite")
    }
  }

  @MainActor static func run(_ check: (Bool, String) throws -> Void) throws {
    try pathDiagnostics(check)
    try check(!AppPlayback3.allowsOutput("") &&
      !AppPlayback3.allowsOutput("app.bunla-studio.virtualbus.v1") &&
      !AppPlayback3.allowsOutput("app.bunla-studio.playback.test") &&
      AppPlayback3.allowsOutput("USB-1"), "Playback pins a non-Bunla device UID")
    try check(!AppPlayback3.eligible("studio.rebuilt.bandroom3", pid: 123) &&
      !AppPlayback3.eligible("studio.rebuilt.bandroom3.audio", pid: 456) &&
      !AppPlayback3.eligible("example.lesson", pid: getpid()) &&
      !AppPlayback3.eligible("", pid: 56), "Playback excludes Studio, its companion, itself and unknown apps")
    if #available(macOS 14.2, *) {
      try bufferCases(check)
      try isolatedOutput(check)
      let duplex = try PlaybackComposition3.base(output: "M4", physicalInputs: [4], tap: "player")
      let dac = try PlaybackComposition3.base(output: "DAC", physicalInputs: [], tap: "player")
      try check(PlaybackComposition3.confirms("player", in: duplex) &&
        duplex[kAudioAggregateDeviceIsPrivateKey] as? Bool == true &&
        duplex[kAudioAggregateDeviceTapAutoStartKey] as? Bool == false &&
        duplex[kAudioAggregateDeviceMainSubDeviceKey] == nil &&
        duplex[kAudioAggregateDeviceSubDeviceListKey] == nil &&
        dac[kAudioAggregateDeviceMainSubDeviceKey] as? String == "DAC" &&
        dac[kAudioAggregateDeviceTapListKey] == nil &&
        (try? PlaybackComposition3.base(output: "?", physicalInputs: nil, tap: "player")) == nil,
        "Duplex playback aggregates only the app, and unknown device inventory fails closed")
      try check(IsolatedPlaybackOutput3.firstLane(pair: 1, channels: 4) == 2 &&
        IsolatedPlaybackOutput3.firstLane(pair: 1, channels: 3) == nil &&
        IsolatedPlaybackOutput3.firstLane(pair: .max, channels: 96) == nil,
        "Output-only playback never remaps an invalid pair")
      let device: [String: Any] = [kAudioAggregateDeviceIsPrivateKey: true,
        kAudioAggregateDeviceMainSubDeviceKey: "M4",
        kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: "M4"]]]
      let config = PlaybackComposition3.attaching("player", to: device)
      let reported = (config as NSDictionary) as! [String: Any]
      let requested = (reported[kAudioAggregateDeviceTapListKey] as? [[String: Any]])?.first
      try check((requested?[kAudioSubTapDriftCompensationQualityKey] as? NSNumber)?.uint32Value ==
        kAudioAggregateDriftCompensationHighQuality, "D1 · the private tap requests high-quality drift correction")
      try check(PlaybackComposition3.confirms("player", in: reported) &&
        reported[kAudioAggregateDeviceIsPrivateKey] as? Bool == true &&
        reported[kAudioAggregateDeviceMainSubDeviceKey] as? String == "M4" &&
        reported[kAudioAggregateDeviceSubDeviceListKey] as? [[String: String]] == [[kAudioSubDeviceUIDKey: "M4"]] &&
        device[kAudioAggregateDeviceTapListKey] == nil,
        "An output-only destination keeps its private clock while attaching one synchronized tap")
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
