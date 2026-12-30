import Foundation

/// The raw values are also the resource slugs. Each cell owns its own document.
enum SuiteWorkspace3: String, CaseIterable, Identifiable {
  case studio, play, audio, sketch, set, sessions, reel, remote, review, tempo
  var id: String { rawValue }
  var isWeb: Bool {
    switch self {
    case .studio, .play, .audio: return false
    default: return true
    }
  }

  var name: String { rawValue.capitalized }
  var detail: String {
    switch self {
    case .studio: return tr("编曲", "Arrange")
    case .play: return tr("演奏", "Instruments")
    case .audio:
      #if os(macOS)
        return tr("音频路由", "Routing")
      #else
        return tr("仅限 Mac", "Mac only")
      #endif
    case .sketch: return tr("录音剪辑", "Capture")
    case .set: return tr("排练单", "Handouts")
    case .sessions: return tr("分轨练习", "Practice")
    case .reel: return tr("视频制作", "Video")
    case .remote: return tr("录音遥控", "Remote control")
    case .tempo: return tr("节拍训练", "Metronome training")
    case .review: return tr("混音对比", "Compare")
    }
  }
  var symbol: String {
    switch self {
    case .studio: return "music.note.list"
    case .play: return "pianokeys"
    case .audio: return "slider.horizontal.3"
    case .sketch: return "waveform"
    case .set: return "list.clipboard"
    case .sessions: return "music.note.list"
    case .tempo: return "metronome"
    case .reel: return "film"
    case .remote: return "antenna.radiowaves.left.and.right"
    case .review: return "headphones"
    }
  }
}

struct SuiteNavigation3 {
  // Keep the native Studio/Play selection with its existing owner. Other tools
  // sit above the arrangement and never replace its score or history.
  private(set) var overlay: SuiteWorkspace3?
  private(set) var opened: [SuiteWorkspace3] = []
  private(set) var busy: Set<SuiteWorkspace3> = []

  fileprivate mutating func select(_ workspace: SuiteWorkspace3) {
    overlay = workspace == .studio || workspace == .play ? nil : workspace
    if workspace.isWeb && !opened.contains(workspace) { opened.append(workspace) }
  }

  mutating func setBusy(_ value: Bool, for workspace: SuiteWorkspace3) {
    guard opened.contains(workspace) else { return }
    if value { busy.insert(workspace) } else { busy.remove(workspace) }
  }
}

extension Studio {
  var activeWorkspace: SuiteWorkspace3 { suite.overlay ?? (producing ? .studio : .play) }

  /// Check again on selection, even when the picker opened while idle. A
  /// recording, permission prompt or failed recovery must leave its owner up.
  func switchWorkspace(_ next: SuiteWorkspace3, desk: Desk3, audioProtected: Bool) -> String? {
    let current = activeWorkspace
    guard current != next else { return nil }
    if current == .audio && audioProtected {
      return l("请先停止路由、还原应用输出并处理录音。",
        "Stop routing, restore app outputs and review any takes first.")
    }
    // A delayed WebKit callback may arrive after a switch. Always allow a
    // return to that tool so the musician can stop the recording there.
    if !suite.busy.isEmpty && !suite.busy.contains(next) {
      return l("请先在当前工具中停止录音或完成导出。", "Stop recording or finish exporting in the active tool first.")
    }
    if rec || recorder != nil || awaitingVoicePermission {
      return l("请先结束录音或完成麦克风授权。", "Stop recording or finish the microphone prompt first.")
    }
    if desk.rendering {
      return l("请先完成或停止渲染。", "Finish or stop rendering first.")
    }
    if desk.modal || desk.isGrouping || busy || opening || exporting || !sheet.isEmpty || editingBoard || practice != nil {
      return l("请先完成当前操作。", "Finish the current task first.")
    }
    if current == .play {
      guard leaveStage(for: .directory, desk: desk) else {
        return l("请先检查演奏草稿。", "Check your performance draft before leaving.")
      }
    } else if current == .studio {
      desk.stop()
      desk.save(leavingDesk: true)
      if running { stop() }
    }
    suite.select(next)
    if next == .play {
      // The suite entry resumes the performance itself. Studio's existing
      // Play instruments command still borrows the selected part's board.
      if !full && mode == 0 { full = true }
      producing = false
    }
    return nil
  }
}
