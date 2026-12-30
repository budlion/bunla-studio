"""Render the suite's editorial pages. Keep existing instrument and mixer URLs intact."""
from html import escape
import json
from pathlib import Path
from string import Template

HERE = Path(__file__).resolve().parent
CATALOGUE = json.loads((HERE / "products.json").read_text())
GUIDES = {name: item for name, item in CATALOGUE.items() if name not in ("Play", "Audio")}


def localized(pair):
    zh, en = map(escape, pair)
    return f'<span data-en="{en}">{zh}</span>'


def studio_resources():
    entries = [
        ("playground", ("四拍练习", "Play a bar")),
        ("studio", ("编曲导览", "Studio tour")),
        ("screens", ("实机截图", "Screenshots")),
        ("features", ("功能索引", "Feature index")),
        ("export", ("导出与分享", "Export and share")),
    ]
    links = "".join(f'<a data-product href="/?lang=zh#{key}">{localized(label)} →</a>'
                    for key, label in entries)
    return ('<section class="wrap together studio-resources"><h2 data-en="Studio guide">Studio 使用指南</h2>'
            f'<div class="partners">{links}</div></section>')


def product_pages(out):
    (out / "products").mkdir(exist_ok=True)
    template = Template((HERE / "product.html").read_text())
    for name, item in GUIDES.items():
        studio = name == "Studio"
        stem = "assets/night/" + name.lower()
        picture = "assets/family-studio.webp" if studio else stem + ".png"
        icon = "assets/rabbit.png" if studio else stem + ".webp"
        target = "studio.html" if studio else f"studio/{name.lower()}.html"
        if name == "Tempo":
            picture = "assets/tempo-practice.png"
            icon = "tempo/icon.png"
            target = "tempo/index.html"
        label = ("打开网页编曲", "Open Web Studio") if studio else (f"打开网页版 {name}", f"Open {name} on the web")
        together = []
        for other in item["next"]:
            partner = CATALOGUE[other]
            together.append(f'<a data-product href="/{partner["path"]}?lang=zh">'
                            f'<strong>{other}</strong>{localized(partner["role"])} ↗</a>')
        text = template.substitute(
            name=name, path=item["path"], icon=icon, picture=picture, target=target,
            action=localized(label), limits=localized(item["limits"]),
            title=localized(item["title"]), purpose=localized(item["why"]),
            role=localized(item["role"]), bridge=localized(item["bridge"]),
            resources=studio_resources() if studio else "",
            links="".join(together), zh=escape(item["role"][0]), en=escape(item["role"][1]),
            description=escape(item["why"][0]), english=escape(item["why"][1]),
        )
        (out / item["path"]).write_text(text)
