import SwiftUI

#if os(macOS) && !arch(arm64)
  #error("Bunla Studio for Mac requires Apple silicon (arm64).")
#endif

@main struct Launcher {
  @MainActor static func main() {
    #if os(macOS)
      let args = CommandLine.arguments
      let mode = args.dropFirst().first
      let audioOnly = Bundle.main.object(forInfoDictionaryKey: "BunlaAudioOnly") as? Bool == true
      // Studio's --audio mode shares Studio preferences. Leave its pending install untouched.
      if MacUpdateProduct3.audio.matchesMainBundle {
        if mode != "--cli" && MacInstall3.installOnLaunch() { return }
        AudioCompanion3.main()
        return
      }
      if audioOnly || mode == "--audio" {
        AudioShortcut3.main()
        return
      }
      if mode == "--cli" {
        do { try Commands.main(Array(args.dropFirst(2))) } catch {
          try? FileHandle.standardError.write(contentsOf: Data((error.localizedDescription + "\n").utf8))
          exit(1)
        }
        return
      }
      if MacUpdateProduct3.studio.matchesMainBundle && MacInstall3.installOnLaunch() { return }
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
          .onAppear { termination.observeUpdates(updates) }
      }
        .defaultSize(width: 1380, height: 900)
        .commands { StudioMenus3(); EditCommands3(); MacUpdateCommands3(updates: updates) }
      MacUpdateWindow3(updates: updates)
      Settings { StudioPreferences3(s: studio) }
    #else
      WindowGroup { Root3(s: studio) }.commands { StudioMenus3(); EditCommands3() }
    #endif
  }
}
