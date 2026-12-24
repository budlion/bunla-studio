import SwiftUI

/// Only an active document or editor can supply the menu's two inverse actions.
/// When no document owns the command, SwiftUI retains the platform's text actions.
struct EditTarget3 {
  let undoTitle: String
  let redoTitle: String
  let canUndo: Bool
  let canRedo: Bool
  let step: (Bool) -> Void

  // A menu may outlive the gesture, sheet or desk which supplied it. Bind a
  // click to the command the user saw, including loop-only history changes.
  static func score(_ desk: Desk3, active: @escaping () -> Bool = { true },
    beforeStep: @escaping () -> Void = {}) -> Self {
    let revision = desk.controlRevision
    func available() -> Bool {
      active() && !desk.modal && desk.error.isEmpty && !desk.isGrouping
    }
    let undo = available() && desk.canUndo, redo = available() && desk.canRedo
    return Self(undoTitle: desk.undoTitle, redoTitle: desk.redoTitle, canUndo: undo, canRedo: redo,
      step: { forward in
        guard (forward ? redo : undo), available(), desk.controlRevision == revision else { return }
        beforeStep()
        desk.history(forward)
      })
  }
  static func stage(_ studio: Studio) -> Self {
    let revision = studio.stageRevision
    let undo = !studio.producing && studio.canUndo, redo = !studio.producing && studio.canRedo
    return Self(undoTitle: studio.undoTitle, redoTitle: studio.redoTitle,
      canUndo: undo, canRedo: redo,
      step: { forward in
        guard (forward ? redo : undo), !studio.producing, studio.stageHistoryAvailable,
          studio.stageRevision == revision else { return }
        if forward { studio.redo() } else { studio.undo() }
      })
  }
}

private struct NativeTextKey3: FocusedValueKey { typealias Value = Bool }
private struct MusicCommandKey3: FocusedValueKey { typealias Value = EditTarget3 }
private struct GraphCommandKey3: FocusedValueKey { typealias Value = EditTarget3 }
private struct DraftCommandKey3: FocusedValueKey { typealias Value = EditTarget3 }

extension FocusedValues {
  var nativeText3: Bool? {
    get { self[NativeTextKey3.self] }
    set { self[NativeTextKey3.self] = newValue }
  }
  var musicEdits3: EditTarget3? {
    get { self[MusicCommandKey3.self] }
    set { self[MusicCommandKey3.self] = newValue }
  }
  var graphEdits3: EditTarget3? {
    get { self[GraphCommandKey3.self] }
    set { self[GraphCommandKey3.self] = newValue }
  }
  var draftEdits3: EditTarget3? {
    get { self[DraftCommandKey3.self] }
    set { self[DraftCommandKey3.self] = newValue }
  }
}

/// SwiftUI may retain a focused value while a sheet edits several snapshots.
/// Publish the current menu target from one stable object per presentation.
final class BoardCommands3: ObservableObject {
  @Published var target: EditTarget3?
}

struct EditCommands3: SwiftUI.Commands {
  @FocusedObject private var board: BoardCommands3?
  @FocusedValue(\.nativeText3) private var nativeText
  @FocusedValue(\.musicEdits3) private var document
  @FocusedValue(\.graphEdits3) private var graph
  @FocusedValue(\.draftEdits3) private var drafts

  var body: some SwiftUI.Commands {
    if nativeText != true, let target = board?.target ?? graph ?? document {
      CommandGroup(replacing: .undoRedo) {
        Button(target.undoTitle) {
          if let board { board.target?.step(false) } else { target.step(false) }
        }
          .keyboardShortcut("z", modifiers: .command).disabled(!target.canUndo)
        Button(target.redoTitle) {
          if let board { board.target?.step(true) } else { target.step(true) }
        }
          .keyboardShortcut("z", modifiers: [.command, .shift]).disabled(!target.canRedo)
      }
    }
    // Keep ⌘Z for text. Draft operations have their own menu and touch controls.
    if let drafts, drafts.canUndo || drafts.canRedo {
      CommandGroup(after: .undoRedo) {
        if drafts.canUndo { Button(drafts.undoTitle) { drafts.step(false) } }
        if drafts.canRedo { Button(drafts.redoTitle) { drafts.step(true) } }
      }
    }
  }
}

/// Each entry owns one writable setting. Rewinding a theme change must leave
/// a sample rate chosen in another window untouched.
final class PreferenceHistory3: ObservableObject {
  private struct Value {
    let restore: () -> Void
    let read: () -> Self

    init<T>(_ binding: Binding<T>) {
      let value = binding.wrappedValue
      restore = { binding.wrappedValue = value }
      read = { Self(binding) }
    }
  }

  @Published private var commands = CommandHistory3<Value, Bool>(equivalent: { _, _ in false })

  func track<T: Equatable>(_ binding: Binding<T>) -> Binding<T> {
    Binding(get: { binding.wrappedValue }, set: { [weak self] value in
      guard binding.wrappedValue != value else { return }
      self?.commands.capture(Value(binding), label: true)
      binding.wrappedValue = value
    })
  }

  var target: EditTarget3 {
    EditTarget3(undoTitle: tr("撤销设置", "Undo setting"), redoTitle: tr("重做设置", "Redo setting"),
      canUndo: commands.undoAction != nil, canRedo: commands.redoAction != nil,
      step: { [weak self] in self?.step($0) })
  }

  private func step(_ forward: Bool) {
    guard let value = commands.next(forward: forward) else { return }
    commands.step(forward: forward, current: value.read(), validate: { _ in })?.restore()
  }
}
