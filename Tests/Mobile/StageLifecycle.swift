import XCTest

final class StageLifecycle: XCTestCase {
  @MainActor func testTwoBarDuetAndEarPractice() throws {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .portrait
    let app = XCUIApplication()
    app.launch()
    func button(_ name: String) -> XCUIElement {
      let item = app.buttons[name].firstMatch
      XCTAssertTrue(item.waitForExistence(timeout: 18), name)
      return item
    }
    func tap(_ name: String) {
      let item = button(name)
      // SwiftUI can expose an off-screen button in the scroll view.
      if !item.isHittable && name == "practice.keep" {
        button("duet.swap").swipeUp()
      }
      XCTAssertTrue(item.isEnabled, name)
      item.tap()
    }
    tap("studio.learn")
    tap("learn.duet")
    XCTAssertFalse(app.buttons["duet.next"].exists)
    tap("duet.quiet")
    tap("duet.pick.65")
    tap("duet.next")
    _ = button("duet.pick.67")
    tap("duet.pick.0")
    tap("duet.next")
    tap("duet.swap")
    tap("duet.undo")
    tap("duet.redo")
    tap("practice.keep")
    _ = button("duet.open")
    let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    attachment.name = "Saved duet"
    attachment.lifetime = .keepAlways
    add(attachment)
    tap("learn.back")
    tap("learn.ear")
    tap("practice.back")
    tap("learn.close")
    _ = button("studio.tools")
  }

  @MainActor func testTouchDirectoryAndRotation() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    let device = XCUIDevice.shared
    device.orientation = .portrait
    defer { device.orientation = .portrait }
    app.launch()
    func tap(_ name: String) {
      let button = app.buttons[name].firstMatch
      XCTAssertTrue(button.waitForExistence(timeout: 12), name)
      button.tap()
    }
    tap("studio.tools")
    let search = app.textFields["tools.search"].firstMatch
    XCTAssertTrue(search.waitForExistence(timeout: 8))
    XCTAssertFalse(app.buttons["tool.script"].exists)
    XCTAssertFalse(app.buttons["tool.strudel"].exists)
    XCTAssertFalse(app.buttons["tool.arrange"].exists)
    tap("tools.advanced")
    for name in ["tool.script", "tool.strudel", "tool.arrange"] {
      XCTAssertTrue(app.buttons[name].firstMatch.waitForExistence(timeout: 5))
    }
    tap("tools.advanced")
    search.tap()
    search.typeText("Strudel")
    XCTAssertTrue(app.buttons["tool.strudel"].waitForExistence(timeout: 5))
    device.orientation = .landscapeLeft
    XCTAssertTrue(app.buttons["tool.strudel"].waitForExistence(timeout: 5))
    tap("tool.strudel")
    XCTAssertTrue(app.buttons["strudel.preview"].firstMatch.waitForExistence(timeout: 8))
    XCTAssertFalse(app.buttons["strudel.apply"].firstMatch.isEnabled)
    device.orientation = .portrait
    tap("strudel.back")
    tap("studio.strudel")
    XCTAssertTrue(app.buttons["strudel.browser"].firstMatch.waitForExistence(timeout: 8))
    tap("strudel.back")
    tap("studio.tools")
    tap("tools.preferences")
    XCTAssertTrue(app.switches["settings.tips"].firstMatch.waitForExistence(timeout: 5))
    tap("settings.done")
    tap("studio.tools")
    tap("tool.notes")
    XCTAssertTrue(app.buttons["studio.tools"].firstMatch.waitForExistence(timeout: 8))
  }

  @MainActor func testRotationAndRecovery() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"]
    let device = XCUIDevice.shared
    device.orientation = .portrait
    defer { device.orientation = .portrait }
    app.launch()
    func action(_ identifier: String) -> XCUIElement {
      let control = app.buttons[identifier].firstMatch
      // A separate existence query can spend the entire recording waiting
      // for XCTest to see a stationary playhead on a busy Simulator.
      let ready = XCTNSPredicateExpectation(
        predicate: NSPredicate { item, _ in
          guard let element = item as? XCUIElement else { return false }
          return element.exists && element.isHittable
        }, object: control)
      XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 35), .completed, identifier)
      return control
    }
    func snapshot(_ name: String) {
      // XCUIApplication can crop the rotated app to the portrait coordinate space.
      let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      picture.name = name
      picture.lifetime = .keepAlways
      add(picture)
    }
    // Exercise the semantic button with an actual tap and check the
    // destination. A visible frame alone does not prove the handoff works.
    func enterStage() {
      let instruments = app.buttons["studio.instruments"].firstMatch
      XCTAssertTrue(instruments.waitForExistence(timeout: 35))
      XCTAssertTrue(instruments.isEnabled)
      XCTAssertGreaterThanOrEqual(instruments.frame.height, 44)
      instruments.tap()
      _ = action("stage.record")
    }
    enterStage()
    snapshot("Stage portrait")
    action("stage.record").tap()
    _ = action("stage.stop-recording")
    device.orientation = .landscapeLeft
    _ = action("stage.stop-recording")
    XCTAssertGreaterThan(app.frame.width, app.frame.height)
    snapshot("Recording in landscape")
    device.press(.home)
    XCTAssertTrue(app.wait(for: .runningBackground, timeout: 5) || app.state == .runningBackgroundSuspended)
    app.activate()
    _ = action("stage.record")
    device.orientation = .portrait
    action("stage.studio").tap()
    XCTAssertLessThan(app.frame.width, app.frame.height)
    let bar = action("studio.bar")
    XCTAssertEqual(bar.value as? String, "1")
    XCTAssertGreaterThanOrEqual(bar.frame.width, 24)
    snapshot("Returned to Studio")
    enterStage()
    action("stage.studio").tap()
    _ = action("studio.bar")
  }
}
