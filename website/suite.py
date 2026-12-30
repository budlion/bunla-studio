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
            links="".join(together), zh=escape(item["role"][0]), en=escape(item["role"][1]),
            description=escape(item["why"][0]), english=escape(item["why"][1]),
        )
        (out / item["path"]).write_text(text)
