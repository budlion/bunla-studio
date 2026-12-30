"""Generate an isolated XcodeGen project for the six local iOS development apps."""
import argparse
import json
import plistlib
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
TOOLS = ("Sketch", "Set", "Sessions", "Reel", "Review", "Remote")
PREFIX = "app.bunla-studio.dev."


def target(name, out):
    slug = name.lower()
    folder = out / name
    icon = folder / "Assets.xcassets" / "AppIcon.appiconset"
    icon.mkdir(parents=True)
    shutil.copyfile(HERE.parent / f"Studio{name}.html", folder / "index.html")
    catalog = {"info": {"version": 1, "author": "xcode"}}
    (icon.parent / "Contents.json").write_text(json.dumps(catalog))
    catalog["images"] = [{"idiom": "universal", "platform": "ios",
                          "size": "1024x1024", "filename": "AppIcon.png"}]
    (icon / "Contents.json").write_text(json.dumps(catalog))
    # Reuse the individual Mac icons. These are local development bundles.
    subprocess.run(["sips", "-s", "format", "png", "-z", "1024", "1024",
                    ROOT / f"website/public/assets/night/{slug}.webp",
                    "--out", icon / "AppIcon.png"], stdout=subprocess.DEVNULL, check=True)
    properties = {
        "CFBundleName": "Bunla " + name,
        "CFBundleDisplayName": f"Bunla {name} Dev",
        "CFBundleShortVersionString": "1.0.0", "CFBundleVersion": "1",
        "UILaunchScreen": {},
        "UIUserInterfaceStyle": "Dark",
        "UIApplicationSceneManifest": {
            "UIApplicationSupportsMultipleScenes": False,
            "UISceneConfigurations": {"UIWindowSceneSessionRoleApplication": [{
                "UISceneConfigurationName": "Main",
                "UISceneDelegateClassName": "$(PRODUCT_MODULE_NAME).SceneDelegate",
            }]},
        },
        "UISupportedInterfaceOrientations": [
            "UIInterfaceOrientation" + orientation for orientation in
            ("Portrait", "PortraitUpsideDown", "LandscapeLeft", "LandscapeRight")
        ],
    }
    if name in ("Sketch", "Remote"):
        properties["NSMicrophoneUsageDescription"] = (
            "录制你主动选择的声音，录音保存在本机。 Record audio on this device when you choose to record.")
    if name == "Remote":
        properties["NSLocalNetworkUsageDescription"] = (
            "连接你选择的局域网控制器。 Pair with a controller you choose on your local network.")
    return {
        "platform": "iOS", "type": "application",
        "sources": ["Companion.swift", "PrivacyInfo.xcprivacy", "LICENSE", "NOTICE",
                    "THIRD_PARTY_NOTICES.md", f"{name}/Assets.xcassets", f"{name}/index.html"],
        "info": {"path": f"{name}/Info.plist", "properties": properties},
        "settings": {"base": {"PRODUCT_BUNDLE_IDENTIFIER": PREFIX + slug}},
    }


def generate(out):
    out.mkdir(parents=True, exist_ok=False)
    shutil.copy(HERE / "Companion.swift", out)
    shutil.copy(HERE.parent / "Mac/PrivacyInfo.xcprivacy", out)
    for doc in ("LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md"):
        shutil.copy(ROOT / doc, out)
    spec = {
        "name": "BunlaTools",
        "options": {"deploymentTarget": {"iOS": "17.0"}},
        "settings": {"base": {"SWIFT_VERSION": "5.0", "TARGETED_DEVICE_FAMILY": "1,2",
                              "SUPPORTS_MACCATALYST": False,
                              "ASSETCATALOG_COMPILER_APPICON_NAME": "AppIcon"}},
        "targets": {"Bunla" + name: target(name, out) for name in TOOLS},
    }
    (out / "project.json").write_text(json.dumps(spec, indent=2))
    subprocess.run(["xcodegen", "generate", "--spec", "project.json"], cwd=out, check=True)


def verify(products):
    for name in TOOLS:
        app = products / f"Bunla{name}.app"
        info = plistlib.loads((app / "Info.plist").read_bytes())
        assert info["CFBundleIdentifier"] == PREFIX + name.lower()
        assert info["CFBundleName"] == "Bunla " + name
        assert info["CFBundleDisplayName"] == f"Bunla {name} Dev"
        assert info["MinimumOSVersion"] == "17.0" and set(info["UIDeviceFamily"]) == {1, 2}
        assert info["UIApplicationSceneManifest"]["UISceneConfigurations"][
            "UIWindowSceneSessionRoleApplication"][0]["UISceneDelegateClassName"] == f"Bunla{name}.SceneDelegate"
        assert list(app.rglob("*.html")) == [app / "index.html"]
        assert (app / "index.html").read_bytes() == (HERE.parent / f"Studio{name}.html").read_bytes()
        assert (app / "Assets.car").is_file() and (app / "PrivacyInfo.xcprivacy").is_file()
        assert bool(info.get("NSMicrophoneUsageDescription")) == (name in {"Sketch", "Remote"})
        assert bool(info.get("NSLocalNetworkUsageDescription")) == (name == "Remote")
        assert "NSCameraUsageDescription" not in info and "UIBackgroundModes" not in info
        print("PASS", name, "identity, scene, local content, icon and permissions")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("generate", "verify"))
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    (generate if args.command == "generate" else verify)(args.directory.resolve())
