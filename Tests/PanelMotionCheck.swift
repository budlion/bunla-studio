import AppKit
import QuartzCore

/// Take one sample per action. Include view construction, the animation and
/// teardown. A callback arriving on the main thread is not a presented frame.
@MainActor enum PanelMotionCheck {
  static func run(_ studio: Studio, window: NSWindow) async {
    guard let desk = studio.desk, let view = window.contentView else { exit(20) }
    window.setContentSize(CGSize(width: 1000, height: 660))
    await settle(850)
    let rev = desk.revision
    let probe = FrameProbe3()
    probe.start(view)
    await settle(300)
    for round in 1...3 {
      for panel in [Sheet3.tools, .learn, .rig] {
        for open in [true, false] {
          let target = open ? panel : nil
          probe.begin()
          desk.sheet = target
          await settle(720)
          probe.end("\(round) \(panel.rawValue) \(open ? "open" : "close")")
          require(desk.sheet == target && window.attachedSheet == nil,
            "Presentation \(panel.rawValue) \(open)")
        }
      }
      for tab in [2, 0] {
        probe.begin()
        desk.tab = tab
        await settle(640)
        probe.end("\(round) tab \(tab)")
        require(desk.tab == tab, "Select editor \(tab)")
      }
    }
    for panel in [Sheet3.tools, .rig] {
      probe.begin()
      for _ in 0..<3 {
        desk.sheet = panel
        await settle(70)
        desk.sheet = nil
        await settle(55)
      }
      await settle(620)
      probe.end("reverse \(panel.rawValue)")
      require(desk.sheet == nil && window.attachedSheet == nil && window.isKeyWindow, "Return focus \(panel.rawValue)")
    }
    probe.report()
    require(SwitchCheck.directoryScroll(view) == nil, "No hidden directory after reversals")
    // Keep screenshots and utility cases out of the timing series above.
    let utilities = FrameProbe3()
    utilities.start(view)
    await settle(250)
    for panel in [Sheet3.loop, .script, .versions] {
      for open in [true, false] {
        utilities.begin()
        desk.sheet = open ? panel : nil
        await settle(500)
        utilities.end("utility \(panel.rawValue) \(open ? "open" : "close")")
        require(desk.sheet == (open ? panel : nil) && window.attachedSheet == nil,
          "Utility stays inside Studio \(panel.rawValue) \(open)")
      }
    }
    utilities.report()
    for panel in [Sheet3.tools, .learn, .loop, .script, .versions, .rig] {
      desk.sheet = panel
      await settle(460)
      if panel == .tools {
        require(SwitchCheck.directoryScroll(view) != nil && SwitchCheck.searchField(view) != nil,
          "Reopened directory accepts search")
      }
      guard let image = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { exit(22) }
      view.cacheDisplay(in: view.bounds, to: image)
      guard let png = image.representation(using: .png, properties: [:]) else { exit(23) }
      guard let output = ProcessInfo.processInfo.environment["BANDROOM_PANEL_OUTPUT"] else { exit(25) }
      let url = URL(fileURLWithPath: output, isDirectory: true).appendingPathComponent("Panel-\(panel.rawValue).png")
      do { try png.write(to: url) } catch { print(error); exit(24) }
      desk.sheet = nil
      await settle(340)
    }
    require(desk.revision == rev && !desk.isGrouping, "Panel changes leave project intact")
    exit(0)
  }

  private static func settle(_ ms: UInt64) async {
    try? await Task.sleep(nanoseconds: ms * 1_000_000)
  }
  private static func require(_ value: Bool, _ message: String) {
    print(value ? "PASS" : "FAIL", message)
    fflush(stdout)
    if !value { exit(1) }
  }
}
