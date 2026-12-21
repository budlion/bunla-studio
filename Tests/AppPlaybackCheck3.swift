#if os(macOS)
import CoreAudio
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
        return { _, _, _ in }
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
    let processor: AppPlayback3.Process = { l, r, rate in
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
    src[0] = buffer(2, 0)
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

  static func run(_ check: (Bool, String) throws -> Void) throws {
    try check(!AppPlayback3.allowsOutput("") &&
      !AppPlayback3.allowsOutput("app.bunla-studio.virtualbus.v1") &&
      !AppPlayback3.allowsOutput("app.bunla-studio.playback.test") &&
      AppPlayback3.allowsOutput("USB-1"), "Playback pins a non-Bunla device UID")
    try check(!AppPlayback3.eligible("studio.rebuilt.bandroom3", pid: 123) &&
      !AppPlayback3.eligible("studio.rebuilt.bandroom3.audio", pid: 456) &&
      !AppPlayback3.eligible("example.lesson", pid: getpid()) &&
      !AppPlayback3.eligible("", pid: 56), "Playback excludes Studio, its companion, itself and unknown apps")
    if #available(macOS 14.2, *) {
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
    try lifecycle(check)
    try render(check)
  }
}
#endif
