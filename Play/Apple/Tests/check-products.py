"""Inspect the built app resources, independent of toolchain plist serialization."""
import plistlib
import sys
from pathlib import Path


def require(condition, message):
    if not condition:
        raise SystemExit(f"FAIL {message}")


def read_plist(path):
    with path.open("rb") as stream:
        return plistlib.load(stream)


def inspect(mac, mobile, source_manifest):
    expected = read_plist(source_manifest)
    for app, resources in [(mac, mac / "Resources"), (mobile, mobile)]:
        info = read_plist(app / "Info.plist")
        require(info.get("CFBundleIdentifier") == "app.bunla-studio.play",
                f"{app} has an unexpected bundle ID")
        require(read_plist(resources / "PrivacyInfo.xcprivacy") == expected,
                f"{app} has a different privacy manifest")
        if app == mac:
            require(info.get("CFBundleIconFile") in ("AppIcon", "AppIcon.icns"),
                    "Mac icon is not registered")
            with (resources / "AppIcon.icns").open("rb") as icon:
                require(icon.read(4) == b"icns", "Mac app icon is invalid")
        else:
            icons = info.get("CFBundleIcons", {})
            for device, family in [("iPhone", icons), ("iPad", info.get("CFBundleIcons~ipad", icons))]:
                primary = family.get("CFBundlePrimaryIcon", {})
                require(primary.get("CFBundleIconName") == "AppIcon",
                        f"{device} primary icon is not registered")
            require((resources / "Assets.car").stat().st_size > 0, "Missing mobile icon catalog")
    print("PASS bundle identifiers, privacy manifests and app icons")


if __name__ == "__main__":
    inspect(Path(sys.argv[1]), Path(sys.argv[2]), Path("PrivacyInfo.xcprivacy"))
