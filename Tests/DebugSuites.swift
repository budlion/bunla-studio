#if BUNLA_DEBUG_SUITES
import Darwin

/// Each test still runs as its own executable, including check3 --serve.
/// Dispatch by filename so the suite receives its original command line.
@main @MainActor enum DebugSuites {
  static func main() throws {
    switch CommandLine.arguments[0].split(separator: "/").last {
    case "ideas": try IdeasCheck.main()
    case "editor": try EditorCheck.main()
    case "recovery": try RecoveryCheck.main()
    case "check3": try StudioCheck.main()
    default:
      fputs("Unknown Bunla debug suite executable.\n", stderr)
      exit(2)
    }
  }
}
#endif
