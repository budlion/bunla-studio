import AppKit
import SwiftUI

/// A SwiftUI Window scene can repaint the toolbar after its NSViewRepresentable
/// attaches. Borderless snapshots alone cannot catch the resulting gray strip.
@main @MainActor enum AudioWindowCheck {
  private static func require(_ condition: Bool, _ action: String) {
    guard condition else { print("FAIL", action); exit(1) }
    print("PASS", action)
  }

  static func main() {
    guard let home = ProcessInfo.processInfo.environment["CFFIXED_USER_HOME"],
      URL.applicationSupportDirectory.resolvingSymlinksInPath().path
        .hasPrefix(URL(fileURLWithPath: home).resolvingSymlinksInPath().path + "/"),
      Bundle.main.bundleIdentifier == "studio.rebuilt.bandroom.audio-window-check"
    else { print("Use Tests/audio-window.sh with a private home"); exit(2) }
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
    let x = image.pixelsWide / 2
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
    let fill = image.colorAt(x: x, y: rows.lowerBound)
    require(fill != nil && rows.allSatisfy { image.colorAt(x: x, y: $0) == fill },
      name + " has no color seam at the native toolbar edge")
    guard let png = image.representation(using: .png, properties: [:]),
      let output = ProcessInfo.processInfo.environment["BUNLA_WINDOW_OUTPUT"] else { exit(7) }
    do { try png.write(to: URL(fileURLWithPath: output).appending(path: name + ".png")) }
    catch { print("FAIL snapshot", name, error); exit(8) }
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
    NSApp.activate()
    window.makeKeyAndOrderFront(nil)
    window.makeMain()
    try? await Task.sleep(for: .milliseconds(800))
    check(window, skin: .candy, "after scene launch")
    snapshot(window, "Routing")
    window.setContentSize(NSSize(width: 1050, height: 630))
    session.pane = .playback
    try? await Task.sleep(for: .milliseconds(400))
    // Replace any live discovery results before taking a private fixture snapshot.
    session.playback.clear()
    session.previewDevices([AudioPort3(id: "fixture", name: "Studio headphones", channels: 2)])
    session.playback.populate([], favorites: [("com.apple.Music", "Music"), ("com.apple.Safari", "Safari")])
    try? await Task.sleep(for: .milliseconds(650))
    check(window, skin: .candy, "after resizing and opening App mixer")
    snapshot(window, "AppMixer")
    window.setContentSize(NSSize(width: 720, height: 440))
    try? await Task.sleep(for: .milliseconds(450))
    snapshot(window, "MixerCompact")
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
    for _ in 0..<20 where !window.isKeyWindow {
      try? await Task.sleep(for: .milliseconds(100))
    }
    require(window.isKeyWindow, "Audio window regained focus")
    check(window, skin: .sky, "after the light skin change")
    snapshot(window, "AppMixerLight")
    UserDefaults.standard.set(StudioSkin.candy.rawValue, forKey: StudioSkin.key)
    session.pane = .canvas
    session.previewPendingTake()
    try? await Task.sleep(for: .milliseconds(550))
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
