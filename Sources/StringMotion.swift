import QuartzCore
import SwiftUI

/// One drawing of a physical string. The body and fretboard can share an id.
struct StringWire3 {
  let id: Int
  let note: Int
  let a, b: CGPoint
  let width: CGFloat
  let color: Color
  var fullLength = false

  // Wires arrive in physical order. Keep the two guitar views separate even
  // if their rows alternate in the array. Lengths can differ, so measure
  // perpendicular spacing, not the distance between the two midpoints.
  static func travelLimits(_ wires: [Self]) -> [CGFloat] {
    var limits = wires.map { 7 + 0.5 * $0.width }
    var body, board: Int?
    for (i, wire) in wires.enumerated() {
      let previous = wire.fullLength ? body : board
      if wire.fullLength { body = i } else { board = i }
      guard let j = previous, wire.id != wires[j].id else { continue }
      let other = wires[j]
      let dx = wire.b.x - wire.a.x, dy = wire.b.y - wire.a.y
      let length = hypot(dx, dy)
      guard length > 0 else { continue }
      let cross = dx * (other.b.y - other.a.y) - dy * (other.b.x - other.a.x)
      guard abs(cross) < 0.001 * length else { continue }
      let spacing = abs(dx * (other.a.y - wire.a.y) - dy * (other.a.x - wire.a.x)) / length
      let gap = max(0, spacing - (wire.width + other.width) / 2)
      let cap = min(spacing * 0.4, gap * 0.48)
      limits[i] = min(limits[i], cap)
      limits[j] = min(limits[j], cap)
    }
    return limits
  }
}

/// The four lowest transverse modes. Displacements are fractions of the
/// drawing's maximum excursion, measured along the normal from a to b.
struct StringFrame3 {
  let start: CGFloat
  let energy: CGFloat
  fileprivate let modes: SIMD4<Double>

  fileprivate static func basis(_ x: Double) -> SIMD4<Double> {
    let angle = Double.pi * x
    let s = sin(angle), twiceCos = 2 * cos(angle)
    let s2 = s * twiceCos
    let s3 = s2 * twiceCos - s
    return SIMD4(s, s2, s3, s3 * twiceCos - s2)
  }

  func offset(at position: CGFloat) -> CGFloat {
    guard position > start, position < 1 else { return 0 }
    let x = Double((position - start) / (1 - start))
    return CGFloat((Self.basis(x) * modes).sum())
  }
}

fileprivate struct StringVoice3 {
  // The sine-series coefficients for a triangular displacement with the
  // pick at p. Normalize the sum to bound even simultaneous modal maxima.
  private static func profile(_ p: Double) -> SIMD4<Double> {
    let x = min(0.94, max(0.06, p))
    let weights = StringFrame3.basis(x) / SIMD4(1, 4, 9, 16)
    let total = abs(weights.x) + abs(weights.y) + abs(weights.z) + abs(weights.w)
    return weights / total
  }

  let began: TimeInterval
  let start: CGFloat
  private let amplitude: Double
  private let frequency: Double
  private let loss: Double
  private let stopped, open: SIMD4<Double>
  var damped: TimeInterval?
  var end: TimeInterval { min(began + 5.3 / loss, (damped ?? .infinity) + 0.095) }

  init(id: Int, note: Int, instrument: Int, velocity: Int, position: CGFloat, direction: CGFloat,
    start: CGFloat, at time: TimeInterval, previous: StringVoice3?)
  {
    began = time
    self.start = min(1, max(0, start))
    let pitch = Double(min(127, max(0, note)))
    let gauge: Double
    let baseLoss: Double
    // Guitar strings are numbered treble first. The zithers run bass first.
    switch instrument {
    case 1: (gauge, baseLoss) = (Double(min(5, max(0, id))) / 5, 5.9)
    case 2: (gauge, baseLoss) = (Double(min(3, max(0, id))) / 3, 5.1)
    case 6: (gauge, baseLoss) = (min(1, max(0, (108 - pitch) / 84)), 4.8)
    case 7: (gauge, baseLoss) = (1 - Double(min(20, max(0, id))) / 20, 5.5)
    default: (gauge, baseLoss) = (1 - Double(min(6, max(0, id))) / 6, 6.0)
    }
    // Compress pitch into a visible slow-motion range. Even the fourth
    // partial stays below 30 Hz on a 60 Hz display.
    frequency = 2 * .pi * min(6.8, max(3.1, 4.7 + (pitch - 54) * 0.047 - gauge * 0.6))
    loss = baseLoss + (1 - gauge) * 0.85
    let p = min(1, max(0, position))
    // A press on the fret itself excites the adjacent speaking length.
    let local = self.start == 0 ? p : p > self.start ? (p - self.start) / (1 - self.start) : 0.16
    let strength = sqrt(Double(min(127, max(0, velocity))) / 127)
    let signed = direction < 0 ? -strength : strength
    // A new pick damps the previous vibration without discarding the bow.
    // Retain only its instantaneous shape, never a chain of past events.
    let residual = previous?.frame(at: time, fullLength: false)
    let carry = 0.30 * (1 - 0.65 * strength)
    let body = previous?.frame(at: time, fullLength: true)
    let openModes = Self.profile(Double(p)) * signed + (body?.modes ?? .zero) * carry
    let stoppedModes = Self.profile(Double(local)) * signed + (residual?.modes ?? .zero) * carry
    // Near an attack the displacement can outlast its exponential envelope.
    // Bound the actual coefficients so fast re-plucks never cross a neighbor.
    func magnitude(_ modes: SIMD4<Double>) -> Double {
      abs(modes.x) + abs(modes.y) + abs(modes.z) + abs(modes.w)
    }
    let gain = 1 / max(1, magnitude(openModes), magnitude(stoppedModes))
    amplitude = min(1, strength + Double(residual?.energy ?? 0) * carry)
    open = openModes * gain
    stopped = stoppedModes * gain
  }

  func frame(at time: TimeInterval, fullLength: Bool) -> StringFrame3? {
    guard time >= began, time < end else { return nil }
    let t = time - began
    let remaining = min(1, (end - time) / 0.095)
    let fade = remaining * remaining * (3 - 2 * remaining)
    var modes = fullLength ? open : stopped
    for i in 0..<4 {
      let n = Double(i + 1)
      let omega = n * frequency
      let decay = loss * (1 + 0.12 * (n * n - 1))
      let angle = omega * t
      // Release from rest with stronger high-mode damping.
      modes[i] *= fade * exp(-decay * t) * (cos(angle) + decay / omega * sin(angle))
    }
    return StringFrame3(start: fullLength ? 0 : start,
      energy: CGFloat(amplitude * fade * exp(-loss * t)), modes: modes)
  }
}

/// Published only on input, damping and expiry. Drawing ticks stay local to
/// the moving strings and never invalidate the instrument or project.
final class StringMotion3: ObservableObject {
  @Published fileprivate var voices = [Int: StringVoice3]()
  var count: Int { voices.count }

  func pluck(id: Int, note: Int, velocity: Int, position: CGFloat, direction: CGFloat,
    start: CGFloat = 0, instrument: Int = 1, at time: TimeInterval = CACurrentMediaTime())
  {
    guard velocity > 0, time.isFinite, position.isFinite, direction.isFinite, start.isFinite else { return }
    let old = voices[id]
    if let old, time < old.began { return }
    voices[id] = StringVoice3(id: id, note: note, instrument: instrument, velocity: velocity,
      position: position, direction: direction, start: start, at: time, previous: old)
  }

  func damp(id: Int, at time: TimeInterval = CACurrentMediaTime()) {
    guard var voice = voices[id], voice.damped == nil, time >= voice.began, time < voice.end else { return }
    voice.damped = time
    voices[id] = voice
  }

  func reset() {
    if !voices.isEmpty { voices.removeAll(keepingCapacity: true) }
  }

  func expire(at time: TimeInterval) {
    guard voices.values.contains(where: { $0.end <= time }) else { return }
    voices = voices.filter { $0.value.end > time }
  }

  func frame(id: Int, at time: TimeInterval, fullLength: Bool = false) -> StringFrame3? {
    voices[id]?.frame(at: time, fullLength: fullLength)
  }
}

private extension StringWire3 {
  // Sample the spatial basis once. Each display frame needs just four
  // temporal coefficients and a dot product per interior vertex.
  static let samples = (1..<48).map { i in
    (CGFloat(i) / 48, StringFrame3.basis(Double(i) / 48))
  }

  func draw(in context: inout GraphicsContext, frame: StringFrame3? = nil, travelLimit: CGFloat = 0,
    contact: Bool = false)
  {
    let dx = b.x - a.x, dy = b.y - a.y
    let length = hypot(dx, dy)
    guard length > 0, width > 0 else { return }
    let nx = -dy / length, ny = dx / length
    var path = Path()
    path.move(to: a)
    if let frame, frame.start < 1 {
      let span = 1 - frame.start
      let travel = min(travelLimit, length * span * 0.115)
      if frame.start > 0 {
        path.addLine(to: CGPoint(x: a.x + frame.start * dx, y: a.y + frame.start * dy))
      }
      for (x, basis) in Self.samples {
        let d = travel * CGFloat((frame.modes * basis).sum())
        let t = frame.start + span * x
        path.addLine(to: CGPoint(x: a.x + t * dx + d * nx, y: a.y + t * dy + d * ny))
      }
    }
    path.addLine(to: b)
    let intensity = contact ? 1.0 : Double(frame?.energy ?? 0)
    var shadow = context
    let side: CGFloat = nx + ny < 0 ? -1 : 1
    shadow.translateBy(x: nx * side * 1.2, y: ny * side * 1.2)
    shadow.stroke(path, with: .color(.black.opacity(0.48)), lineWidth: width + 0.4)
    if intensity > 0.03 {
      context.stroke(path, with: .color(color.opacity(0.23 * intensity)), lineWidth: width + 3)
    }
    context.stroke(path, with: .color(color), lineWidth: width)
    var light = context
    let offset = side * width * 0.28
    light.translateBy(x: -nx * offset, y: -ny * offset)
    light.stroke(path, with: .color(.white.opacity(0.53 + intensity * 0.44)), lineWidth: min(0.65, width * 0.55))
  }
}

private struct MovingStrings3: View {
  let strings: [(wire: StringWire3, voice: StringVoice3, limit: CGFloat)]
  @State private var timestamp: TimeInterval = 0

  var body: some View {
    let now = timestamp > 0 ? timestamp : CACurrentMediaTime()
    Canvas { context, _ in
      for (wire, voice, limit) in strings {
        let frame = voice.frame(at: max(now, voice.began), fullLength: wire.fullLength)
        wire.draw(in: &context, frame: frame, travelLimit: limit)
      }
    }.background {
      // Stop even if the main queue delivers the expiration task late.
      if strings.contains(where: { now < $0.voice.end }) {
        BlueprintDisplay3 { [clock = $timestamp] next in clock.wrappedValue = next }
      }
    }
  }
}

struct StringLayer3: View {
  @ObservedObject var motion: StringMotion3
  let wires: [StringWire3]
  @Environment(\.accessibilityReduceMotion) private var reduced

  var body: some View {
    let voices = motion.voices
    let deadline = voices.values.map(\.end).min()
    let still = reduced ? wires : wires.filter { voices[$0.id] == nil }
    let limits = !reduced && !voices.isEmpty ? StringWire3.travelLimits(wires) : []
    ZStack {
      Canvas { context, _ in
        for wire in still {
          wire.draw(in: &context, contact: reduced && voices[wire.id] != nil)
        }
      }
      if !limits.isEmpty {
        let moving = wires.indices.compactMap { i in
          voices[wires[i].id].map { (wire: wires[i], voice: $0, limit: limits[i]) }
        }
        if !moving.isEmpty { MovingStrings3(strings: moving) }
      }
    }
    .allowsHitTesting(false)
    .accessibilityHidden(true)
    .transaction { $0.animation = nil }
    // One deadline also clears static Reduce Motion contact highlights. The
    // active display link is dismantled when its last string falls silent.
    .task(id: deadline) { @MainActor in
      guard let deadline else { return }
      let delay = deadline - CACurrentMediaTime()
      if delay > 0 {
        do { try await Task.sleep(for: .seconds(delay)) } catch { return }
      }
      if !Task.isCancelled { motion.expire(at: max(deadline, CACurrentMediaTime())) }
    }
  }
}
