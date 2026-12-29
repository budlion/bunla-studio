"""Build one or more self-contained Bunla applications without a server or package manager."""
import argparse
import html
import re
from urllib.parse import quote
from pathlib import Path

ROOT = Path(__file__).resolve().parent
# Only the selected product and its own dependencies are embedded in each file.
PRODUCTS = {
    'review': ('版本试听', ['review/transport.js'],
               '选择两份起点相同的本地混音。按 A、B 原位切换，波形上的竖线是共同位置。批注和音频请分别保存。'),
    'remote': ('录音遥控', [],
               '在电脑上准备录音，另一台设备选择遥控。只与信任的设备配对。断线后请到录音电脑确认状态，录音保存在电脑上。'),
    'reel': ('演奏短片', ['shared/score.js'],
             '选中一段乐句并设置乐器画面和速度。导出时请保持窗口可见。只分享自己有权使用的素材。'),
    'sessions': ('成套练习', ['shared/score.js','sessions/clock.js'],
                 '选择小节和练习速度，在键盘上弹奏或跟随示范。分轨、声像与进场练习都在本应用内完成。'),
}

def build(product, out, root=ROOT):
    label, dependencies, help_text = PRODUCTS[product]
    code = ['shared/base.js', *dependencies, product + '/app.js']
    styles = ['shared/base.css', product + '/app.css']
    def combine(paths):
        return '\n'.join((root / name).read_text(encoding='utf-8') for name in paths)

    js, css = combine(code), combine(styles)
    if re.search(r'</(?:script|style)', js + css, re.I):
        raise ValueError('Unexpected end tag in inline source')
    title = 'Bunla ' + product.title()
    icon = re.search(r'^\s*' + product + r": '([^']+)'", js, re.M)[1]
    template = (root / 'shared' / 'shell.html').read_text(encoding='utf-8')
    slots = dict(title=title, label=label, help=html.escape(help_text), icon=icon, product=product, js=js, css=css)
    # The tab and window use the same product-specific symbol as the header.
    logo = re.search(r'<svg aria-hidden="true".*?</svg>', template, re.S)[0]
    logo = logo.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    slots["favicon"] = quote(logo.replace("@@icon@@", icon), safe="")
    doc = re.sub(r'@@(\w+)@@', lambda match: slots[match[1]], template)
    out.mkdir(parents=True, exist_ok=True)
    dest = out / (product.title() + '.html')
    dest.write_text(doc, encoding='utf-8')
    return dest

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('products', nargs='*', help='One or more of ' + ', '.join(PRODUCTS))
    args = parser.parse_args()
    for name in args.products or PRODUCTS:
        if name not in PRODUCTS:
            parser.error('Unknown product ' + name)
        print(build(name, args.out))

if __name__ == '__main__':
    main()
