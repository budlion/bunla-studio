#if os(macOS)
import AVFoundation

/// Inject constant samples and a deterministic clock. No devices or files on disk.
enum SendFXCheck3 {
  private static func stamp(_ frame: Int) -> UInt64 {
    AVAudioTime.hostTime(forSeconds: 12 + Double(frame) / 48000)
  }
  private final class Clock: @unchecked Sendable {
    var frame = 0
    func now() -> UInt64 { stamp(frame) }
  }
  private static func read(_ mixer: LoopMixer3, shared: Bool) -> ([Float], [Float]) {
    var left = [Float](repeating: .nan, count: 1920), right = left
    left.withUnsafeMutableBufferPointer { l in
      right.withUnsafeMutableBufferPointer { r in
        if shared { mixer.publish(left: l, right: r) }
        else { mixer.listen(left: l, right: r) }
      }
    }
    return (left, right)
  }

  static func run(_ check: (Bool, String) throws -> Void) throws {
    try patchHistory(check)
    try split(check)
    try linked(check)
  }

  private static func patchHistory(_ check: (Bool, String) throws -> Void) throws {
    let left = LoopSource3.system(0), right = LoopSource3.system(1)
    var patch = LoopPatch3()
    let bus = patch.graph.buses[0].id
    patch.connect(right, to: bus)
    let legacy = try JSONEncoder().encode(patch)
    let dry = try JSONDecoder().decode(LoopPatch3.self, from: legacy)
    try check(!String(decoding: legacy, as: UTF8.self).contains("\"fx\"") && dry == patch
      && dry.graph.cables[0].fx == nil, "FX1 · a legacy cable without an effects field stays dry")
    let original = patch.graph.cables[0]
    var fx = SendFX3(order: [.eq, .compressor], low: -3, ratio: 3)
    patch.graph.setFX(fx, for: original)
    patch.connect(left, to: bus)
    try check(patch.graph.cables.map(\.fx) == [fx, fx], "FX1 · a new stereo sibling inherits the send")
    let restored = try JSONDecoder().decode(LoopPatch3.self, from: JSONEncoder().encode(patch))
    try restored.validate()
    try check(restored == patch, "FX1 · the stereo rack survives a preset round trip")
    var edits = LoopEdits3()
    try edits.edit(patch, live: false)
    var bad = patch
    bad.graph.cables[1].fx = nil
    try check((try? edits.edit(bad, live: false)) == nil && edits.patch == patch,
      "FX1 · conflicting siblings cannot replace the active patch")
    for invalid in [SendFX3(order: [.eq, .eq]), SendFX3(order: [.eq], low: .nan),
                    SendFX3(order: [.compressor], ratio: 13)] {
      bad.graph.setFX(invalid, for: original)
      try check((try? bad.validate()) == nil, "FX1 · invalid stage order or controls are rejected")
    }
    fx.bypass = true
    fx.mid = 4
    patch.graph.setFX(fx, for: original)
    try edits.edit(patch, live: true)
    try edits.step(false, live: true)
    try check(edits.patch == restored, "FX2 · one live undo restores both sides and all controls")
    try edits.step(true, live: true)
    var reordered = patch
    fx.order.reverse()
    reordered.graph.setFX(fx, for: original)
    try check((try? edits.edit(reordered, live: true)) == nil && edits.patch == patch,
      "FX2 · live redo works and changing insert order is refused")
    try edits.edit(reordered, live: false)
    try check(!edits.canStep(false, live: true) && (try? edits.step(false, live: true)) == nil
      && edits.patch == reordered, "FX2 · undo cannot reorder live processing")
    patch.remove(left)
    patch.remove(right)
    patch.connect(right, to: bus)
    patch.graph.setFX(fx, for: original)
    try check(patch.graph.cables[0].fx == nil, "FX1 · disconnect drops the rack and invalidates stale edits")
  }

  private static func split(_ check: (Bool, String) throws -> Void) throws {
    let dry = LoopBus3(name: "Dry"), wet = LoopBus3(name: "Mix", monitor: true)
    let mic = LoopSource3.input(0), backing = LoopSource3.input(1), clock = Clock()
    var graph = LoopGraph3(buses: [dry, wet], cables: [
      LoopCable3(source: mic, bus: dry.id, pan: -1),
      LoopCable3(source: mic, bus: wet.id, pan: -1),
      LoopCable3(source: backing, bus: wet.id, pan: 1)
    ])
    var fx = SendFX3(order: [.eq], low: -6)
    graph.setFX(fx, for: graph.cables[1])
    let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 400000, publishedBus: wet.id, clock: { clock.now() })
    mixer.begin(at: stamp(0))
    for start in [0, 1920] {
      if start > 0 {
        fx.bypass = true
        graph.setFX(fx, for: graph.cables[1])
        mixer.update(graph)
      }
      for (source, level) in [(mic, Float(0.5)), (backing, Float(-0.25))] {
        [Float](repeating: level, count: 1920).withUnsafeBufferPointer {
          mixer.push(source, host: stamp(start), samples: $0)
        }
      }
    }
    clock.frame = 3840
    let cue = read(mixer, shared: false), feed = read(mixer, shared: true)
    let wetLevel = cue.0[1800]
    try check(cue == feed && wetLevel > 0.1 && wetLevel < 0.4 && cue.1.allSatisfy { $0 == -0.25 },
      "FX3 · EQ affects only the chosen send and both readers hear the same mix")
    clock.frame += 1920
    let bypassed = read(mixer, shared: true)
    try check(abs(bypassed.0[1800] - 0.5) < 0.0001, "FX3 · live bypass returns to unity")
    let takes = try mixer.close()
    guard takes.map({ $0.bus.id }) == [dry.id, wet.id] else { throw Failure.invalid }
    let pcm = takes.map { $0.wav.dropFirst(44).withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) } }
    try check(pcm[0][3600] == 16384 && pcm[0][3601] == 0 && pcm[1][3601] == -8192
      && abs(Float(pcm[1][3600]) / 32767 - wetLevel) < 0.0001 && pcm[1][7440] == 16384,
      "FX3 · the dry WAV stays dry and the processed WAV matches monitor and virtual samples")
  }

  private static func linked(_ check: (Bool, String) throws -> Void) throws {
    let clock = Clock(), id = "test.fx"
    let left = LoopSource3.application(id, 0), right = LoopSource3.application(id, 1)
    let pair = LoopBus3(name: "Pair", record: false), single = LoopBus3(name: "Single", monitor: true, record: false)
    let fx = SendFX3(order: [.compressor], ratio: 6, attack: 1, release: 800)
    let graph = LoopGraph3(buses: [pair, single], cables: [
      LoopCable3(source: left, bus: pair.id, pan: -1, fx: fx),
      LoopCable3(source: right, bus: pair.id, pan: 1, fx: fx),
      LoopCable3(source: right, bus: single.id, pan: 1, fx: fx)
    ])
    let mixer = try LoopMixer3(graph: graph, seconds: 1, bytes: 0, publishedBus: pair.id, clock: { clock.now() })
    func push(_ start: Int, _ level: Float, _ generation: UInt64) {
      [Float](repeating: level, count: 1920).withUnsafeBufferPointer { l in
        [Float](repeating: -level / 16, count: 1920).withUnsafeBufferPointer { r in
          mixer.pushStereo(left, right, host: stamp(start), left: l, right: r, generation: generation)
        }
      }
    }
    mixer.begin(at: stamp(0))
    push(0, 0.5, 0)
    push(1920, 0.5, 0)
    clock.frame = 3840
    let stereo = read(mixer, shared: true), mono = read(mixer, shared: false)
    try check(stereo.0[1800] > 0 && stereo.0[1800] < 0.35 && abs(stereo.0[1800] + 16 * stereo.1[1800]) < 0.0001,
      "FX4 · linked compression preserves the asymmetric stereo ratio")
    try check(mono.0.allSatisfy { $0 == 0 } && abs(mono.1[1800] + 0.03125) < 0.0001,
      "FX4 · an unconnected left plane cannot drive the right-only detector")
    mixer.gate(id, generation: 1)
    push(3840, 0.5, 0)
    push(3840, 0.03125, 1)
    clock.frame += 1920
    let dropped = read(mixer, shared: true)
    clock.frame += 1920
    let resumed = read(mixer, shared: true)
    try check((dropped.0 + dropped.1).allSatisfy { $0 == 0 } && abs(resumed.0[1800] - 0.03125) < 0.0001,
      "FX5 · gate drops queued and stale stereo and resets the long compressor release")
    _ = try mixer.close()
  }
}
#endif
