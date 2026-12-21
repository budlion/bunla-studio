import SwiftUI

/// Practice copies never use the Studio autosave path. The application vault
/// already handles atomic writes, size limits and validation for each version.
struct PracticeLibrary3 {
  let vault: Vault3
  static let local = Self(vault: Vault3(URL.applicationSupportDirectory
    .appending(path: "Bandroom-Studio-3/PracticePieces", directoryHint: .isDirectory)))

  func keep(_ score: Opus, title: String) throws {
    var copy = score
    copy.title = title
    copy.id = UUID()
    try vault.store(copy, version: true)
  }

  func read(_ file: URL) throws -> Opus {
    guard file.isFileURL, file.pathExtension == "json" else { throw Failure.invalid }
    // Directory hints can add a trailing slash. Compare complete path components
    // after resolving aliases, so a file outside this library cannot be opened.
    let parent = file.resolvingSymlinksInPath().deletingLastPathComponent()
    guard parent.standardizedFileURL.pathComponents ==
      vault.folder.resolvingSymlinksInPath().standardizedFileURL.pathComponents else { throw Failure.invalid }
    var copy = try Opus.read(Files3.read(file))
    copy.id = UUID()
    return copy
  }

  func run<T>(_ work: @escaping () throws -> T) async throws -> T {
    try await withCheckedThrowingContinuation { continuation in
      vault.io.async { continuation.resume(with: Result { try work() }) }
    }
  }
}

private struct PracticeLibraryKey3: EnvironmentKey {
  static let defaultValue = PracticeLibrary3.local
}
extension EnvironmentValues {
  var practiceLibrary3: PracticeLibrary3 {
    get { self[PracticeLibraryKey3.self] }
    set { self[PracticeLibraryKey3.self] = newValue }
  }
}

/// Only the score is compared. Moving the playhead never triggers an exit prompt.
final class PracticeGuard3: ObservableObject {
  @Published var writing = false
  @Published private(set) var changed: Opus?
  private var saved: Opus?
  private var attemptID: UUID?

  func begin(_ baseline: Opus?) {
    attemptID = baseline?.id
    changed = nil
    saved = nil
  }

  func edit(_ score: Opus, baseline: Opus) {
    guard baseline.id == attemptID else { return }
    changed = score == baseline || score == saved ? nil : score
  }

  func kept(_ score: Opus, baseline: Opus) {
    guard baseline.id == attemptID else { return }
    saved = score
    if changed == score { changed = nil }
  }
}

struct KeepPractice3: View {
  let score: Opus
  let title: String
  var onSaved: () -> Void = {}
  var protection: PracticeGuard3? = nil
  @Environment(\.practiceLibrary3) private var library
  @Environment(\.studioSkin) private var skin
  @State private var saved: Opus?
  @State private var writing = false
  @State private var problem = ""

  private func keep() {
    guard !writing else { return }
    writing = true
    protection?.writing = true
    problem = ""
    let snapshot = score
    Task {
      defer { writing = false; protection?.writing = false }
      do {
        try await library.run { try library.keep(snapshot, title: title) }
        saved = snapshot
        onSaved()
      } catch {
        problem = tr("保存失败，请重试。", "Could not save. Try again.") + " " + error.localizedDescription
      }
    }
  }

  var body: some View {
    let done = saved == score
    VStack(spacing: 6) {
      pad(writing ? tr("保存中", "Saving") : done ? tr("已保存", "Saved") : tr("保存一份", "Save a copy"),
        done ? "checkmark.circle.fill" : "folder.badge.plus", false, 44, keep)
        .disabled(writing || done).accessibilityIdentifier("practice.keep")
      Text(problem.isEmpty
        ? tr("本机共享 · 学习中心 → 我的作品", "Shared on this device · Learn → My pieces") : problem)
        .font(.callout).foregroundStyle(problem.isEmpty ? skin.muted : skin.accent)
        .fixedSize(horizontal: false, vertical: true).multilineTextAlignment(.center)
    }.frame(maxWidth: .infinity)
  }
}

struct PracticeShelf3: View {
  let open: (Opus) -> Void
  @Environment(\.practiceLibrary3) private var library
  @Environment(\.studioSkin) private var skin
  @State private var files: [URL] = []
  @State private var selection: URL?
  @State private var error = ""
  @State private var reading = false
  @State private var visible = false

  private func load(_ url: URL) {
    guard !reading else { return }
    error = ""
    reading = true
    Task {
      defer { reading = false }
      do {
        let score = try await library.run { try library.read(url) }
        if visible { open(score) }
      } catch let failure {
        error = tr("无法打开这份练习。", "Could not open this copy.") + " " + failure.localizedDescription
      }
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      if !files.isEmpty {
        DisclosureGroup {
          Text(tr("点一份作品，在编曲台里继续。原练习保留在本机。",
            "Open a copy in Studio to keep arranging. The saved practice stays here."))
            .font(.callout).fixedSize(horizontal: false, vertical: true)
          LazyVStack(spacing: 3) {
            ForEach(files, id: \.self) { file in
              Button { selection = file } label: {
                let fields = file.deletingPathExtension().lastPathComponent.components(separatedBy: " · ")
                Label {
                  if fields.count >= 3 {
                    VStack(alignment: .leading) {
                      Text(fields.dropFirst().dropLast().joined(separator: " · "))
                      Text(fields[0]).font(.caption).foregroundStyle(skin.muted)
                    }
                  } else { Text(file.deletingPathExtension().lastPathComponent) }
                } icon: { Image(systemName: "music.note") }
                  .multilineTextAlignment(.leading).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                  .contentShape(Rectangle())
              }.buttonStyle(StudioPress3()).disabled(reading)
            }
          }
        } label: {
          Label(tr("我的作品", "My pieces") + " · \(files.count)", systemImage: "folder")
            .font(.headline).frame(minHeight: 44)
        }.accessibilityIdentifier("learn.pieces")
      }
      if !error.isEmpty { Text(error).foregroundStyle(skin.accent) }
    }.task {
      visible = true
      files = (try? await library.run { library.vault.versions() }) ?? []
    }.onDisappear { visible = false }
      .confirmationDialog(tr("将保留当前工程的版本，打开练习副本。", "Keep a version of the current project and open this copy?"),
        isPresented: Binding(get: { selection != nil }, set: { if !$0 { selection = nil } }),
        titleVisibility: .visible, presenting: selection) { file in
          Button(tr("在编曲台打开", "Open in Studio")) { load(file) }
          Button(tr("取消", "Cancel"), role: .cancel) {}
        }
  }
}

