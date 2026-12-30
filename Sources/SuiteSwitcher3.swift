import SwiftUI

struct SuiteActions3 {
  let current: SuiteWorkspace3
  let choose: (SuiteWorkspace3) -> String?
  var openStudioHost: (() -> String?)?
}

private struct SuiteActionsKey3: EnvironmentKey {
  static let defaultValue: SuiteActions3? = nil
}

extension EnvironmentValues {
  var suiteActions3: SuiteActions3? {
    get { self[SuiteActionsKey3.self] }
    set { self[SuiteActionsKey3.self] = newValue }
  }
}

private struct SuiteGrid3: View {
  let actions: SuiteActions3
  let skin: StudioSkin
  let close: () -> Void
  @State private var issue: String?
  @State private var hover: SuiteWorkspace3?

  private func finish(_ failure: String?) {
    if let failure {
      issue = failure
      AccessibilityNotification.Announcement(failure).post()
    } else { close() }
  }

  private func cell(_ workspace: SuiteWorkspace3, _ index: Int) -> some View {
    let selected = actions.current == workspace
    let outline = RoundedRectangle(cornerRadius: skin.radius, style: .continuous)
    return Button {
      finish(actions.choose(workspace))
    } label: {
      VStack(spacing: 3) {
        Image(systemName: workspace.symbol).font(.system(size: 21, weight: .medium))
          .frame(height: 27).foregroundStyle(skin.track(index))
        Text(workspace.name).font(.callout.bold()).foregroundStyle(skin.text)
        Text(workspace.detail).font(.caption).foregroundStyle(skin.muted)
      }
      .lineLimit(1).minimumScaleFactor(0.75)
      .frame(maxWidth: .infinity, minHeight: 76).padding(.horizontal, 3)
      .background(selected ? skin.selected : (hover == workspace ? skin.surface : skin.panel), in: outline)
      .overlay { if selected { outline.strokeBorder(skin.accent, lineWidth: 1.5) } }
      .overlay(alignment: .topTrailing) {
        if selected {
          Image(systemName: "checkmark.circle.fill").font(.caption).foregroundStyle(skin.accent).padding(6)
        }
      }
      .contentShape(outline)
    }
    .buttonStyle(StudioPress3())
    .accessibilityLabel(workspace.name + " · " + workspace.detail)
    .accessibilityAddTraits(selected ? .isSelected : [])
    .accessibilityIdentifier("suite." + workspace.rawValue)
    .onHover { inside in
      if inside { hover = workspace } else if hover == workspace { hover = nil }
    }
  }

  var body: some View {
    let workspaces = SuiteWorkspace3.allCases
    VStack(alignment: .leading, spacing: 8) {
      HStack {
        Text(tr("工作区", "Workspaces")).font(.headline).accessibilityAddTraits(.isHeader)
        Spacer()
        Button(action: close) {
          Image(systemName: "xmark.circle.fill").font(.title3).foregroundStyle(skin.muted)
            #if os(iOS)
              .frame(width: 44, height: 44).contentShape(Rectangle())
            #endif
        }.buttonStyle(.plain).accessibilityLabel(tr("关闭", "Close")).keyboardShortcut(.cancelAction)
      }
      ForEach(0..<3, id: \.self) { row in
        HStack(spacing: 8) {
          ForEach(0..<3, id: \.self) { column in
            let index = row * 3 + column
            cell(workspaces[index], index)
          }
        }
      }
      Button { finish(actions.choose(.tempo)) } label: {
        HStack {
          Image(systemName: SuiteWorkspace3.tempo.symbol)
          Text("Tempo").fontWeight(.semibold)
          Text(SuiteWorkspace3.tempo.detail).foregroundStyle(skin.muted)
          Spacer()
          Image(systemName: actions.current == .tempo ? "checkmark.circle.fill" : "chevron.right")
        }
        .padding(.horizontal, 12).frame(minHeight: 44)
        .background(skin.accent.opacity(0.10), in: Capsule())
      }
      .buttonStyle(.plain).accessibilityIdentifier("suite.tempo")
      if let openStudioHost = actions.openStudioHost {
        Button { finish(openStudioHost()) } label: {
          Label(tr("用制作台主持录音…", "Host a Studio recording…"), systemImage: "iphone.radiowaves.left.and.right")
            .frame(maxWidth: .infinity, minHeight: 30)
        }.accessibilityIdentifier("suite.remote.host")
      }
      if let issue {
        Label(issue, systemImage: "exclamationmark.circle").font(.callout)
          .foregroundStyle(skin.accent).fixedSize(horizontal: false, vertical: true)
          .accessibilityIdentifier("suite.blocked")
      }
    }
    .padding(14).foregroundStyle(skin.text).background { skin.base.ignoresSafeArea() }
    .environment(\.colorScheme, skin.scheme)
  }
}

#if os(macOS)
  /// Keep the title's native drag area. Only the button intercepts the pointer.
  final class SuiteTitleButton3: NSButton {
    private let panel = NSPopover()
    private var actions: SuiteActions3?
    private var skin = StudioSkin.initial

    func configure(_ actions: SuiteActions3?, skin: StudioSkin) {
      self.actions = actions
      self.skin = skin
      guard let actions else { isHidden = true; return }
      isHidden = false
      if image == nil {
        image = NSImage(systemSymbolName: "square.grid.3x3.fill", accessibilityDescription: nil)
        target = self
        action = #selector(toggleGrid)
        isBordered = false
        font = .systemFont(ofSize: NSFont.smallSystemFontSize, weight: .medium)
        panel.behavior = .transient
        setAccessibilityIdentifier("suite.switcher")
      }
      let label = tr("切换工作区", "Switch workspace")
      setAccessibilityLabel(label)
      setAccessibilityValue(actions.current.name)
      toolTip = label + " · " + actions.current.name
      contentTintColor = NSColor(skin.titleInk)
      title = actions.current == .studio ? "" : " " + actions.current.name
      imagePosition = title.isEmpty ? .imageOnly : .imageLeading
    }

    @objc private func toggleGrid() {
      if panel.isShown { panel.close(); return }
      guard let actions else { return }
      let grid = SuiteGrid3(actions: actions, skin: skin, close: { [weak self] in self?.panel.close() })
        .frame(width: 354).fixedSize(horizontal: false, vertical: true)
      let controller = NSHostingController(rootView: grid)
      controller.sizingOptions = [.preferredContentSize]
      panel.contentViewController = controller
      panel.show(relativeTo: bounds, of: self, preferredEdge: .minY)
    }
  }
#else
  /// In compact layouts the switcher takes the place of the decorative logo.
  struct SuiteSwitchButton3: View {
    @Environment(\.suiteActions3) private var actions
    @Environment(\.studioSkin) private var skin
    @State private var presented = false

    var body: some View {
      if let actions {
        Button { presented = true } label: {
          Image(systemName: "square.grid.3x3.fill").font(.system(size: 19, weight: .medium))
            .foregroundStyle(skin.titleInk).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(StudioPress3())
        .accessibilityIdentifier("suite.switcher")
        .accessibilityLabel(tr("切换工作区", "Switch workspace")).accessibilityValue(actions.current.name)
        .popover(isPresented: $presented) {
          ScrollView {
            SuiteGrid3(actions: actions, skin: skin, close: { presented = false })
          }
          .scrollBounceBehavior(.basedOnSize)
          .frame(idealWidth: 362, idealHeight: 395)
          .background { skin.base.ignoresSafeArea() }
          .presentationDetents([.height(395), .large])
        }
      }
    }
  }
#endif

extension View {
  /// Retain the native arrangement and each visited web editor, including its
  /// input elements and undo state. Only one may accept touches or commands.
  func suiteVisible3(_ active: Bool) -> some View {
    opacity(active ? 1 : 0).allowsHitTesting(active).disabled(!active).accessibilityHidden(!active)
  }
}
