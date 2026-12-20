import QuartzCore
import SwiftUI

/// An ephemeral contact on a physical string, independent of the score format.
struct StringPick3 {
  let wire: Int
  let position, direction, stop: CGFloat
  let force: Double
  let brush: Bool
}

struct StringPath3 {
  let zones: [Zone]
  let wires: [StringWire3]

  // Clip the actual pointer segment to each playable rectangle. A coalesced
  // event can pass through an entire harp, including several sub-12pt zones.
  func crossings(from p: CGPoint, to q: CGPoint) -> [(Zone, CGPoint)] {
    if p == q {
      guard let z = zones.last(where: { $0.rect.contains(q) }) else { return [] }
      return [(z, q)]
    }
    let dx = q.x - p.x, dy = q.y - p.y
    var hits: [(CGFloat, Zone, CGPoint)] = []
    for zone in zones {
      let r = zone.rect
      var enter: CGFloat = 0, leave: CGFloat = 1
      func clipAxis(_ a: CGFloat, _ v: CGFloat, _ low: CGFloat, _ high: CGFloat) -> Bool {
        guard v != 0 else { return a >= low && a < high }
        let f = (low - a) / v, g = (high - a) / v
        enter = max(enter, min(f, g))
        leave = min(leave, max(f, g))
        return leave > enter
      }
      guard clipAxis(p.x, dx, r.minX, r.maxX), clipAxis(p.y, dy, r.minY, r.maxY)
      else { continue }
      let u = (enter + leave) * 0.5
      hits.append((enter, zone, CGPoint(x: p.x + u * dx, y: p.y + u * dy)))
    }
    hits.sort { $0.0 < $1.0 }
    var result = hits.map { ($0.1, $0.2) }
    if let last = zones.last(where: { $0.rect.contains(q) }), result.last?.0 != last {
      result.append((last, q))
    }
    return result
  }

  func pick(_ zone: Zone, at p: CGPoint, delta: CGPoint, elapsed: TimeInterval) -> StringPick3? {
    guard let id = zone.wire,
      let wire = wires.first(where: { $0.id == id && $0.fullLength == zone.brush }) else { return nil }
    let x = wire.b.x - wire.a.x, y = wire.b.y - wire.a.y
    let length = max(1, hypot(x, y))
    let along = ((p.x - wire.a.x) * x + (p.y - wire.a.y) * y) / (length * length)
    let travel = (delta.y * x - delta.x * y) / length
    let speed = abs(travel) / max(1.0 / 240, elapsed)
    let force = travel == 0 ? 0.62 : min(1, 0.26 + 0.74 * speed / 1300)
    return StringPick3(wire: id, position: clip(along, 0.04, 0.96),
      direction: travel < 0 ? -1 : 1, stop: zone.stop, force: force, brush: zone.brush)
  }

  /// Use an explicit string when one was recorded. For keyboard or MIDI,
  /// prefer the open string, then the lowest available stopping position.
  func locate(_ e: Note) -> StringPick3? {
    let same = zones.filter { $0.n == e.n && (e.string == nil || $0.string == e.string) }
    guard let zone = same.min(by: { $0.stop < $1.stop }), let id = zone.wire else {
      // A narrow fretboard can hide a valid fret. The body remains visible.
      guard let wire = wires.first(where: {
        $0.fullLength && (e.string == nil || e.string == $0.id + 1) && (0...24).contains(e.n - $0.note)
      }) else { return nil }
      let last = zones.filter { !$0.brush && $0.wire == wire.id }.compactMap(\.fret).max() ?? 0
      return StringPick3(wire: wire.id, position: 0.65, direction: 1,
        stop: e.n - wire.note > last ? 1 : 0, force: Double(e.v) / 127, brush: false)
    }
    return StringPick3(wire: id, position: zone.stop + (1 - zone.stop) * 0.65,
      direction: 1, stop: zone.stop, force: Double(e.v) / 127, brush: false)
  }
}

/// The visible surface owns a mapping. Transitions can briefly keep both
/// surfaces alive, so a departing surface may only detach its own mapping.
final class StageStrings3 {
  let motion = StringMotion3()
  private var owner: UUID?
  private var track: Int?
  private var path: StringPath3?
  private var fingers = [UUID: StringPick3]()
  private var active = [Int: UUID]()
  private var held = [UUID: StringPick3]()

  func owns(_ token: UUID, track: Int) -> Bool { owner == token && self.track == track }
  func attach(_ token: UUID, track: Int, path: StringPath3) {
    reset()
    owner = token
    self.track = track
    self.path = path
  }
  func detach(_ token: UUID) {
    guard owner == token else { return }
    reset()
    owner = nil
    path = nil
    track = nil
  }
  func reset() {
    fingers.removeAll(keepingCapacity: true)
    held.removeAll(keepingCapacity: true)
    active.removeAll(keepingCapacity: true)
    motion.reset()
  }
  func wire(for id: UUID) -> Int? { held[id]?.wire }

  func play(_ e: Note, pick: StringPick3? = nil, live: Bool = false,
    at time: TimeInterval = CACurrentMediaTime()) {
    guard track == e.t, let touch = pick ?? path?.locate(e) else { return }
    if live {
      held[e.id] = touch
      if pick != nil && !touch.brush && touch.stop > 0 { fingers[e.id] = touch }
    }
    active[touch.wire] = e.id
    motion.pluck(id: touch.wire, note: e.n, velocity: e.v, position: touch.position,
      direction: touch.direction, start: touch.stop, instrument: e.t, at: time)
  }
  func release(_ id: UUID, ringing: Bool) {
    fingers.removeValue(forKey: id)
    guard let touch = held.removeValue(forKey: id), active[touch.wire] == id else { return }
    active.removeValue(forKey: touch.wire)
    if !ringing { motion.damp(id: touch.wire) }
  }
  func finger(_ id: UUID, on wire: Int) -> CGFloat? {
    guard let finger = fingers[id], finger.wire == wire else { return nil }
    return finger.stop
  }
  func brushed(_ id: UUID) -> Bool { held[id]?.brush == true }
}

extension Studio {
  func pickString(_ key: Int, zone: Zone, contact: StringPick3) {
    // Where several fingers stop one string, the one nearest the bridge wins.
    if contact.brush || (track == guqinIndex3 && contact.stop == 0),
      let finger = held.compactMap({ entry -> (key: Int, note: Note, stop: CGFloat)? in
        guard entry.key != key, let stop = stageStrings.finger(entry.value.id, on: contact.wire)
        else { return nil }
        return (entry.key, entry.value, stop)
      }).max(by: { $0.stop < $1.stop }) {
      let pluck = StringPick3(wire: contact.wire, position: contact.position,
        direction: contact.direction, stop: finger.stop, force: contact.force, brush: true)
      let previous = held[key]?.id
      hit(key, finger.note.n, contact.force, finger.note.string, finger.note.fret, contact: pluck)
      if let pick = held[key], pick.id != previous {
        // Keep the finger down as a stop, but end its initial audible attack.
        audio.mix.off(finger.note.id)
        if finger.note.s >= 0 {
          finishRecording(finger.note, tail: 0)
          held[finger.key]?.s = -1
        }
      }
    } else {
      hit(key, zone.n, contact.force, zone.string, zone.fret, contact: contact)
    }
  }
}
