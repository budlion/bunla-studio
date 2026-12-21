#!/bin/bash
# Source from a build script before entering a staged checkout. Signing the
# executable alone leaves the Mac bundle's Info.plist and resources unsealed.
bunla_xcode_product() {
  local scheme=$1
  shift
  local -a signing
  case "$scheme" in
    Bunla)
      # Xcode's Sign to Run Locally. No credentials or distribution identity.
      signing=(CODE_SIGNING_ALLOWED=YES CODE_SIGNING_REQUIRED=YES CODE_SIGN_STYLE=Manual
        DEVELOPMENT_TEAM= CODE_SIGN_IDENTITY=-)
      ;;
    BunlaMobile)
      signing=(CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO)
      ;;
    *) echo "Unexpected Bunla scheme: $scheme" >&2; return 2 ;;
  esac
  xcodebuild -quiet -project Bunla.xcodeproj -scheme "$scheme" "$@" \
    "${signing[@]}" COMPILER_INDEX_STORE_ENABLE=NO build
}
