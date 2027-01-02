import AppKit
import SwiftUI

/// A SwiftUI Window scene can repaint the toolbar after its NSViewRepresentable
/// attaches. Borderless snapshots alone cannot catch the resulting gray strip.
@main @MainActor enum AudioWindowCheck {
  private static var lastPointer = "none"
  private static var releasedGesture = -1

  /// Keyboard focus should move with the metal cap, never outline the channel hit area.
  private static func faderFocusIsLocal() -> Bool {
    for width in [44.0, 48.0] {
      for position in [0.0, 0.5, 1.0] {
        let control = ConsoleControl3(label: "Gain", value: ConsoleScale3.gain(position),
          color: .mint, edit: { _ in }, drag: { _ in })
        func bitmap(_ focus: Bool) -> NSBitmapImageRep? {
          let renderer = ImageRenderer(content: control.controlFace(showsFocus: focus)
            .frame(width: width, height: 238).background(StudioSkin.candy.base))
          renderer.scale = 2
          return renderer.cgImage.map { NSBitmapImageRep(cgImage: $0) }
        }
        guard let a = bitmap(false), let b = bitmap(true),
          a.pixelsWide == b.pixelsWide, a.pixelsHigh == b.pixelsHigh else { return false }
        // 34 pt cap, with 204 pt travel. Pixel row zero is the top.
        let center = Int((17 + (1 - position) * 204) * 2)
        var changed = 0
        for y in 0..<a.pixelsHigh {
          for x in 0..<a.pixelsWide {
            guard let p = a.colorAt(x: x, y: y), let q = b.colorAt(x: x, y: y) else { return false }
            // Ignore single-level rounding of the cap's composited shadow.
            if max(abs(p.redComponent - q.redComponent), abs(p.greenComponent - q.greenComponent),
                   abs(p.blueComponent - q.blueComponent)) < 0.02 { continue }
            guard abs(y - center) <= 16 else { return false }
            changed += 1
          }
        }
        if changed < 40 { return false }
      }
    }
    return true
  }

  private static func require(_ condition: Bool, _ action: String) {
    guard condition else {
      print("FAIL", action)
      if let window = visible {
        print("Window", window.frame, "key", window.isKeyWindow, "active", NSApp.isActive,
          "sheet", window.attachedSheet != nil, "last pointer", lastPointer)
        if let session = AudioCompanion3.testSession {
          print("Workspace", session.pane, "phase", session.phase, "owned", session.ownsWorkspace)
        }
        // Only capture the fixture, never the desktop or a different key window.
        if let frame = window.contentView?.superview,
          let image = frame.bitmapImageRepForCachingDisplay(in: frame.bounds),
          let output = ProcessInfo.processInfo.environment["BUNLA_WINDOW_OUTPUT"] {
          frame.cacheDisplay(in: frame.bounds, to: image)
          let file = URL(fileURLWithPath: output).appending(path: "Failed.png")
          try? image.representation(using: .png, properties: [:])?.write(to: file)
        }
      }
      exit(1)
    }
    print("PASS", action)
  }

  static func main() {
    guard let home = ProcessInfo.processInfo.environment["CFFIXED_USER_HOME"],
      URL.applicationSupportDirectory.resolvingSymlinksInPath().path
        .hasPrefix(URL(fileURLWithPath: home).resolvingSymlinksInPath().path + "/"),
      Bundle.main.bundleIdentifier == "studio.rebuilt.bandroom.audio-window-check"
    else { print("Use Tests/audio-window.sh with a private home"); exit(2) }
    // Launch Services may retain the fixture domain after a failed List run.
    UserDefaults.standard.removeObject(forKey: "audio.playback.console.v1")
    UserDefaults.standard.set(StudioSkin.candy.rawValue, forKey: StudioSkin.key)
    StudioLanguage.shared.english = true
    UserDefaults.standard.set(false, forKey: "audio.updates.check")
    UserDefaults.standard.set("stable", forKey: "audio.updates.channel")
    AudioCompanion3.testUpdates = MacUpdates3(product: .audio, query: { _ in nil })
    Task { await inspect() }
    AudioCompanion3.main()
  }

  private static var visible: NSWindow? {
    NSApp.windows.first { $0.title == "Bunla Audio" && $0.isVisible }
  }

  private static func check(_ window: NSWindow, skin: StudioSkin, _ state: String) {
    require(window.titlebarAppearsTransparent && window.titlebarSeparatorStyle == .none
      && window.backgroundColor.usingColorSpace(.sRGB) == NSColor(skin.base).usingColorSpace(.sRGB)
      && window.toolbar?.isVisible == true && window.styleMask.contains(.resizable),
      "Native toolbar and canvas share the window color " + state)
  }

  /// Capture only this fixture's native frame, including the window toolbar.
  private static func snapshot(_ window: NSWindow, _ name: String) {
    guard let frame = window.contentView?.superview,
      let image = frame.bitmapImageRepForCachingDisplay(in: frame.bounds) else { exit(6) }
    frame.cacheDisplay(in: frame.bounds, to: image)
    // Compare pixels in the same color space, away from the toolbar controls.
    let scale = CGFloat(image.pixelsHigh) / frame.bounds.height
    let bar = frame.bounds.height - window.contentLayoutRect.height
    guard bar > 8 && bar + 3 < frame.bounds.height else { print("FAIL missing toolbar bounds"); exit(9) }
    // Keep clear of both selectors and the output menu. At minimum width
    // sample the lower edge between the close and minimize buttons instead.
    let center = frame.bounds.width / 2
    let columns = [frame.bounds.width < 960 ? 31 : center - 76, center + 76].map { Int($0 * scale) }
    func surface(_ view: NSView) -> AudioWindowSurface3.Host? {
      if let host = view as? AudioWindowSurface3.Host { return host }
      return view.subviews.lazy.compactMap(surface).first
    }
    guard let host = surface(frame) else { print("FAIL missing audio surface"); exit(10) }
    let glass = host.backdrop
    let rect = glass.convert(glass.bounds, to: nil)
    require(glass.material == .titlebar && glass.blendingMode == .behindWindow
      && abs(rect.minY - window.contentLayoutRect.maxY) < 1
      && abs(rect.height - bar) < 1 && abs(rect.width - frame.bounds.width) < 1
      && host.hitTest(.zero) == nil, name + " keeps the material in the native title bar")
    // The top follows the desktop. Its lower lip must match the opaque canvas.
    let rows = Int((bar - 2) * scale)...Int((bar + 2) * scale)
    let seamless = columns.allSatisfy { x in
      let fill = image.colorAt(x: x, y: rows.lowerBound)
      return fill != nil && rows.allSatisfy { image.colorAt(x: x, y: $0) == fill }
    }
    if !seamless { print("Unexpected toolbar pixels", name, columns.map { x in
      rows.map { y in image.colorAt(x: x, y: y)?.description ?? "-" }
    }) }
    require(seamless, name + " has no color seam at the native toolbar edge")
    guard let png = image.representation(using: .png, properties: [:]),
      let output = ProcessInfo.processInfo.environment["BUNLA_WINDOW_OUTPUT"] else { exit(7) }
    do { try png.write(to: URL(fileURLWithPath: output).appending(path: name + ".png")) }
    catch { print("FAIL snapshot", name, error); exit(8) }
  }

  // Send input only to our own test window, with isolated defaults and virtual routes.
  private static func focus(_ window: NSWindow) async {
    if !NSApp.isActive || !window.isKeyWindow {
      let config = NSWorkspace.OpenConfiguration()
      config.activates = true
      config.createsNewApplicationInstance = false
      _ = try? await NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: config)
      window.makeKeyAndOrderFront(nil)
      for _ in 0..<15 {
        if window.isKeyWindow && NSApp.isActive { break }
        try? await Task.sleep(for: .milliseconds(80))
      }
      require(window.isKeyWindow && NSApp.isActive, "Fixture has keyboard focus before input")
    }
  }

  private static var gestureNumber = 0

  // Keep each gesture on one AppKit event queue, with increasing timestamps.
  // A prequeued up and synchronous down occasionally lost toolbar and drag events.
  private static func pointer(_ window: NSWindow, from start: CGPoint, offset: CGPoint, pause: Int,
                              ready: (() -> Bool)? = nil) async {
    await focus(window)
    gestureNumber += 1
    let number = gestureNumber
    let steps = offset == .zero ? 1 : 5
    lastPointer = "#\(number) from \(start) offset \(offset)"
    func post(_ step: Int) {
      let progress = min(1, CGFloat(step) / CGFloat(max(1, steps - 1)))
      let point = CGPoint(x: start.x + offset.x * progress, y: start.y + offset.y * progress)
      let type: NSEvent.EventType = step == 0 ? .leftMouseDown : step == steps ? .leftMouseUp : .leftMouseDragged
      let event = NSEvent.mouseEvent(with: type, location: point, modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: number, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1)!
      if gestureNumber == number { lastPointer += " \(type)" }
      NSApp.postEvent(event, atStart: false)
      if step == steps { releasedGesture = number }
    }
    post(0)
    for step in 1...steps {
      let delay = steps == 1 ? 0.035 : 0.020 * Double(step)
      let timer = Timer(timeInterval: delay, repeats: false) { _ in
        MainActor.assumeIsolated { post(step) }
      }
      RunLoop.main.add(timer, forMode: .common)
    }
    // A busy AppKit main loop may not have posted mouseUp when the delay
    // expires. Do not inspect a popover while a synthetic button is still down.
    let upDeadline = ContinuousClock.now + .seconds(3)
    while releasedGesture != number && ContinuousClock.now < upDeadline {
      try? await Task.sleep(for: .milliseconds(15))
    }
    guard releasedGesture == number else { print("FAIL incomplete pointer", lastPointer); exit(12) }
    // A workspace or layout change can settle well before its timeout. Wait
    // for the requested state, leaving the same deadline for a busy renderer.
    guard let ready else {
      try? await Task.sleep(for: .milliseconds(pause))
      return
    }
    let deadline = ContinuousClock.now + .milliseconds(pause)
    repeat {
      try? await Task.sleep(for: .milliseconds(20))
    } while !ready() && ContinuousClock.now < deadline
  }

  private static func click(_ window: NSWindow, at point: CGPoint, pause: Int = 450,
                            ready: (() -> Bool)? = nil) async {
    await pointer(window, from: point, offset: .zero, pause: pause, ready: ready)
  }

  private static func switchWorkspace(_ pane: LoopSession3.Pane, in window: NSWindow,
                                      session: LoopSession3) async {
    let patch = session.edits.patch, routes = session.playback.states
    let takes = session.takes.map(\.id), phase = session.phase, sharing = session.sharedBus
    let tab: (name: String, x: CGFloat)
    switch pane {
    case .canvas: tab = ("Routing", 136)
    case .playback: tab = ("Mixer", 236)
    case .overview: tab = ("Overview", 336)
    }
    let label = tab.name + " at \(Int(window.frame.width)) pt"
    require(session.pane != pane, label + " starts in the other workspace")
    let y = (window.frame.height + window.contentLayoutRect.maxY) / 2
    await click(window, at: CGPoint(x: tab.x, y: y)) { session.pane == pane }
    require(session.pane == pane && window.isKeyWindow && window.attachedSheet == nil,
      label + " opens directly from the native toolbar")
    require(AudioCompanion3.testSession === session && session.ownsWorkspace && session.phase == phase
      && session.sharedBus == sharing && session.edits.patch == patch && session.playback.states == routes
      && session.takes.map(\.id) == takes,
      label + " preserves the session, patch, routes and takes without starting capture or sharing")
  }

  private static func drag(_ window: NSWindow, from start: CGPoint, offset: CGPoint) async {
    await pointer(window, from: start, offset: offset, pause: 360)
  }

  /// Query just the fixture's own AppKit hierarchy for a SwiftUI control.
  /// Pointer events still travel through the window's real hit testing.
  private static func control(_ window: NSWindow, _ identifier: String) -> CGRect {
    func frame(_ node: Any, _ depth: Int) -> CGRect? {
      guard depth < 40, let ax = node as? NSObject else { return nil }
      func attribute(_ key: String) -> Any? {
        ax.responds(to: NSSelectorFromString(key)) ? ax.value(forKey: key) : nil
      }
      if attribute("accessibilityIdentifier") as? String == identifier {
        return (attribute("accessibilityFrame") as? NSValue)?.rectValue
      }
      for child in attribute("accessibilityChildren") as? [Any] ?? [] {
        if let bounds = frame(child, depth + 1) { return bounds }
      }
      return nil
    }
    guard let bounds = frame(window, 0), !bounds.isEmpty else {
      print("FAIL missing control", identifier); exit(15)
    }
    return window.convertFromScreen(bounds)
  }

  private static func command(_ key: CGKeyCode, in window: NSWindow, shift: Bool = false) async {
    await focus(window)
    guard let menu = NSApp.mainMenu,
      let press = CGEvent(keyboardEventSource: nil, virtualKey: key, keyDown: true) else { exit(16) }
    for submenu in menu.items.compactMap(\.submenu) where ["View", "Edit", "显示", "编辑"].contains(submenu.title) {
      submenu.delegate?.menuNeedsUpdate?(submenu)
      submenu.update()
    }
    press.flags = shift ? [.maskCommand, .maskShift] : .maskCommand
    guard let event = NSEvent(cgEvent: press), menu.performKeyEquivalent(with: event) else {
      print("FAIL no command for key", key)
      for item in menu.items.compactMap(\.submenu).flatMap(\.items) where item.keyEquivalent.lowercased() == "z" {
        print(item.title, item.isEnabled)
      }
      if let s = AudioCompanion3.testSession { print("Undo target", s.focusedTarget.undoTitle, s.focusedTarget.canUndo, "editor open", s.sendEditor != nil) }
      exit(17)
    }
    try? await Task.sleep(for: .milliseconds(420))
  }

  private static func inspectOverview(_ window: NSWindow, _ session: LoopSession3) async {
    let desk = session.playback, original = session.edits.patch
    let m4 = AudioPort3(id: "m4", name: "MOTU M4", channels: 4, labels: ["Electric guitar"])
    let phones = AudioPort3(id: "phones", name: "USB Headphones", channels: 2)
    let voices: [PlaybackDesk3.App] = [("com.apple.Music", "Music"), ("test.bunla.metronome", "Metronome")]
    let music = voices[0].id
    session.previewSession(at: FileManager.default.temporaryDirectory.appending(path: "Overview.json"))
    session.previewDevices([phones], virtual: false, inputs: [m4], apps: voices)
    session.edit { patch in
      patch.graph.device = m4.id
      patch.graph.buses[0].name = "Guitar take"
      patch.connect(.input(0), to: original.graph.buses[0].id)
      patch.graph.setMix(LoopSourceMix3(gainDB: -4), for: .input(0))
    }
    let patch = session.edits.patch
    desk.populate(voices, favorites: voices)
    var processors: [PlaybackRackDSP3] = []
    var meters: [String: PlaybackMeter3] = [:]
    for player in voices {
      guard let rack = desk.rack(player.id) else { exit(18) }
      rack.edit {
        $0 = PlaybackProfile3(gain: pow(10, (player.id == music ? -12.0 : -18.0) / 20), outputUID: phones.id)
      }
      rack.outputLocked = true
      let dsp = PlaybackRackDSP3(sampleRate: 48_000, profile: rack.profile, limiter: true)
      processors.append(dsp)
      meters[player.id] = dsp.meter
    }
    desk.previewRoutes(meters)
    desk.select(voices[1].id)
    window.setContentSize(NSSize(width: 1220, height: 760))
    try? await Task.sleep(for: .milliseconds(480))
    await switchWorkspace(.overview, in: window, session: session)
    require(session.overviewRows.count == 3 && !session.locked && !session.edits.patch.monitored,
      "Overview distinguishes the guitar from two headphone players without enabling monitoring")
    // Feed only synthetic samples into local processors. No capture, redirect,
    // default volume change, system audio permission or third-party apps.
    let signal = (0..<2048).map { index -> Float in
      let phase = Double(index) / 48_000 * 2 * .pi
      return Float((0..<26).reduce(0.0) { sum, k in
        sum + sin(phase * 55 * pow(1.23, Double(k)) + Double(k * k)) * 0.074
      })
    }
    var elapsed = 36.0
    for i in 0..<3 {
      if i == 1 {
        window.setContentSize(NSSize(width: 720, height: 468))
        try? await Task.sleep(for: .milliseconds(450))
        await switchWorkspace(.canvas, in: window, session: session)
        await switchWorkspace(.playback, in: window, session: session)
        await switchWorkspace(.overview, in: window, session: session)
      } else if i == 2 {
        StudioLanguage.shared.english = false
      }
      // The mock device clock includes processing time. Sleeping another
      // full interval after each buffer drifts badly during parallel builds.
      let clock = ContinuousClock()
      let start = clock.now
      for step in 0..<OverviewEnvelopeHistory3.capacity {
        for dsp in processors {
          var left = signal, right = signal.map { $0 * 0.8 }
          left.withUnsafeMutableBufferPointer { l in right.withUnsafeMutableBufferPointer { r in dsp.process(l, r) } }
        }
        let peak = 0.09 + 0.63 * abs(sin(Double(step) * 1.7) * cos(Double(step) * 0.22))
        elapsed += 0.032
        session.previewMeters([Float(peak)], inputs: [.input(0): .peak(-8)], elapsed: elapsed)
        try? await clock.sleep(until: start + .milliseconds(32 * (step + 1)))
      }
      let name = ["Overview", "OverviewCompact", "OverviewCompactChinese"][i]
      require(session.live && session.edits.patch == patch && desk.masterHasSignal
        && meters.allSatisfy { desk.meter($0.key) === $0.value },
        name + " keeps all simulated signals and the same routes")
      check(window, skin: .candy, name)
      snapshot(window, name)
      if i == 0 {
        guard let rack = desk.rack(music) else { exit(19) }
        let old = rack.profile, selected = desk.selected, previousUndo = session.focusedTarget.undoTitle
        let trace = control(window, "audio.overview.trace." + music)
        await click(window, at: CGPoint(x: trace.midX, y: trace.midY))
        require(desk.selected === selected && rack.profile == old && session.focusedTarget.undoTitle == previousUndo
          && session.edits.patch == patch && session.live, "Tracing Music is passive and leaves undo focus alone")
        let fader = control(window, "audio.overview.gain." + music)
        await drag(window, from: CGPoint(x: fader.midX, y: fader.midY),
          offset: CGPoint(x: 0, y: -0.35 * fader.height))
        require(rack.profile.gain < old.gain && desk.selected === rack && session.edits.patch == patch,
          "Dragging Music in Overview changes playback without altering the take")
        await command(6, in: window)
        require(rack.profile == old && session.edits.patch == patch && session.live,
          "Command-Z restores one complete Overview gesture during a simulated take")
        await switchWorkspace(.playback, in: window, session: session)
        await command(20, in: window)
        require(session.pane == .overview && session.live, "Command-3 returns to Overview during recording")
      }
    }
    session.previewMeters([])
    let mix = session.graph.buses[0].id
    session.edit {
      $0.graph.buses[0].name = "Mix"
      $0.connect(.application(music, 0), to: mix)
      $0.connect(.application(music, 1), to: mix)
    }
    for english in [false, true] {
      StudioLanguage.shared.english = english
      session.previewMeters([0.3], elapsed: 12, sharing: mix, linked: [music])
      try? await Task.sleep(for: .milliseconds(380))
      let name = english ? "LinkedCompact" : "LinkedCompactChinese"
      let rows = session.overviewRows.filter { $0.appID == music }
      require(rows.count == 1 && rows[0].linked && rows[0].shared && rows[0].buses.count == 1 &&
        !rows[0].monitorAudible && rows[0].isRouted, name + " shows one linked player and one audible output")
      check(window, skin: .candy, name)
      snapshot(window, name)
    }
    session.previewMeters([])
    desk.previewRoutes([:])
    for app in voices {
      desk.rack(app.id)?.outputLocked = false
      desk.rack(app.id)?.reset()
    }
    session.edit { $0 = original }
    await switchWorkspace(.playback, in: window, session: session)
    session.previewSession(at: nil)
    desk.clear()
    window.setContentSize(NSSize(width: 1050, height: 630))
  }

  @MainActor private final class RouteMenuWatch {
    var titles = [String]()
  }

  private static func inspectSend(_ window: NSWindow, _ session: LoopSession3) async {
    let original = session.edits.patch
    session.previewDevices([], inputs: [AudioPort3(id: "fixture", name: "Studio interface", channels: 2)])
    session.edit { patch in
      patch.graph.buses[0].name = "Guitar take"
      patch.graph.device = "fixture"
      let bus = patch.graph.buses[0].id
      patch.connect(.input(0), to: bus)
      patch.graph.setFX(SendFX3(order: [.eq, .compressor], low: -3, ratio: 3), for: patch.graph.cables[0])
    }
    session.selected = session.graph.cables.first?.id
    try? await Task.sleep(for: .milliseconds(900))
    let power = control(window, "send.fx.power")
    snapshot(window, "SendFX")
    await click(window, at: CGPoint(x: power.midX, y: power.midY))
    require(session.graph.cables.first?.fx?.bypass == true && !session.live,
      "FX4 · Cable power bypasses the rack without opening capture")
    session.history(false)
    require(session.graph.cables.first?.fx?.bypass == false, "FX4 · Undo restores the insert chain")
    let row = control(window, "send.fx.open")
    await click(window, at: CGPoint(x: row.midX, y: row.midY))
    guard let pop = NSApp.windows.first(where: {
      $0 !== window && $0.isVisible && $0.frame.width >= 340 && $0.frame.width <= 375 && $0.frame.height >= 300
    }), let view = pop.contentView,
      let image = view.bitmapImageRepForCachingDisplay(in: view.bounds),
      let output = ProcessInfo.processInfo.environment["BUNLA_WINDOW_OUTPUT"] else {
      require(false, "FX2 · Selected send opens its inspector"); return
    }
    view.cacheDisplay(in: view.bounds, to: image)
    let file = URL(fileURLWithPath: output).appending(path: "SendInspector.png")
    try? image.representation(using: .png, properties: [:])?.write(to: file)
    let swap = control(pop, "send.fx.swap")
    await click(pop, at: CGPoint(x: swap.midX, y: swap.midY))
    require(session.graph.cables.first?.fx?.order == [.compressor, .eq] && !session.live,
      "FX2 · Swap in the native inspector preserves the idle state")
    let graphButton = control(pop, "send.fx.graph")
    await click(pop, at: CGPoint(x: graphButton.midX, y: graphButton.midY), pause: 750)
    guard let sheet = window.attachedSheet else {
      print("FX sheet requested", session.sendEditor != nil, "inspector visible", pop.isVisible,
        "windows", NSApp.windows.filter(\.isVisible).map(\.frame))
      require(false, "G1 · The cable opens a graph sheet"); return
    }
    func tap(_ host: NSWindow, _ name: String) async {
      let rect = control(host, name)
      await click(host, at: CGPoint(x: rect.midX, y: rect.midY), pause: 420)
    }
    await tap(sheet, "fx.add")
    guard let palette = NSApp.windows.first(where: {
      $0 !== sheet && $0 !== window && $0.isVisible && $0.frame.width >= 348 && $0.frame.width < 400 && $0.frame.height >= 255
    }) else { require(false, "G2 · Effects picker appears"); return }
    await tap(palette, "fx.add.blend")
    require(session.graph.cables.first?.fx?.graph == nil && !session.live, "G2 · Parallel path is a draft until applied")
    if let root = sheet.contentView, let bitmap = root.bitmapImageRepForCachingDisplay(in: root.bounds) {
      root.cacheDisplay(in: root.bounds, to: bitmap)
      try? bitmap.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: output).appending(path: "Graph.png"))
    }
    await tap(sheet, "fx.apply")
    let applied = session.graph.cables.first?.fx?.graph
    require(applied?.nodes.count == 4 && applied?.nodes.last?.kind == .blend && !session.live,
      "G2 · Apply commits the repeated EQ and parallel return as one edit")
    guard let pedal = applied?.nodes.last else { exit(18) }
    await tap(sheet, "fx.switch.\(pedal.id)")
    require(session.graph.cables.first?.fx?.graph?.nodes.last?.bypassed == true, "G2 · Footswitch bypasses the selected pedal")
    await command(6, in: sheet)
    require(session.graph.cables.first?.fx?.graph == applied, "G2 · Command-Z in the sheet restores one footswitch")
    await command(6, in: sheet, shift: true)
    require(session.graph.cables.first?.fx?.graph?.nodes.last?.bypassed == true,
      "G2 · Command-Shift-Z reapplies the footswitch in the same sheet")
    await command(6, in: sheet)
    require(session.graph.cables.first?.fx?.graph == applied, "G2 · Undo after redo restores the exact graph")
    let knob = control(sheet, "fx.knob.\(pedal.id).0")
    await drag(sheet, from: CGPoint(x: knob.midX, y: knob.midY), offset: CGPoint(x: 0, y: 32))
    let adjusted = session.graph.cables.first?.fx?.graph?.nodes.last
    require((adjusted?.values.first ?? 0) > 0 && adjusted?.x == pedal.x && adjusted?.y == pedal.y,
      "G2 · Dragging the Blend knob changes the ratio without moving its enclosure")
    await command(6, in: sheet)
    require(session.graph.cables.first?.fx?.graph == applied, "G2 · One undo restores the whole knob gesture")
    await tap(sheet, "fx.done")
    session.history(false)
    require(session.graph.cables.first?.fx?.order == [.compressor, .eq], "G2 · One undo restores the old rack")
    session.selected = nil
    session.edit { $0 = original }
  }

  private static func inspectOutputs(_ window: NSWindow, _ session: LoopSession3) async {
    let file = FileManager.default.temporaryDirectory.appending(path: "DeviceChecks.json")
    session.previewSession(at: file)
    let ports = [AudioPort3(id: "test.m4", name: "MOTU M4", channels: 4, isDefault: true),
      AudioPort3(id: "test.mojo", name: "Mojo 2", channels: 2),
      AudioPort3(id: "test.headphones", name: "Studio headphones", channels: 2)]
    let player = "test.channels"
    session.playback.populate([(player, "Player")])
    session.previewDevices(ports)
    for port in ports { session.addOutput(port) }
    guard let rack = session.playback.rack(player) else { exit(18) }
    session.selectOutput(rack, uid: "", automatic: true, pair: 1)
    session.trim(ports[0].id, channel: 0, db: -4)
    session.link(ports[0].id, pair: 1, enabled: false)
    session.trim(ports[0].id, channel: 2, db: -9)
    session.trim(ports[0].id, channel: 3, db: -6)
    session.previewDevices(Array(ports.prefix(2)))
    for english in [true, false] {
      StudioLanguage.shared.english = english
      try? await Task.sleep(for: .milliseconds(220))
      await command(43, in: window)
      guard let sheet = window.attachedSheet, let view = sheet.contentView,
        let image = view.bitmapImageRepForCachingDisplay(in: view.bounds),
        let output = ProcessInfo.processInfo.environment["BUNLA_WINDOW_OUTPUT"] else {
        require(false, "D5 · Command-comma opens Output settings"); return
      }
      require(view.bounds.width >= 670 && !session.playback.active && !session.followSystem,
        "D5 · Output settings opens with routing and macOS changes off")
      view.cacheDisplay(in: view.bounds, to: image)
      let file = URL(fileURLWithPath: output).appending(path: english ? "Outputs.png" : "OutputsChinese.png")
      try? image.representation(using: .png, properties: [:])?.write(to: file)
      let chip = control(sheet, "output.priority")
      let baseline = session.devices.settings
      await click(sheet, at: CGPoint(x: chip.midX, y: chip.midY), pause: 1600) {
        NSApp.windows.contains { $0 !== window && $0 !== sheet && $0.isVisible &&
          $0.frame.width >= 360 && $0.frame.width <= 400 && $0.frame.height > 270 }
      }
      try? await Task.sleep(for: .milliseconds(180))
      guard let pop = NSApp.windows.first(where: {
        $0 !== window && $0 !== sheet && $0.isVisible && $0.frame.width >= 360 && $0.frame.width <= 400 && $0.frame.height > 270
      }), let panel = pop.contentView, let capture = panel.bitmapImageRepForCachingDisplay(in: panel.bounds) else {
        require(false, "P52 · Output chip opens an anchored priority editor"); return
      }
      panel.cacheDisplay(in: panel.bounds, to: capture)
      let target = URL(fileURLWithPath: output).appending(path: english ? "Priority.png" : "PriorityChinese.png")
      try? capture.representation(using: .png, properties: [:])?.write(to: target)
      let cancel = control(pop, "output.priority.cancel")
      await click(pop, at: CGPoint(x: cancel.midX, y: cancel.midY))
      require(session.devices.settings == baseline && !pop.isVisible, "P52 · Cancelling leaves the live order untouched")
      await click(sheet, at: CGPoint(x: view.bounds.width - 52, y: view.bounds.height - 34))
      require(window.attachedSheet == nil && !session.showOutputDesk, "D5 · Done returns to Mixer")
    }
    StudioLanguage.shared.english = true
    session.resetTrims(ports[0].id)
    for port in ports { session.removeOutput(port.id) }
    session.previewSession(at: nil)
    session.playback.clear()
  }

  private static func inspectMixer(_ window: NSWindow, _ session: LoopSession3) async {
    let desk = session.playback
    let voices: [PlaybackDesk3.App] = [("com.apple.Music", "Music"), ("com.spotify.client", "Spotify"),
      ("com.apple.Safari", "Safari"), ("com.google.Chrome", "Chrome"), ("com.apple.QuickTimePlayerX", "QuickTime"),
      ("com.colliderli.iina", "IINA")]
    let gains = [-3.0, -8, -6, -12, -1.5, -4]
    let curves: [(Double, Double, Double)] = [(-5, 6, -2), (1, -5, 6), (-4, 6, -1),
      (1, -7, 5), (-3, 7, -2), (-2, 5, 1)]
    session.previewDevices([AudioPort3(id: "fixture", name: "MOTU M4", channels: 4)])
    desk.populate(voices, favorites: voices)
    var processors: [PlaybackRackDSP3] = []
    var meters: [String: PlaybackMeter3] = [:]
    for (i, app) in voices.enumerated() {
      guard let rack = desk.rack(app.id) else { exit(14) }
      rack.edit {
        $0.gain = pow(10, gains[i] / 20)
        $0.inserts = [.eq]
        ($0.eq.lowDB, $0.eq.midDB, $0.eq.highDB) = curves[i]
        $0.outputUID = "fixture"
        $0.muted = i == 3
      }
      rack.outputLocked = true
      let dsp = PlaybackRackDSP3(sampleRate: 48_000, profile: rack.profile, limiter: true)
      processors.append(dsp)
      meters[app.id] = dsp.meter
    }
    // Optional process CPU comparison. Use the same private fixture, one
    // simulated route, no HAL devices or commands to external players.
    if CommandLine.arguments.contains("--meter-cost") {
      window.setContentSize(NSSize(width: 1220, height: 708))
      desk.previewRoutes([voices[0].id: processors[0].meter])
      let test = processors[0]
      let clockSource = ContinuousClock()
      var counter = 0
      func feed() {
        counter += 1
        let sample = Float(0.08 + 0.04 * sin(Double(counter) / 7))
        var left = [Float](repeating: sample, count: 2048)
        var right = [Float](repeating: sample * 0.7, count: 2048)
        left.withUnsafeMutableBufferPointer { l in right.withUnsafeMutableBufferPointer { r in test.process(l, r) } }
      }
      for mode in ["signal", "stalled", "occluded"] {
        if mode == "occluded" { window.orderOut(nil) }
        for _ in 0..<25 {
          if mode != "stalled" { feed() }
          try? await Task.sleep(for: .milliseconds(42))
        }
        let start = clockSource.now, cpu = clock()
        let visible = window.occlusionState.contains(.visible)
        let front = window.isKeyWindow
        for frame in 1...120 {
          if mode != "stalled" { feed() }
          try? await clockSource.sleep(until: start + .milliseconds(42 * frame))
        }
        let wall = Double((clockSource.now - start) / .milliseconds(1)) / 1_000
        let load = Double(clock() - cpu) * 100 / Double(CLOCKS_PER_SEC) / wall
        print("METER", mode, "visible", visible, "front", front,
          "seconds", wall, "cpu", String(format: "%.2f", load))
      }
      exit(0)
    }
    // Exercise the actual status chip before any player is routed. Closing its
    // native menu must leave all external routing untouched.
    window.setContentSize(NSSize(width: 1220, height: 708))
    try? await Task.sleep(for: .milliseconds(500))
    require(desk.states.isEmpty, "No routes starts without playback")
    snapshot(window, "MasterIdle")
    let watch = RouteMenuWatch()
    let observer = NotificationCenter.default.addObserver(forName: NSMenu.didBeginTrackingNotification,
      object: nil, queue: .main) { event in
      MainActor.assumeIsolated {
        guard let menu = event.object as? NSMenu else { return }
        let timer = Timer(timeInterval: 0.12, repeats: false) { _ in
          MainActor.assumeIsolated {
            watch.titles = menu.items.map(\.title)
            menu.cancelTracking()
          }
        }
        RunLoop.main.add(timer, forMode: .common)
      }
    }
    await click(window, at: CGPoint(x: window.frame.width - 178, y: window.frame.height - 242), pause: 1800) { !watch.titles.isEmpty }
    try? await Task.sleep(for: .milliseconds(240))
    NotificationCenter.default.removeObserver(observer)
    require(watch.titles.contains { $0.contains("Spotify") && $0.contains("Route") }
      && watch.titles.contains { $0.contains("Music") } && desk.states.isEmpty,
      "No routes opens the app menu and dismissal does not start a route")
    let strip = control(window, "audio.console.effects." + voices[0].id)
    func inspector() -> NSWindow? {
      NSApp.windows.first {
        $0 !== window && $0.isVisible && $0.frame.width >= 550 && $0.frame.width < 610
      }
    }
    await click(window, at: CGPoint(x: strip.midX, y: strip.midY), pause: 1800) { inspector() != nil }
    guard let fx = inspector() else {
      print("FX inspector windows", NSApp.windows.filter(\.isVisible).map(\.frame), "strip", strip)
      require(false, "G1 · Mixer inspector appears"); return
    }
    try? await Task.sleep(for: .milliseconds(260))
    let open = control(fx, "audio.playback.graph." + voices[0].id)
    await click(fx, at: CGPoint(x: open.midX, y: open.midY), pause: 750)
    guard let sheet = window.attachedSheet else { require(false, "G1 · Mixer opens the pedal sheet"); return }
    let done = control(sheet, "fx.done")
    await click(sheet, at: CGPoint(x: done.midX, y: done.midY))
    require(window.attachedSheet == nil && desk.states.isEmpty && desk.rack(voices[0].id)?.profile.graph == nil,
      "G1 · Opening and closing an app graph preserves the legacy rack without taking over audio")
    desk.previewRoutes(meters)
    desk.toggleLimiter()
    desk.select(voices[0].id)
    window.setContentSize(NSSize(width: 1220, height: 708))
    try? await Task.sleep(for: .milliseconds(500))
    let buffers: [[Float]] = voices.indices.map { i in
      var signal = [Float](repeating: 0, count: 2048)
      for k in 0..<24 {
        let f = 45 * pow(1.275, Double(k)) * (1 + Double(i) * 0.047)
        let a = [0.088, 0.047, 0.038, 0.066, 0.082, 0.042][i] * (0.24 + abs(sin(Double(k)))) /
          (1 + pow(f / 2300, 1.6) + pow(190 / f, 2))
        for j in signal.indices {
          signal[j] += Float(a * sin(2 * .pi * f * Double(j) / 48_000 + Double(k * k)))
        }
      }
      return signal
    }
    let clock = ContinuousClock()
    let start = clock.now
    for frame in 1...10 {
      for (i, dsp) in processors.enumerated() {
        var left = buffers[i]
        var right = buffers[i].map { $0 * (i % 2 == 0 ? 0.84 : 1.12) }
        left.withUnsafeMutableBufferPointer { l in right.withUnsafeMutableBufferPointer { r in dsp.process(l, r) } }
      }
      try? await clock.sleep(until: start + .milliseconds(42 * frame))
    }
    require(desk.masterAudible && desk.masterHasSignal, "Master notes follow the routed stereo signal")
    require(faderFocusIsLocal(), "Focus stays on the moving cap for channel and master faders")
    snapshot(window, "Console")
    let before = desk.selected?.profile
    let first = 10 + (window.frame.width - 20 - 254) / 12
    await drag(window, from: CGPoint(x: first - 21, y: 303), offset: CGPoint(x: 0, y: -90))
    snapshot(window, "ConsoleFaderFocus")
    require((desk.selected?.profile.gain ?? 1) < 0.5, "Dragging the vertical fader reduces channel gain")
    desk.target.step(false)
    require(desk.selected?.profile == before, "One undo restores a complete fader drag")
    await drag(window, from: CGPoint(x: first, y: 400), offset: CGPoint(x: 38, y: 0))
    require((desk.selected?.profile.pan ?? 0) > 0.25, "Dragging the pan dial moves the stereo balance")
    desk.target.step(false)
    require(desk.selected?.profile == before, "One undo recenters the stereo balance")
    await click(window, at: CGPoint(x: first - 26, y: 59))
    require(desk.selected?.profile.muted == true, "M mutes the selected app")
    desk.target.step(false)
    require(desk.selected?.profile == before, "Undo restores the exact channel profile")
    await click(window, at: CGPoint(x: first + 26, y: 59))
    require(desk.soloIDs == [voices[0].id] && !desk.isAudible(voices[1].id), "S solos a live app")
    await click(window, at: CGPoint(x: first + 26, y: 59))
    require(desk.soloIDs.isEmpty && desk.isAudible(voices[1].id), "S releases solo without clearing another mute")
    await click(window, at: CGPoint(x: window.frame.width - 194, y: 60))
    require(desk.masterMuted && desk.masterSelected && !desk.masterAudible, "Master mute targets all routed apps")
    desk.target.step(false)
    require(!desk.masterMuted && desk.limiterEnabled, "Master undo leaves the limiter intact")
    desk.select(voices[0].id)
    let y = (window.frame.height + window.contentLayoutRect.maxY) / 2
    await click(window, at: CGPoint(x: window.frame.width / 2 - 24, y: y))
    require(!desk.consoleMode && !PlaybackDesk3().consoleMode, "List toolbar choice persists for the next launch")
    snapshot(window, "List")
    await click(window, at: CGPoint(x: window.frame.width / 2 + 24, y: y))
    require(desk.consoleMode && PlaybackDesk3().consoleMode, "Console toolbar choice persists for the next launch")
    require(desk.selected?.profile == before && desk.limiterEnabled && desk.states.count == voices.count
      && desk.meter(voices[0].id) === processors[0].meter, "Layout switch keeps live routes, rack and master")
    // Interrupt selection animations repeatedly. Every click must land once.
    for i in 0..<12 {
      let console = !i.isMultiple(of: 2)
      await click(window, at: CGPoint(x: window.frame.width / 2 + (console ? 24 : -24), y: y), pause: 210) {
        desk.consoleMode == console
      }
      require(desk.consoleMode == console && PlaybackDesk3().consoleMode == console,
        "Rapid layout click \(i + 1) selects and saves the requested view")
    }
    require((0...100).allSatisfy { i in
      let gain = Double(i) / 100
      return abs(ConsoleScale3.gain(ConsoleScale3.position(gain)) - gain) < 0.000001
    }, "Console fader travel and stored linear gain round-trip")
    window.setContentSize(NSSize(width: 780, height: 440))
    try? await Task.sleep(for: .milliseconds(550))
    await focus(window)
    let top = window.contentLayoutRect.maxY
    snapshot(window, "ConsoleCompact")
    await click(window, at: CGPoint(x: 555, y: top - 25))
    snapshot(window, "ConsoleLast")
    await click(window, at: CGPoint(x: 507, y: top - 68))
    require(desk.selected?.bundleID == voices.last?.id, "A narrow console reaches the sixth app with Next")
    await click(window, at: CGPoint(x: 33, y: top - 25))
    snapshot(window, "ConsoleReturn")
    await click(window, at: CGPoint(x: 81, y: top - 68))
    require(desk.selected?.bundleID == voices.first?.id, "Previous returns to the first app without losing routes")
    // A four-wide viewport overlaps the first and last bank by two strips.
    // Selecting a strip must not reset the next paging action.
    await click(window, at: CGPoint(x: 555, y: top - 25))
    await click(window, at: CGPoint(x: 365, y: top - 68))
    require(desk.selected?.bundleID == voices[4].id, "Repeat Next reaches app five after selecting app one")
    await click(window, at: CGPoint(x: 33, y: top - 25))
    await click(window, at: CGPoint(x: 223, y: top - 68))
    require(desk.selected?.bundleID == voices[1].id, "Repeat Previous reaches app two after selecting app five")
    require(desk.states.count == voices.count && !desk.masterMuted && desk.limiterEnabled,
      "Paging keeps all six routes and the master intact")
    // Returning to Mixer refreshes the available players. Exercise that path only
    // after paging and the private fixture screenshots, and verify by app ID.
    let selected = desk.selected, profile = selected?.profile
    await switchWorkspace(.canvas, in: window, session: session)
    require(session.audioSummary.contains("App mixer active"), "Routing reports the active mixer at 780 pt")
    snapshot(window, "RoutingCompact")
    await switchWorkspace(.playback, in: window, session: session)
    require(desk.consoleMode && desk.selected === selected && desk.selected?.profile == profile
      && desk.limiterEnabled && !desk.masterMuted && session.audioSummary.hasSuffix("6 routed")
      && voices.indices.allSatisfy { desk.meter(voices[$0].id) === processors[$0].meter },
      "The compact workspace switch retains the selected strip, master settings and all six live meters")
    let tabY = (window.frame.height + window.contentLayoutRect.maxY) / 2
    for i in 0..<12 {
      let mixer = !i.isMultiple(of: 2)
      await click(window, at: CGPoint(x: mixer ? 236 : 136, y: tabY), pause: 210) {
        session.pane == (mixer ? .playback : .canvas)
      }
      require(session.pane == (mixer ? .playback : .canvas) && session.phase == .idle &&
        desk.selected === selected && desk.limiterEnabled && desk.states.count == voices.count &&
        voices.indices.allSatisfy { desk.meter(voices[$0].id) === processors[$0].meter },
        "Rapid workspace click \(i + 1) switches without replacing any of the six meters")
    }
    desk.previewRoutes([:])
    for app in voices { desk.rack(app.id)?.outputLocked = false }
    for app in voices { desk.rack(app.id)?.reset() }
    window.setContentSize(NSSize(width: 1050, height: 630))
  }

  /// Exercise the actual status button and attached sheets in a private host.
  /// No output driver, application tap, microphone or user's settings.
  private static func inspectChannels(_ window: NSWindow, _ session: LoopSession3) async {
    let app = (id: "com.apple.Music", name: "Music")
    session.previewSession(at: FileManager.default.temporaryDirectory.appending(path: "SidePanels.json"))
    session.previewDevices([], virtual: false, apps: [app])
    session.playback.populate([app], favorites: [app])
    StudioLanguage.shared.english = false
    session.edit { patch in
      let bus = patch.graph.buses[0].id
      patch.connect(.application(app.id, 0), to: bus)
      patch.connect(.application(app.id, 1), to: bus)
    }
    let patch = session.edits.patch
    func tap(_ host: NSWindow, _ identifier: String) async {
      let rect = control(host, identifier)
      let point = CGPoint(x: rect.midX, y: rect.midY)
      if identifier == "fx.done" {
        await click(host, at: point, pause: 2500) { !host.isVisible && session.sendEditor == nil }
      } else {
        await click(host, at: point, pause: 700)
      }
    }
    func toggle() async {
      AudioCompanion3.testTogglePanel?()
      try? await Task.sleep(for: .milliseconds(850))
    }
    func popover(_ panel: NSWindow, _ minWidth: CGFloat, _ name: String) -> NSWindow {
      guard let pop = NSApp.windows.first(where: {
        $0 !== panel && $0 !== window && $0.isVisible && $0.frame.width >= minWidth
          && $0.frame.width <= minWidth + 50 && $0.frame.height > 75
      }) else { print("FAIL missing popover", name); exit(12) }
      if let view = pop.contentView, let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds),
        let output = ProcessInfo.processInfo.environment["BUNLA_WINDOW_OUTPUT"] {
        view.cacheDisplay(in: view.bounds, to: rep)
        try? rep.representation(using: .png, properties: [:])?.write(to:
          URL(fileURLWithPath: output).appending(path: name + ".png"))
      }
      return pop
    }
    func closeEditor(_ host: NSWindow) async {
      for _ in 0..<40 {
        if host.attachedSheet?.isKeyWindow == true { break }
        try? await Task.sleep(for: .milliseconds(50))
      }
      guard let sheet = host.attachedSheet else { print("FAIL expected channel editor in panel"); exit(12) }
      require(window.attachedSheet == nil, "Channel editor stays in menu bar workspace")
      // Clicking the status item during a sheet must not hide the draft.
      await toggle()
      require(host.isVisible && host.attachedSheet === sheet, "Status click keeps the open editor in place")
      await tap(sheet, "fx.done")
      for _ in 0..<30 {
        if host.attachedSheet == nil && host.isKeyWindow { break }
        try? await Task.sleep(for: .milliseconds(50))
      }
      require(host.attachedSheet == nil && session.sendEditor == nil, "Closing board returns to panel")
    }
    require(AudioCompanion3.testPanel?.isVisible != true, "Menu workspace is not opened at startup")
    await toggle()
    guard let panel = AudioCompanion3.testPanel, panel.isVisible else { print("FAIL missing panel"); exit(12) }
    await focus(panel)
    require(panel.level == .floating && panel.isKeyWindow && window.isVisible,
      "Status icon opens a floating workspace alongside the main window")
    snapshot(panel, "PanelMixer")
    await tap(panel, "audio.console.effects." + app.id)
    await tap(popover(panel, 550, "AppBoards"), "fx.channel.left")
    await closeEditor(panel)
    await switchWorkspace(.overview, in: panel, session: session)
    try? await Task.sleep(for: .milliseconds(450))
    snapshot(panel, "PanelOverview")
    await tap(panel, "audio.overview.fx." + app.id)
    await tap(popover(panel, 350, "OverviewBoards"), "fx.channel.right")
    await closeEditor(panel)
    await switchWorkspace(.canvas, in: panel, session: session)
    try? await Task.sleep(for: .milliseconds(450))
    // With one stereo source and one bus the left badge is 9 pt above
    // the centre line. Hit the exposed right cable just before the badge.
    let badge = control(panel, "send.fx.wire")
    await click(panel, at: CGPoint(x: badge.midX - 57, y: badge.midY - 24), pause: 450)
    require(session.selected == session.graph.cables.last?.id, "Clicking the right cable selects R")
    try? await Task.sleep(for: .milliseconds(400))
    snapshot(panel, "PanelRouting")
    await tap(panel, "send.fx.wire")
    await tap(popover(panel, 340, "SendBoards"), "fx.channel.right")
    require(session.sendEditor?.channel == .right && session.sendEditor?.cable.source == .application(app.id, 1),
      "Right wire selects its own pre-insert")
    await closeEditor(panel)
    await toggle()
    require(!panel.isVisible && window.isVisible && session.ownsWorkspace && session.edits.patch == patch
      && session.playback.states.isEmpty, "Hiding panel leaves the main session and original patch untouched")
    window.performClose(nil)
    try? await Task.sleep(for: .milliseconds(450))
    await toggle()
    guard let alone = AudioCompanion3.testPanel else { print("FAIL reopening status item"); exit(12) }
    require(alone.isVisible && visible == nil && session.ownsWorkspace,
      "Menu bar workspace works with main window closed")
    session.previewDevices([], virtual: false, apps: [app])
    try? await Task.sleep(for: .milliseconds(500))
    await tap(alone, "send.fx.wire")
    await tap(popover(alone, 340, "PanelOnly"), "fx.channel.stereo")
    require(session.sendEditor?.channel == .stereo && visible == nil, "Stereo board opens without a main window")
    await closeEditor(alone)
    await toggle()
    if alone.isVisible {
      print("Still open", alone.isKeyWindow, alone.attachedSheet != nil, session.sendEditor != nil,
        session.pathInspection != nil, session.showOutputDesk, AudioCompanion3.testPanel === alone)
    }
    require(!alone.isVisible, "Status button closes a reopened panel")
    require(!session.live, "Final dismissal does not start hidden capture")
    exit(0)
  }

  private static func inspectFusion(_ window: NSWindow, _ session: LoopSession3) async {
    let desk = session.playback
    StudioLanguage.shared.english = false
    let spotify = "com.spotify.client", music = "com.apple.Music"
    let apps: [PlaybackDesk3.App] = [(spotify, "Spotify"), (music, "Music"),
      ("com.google.Chrome", "Google Chrome"), ("com.colliderli.iina", "IINA")]
    let main = AudioPort3(id: "test.m4", name: "M4", channels: 4, sampleRate: 48_000, isDefault: true, objectID: 2)
    let dac = AudioPort3(id: "test.dac", name: "Mojo 2", channels: 2, sampleRate: 44_100, objectID: 3)
    session.previewSession(at: URL.temporaryDirectory.appending(path: "Fusion.json"))
    session.previewDevices([main, dac])
    desk.populate(apps, favorites: apps)
    for app in apps { desk.rack(app.id)?.edit { $0 = PlaybackProfile3() } }
    window.setContentSize(.init(width: 1220, height: 760))
    try? await Task.sleep(for: .milliseconds(500))
    func hit(_ key: String) async {
      let rect = control(window, "audio.player." + key + "." + spotify)
      await click(window, at: CGPoint(x: rect.midX, y: rect.midY))
    }
    func checkTransport(_ name: String, minimum: CGFloat) {
      let keys = ["previous", "toggle", "next"].map { control(window, "audio.player." + $0 + "." + spotify) }
      require(keys.allSatisfy { $0.width >= minimum && $0.height >= minimum } &&
        keys[1].width >= keys[0].width + 3 && keys[0].width == keys[2].width &&
        keys[0].maxX <= keys[1].minX && keys[1].maxX <= keys[2].minX &&
        abs(keys[0].midY - keys[1].midY) < 1 && abs(keys[1].midY - keys[2].midY) < 1,
        name + " centers the larger transport action with separate full-size skip targets")
    }
    checkTransport("Console", minimum: 34)
    let old = desk.transport.status(spotify).playing
    let other = desk.transport.status(music)
    await hit("toggle")
    require(desk.transport.status(spotify).playing != old && desk.transport.status(music) == other && !desk.active,
      "Console playback button affects only the specified simulated player")
    snapshot(window, "PlayerConsole")
    await switchWorkspace(.overview, in: window, session: session)
    try? await Task.sleep(for: .milliseconds(550))
    require(session.graph.cables.isEmpty && session.appOutputs.count == 1 &&
      apps.allSatisfy { session.appOutputIDs($0.id) == ["main"] }, "Four passive assignments, no sends")
    snapshot(window, "PlayerOverview")
    await hit("previous")
    await hit("next")
    require(desk.transport.status(spotify).playing == true && desk.transport.status(music) == other &&
      !desk.active && !session.live, "Overview transport does not route, capture or control a second player")
    let pair = PlaybackBusDestination3(uid: dac.id, pair: 0)
    session.createAppOutput(pair)
    guard let rack = desk.rack(spotify) else { exit(17) }
    session.selectOutput(rack, uid: dac.id)
    try? await Task.sleep(for: .milliseconds(500))
    require(session.appOutputIDs(spotify) == [pair.outputID] && session.appOutputIDs(music) == ["main"],
      "Overview routes a single player to its selected DAC")
    snapshot(window, "PlayerOutputs")
    window.setContentSize(.init(width: 720, height: 440))
    try? await Task.sleep(for: .milliseconds(500))
    checkTransport("Compact overview", minimum: 26)
    snapshot(window, "PlayerCompact")
    await hit("toggle")
    require(desk.transport.status(spotify).playing == false && !desk.active, "Compact player retains direct control")
    session.selectOutput(rack, uid: "")
    desk.updateRegistry { $0 = .init() }
    exit(0)
  }

  private static func inspect() async {
    for _ in 0..<50 {
      if visible != nil && AudioCompanion3.testSession?.ownsWorkspace == true { break }
      try? await Task.sleep(for: .milliseconds(100))
    }
    guard let window = visible, let session = AudioCompanion3.testSession else {
      print("FAIL audio workspace missing"); exit(3)
    }
    NSApp.setActivationPolicy(.regular)
    // The test is launched by a shell which may itself be in the background.
    // Ask Launch Services to activate this same, already running fixture.
    if !NSApp.isActive {
      let config = NSWorkspace.OpenConfiguration()
      config.activates = true
      config.createsNewApplicationInstance = false
      _ = try? await NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: config)
    }
    NSApp.activate()
    window.makeKeyAndOrderFront(nil)
    window.makeMain()
    try? await Task.sleep(for: .milliseconds(800))
    check(window, skin: .candy, "after scene launch")
    require(session.pane == .playback && session.playback.consoleMode, "New Audio windows open App mixer in Console")
    session.playback.clear()
    if CommandLine.arguments.contains("--fusion") { await inspectFusion(window, session); exit(3) }
    if CommandLine.arguments.contains("--channel-panels") { await inspectChannels(window, session); exit(3) }
    if CommandLine.arguments.contains("--meter-cost") { await inspectMixer(window, session); exit(3) }
    session.playback.populate([], favorites: [("com.apple.Music", "Music")])
    try? await Task.sleep(for: .milliseconds(250))
    snapshot(window, "WorkspaceTabs")
    await switchWorkspace(.canvas, in: window, session: session)
    require(session.audioSummary == "Ready", "An unused routing board reports Ready")
    snapshot(window, "Routing")
    await inspectSend(window, session)
    window.setContentSize(NSSize(width: 1050, height: 630))
    try? await Task.sleep(for: .milliseconds(400))
    await switchWorkspace(.playback, in: window, session: session)
    // Replace any live discovery results before taking a private fixture snapshot.
    session.playback.clear()
    await inspectOutputs(window, session)
    await inspectMixer(window, session)
    session.playback.clear()
    await inspectOverview(window, session)
    session.previewDevices([AudioPort3(id: "fixture", name: "Studio headphones", channels: 2)])
    session.playback.populate([], favorites: [("com.apple.Music", "Music"), ("com.apple.Safari", "Safari")])
    try? await Task.sleep(for: .milliseconds(650))
    check(window, skin: .candy, "after resizing and opening App mixer")
    snapshot(window, "AppMixer")
    window.setContentSize(NSSize(width: 720, height: 440))
    try? await Task.sleep(for: .milliseconds(450))
    snapshot(window, "MixerCompact")
    StudioLanguage.shared.english = false
    try? await Task.sleep(for: .milliseconds(400))
    snapshot(window, "MixerCompactChinese")
    StudioLanguage.shared.english = true
    try? await Task.sleep(for: .milliseconds(350))
    session.playback.populate([("com.apple.Music", "Music")],
      favorites: [("com.apple.Music", "Music"), ("com.apple.Safari", "Safari")])
    session.playback.previewPlaying("com.apple.Music")
    try? await Task.sleep(for: .milliseconds(750))
    snapshot(window, "MixerPlaying")
    session.playback.previewPlaying(nil)
    session.playback.populate([], favorites: [("com.apple.Music", "Music"), ("com.apple.Safari", "Safari")])
    window.setContentSize(NSSize(width: 1050, height: 630))
    try? await Task.sleep(for: .milliseconds(400))
    let other = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 160, height: 80),
      styleMask: .titled, backing: .buffered, defer: false)
    other.makeKeyAndOrderFront(nil)
    other.makeMain()
    try? await Task.sleep(for: .milliseconds(350))
    require(!window.isKeyWindow, "Audio window lost focus")
    check(window, skin: .candy, "while inactive")
    other.orderOut(nil)
    window.makeKeyAndOrderFront(nil)
    window.makeMain()
    UserDefaults.standard.set(StudioSkin.sky.rawValue, forKey: StudioSkin.key)
    try? await Task.sleep(for: .milliseconds(500))
    await focus(window)
    require(window.isKeyWindow, "Audio window regained focus")
    check(window, skin: .sky, "after the light skin change")
    snapshot(window, "AppMixerLight")
    UserDefaults.standard.set(StudioSkin.candy.rawValue, forKey: StudioSkin.key)
    session.previewPendingTake()
    try? await Task.sleep(for: .milliseconds(550))
    require(session.audioSummary.hasSuffix("Takes ready"), "Mixer reports a pending take before switching")
    await switchWorkspace(.overview, in: window, session: session)
    await switchWorkspace(.canvas, in: window, session: session)
    check(window, skin: .candy, "after restoring Audio routing")
    guard let take = session.takes.first else { print("FAIL missing simulated take"); exit(4) }
    require(window.standardWindowButton(.closeButton)?.isEnabled == true, "Close stays available with an unsaved take")
    window.performClose(nil)
    try? await Task.sleep(for: .milliseconds(500))
    require(!window.isVisible && session.takes.first?.id == take.id, "Closing hides the window and keeps the take")
    // Exercise the actual app command while the menu-bar process owns a hidden take.
    guard let appMenu = NSApp.mainMenu?.items.first?.submenu else { print("FAIL app menu missing"); exit(11) }
    appMenu.delegate?.menuNeedsUpdate?(appMenu)
    appMenu.update()
    guard let index = appMenu.items.firstIndex(where: { $0.title == "Check for Updates…" && $0.isEnabled })
    else { print("FAIL Audio update command missing"); exit(12) }
    appMenu.performActionForItem(at: index)
    for _ in 0..<30 {
      if AudioCompanion3.testUpdates?.phase == .current &&
        NSApp.windows.contains(where: { $0.title == "Software Update" && $0.isVisible }) { break }
      try? await Task.sleep(for: .milliseconds(100))
    }
    guard let panel = NSApp.windows.first(where: { $0.title == "Software Update" && $0.isVisible })
    else { print("FAIL Audio update panel missing"); exit(13) }
    require(AudioCompanion3.testUpdates?.phase == .current && !window.isVisible && session.takes.first?.id == take.id,
      "Audio checks for updates with its window closed and keeps the pending take")
    panel.performClose(nil)
    AudioCompanion3.testReopen?()
    try? await Task.sleep(for: .milliseconds(750))
    guard let reopened = visible else { print("FAIL audio window did not reopen"); exit(5) }
    check(reopened, skin: .candy, "after reopening")
    require(AudioCompanion3.testSession === session && session.ownsWorkspace
      && session.takes.first?.id == take.id && session.takes.first?.wav == take.wav,
      "Reopening restores the pending take")
    session.discard()
    session.close()
    exit(0)
  }
}
