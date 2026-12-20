import SwiftUI
import QuartzCore

/// Durations describe the perceived response. No command waits on an animation.
enum StudioMotion3: CaseIterable {
  case press, release, selection, dismissal, panel, navigation, camera, palette

  func seconds(reduced: Bool) -> Double {
    if reduced { return 0 }
    switch self {
    case .press: return 0.12
    case .release: return 0.30
    case .selection: return 0.26
    case .dismissal: return 0.34
    case .panel: return 0.44
    case .navigation: return 0.50
    case .camera: return 0.42
    case .palette: return 0.48
    }
  }
  func curve(reduced: Bool) -> Animation? {
    guard !reduced else { return nil }
    let duration = seconds(reduced: false)
    switch self {
    case .press: return .easeOut(duration: duration)
    case .release: return .smooth(duration: duration)
    case .selection: return .timingCurve(0.24, 0.10, 0.24, 1, duration: duration)
    case .panel: return .timingCurve(0.20, 0.55, 0.22, 1, duration: duration)
    case .dismissal: return .timingCurve(0.36, 0, 0.42, 1, duration: duration)
    case .navigation: return .timingCurve(0.28, 0.12, 0.22, 1, duration: duration)
    case .camera, .palette: return .easeInOut(duration: duration)
    }
  }
}

/// Animate only the face. Keep the hit target, gesture and label layout stationary.
struct StudioPress3: ButtonStyle {
  @Environment(\.accessibilityReduceMotion) private var reduced
  func makeBody(configuration: Configuration) -> some View {
    let down = configuration.isPressed
    let motion: StudioMotion3 = down ? .press : .release
    configuration.label
      .animation(motion.curve(reduced: reduced)) { face in
        face.scaleEffect(down && !reduced ? 0.982 : 1).opacity(down ? 0.84 : 1)
      }
      .contentShape(Rectangle())
  }
}

private struct Discrete3<Key: Equatable>: ViewModifier {
  @Environment(\.accessibilityReduceMotion) private var reduced
  let key: Key
  let kind: StudioMotion3
  func body(content: Content) -> some View {
    content.animation(kind.curve(reduced: reduced), value: key)
  }
}

/// Only successful moves signal the relevant arrow. No per-frame publication
/// to the project, and no action when a command is unavailable or rejected.
@Observable final class HistoryFeedback3 {
  private(set) var undo = 0
  private(set) var redo = 0
  func moved(forward: Bool) {
    if forward { redo &+= 1 } else { undo &+= 1 }
  }
}

private struct HistoryArrow3: ViewModifier {
  @Environment(\.accessibilityReduceMotion) private var reduced
  let step: Int
  func body(content: Content) -> some View {
    content.symbolEffect(.bounce, options: .speed(1.1), value: reduced ? nil : step)
  }
}

/// Apply feedback to the handle, never to the hit box or the value. The
/// gesture and its release can interrupt each other without a queued task.
private struct Handle3: ViewModifier {
  let active: Bool
  @Environment(\.accessibilityReduceMotion) private var reduced
  func body(content: Content) -> some View {
    let motion: StudioMotion3 = active ? .press : .release
    content.animation(motion.curve(reduced: reduced)) { handle in
      handle.scaleEffect(active && !reduced ? 1.06 : 1).opacity(active ? 0.86 : 1)
    }
  }
}

/// The parent lays out once at its final size. Only the moving surface gets
/// a transition, so a slide never resizes the native code editor per frame.
private struct Reveal3: ViewModifier {
  let x, y: CGFloat
  var card = false
  @Environment(\.accessibilityReduceMotion) private var reduced

  private func phase(_ entering: Bool) -> AnyTransition {
    let motion: StudioMotion3 = entering ? .panel : .dismissal
    let distance: CGFloat = entering ? 1 : 0.65
    var effect = AnyTransition.opacity.combined(with: .offset(x: x * distance, y: y * distance))
    if card {
      effect = effect.combined(with: .scale(scale: entering ? 0.982 : 0.991))
    }
    return effect.animation(motion.curve(reduced: reduced))
  }

  func body(content: Content) -> some View {
    content.transition(reduced ? .identity :
      .asymmetric(insertion: phase(true), removal: phase(false)))
  }
}

/// Keep a stable surface under the new editor. Incoming text becomes legible
/// immediately. An outgoing editor must relinquish input, audio and timers.
private struct EditorArrival3: ViewModifier {
  let overlay: Bool
  @Environment(\.accessibilityReduceMotion) private var reduced
  func body(content: Content) -> some View {
    let arrival = AnyTransition.modifier(
      active: Arrival3(alpha: overlay ? 0 : 0.55, y: overlay ? 12 : 5),
      identity: Arrival3(alpha: 1, y: 0))
    content.transaction { $0.animation = nil }
      .transition(reduced ? .identity : .asymmetric(insertion: arrival, removal: .identity))
  }
}

private struct Arrival3: ViewModifier {
  let alpha: Double
  let y: CGFloat
  func body(content: Content) -> some View {
    content.opacity(alpha).offset(y: y)
  }
}

/// Scope the animation to inserted and removed surfaces. Keep internal text,
/// recording, faders and gestures outside the container transition.
struct StudioLayers3<Key: Equatable, Content: View>: View {
  @Environment(\.accessibilityReduceMotion) private var reduced
  let key: Key
  var kind: StudioMotion3 = .panel
  @ViewBuilder let content: () -> Content

  var body: some View {
    ZStack { content() }.animation(kind.curve(reduced: reduced), value: key)
  }
}

extension View {
  func reveal3(x: CGFloat = 0, y: CGFloat = 6) -> some View {
    modifier(Reveal3(x: x, y: y))
  }

  func historyArrow3(_ step: Int) -> some View {
    modifier(HistoryArrow3(step: step))
  }

  func handle3(_ active: Bool) -> some View {
    modifier(Handle3(active: active))
  }

  /// Restore the desk without holding on to the disappearing editor and
  /// its focus, audio or camera timer. Dim only an inert overlay.
  func behindWorkspace3(_ covered: Bool) -> some View {
    overlay {
      Color.black.opacity(covered ? 0.36 : 0)
        .motion3(covered, covered ? .panel : .dismissal).allowsHitTesting(false).accessibilityHidden(true)
    }
  }

  /// Isolate the transition from search, scrolling and the underlying editor.
  func studioCard3(_ skin: StudioSkin) -> some View {
    let shape = RoundedRectangle(cornerRadius: 17, style: .continuous)
    return clipShape(shape)
      .overlay { shape.strokeBorder(skin.muted.opacity(0.3)).allowsHitTesting(false) }
      .padding(8).accessibilityAddTraits(.isModal)
      .transaction { $0.animation = nil }
      .modifier(Reveal3(x: 0, y: 14, card: true))
  }

  /// Do not hold a disappearing editor alive. It may own the menu, a text
  /// selection, a recording session or the previous window size.
  func workspaceTransition3(overlay: Bool = false) -> some View {
    modifier(EditorArrival3(overlay: overlay))
  }

  /// Only for replaceable drawing layers. Gesture receivers, native views,
  /// accessibility children and MIDI owners stay outside this boundary.
  func drawingChange3<Key: Hashable>(_ key: Key) -> some View {
    id(key).transition(.opacity).motion3(key, .selection)
  }

  func motion3<Key: Equatable>(_ key: Key, _ kind: StudioMotion3 = .selection) -> some View {
    modifier(Discrete3(key: key, kind: kind))
  }
}

/// A finite camera movement measured in the same time base as the display link.
struct BlueprintFlight3 {
  let start: BlueprintViewport3
  let end: BlueprintViewport3
  let began: CFTimeInterval
  let duration: CFTimeInterval

  func sample(at timestamp: CFTimeInterval) -> (camera: BlueprintViewport3, finished: Bool) {
    guard duration > 0, timestamp < began + duration else { return (end, true) }
    return (start.interpolated(to: end, fraction: (timestamp - began) / duration), false)
  }
}

extension BlueprintViewport3 {
  func interpolated(to target: Self, fraction: CGFloat) -> Self {
    if fraction <= 0 { return self }
    if fraction >= 1 { return target }
    // Zero velocity at both endpoints. Keep the second half of a zoom
    // visible instead of covering most of the distance in the first frames.
    let value = fraction * fraction * (3 - 2 * fraction)
    return Self(
      zoom: zoom + (target.zoom - zoom) * value,
      pan: CGPoint(x: pan.x + (target.pan.x - pan.x) * value,
                   y: pan.y + (target.pan.y - pan.y) * value))
  }
}

/// Only mounted while a camera move is active. On Mac the view follows its
/// window between displays. The same tick drives the nodes and cable Canvas.
@MainActor final class BlueprintTicks3: NSObject {
  var update: ((CFTimeInterval) -> Void)?
  private var link: CADisplayLink?

  #if os(macOS)
  func start(in view: NSView) {
    attach(view.displayLink(target: self, selector: #selector(tick)))
  }
  #else
  func start() {
    attach(CADisplayLink(target: self, selector: #selector(tick)))
  }
  #endif

  private func attach(_ next: CADisplayLink) {
    link?.invalidate()
    link = next
    next.add(to: .main, forMode: .common)
  }
  @objc private func tick(_ sender: CADisplayLink) { update?(sender.targetTimestamp) }
  func stop() {
    link?.invalidate()
    link = nil
    update = nil
  }
}

#if os(macOS)
struct BlueprintDisplay3: NSViewRepresentable {
  let tick: (CFTimeInterval) -> Void
  func makeCoordinator() -> BlueprintTicks3 { BlueprintTicks3() }
  func makeNSView(context: Context) -> NSView {
    let view = NSView()
    context.coordinator.start(in: view)
    return view
  }
  func updateNSView(_ view: NSView, context: Context) { context.coordinator.update = tick }
  static func dismantleNSView(_ view: NSView, coordinator: BlueprintTicks3) { coordinator.stop() }
}
#else
struct BlueprintDisplay3: UIViewRepresentable {
  let tick: (CFTimeInterval) -> Void
  func makeCoordinator() -> BlueprintTicks3 { BlueprintTicks3() }
  func makeUIView(context: Context) -> UIView {
    context.coordinator.start()
    return UIView()
  }
  func updateUIView(_ view: UIView, context: Context) { context.coordinator.update = tick }
  static func dismantleUIView(_ view: UIView, coordinator: BlueprintTicks3) { coordinator.stop() }
}
#endif
