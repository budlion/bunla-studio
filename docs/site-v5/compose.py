"""Make a review-only home page and an additive source patch for the original site."""
import argparse
import base64
from difflib import unified_diff
from html import escape
import json
from pathlib import Path
import re
from shutil import copyfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PUBLIC = ROOT / "website/public"
PRODUCTS = json.loads((HERE / "products.json").read_text())
STYLES = ("type", "room", "web-studio", "collection", "family", "site")
MEDIA = {"png": "image/png", "webp": "image/webp", "svg": "image/svg+xml", "woff2": "font/woff2"}


def text(name):
    return (HERE / name).read_text()


def uri(file):
    mime = MEDIA[file.suffix[1:]]
    return f"data:{mime};base64," + base64.b64encode(file.read_bytes()).decode("ascii")


def markup():
    actions, details = [], []
    for index, (name, zh, en, info, english, _) in enumerate(PRODUCTS):
        actions.append(
            f'<button type="button" data-companion="{name}" data-src="assets/suite/{name}.png" '
            f'aria-pressed="{str(index == 0).lower()}" aria-controls="suite-panel">'
            f'<span class="shot-no" aria-hidden="true">{index+1:02}</span>'
            f'<span><strong><span class="prefix">Bunla </span>{name}</strong>'
            f'<small data-en="{escape(en)}">{escape(zh)}</small></span></button>'
        )
        hidden = " hidden" if index else ""
        details.append(f'<span id="suite-{name}" data-en="{escape(english)}"{hidden}>{escape(info)}</span>')
    section = text("suite.html").replace("<!-- CHOICES -->", "\n          ".join(actions))
    return section.replace("<!-- DESCRIPTIONS -->", "\n            ".join(details))


def insert(source):
    additions = [
        ("</head>", '  <link rel="stylesheet" href="suite.css?v=1">\n  <script defer src="suite.js?v=1"></script>\n'),
        ('    <a href="#features">', '    <a href="#suite"><span data-en="In development">新品预览</span></a>\n'),
        ('  <details class="more"><summary class="wrap"><span data-en="Play along', markup()+"\n"),
    ]
    page = source
    for key, content in additions:
        assert page.count(key) == 1, key
        page = page.replace(key, content + key)
    assert page.index('id="listen"') < page.index('id="suite"') < page.index('id="studio"')
    return page


def handoff(destination):
    """Leave the original site source untouched. Emit a patch with no removed lines."""
    source = (PUBLIC / "index.html").read_text()
    output = destination / "candidate"
    output.mkdir(exist_ok=True)
    file = "website/public/index.html"
    delta = list(unified_diff(source.splitlines(True), insert(source).splitlines(True), "a/"+file, "b/"+file))
    assert not any(line.startswith("-") for line in delta[2:])
    (output / "home.patch").write_text("".join(delta))
    for name in ("suite.css", "suite.js"):
        copyfile(HERE/name, output/name)
    screens = output / "assets/suite"
    screens.mkdir(exist_ok=True, parents=True)
    for name, *_, path in PRODUCTS:
        copyfile(ROOT/path, screens/(name+".png"))


def preview(out, baseline=False):
    """The offline proof covers the original masthead, products, live panel and new section."""
    original = (PUBLIC / "index.html").read_text()
    doc = original if baseline else insert(original)
    doc = doc.split('  <details class="more">')[0]
    doc += text("preview-footer.html") + "\n</main>\n" + original[original.index("<footer"):].split("</body>")[0]
    doc = re.sub(r'  <(?:link|script) [^\n]*\n', '', doc)
    doc = doc.replace('</head>', '<meta name="robots" content="noindex">\n</head>')
    css = "\n".join((PUBLIC/(style+".css")).read_text() for style in STYLES)
    css += "\n" + text("preview.css")
    if not baseline:
        css += "\n"+text("suite.css")
    css = re.sub(r'url\("([^"]+)"\)', lambda m:'url("'+uri(PUBLIC/m[1])+'")', css)
    doc = doc.replace("</head>", "<style>"+css+"</style></head>")
    doc = doc.replace('看《卡农》的三个声部轮流进入。换一种编配，听听旋律如何交织。','看三个声部如何交织。切换跟谱方式，或到官网听完整编配。')
    doc = doc.replace('Follow three voices in Canon. Switch arrangements to hear how they fit together.',
                      'Follow three voices in motion. Change the view or listen on the website.')
    doc = doc[:doc.index('      <div class="session-files">')] + text("preview-transport.html") + "\n" + doc[doc.index('\n    </div>\n  </section>', doc.index('      <div class="session-files">')):]
    doc = doc.replace('href="#download" aria-haspopup="dialog"', 'href="/#download"')
    for target in ("studio", "features", "screens", "playground"):
        doc = doc.replace(f'href="#{target}"', f'href="/#{target}"')
    if baseline:
        doc = doc.replace('href="#suite"', 'href="#listen"')
    art = {}
    if not baseline:
        art.update({"assets/suite/"+name+".png":uri(ROOT/path) for name,*_,path in PRODUCTS})
    def image(match):
        path = match[1]
        if path not in art:
            art[path] = uri((PUBLIC.parent if path.startswith("play/") else PUBLIC) / path)
        return ' data-local="'+path+'"'
    doc = re.sub(r' src="([^"]+)"', image, doc)
    assert '<audio' not in doc and '<video' not in doc and 'src="audio' not in doc
    js = "const assets=" + json.dumps(art) + "\n"
    js += (PUBLIC/"navigation.js").read_text().replace("export function navigation", "function navigation")
    js += "\n" + (PUBLIC/"score-view.js").read_text().replace("export function drawScore", "function drawScore")
    js += "\n" + text("preview.js")
    if not baseline:
        js += "\n" + text("suite.js")
    assert "</script" not in js
    (out / ("Original.html" if baseline else "Bunla.html")).write_text(doc+"<script>"+js+"</script></body></html>\n")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("output", type=Path)
    cli.add_argument("--compare", action="store_true")
    args = cli.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    handoff(args.output)
    preview(args.output)
    if args.compare:
        preview(args.output, baseline=True)
