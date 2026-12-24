"""Validate the published and packaged handbooks. Requires PyMuPDF."""
import re
from pathlib import Path
import pymupdf

DOCS = Path(__file__).resolve().parents[1] / "docs"


def check(name, source, language):
    with pymupdf.open(DOCS / "pdf" / (name + ".pdf")) as pdf:
        assert pdf.page_count == (37 if source else 1), name
        paths = set()
        for i, page in enumerate(pdf):
            text = page.get_text()
            assert text.strip() and not any(s in text for s in ("**", "�", "/Users/", "print.invalid")), (name, i)
            for block in page.get_text("blocks"):
                x0, y0, x1, y1 = block[:4]
                assert x0 >= 0 and y0 >= 0 and x1 <= page.rect.width + 1 and y1 <= page.rect.height + 1, (name, i)
            for link in page.get_links():
                if "uri" in link:
                    assert link["uri"].startswith("https://") and "print.invalid" not in link["uri"], link
                    paths.add(link["uri"])
                else:
                    assert 0 <= link["page"] < len(pdf), (name, i, link)
        host = "https://bunla-studio.app/"
        if source:
            assert "Audiveris" in pdf[-1].get_text() and "MusicXML" in pdf[-1].get_text()
            chapters = re.findall(r"^## (.+)$", (DOCS / source).read_text(), re.M)
            contents = {link["page"] for link in pdf[1].get_links() if "page" in link}
            assert contents.issuperset(range(2, len(pdf))), contents
            titles = [(title, n) for level, title, n in pdf.get_toc() if level == 2]
            assert titles[1:] == [(t, n) for n, t in enumerate(chapters, 3)], titles
            assert host + "studio.html?lang=" + language in paths
            for i in range(2, len(pdf)):
                assert any(link.get("page") == 1 for link in pdf[i].get_links()), (name, i)
        else:
            assert host + "duet.html?lang=" + language in paths
            assert ("问句" if language == "zh" else "Call") in pdf[0].get_text()
        print(f"PASS {name}: {len(pdf)} pages and {len(paths)} external links")


if __name__ == "__main__":
    check("Bunla-Studio-Guide-en", "Studio-Guide.md", "en")
    check("Bunla-Studio-Guide-zh-CN", "Getting-Started.zh-CN.md", "zh")
    check("Family-Music", None, "en")
    check("Family-Music-zh-CN", None, "zh")
