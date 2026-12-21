import SwiftUI

#if os(macOS) && !arch(arm64)
  #error("Bunla Studio for Mac requires Apple silicon (arm64).")
#endif

@main struct Launcher {
  @MainActor static func main() {
    #if os(macOS)
      let args = CommandLine.arguments
      if Bundle.main.object(forInfoDictionaryKey: "BunlaAudioOnly") as? Bool == true
        || args.dropFirst().first == "--audio" {
        AudioCompanion3.main()
        return
      }
      if args.dropFirst().first == "--cli" {
        do { try Commands.main(Array(args.dropFirst(2))) } catch {
          try? FileHandle.standardError.write(contentsOf: Data((error.localizedDescription + "\n").utf8))
          exit(1)
        }
        return
      }
      if MacInstall3.installOnLaunch() { return }
    #endif
    BunlaApp.main()
  }
}
struct BunlaApp: App {
  @StateObject var studio = Studio()
  #if os(macOS)
    @StateObject private var updates = MacUpdates3()
    @NSApplicationDelegateAdaptor(AudioTermination3.self) private var termination
  #endif
  var body: some Scene {
    #if os(macOS)
      Window("Bunla Studio", id: "studio") {
        Root3(s: studio).frame(minWidth: 410, minHeight: 395)
          .environment(\.audioTermination3, termination)
          .task { await updates.observe() }
      }
        .defaultSize(width: 1380, height: 900)
        .commands { StudioMenus3(); EditCommands3(); MacUpdateCommands3(updates: updates) }
      Window(tr("软件更新", "Software Update"), id: MacUpdates3.window) {
        MacUpdatePanel3(updates: updates)
      }.defaultSize(width: 490, height: 540)
      Settings { StudioPreferences3(s: studio) }
    #else
      WindowGroup { Root3(s: studio) }.commands { StudioMenus3(); EditCommands3() }
    #endif
  }
}
