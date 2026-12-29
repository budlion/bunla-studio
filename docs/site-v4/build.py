"""Assemble the Bunla v4 design into one offline HTML file."""
from base64 import b64encode
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
# A source archive includes the originals. In a checkout, reuse the product assets.
SOURCE = {
    "images/Audio.webp": "website/public/assets/family-audio.webp",
    "images/Play.webp": "website/public/assets/family-play.webp",
    "images/Reel.png": "Products/screens/Reel.png",
    "images/Remote.png": "Products/screens/Remote.png",
    "images/Review.png": "Products/screens/Review.png",
    "images/Sessions.png": "Products/screens/Sessions.png",
    "images/Set.png": "docs/images/companions/set1180.png",
    "images/Sketch.png": "Products/screens/Sketch.png",
    "images/Studio.webp": "website/public/assets/family-studio.webp",
    "images/iAudio.png": "website/public/assets/audio.png",
    "images/iPlay.png": "website/play/icon.png",
    "images/iStudio.png": "website/studio/rabbit.png",
    "images/jakarta-OFL.txt": "website/public/assets/jakarta-OFL.txt",
    "images/jakarta.woff2": "website/public/assets/jakarta-latin.woff2",
    "images/sketch-edit.png": "docs/images/companions/sketch1180.png",
    "dev/score-view.js": "website/public/score-view.js"
}
MIME = {".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2"}


def resolve(path):
    local = ROOT / path
    if local.is_file():
        return local
    if path in SOURCE:
        return ROOT.parents[1] / SOURCE[path]
    raise FileNotFoundError(path)


def read(name):
    return resolve("dev/" + name).read_text(encoding="utf-8")


def data(name):
    file = resolve("images/" + name)
    return "data:" + MIME[file.suffix] + ";base64," + b64encode(file.read_bytes()).decode("ascii")


def build():
    html = read("index.html")
    glyphs = json.loads(read("tools.json"))
    assert set(glyphs) == {"Sketch", "Remote", "Sessions", "Set", "Review", "Reel"}
    assert all(re.fullmatch(r"[MmHhVvLlAaZz0-9 .,-]+", v) for v in glyphs.values())
    html = html.replace("<!-- tool-glyphs -->", "\n".join(
        f'<symbol id="g{k}" viewBox="0 0 24 24"><path d="{v}"/></symbol>'
        for k, v in glyphs.items()))
    html = html.replace("../images/iStudio.png" + '">', data("iStudio.png") + '">', 1)
    html = re.sub(r'src="\.\./images/([\w.-]+)"', r'data-img="\1"', html)
    css = read("style.css").replace("../images/jakarta.woff2", data("jakarta.woff2"))
    html = html.replace('<link rel="stylesheet" href="style.css">', "<style>" + css + "</style>")
    names = ["art.png", "sketch-edit.png"] + [k + ".png" for k in glyphs]
    for k in ("Studio", "Audio", "Play"):
        names += ["i" + k + ".png", k + ".webp"]
    assets = "const images=" + json.dumps({k: data(k) for k in names}) + "\n"
    assets += "document.querySelectorAll('[data-img]').forEach(i=>i.src=images[i.dataset.img])\n"
    ui = read("ui.js").replace("'../images/'+item.name+'.webp'", "images[item.name+'.webp']")
    ui = ui.replace("'../images/'+name+'.png'", "images[name+'.png']")
    renderer = read("score-view.js").replace("export function drawScore", "function drawScore")
    renderer = renderer.replace("clamp(sysH / 12, 4.5, 8)", "clamp(sysH / 12, 5, 12)")
    # The host panel draws the background edge to edge in the site preview.
    renderer = renderer.replace("ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);", "ctx.clearRect(0, 0, W, H);")
    staff = read("staff.js").replace("// SCORE_RENDERER", renderer)
    for name, script in (("ui", assets + ui), ("staff", staff)):
        assert "</script" not in script
        html = html.replace(f'<script src="{name}.js"></script>', "<script>\n" + script + "\n</script>")
    assert "../images/" not in html
    return html


if __name__ == "__main__":
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "Bunla.html"
    out.write_text(build(), encoding="utf-8")
