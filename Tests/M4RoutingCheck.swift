import AVFoundation
import Foundation

// Generated planar buffers, no input stream from a physical device.
// Exercise the full M4 channel order, then retain just two reversed buses.
struct M4RoutingCheck {
  static let labels = ["In 1", "In 2", "In 3", "In 4",
                       "Loopback 1", "Loopback 2", "Loopback Mix 1", "Loopback Mix 2"]
  static let rate = 48_000
  static let frames = 12_000
  static let margin = 480
  static let slot = 600
  static let start = AVAudioTime.hostTime(forSeconds: 100)
  static let input = AudioPort3(id: "fixture.m4", name: "MOTU M4", channels: 8,
                                labels: labels, sampleRate: Double(rate))
  static let output = AudioPort3(id: input.id, name: input.name, channels: 4,
                                 sampleRate: Double(rate))

  static func require(_ condition: Bool, _ reason: String) throws {
    if !condition { throw OpusError(reason) }
  }

  static func configured() throws -> LoopPatch3 {
    var patch = LoopPatch3()
    patch.graph.device = input.id
    patch.graph.buses = []
    let pairs = AudioPort3.stereoPairs(input.channels)
    try require(pairs == [[0,1],[2,3],[4,5],[6,7]], "Incorrect hardware pair map")
    for pair in pairs {
      try require(AudioPort3.supports(pair, stereo: true, available: input.channels),
                  "Pair was not accepted")
      let display = pair.map { input.labels[$0] }.joined(separator: " / ")
      let bus = LoopBus3(name: display)
      patch.graph.buses.append(bus)
      for (side, channel) in pair.enumerated() {
        patch.connect(.input(channel), to: bus.id)
        patch.graph.cables[patch.graph.cables.count - 1].pan = side == 0 ? -1 : 1
      }
    }
    let saved = try JSONEncoder().encode(patch)
    let restored = try JSONDecoder().decode(LoopPatch3.self, from: saved)
    try restored.ready(inputs: [input], outputs: [output], available: [])
    try require(restored == patch && restored.recordings == 4 && !restored.monitored
      && restored.apps.isEmpty && !restored.wholeSystem && restored.graph.connectedSources.count == 8,
      "Patch round trip failed")
    let short = AudioPort3(id: input.id, name: input.name, channels: 4)
    try require((try? restored.ready(inputs: [short], outputs: [output], available: [])) == nil,
                "A four-input layout was accepted for eight channels")
    var feedback = restored
    feedback.graph.output = output.id
    feedback.graph.buses[0].monitor = true
    try require((try? feedback.ready(inputs: [input], outputs: [output], available: [])) == nil,
                "Same-device monitoring was not blocked")
    print("PASS metadata: 8 inputs, 4 outputs, 48000 Hz, four stereo buses, preset round trip")
    print("PASS preflight rejects both a reduced input count and same-device monitoring")
    return restored
  }

  // Only one plane has signal in each of the eight solo slots. In the
  // remaining section all planes overlap with distinct periods and amplitudes.
  static func marker(channel: Int, frame: Int) -> Int {
    let i = frame - margin
    guard i >= 0, frame < frames - margin else { return 0 }
    guard i >= slot * 8 || i / slot == channel else { return 0 }
    let amplitude = (channel + 1) * 2048
    return (i / (13 + 4 * channel)).isMultiple(of: 2) ? amplitude : -amplitude
  }

  static func verify(_ patch: LoopPatch3, sparse: Bool) throws {
    let mixer = try LoopMixer3(graph: patch.graph, seconds: 1, bytes: 1_000_000,
      clock: { start + AVAudioTime.hostTime(forSeconds: Double(frames) / Double(rate)) })
    mixer.begin(at: start)
    let interrupted = DispatchSemaphore(value: 0)
    let signal = LoopFault3 { _ in interrupted.signal() }
    defer { signal.cancel() }
    let selected = Set(patch.graph.cables.compactMap(\.source.inputIndex)).sorted()
    let stream = try LoopInputStream3(channels: selected, nativeCount: input.channels,
      rate: input.sampleRate, mixer: mixer, signal: signal)
    guard let layout = AVAudioChannelLayout(
      layoutTag: kAudioChannelLayoutTag_DiscreteInOrder | UInt32(input.channels))
    else { throw OpusError("No offline channel layout") }
    let fmt = AVAudioFormat(standardFormatWithSampleRate: input.sampleRate, channelLayout: layout)
    let sizes = [64, 127, 512, 1024, 2049, 257, 1571]
    guard let pcm = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: 2049),
      let planes = pcm.floatChannelData else { throw OpusError("No planar buffer") }
    var frame = margin
    var packet = 0
    while frame < frames - margin {
      let count = min(sizes[packet % sizes.count], frames - margin - frame)
      pcm.frameLength = UInt32(count)
      for c in 0..<8 {
        for j in 0..<count {
          planes[c][j] = Float(marker(channel: c, frame: frame + j)) / 32767
        }
      }
      var time = AudioTimeStamp()
      time.mFlags = .hostTimeValid
      time.mHostTime = start + AVAudioTime.hostTime(forSeconds: Double(frame) / Double(rate))
      try require(stream.receive(time, frames: count, buffers: pcm.audioBufferList) == noErr,
                  "Rejected packet \(packet)")
      packet += 1
      frame += count
    }
    stream.finish()
    let stems = try mixer.close()
    try require(!signal.cancelled && interrupted.wait(timeout: .now()) == .timedOut,
                "Interrupted during synthetic processing")
    let expectedPairs = sparse ? [3, 1] : [0, 1, 2, 3]
    try require(stems.count == expectedPairs.count, "Missing or extra bus")
    var samples = 0
    var silent = 0
    for (stem, pair) in zip(stems, expectedPairs) {
      let first = pair * 2
      let expected = ["In 1 / In 2", "In 3 / In 4", "Loopback 1 / Loopback 2",
                      "Loopback Mix 1 / Loopback Mix 2"][first / 2]
      try require(stem.bus.name == expected, "Incorrect label \(stem.bus.name), expected \(expected)")
      let data = stem.wav
      try require(stem.duration == 0.25 && data.count == 44 + frames * 4,
                  "Unexpected duration or file size on \(expected)")
      let header = Array(data.prefix(44))
      func little(_ offset: Int, _ width: Int) -> Int {
        (0..<width).reduce(0) { $0 | (Int(header[offset + $1]) << (8 * $1)) }
      }
      try require(header[0..<4].elementsEqual("RIFF".utf8) && header[8..<16].elementsEqual("WAVEfmt ".utf8)
        && little(20,2) == 1 && little(22,2) == 2 && little(24,4) == rate && little(34,2) == 16
        && header[36..<40].elementsEqual("data".utf8) && little(40,4) == frames * 4,
        "Invalid stereo PCM16 WAV header")
      for i in 0..<frames {
        for side in 0...1 {
          let pos = 44 + 4*i + 2*side
          let actual = Int(Int16(bitPattern: UInt16(data[pos]) | UInt16(data[pos+1]) << 8))
          let target = marker(channel: first + side, frame: i)
          if actual != target {
            throw OpusError("\(expected), frame \(i), side \(side): observed \(actual), expected \(target)")
          }
          if target == 0 { silent += 1 }
          samples += 1
        }
      }
      print("PASS \(expected) | L/R markers \((first+1)*2048), \((first+2)*2048) | 12000 stereo frames")
    }
    let mode = sparse ? "sparse inputs, reversed buses" : "all eight inputs"
    print("PASS \(mode) | \(packet) packets | \(samples) exact samples | \(silent) zero samples | no bleed")
  }

  static func run() throws {
    let patch = try configured()
    try verify(patch, sparse: false)
    var sparse = patch
    for c in [0,1,4,5] { sparse.remove(.input(c)) }
    sparse.graph.buses = [patch.graph.buses[3], patch.graph.buses[1]]
    try sparse.ready(inputs: [input], outputs: [output], available: [])
    try verify(sparse, sparse: true)
    print("PASS complete | generated buffers and in-memory WAVs only")
  }
}
