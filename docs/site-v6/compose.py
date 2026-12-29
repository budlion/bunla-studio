"""Build a self-contained design review. No edits to website/public or the previous review."""
import argparse
import base64
from html import escape
import json
from pathlib import Path
import re
import runpy
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OLD = runpy.run_path(str(HERE.parent / "site-v5/compose.py"))
SUITE = json.loads((HERE / "suite.json").read_text())
APPS = SUITE["apps"]
STORY = json.loads((HERE / "story.json").read_text())
SCREENS = {item[0]: ROOT / item[-1] for item in OLD["PRODUCTS"]}


def tr(pair):
    zh, en = pair
    return f'<span data-en="{escape(en)}">{escape(zh)}</span>'


def glyph(name):
    return f'<svg class="icon" aria-hidden="true"><use href="#{name}"/></svg>'


def icon(name):
    path = APPS[name].get("icon", f"{name}.svg")
    return f'<img class="mark" alt="" data-local="{path}" width="42" height="42">'


def screenshot(name):
    path = APPS[name].get("picture", f"{name}.png")
    return f'<img class="screen" alt="Bunla {name}" data-local="{path}">'


def assets():
    """Use the products' own icons, including the two marks from website/studio."""
    result = {}
    shared = ROOT / "Products/shared"
    svg = re.search(r'<svg aria-hidden="true".*?</svg>', (shared / "shell.html").read_text(), re.S)[0]
    svg = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
    paths = (shared / "base.js").read_text()
    for name, path in SCREENS.items():
        result[name+".png"] = OLD["uri"](path)
        file = HERE / (name.lower()+".svg")
        if file.is_file():
            result[name+".svg"] = OLD["uri"](file)
        else:
            shape = re.search(r"^  " + name.lower() + r": '([^']+)'", paths, re.M)[1]
            data = svg.replace("@@icon@@", shape).encode()
            result[name+".svg"] = "data:image/svg+xml;base64," + base64.b64encode(data).decode()
    return result


def product(name):
    app = APPS[name]
    role = tr(app["role"])
    label = "online" if "href" in app else "upcoming"
    main = f'<button data-app="{name}" aria-haspopup="dialog">{icon(name)}<span class="app-copy"><strong>{name}</strong>{role}</span>'
    if label == "online":
        main += f'<span class="mobile-now">{tr(["已上线", "Live"])}</span></button>'
        main += f'<a class="direct" href="{app["href"]}">{tr(app["action"])}{glyph("out")}</a>'
    else:
        main += f'<span class="dev">{tr(["开发中", "In dev"])}</span>{glyph("next")}</button>'
    return f'<div class="app-row {label}">{main}</div>'


def collection():
    groups = []
    for index, (label, names) in enumerate(SUITE["groups"]):
        first = names[0]
        rows = "".join(product(name) for name in names)
        groups.append(f"""<article class="ensemble group-{index}">
      <h2>{glyph(["write", "mixing", "band"][index])}{tr(label)}</h2>
      <button type="button" class="hero-shot" data-detail="{first}" aria-haspopup="dialog">
        {screenshot(first)}<span>{glyph("expand")}</span>
      </button>
      <div class="entries">{rows}</div>
    </article>""")
    return f"""<section class="wrap family" id="products" aria-labelledby="family-title">
    <h1 id="family-title">{tr(["从一句旋律，", "From a first idea"])}{tr(["到一首歌。", "to a full song."])}</h1>
    <p class="suite-lead">{tr(["九款音乐工具，独立使用或搭配 Studio。", "Nine music tools. Use one or combine them with Studio."])}
      <a href="#story">{tr(["看创作示例", "Follow a song"])}{glyph("walk")}</a></p>
    <div class="ensembles">{"".join(groups)}</div>
  </section>"""


def story():
    choices, panels = [], []
    for i, scene in enumerate(STORY):
        name = scene["image"]
        choices.append(f'<button data-stage="{i}" aria-controls="scene-{i}" aria-pressed="{str(i==0).lower()}">'
                       f'<span class="step-index">0{i+1}</span>{tr(scene["label"])}</button>')
        steps = "".join(f'<li><button data-detail="{app}" aria-haspopup="dialog">{icon(app)}{app}{glyph("next")}</button>'
                        f'<p>{tr([zh, en])}</p></li>' for app, zh, en in scene["steps"])
        hidden = " hidden" if i else ""
        following = (i+1) % len(STORY)
        action = ["下一步 · "+STORY[following]["label"][0], "Next · "+STORY[following]["label"][1]] if following else ["回到写歌", "Back to writing"]
        panels.append(f"""<article id="scene-{i}" class="scene"{hidden}>
       <div class="explain"><h3>{tr(scene["title"])}</h3>
       <ol>{steps}</ol>
       <button class="advance" data-go="{following}">{tr(action)}{glyph('right' if following else 'reset')}</button></div>
       <button class="illustration" data-detail="{name}" aria-haspopup="dialog">
         {screenshot(name)}<span>Bunla {name} {glyph("expand")}</span>
       </button>
      </article>""")
    return f"""<section id="story" class="wrap" aria-labelledby="story-title">
      <p class="kicker">{glyph("bars")}{tr(["创作示例", "A song in the making"])}<i></i>{tr(["《夜航》· 副歌", "Night Crossing · Chorus"])}</p>
      <h2 id="story-title">{tr(["第 9 小节，吉他进来。", "The guitar comes in at bar 9."])}</h2>
      <div class="stages" role="group" aria-labelledby="story-title">{"".join(choices)}</div>
      <div id="scenes" aria-live="polite">{"".join(panels)}</div>
    </section>"""


def viewer():
    entries = []
    for name, app in APPS.items():
        stage = app["scene"]
        available = "href" in app
        status = ["已上线","Live"] if available else ["开发中","In development"]
        start = f'<a data-launch href="{app["href"]}">{tr(app["action"])}{glyph("out")}</a>' if available else ""
        label = STORY[stage]["label"]
        partners = "".join(f'<button data-partner="{other}">{icon(other)}{other}{glyph("next")}</button>'
                           for other in SUITE["related"][name])
        entries.append(f"""<article data-sheet="{name}" hidden>
          <header>{icon(name)}<h2 id="name-{name}">Bunla {name}</h2><small class="{'public' if available else ''}">{tr(status)}</small></header>
          <p>{tr(app["intro"])}</p>
          <button class="full-size" aria-pressed="false">{screenshot(name)}
            <span>{glyph("expand")}{tr(["原尺寸", "Actual size"])}</span>
          </button>
          <h3>{tr(["和其他产品一起用", "Use it with the suite"])}</h3>
          <p>{tr(app["bridge"])}</p>
          <div class="partners">{partners}</div>
          <footer>{start}<button data-follow="{stage}">{tr(["创作示例 · "+label[0], "See example · "+label[1]])}{glyph("right")}</button></footer>
        </article>""")
    return f"""<dialog id="suite-view">
          <button id="previous" hidden>{glyph("right")}{tr(["返回","Back"])}</button>
          <button id="dismiss" autofocus>{glyph("close")}<span class="sr-copy">{tr(["关闭", "Close"])}</span></button>
          <button hidden id="fit">{glyph("reset")}{tr(["适合窗口","Fit to window"])}</button>
          {"".join(entries)}
        </dialog>"""


def build(out):
    # The earlier comparison document already contains the original header,
    # score renderer, three album sleeves, translations and silent transport.
    with TemporaryDirectory() as temp:
        OLD["preview"](Path(temp), baseline=True)
        doc = (Path(temp) / "Original.html").read_text()
    doc = doc.replace("</style>", (HERE/"nine.css").read_text()+"\n</style>")
    doc = doc.replace('</svg>\n<a class="skip"', (HERE/"symbols.svg").read_text()+'</svg>\n<a class="skip"', 1)
    nav = ('    <a href="#products">'+tr(["九款产品", "All nine apps"])+'</a>\n'
           '    <a href="#story">'+tr(["创作示例", "Song walkthrough"])+'</a>\n')
    doc = doc[:doc.index('    <a href="/#studio">')] + nav + doc[doc.index('    <a href="#listen">'):]
    doc = doc[:doc.index('  <section class="wrap family"')] + collection() + story() + doc[doc.index('  <section id="listen"'):]
    doc = doc.replace("</main>", "</main>\n"+viewer())
    doc = doc.replace("const assets={", "const assets="+json.dumps(assets(),ensure_ascii=False)[:-1]+",", 1)
    doc = doc.replace("Bunla · 编曲、混音与乐器演奏","Bunla · 九款音乐工具").replace("Bunla · Arrange, mix and play","Bunla · Nine music tools")
    doc = doc.replace("</script></body>", "\n"+(HERE/"nine.js").read_text()+"\n</script></body>")
    assert doc.count('data-app="') == len(APPS) == 9
    assert doc.count("<script>") == doc.count("</script>") == 1
    assert {entry[0] for scene in STORY for entry in scene["steps"]} == set(APPS)
    out.mkdir(parents=True,exist_ok=True)
    (out/"Bunla.html").write_text(doc)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("out", type=Path)
    build(cli.parse_args().out)
