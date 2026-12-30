#!/usr/bin/env python3
"""Bundle Bunla's Studio page, audio workers and bank into one portable HTML file."""
import argparse
from base64 import b64encode
import gzip
from hashlib import sha256
import html
import json
from pathlib import Path
import re
from subprocess import check_output

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
STUDIO = ROOT / "studio"
ESBUILD = ROOT / "node_modules" / ".bin" / "esbuild"


def b64(data):
    return b64encode(data).decode("ascii")


def bundle(command, name):
    return check_output([command, name, "--bundle", "--format=esm", "--target=es2022",
                         "--platform=browser", "--charset=utf8", "--legal-comments=inline"],
                        cwd=STUDIO)


def portable(command):
    source = (STUDIO / "index.html").read_text(encoding="utf-8")
    for asset in ("tempo-monitor.js", "live-score.css", "pdf-engine.js", "live-score-import.js", "live-score-pdf.js", "live-score-follow.js", "live-score-repertoire.js", "live-score.js"):
        data = (STUDIO / asset).read_text(encoding="utf-8")
        if asset.endswith(".css"):
            tag = f'<link rel="stylesheet" href="./{asset}" media="not all">'
            inline = '<style data-bunla-score media="not all">' + data + '</style>'
        else:
            tag = f'<script defer src="./{asset}"></script>'
            inline = '<script>' + data + '</script>'
        if source.count(tag) != 1:
            raise ValueError("Missing local score asset " + asset)
        source = source.replace(tag, inline)
    page = bundle(command, "app.js").decode("utf-8")
    css = (STUDIO / "style.css").read_text(encoding="utf-8")
    for name in ("mixer.css", "fx-graph.css", "automation.css", "suite-hub.css", "tempo-monitor.css"):
        link = f'<link rel="stylesheet" href="./{name}">'
        if source.count(link) != 1:
            raise ValueError("Missing local stylesheet " + name)
        source = source.replace(link, "")
        css += "\n" + (STUDIO / name).read_text(encoding="utf-8")
    workers = ("engine/processor.js", "engine/export.js", "meter.js")
    embedded = {name: ["text/javascript", b64(bundle(command, name))] for name in workers}
    for key, mime in [("engine/engine.wasm", "application/wasm"),
                      ("engine/bank.bin", "application/octet-stream")]:
        raw = (STUDIO / key).read_bytes()
        if key == "engine/bank.bin":
            # Only the bank is gzipped. mtime=0 keeps the build reproducible.
            embedded[key] = [mime, b64(gzip.compress(raw, compresslevel=6, mtime=0)), "gzip"]
        else:
            embedded[key] = [mime, b64(raw)]

    # Chrome blocks blob:null worklet modules on file origins. Use data URLs
    # for the self-contained modules and Blob URLs for binary assets.
    # The gzipped bank is inflated with DecompressionStream under a top-level
    # await, so the bundled app below only runs once BUNLA_ASSETS is complete.
    # The await suspends this module, so DOMContentLoaded can fire before the
    # app code runs. app.js must not depend on catching that event to boot.
    loader = """
globalThis.BUNLA_ASSETS = Object.fromEntries(await Promise.all(Object.entries(%s).map(async ([name,[mime,contents,encoding]])=>{
  if (mime==="text/javascript") return [name, "data:"+mime+";base64,"+contents];
  const data = Uint8Array.fromBase64 ? Uint8Array.fromBase64(contents)
    : Uint8Array.from(atob(contents), c => c.charCodeAt(0));
  let blob = new Blob([data],{type:mime});
  if (encoding==="gzip") {
    const stream = blob.stream().pipeThrough(new DecompressionStream("gzip"));
    blob = new Blob([await new Response(stream).blob()],{type:mime});
  }
  return [name,URL.createObjectURL(blob)];
})));
""" % json.dumps(embedded, separators=(",", ":"))
    source = re.sub(r'<link rel="(?:manifest|apple-touch-icon)"[^>]*>', "", source)
    # Both the splash screen and the live view render the rabbit.
    rabbit = "./rabbit.png"
    if rabbit not in page or rabbit not in source:
        raise SystemExit("Missing splash or editor image in the portable build")
    img = "data:image/png;base64," + b64((STUDIO / rabbit).read_bytes())
    source, css, page = (s.replace(rabbit, img) for s in (source, css, page))
    links = ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md"]
    files = [PUBLIC / key for key in links] + sorted((PUBLIC / "Art").glob("*.txt"))
    files += sorted((STUDIO / "engine").glob("*.txt"))
    files.append(STUDIO / "engine/LICENSE")
    for name in ("engine/NOTICE.txt", "engine/FluidR3-License.txt", "engine/LICENSE"):
        if STUDIO / name not in files or not (STUDIO / name).read_bytes().strip():
            raise SystemExit("Missing instrument license " + name)
    if source.count("</body>") != 1:
        raise SystemExit("Missing location for the credit block")
    notices = "\n\n".join(p.relative_to(PUBLIC if PUBLIC in p.parents else ROOT).as_posix() + "\n" + p.read_text(encoding="utf-8") for p in files)
    source = source.replace("</body>", '<pre hidden id="bunla-credits">' + html.escape(notices) + "</pre>\n</body>")
    stylesheet = '<link rel="stylesheet" href="./style.css">'
    script = '<script type="module" src="./app.js"></script>'
    if source.count(stylesheet) != 1 or source.count(script) != 1:
        raise SystemExit("Studio entry points changed. Update the portable build.")
    page = re.sub(r"</script", r"<\\/script", page, flags=re.I)
    result = source.replace(stylesheet, "<style>\n" + css + "\n</style>").replace(
        script, '<script type="module">\n' + loader + page + "\n</script>")

    if rabbit in result or result.count(img) < 2 or "studio/engine/NOTICE.txt" not in result:
        raise SystemExit("Incomplete Studio images or license block")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--esbuild", default=str(ESBUILD) if ESBUILD.exists() else "esbuild", help="Path to the esbuild executable")
    args = parser.parse_args()
    if args.output.suffix != ".html" or STUDIO in args.output.resolve().parents:
        parser.error("Write the standalone HTML outside studio/")
    command = str(Path(args.esbuild).absolute()) if Path(args.esbuild).is_file() else args.esbuild
    data = portable(command).encode("utf-8")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(data)
    print(sha256(data).hexdigest(), args.output.name)
