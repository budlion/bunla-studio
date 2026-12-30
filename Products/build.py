"""Build self-contained Bunla applications or their same-origin website assets."""
import argparse
import html
import re
import subprocess
from base64 import b64encode
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STUDIO = ROOT.parent / 'website' / 'studio'
# Only the selected product and its own dependencies are embedded in each file.
PRODUCTS = {
    'review': ('版本试听', ['review/transport.js','review/merge.js'],
               '选择两份起点相同的本地混音。按 A、B 原位切换，波形上的竖线是共同位置。批注和音频请分别保存。'),
    'remote': ('录音遥控', [],
               '在电脑上准备录音，另一台设备选择遥控。只与信任的设备配对。断线后请到录音电脑确认状态，录音保存在电脑上。'),
    'reel': ('演奏短片', ['shared/score.js'],
             '选中一段乐句并设置乐器画面和速度。导出时请保持窗口可见。只分享自己有权使用的素材。'),
    'sessions': ('成套练习', ['shared/score.js','sessions/clock.js','sessions/album.js','sessions/stems.js'],
                 '选择小节和练习速度，在键盘上弹奏或跟随示范。分轨、声像与进场练习都在本应用内完成。'),
}

def icon_url(name, hosted):
    art = f'assets/night/{name}.webp'
    if hosted:
        return '/' + art
    tile = STUDIO.parent / 'public' / art
    return 'data:image/webp;base64,' + b64encode(tile.read_bytes()).decode('ascii')


def inline_script(path):
    js = path.read_text(encoding='utf-8')
    if re.search(r'</script', js, re.I):
        raise ValueError('Unexpected script terminator')
    return '<script>\n' + js + '\n</script>'


def build(product, out, root=ROOT, *, web=False):
    label, dependencies, help_text = PRODUCTS[product]
    code = ['shared/base.js', *dependencies, product + '/app.js']
    styles = ['shared/base.css', product + '/app.css']
    def combine(paths):
        return '\n'.join((root / name).read_text(encoding='utf-8') for name in paths)

    js, css = combine(code), combine(styles)
    if product == "sessions":
        js = (STUDIO/"tempo-monitor.js").read_text() + "\n" + js
        css += "\n" + (STUDIO/"tempo-monitor.css").read_text()
    if product in {'reel', 'review'}:
        score = subprocess.check_output(['node', str(root / 'bundle-score.cjs')], text=True)
        js = score + '\n' + js
    if re.search(r'</(?:script|style)', js + css, re.I):
        raise ValueError('Unexpected end tag in inline source')
    title = 'Bunla ' + product.title()
    template = (root / 'shared' / 'shell.html').read_text(encoding='utf-8')
    slots = dict(title=title, label=label, help=html.escape(help_text), icon=icon_url(product, web),
                 product=product, js=js, css=css)
    doc = re.sub(r'@@(\w+)@@', lambda match: slots[match[1]], template)
    out.mkdir(parents=True, exist_ok=True)
    if web:
        # Externalize the complete boot script, including the shell's event handlers.
        # Dynamic key and waveform positions still use inline style attributes.
        doc = doc.replace("style-src 'unsafe-inline'; script-src 'unsafe-inline';",
                          "style-src 'self' 'unsafe-inline'; script-src 'self';")
        doc = doc.replace("img-src data: blob:;", "img-src 'self' data: blob:;")
        if "script-src 'self';" not in doc or doc.count('<script>') != 1 or doc.count('<style>') != 1:
            raise ValueError('Check the hosted shell and content security policy')
        before, body = doc.split('<style>')
        css, after = body.split('</style>')
        doc = before + f'<link rel="stylesheet" href="{product}.css">' + after
        before, body = doc.split('<script>')
        script, after = body.split('</script>')
        doc = (before + '<script src="suite-child.js" defer></script>\n'
               f'  <script src="{product}.js" defer></script>' + after)
        (out / (product + '.js')).write_text(script, encoding='utf-8')
        (out / (product + '.css')).write_text(css, encoding='utf-8')
    else:
        child = inline_script(STUDIO / 'suite-child.js')
        doc = doc.replace('<script>', child + '\n  <script>', 1)
    dest = out / ((product if web else product.title()) + '.html')
    dest.write_text(doc, encoding='utf-8')
    return dest

def standalone_page(name, out):
    """Embed the same scripts used by Studio. Defer them until the page exists."""
    root = STUDIO
    page = (root / (name + '.html')).read_text(encoding='utf-8')
    scripts = []
    def style(match):
        return '<style>\n' + (root / match[1]).read_text(encoding='utf-8') + '\n</style>'
    def script(match):
        scripts.append(inline_script(root / match[1]))
        return ''
    page = re.sub(r'<link rel="stylesheet" href="([a-z-]+\.css)"\s*/?>', style, page)
    page = re.sub(r'[ \t]*<script src="([a-z-]+\.js)"(?: defer)?></script>', script, page)
    # The standalone version must keep the header and tab usable without a server.
    tile = f'icons/{name}.webp'
    if page.count(tile) != 2:
        raise ValueError('Check the standalone icon references')
    page = page.replace(tile, icon_url(name, False))
    if len(scripts) != (4 if name == "set" else 3) or re.search(r' src="(?!data:image/webp;base64,)', page):
        raise ValueError('Check the standalone page dependencies')
    out.mkdir(parents=True, exist_ok=True)
    dest = out / (name.title() + '.html')
    dest.write_text(page.replace('</body>', '\n'.join(scripts) + '\n</body>'), encoding='utf-8')
    return dest

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--web', action='store_true',
                        help='Generate hosted assets alongside the existing Sketch, Set and suite-child files')
    parser.add_argument('out', type=Path)
    pages = ('set', 'sketch')
    parser.add_argument('products', nargs='*', help='One or more of ' + ', '.join((*PRODUCTS, *pages)))
    args = parser.parse_args()
    for name in args.products or (PRODUCTS if args.web else (*PRODUCTS, *pages)):
        if name in pages and not args.web:
            print(standalone_page(name, args.out))
            continue
        if name not in PRODUCTS:
            parser.error('Unknown product ' + name)
        print(build(name, args.out, web=args.web))

if __name__ == '__main__':
    main()
