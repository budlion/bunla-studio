"""Compose the local bilingual story, reusing the existing score and product sheets."""
import argparse
import base64
from html import escape
import json
from pathlib import Path
import re
import runpy
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
V6 = runpy.run_path(str(HERE.parent/"site-v6/compose.py"))
BASE = V6["OLD"]
APPS = V6["APPS"]
tr, glyph = V6["tr"], V6["glyph"]
ORDER = ["Sketch","Play","Studio","Sessions","Set","Audio","Remote","Review","Reel"]
CHAPTERS = json.loads((HERE/"notes.json").read_text())


def read(file):
    return (HERE/file).read_text()


def dock():
    entries = []
    for name in ORDER:
        status = ["已上线","Available"] if "href" in APPS[name] else ["开发中","In development"]
        entries.append(f"""<button data-app="{name}" aria-haspopup="dialog">{glyph('mark-'+name)}
          <strong>{name}</strong><span class="hint">{tr(APPS[name]['role'])} · {tr(status)}</span></button>""")
    return f'<section class="wrap" id="products"><h2 class="sr-copy">{tr(["九款产品","All nine apps"])}</h2>{"".join(entries)}</section>'


def player():
    bars = ''.join(f'M{2+4*i} {20-h/2}v{h}' for i,h in enumerate(json.loads(read("wave.json"))))
    sound = base64.b64encode((HERE/"night.mp3").read_bytes()).decode("ascii")
    return f"""<div class="take">
      <button id="play-take" class="turn" data-toggle>{glyph('play')}{glyph('pause')}</button>
      <div class="wave">
       <svg viewBox="0 0 368 40" preserveAspectRatio="none" aria-hidden="true">
         <defs><linearGradient id="played"><stop stop-color="#a2f0dd"/><stop stop-color="#eee9f2" stop-opacity=".64"/></linearGradient></defs>
         <path d="{bars}" stroke-linecap="round" stroke-width="2" stroke="url(#played)"/>
       </svg>
       <input id="needle" type="range" min="0" max="48" step="0.1" value="0">
       <i></i>
      </div>
      <span class="duration"><time id="clock">0:00</time><em>/</em>0:48</span>
      <audio id="song" preload="auto" src="data:audio/mpeg;base64,{sound}"></audio>
    </div><div class="cue-line">
      <button id="cue">{glyph("guitar-cue")}{tr(["从第九小节听起","Start at bar nine"])} <time>0:24</time></button>
      <span id="audio-error" hidden role="status">{tr(["播放中断，点播放重试。", "Playback interrupted. Press play to retry."])}</span>
    </div>"""


def opening():
    return f"""<section id="opening" aria-labelledby="headline-night">
      <div class="wrap verse">
        <p class="overture"><span>{glyph("bars")}{tr(["创作手记","Studio journal"])}</span><i></i> 01</p>
        <h1 id="headline-night">{tr(["第九小节，","Bar nine."])}<br>{tr(["吉他进来。","Enter the guitar."])}</h1>
        <p class="liner">{tr(["凌晨两点，手机里的一句哼唱，后来成了《夜航》。","At 2 a.m. I hummed into my phone. That was the start of Night Crossing."])}</p>
        {player()}
      </div>
      <a class="signature" href="#story"><em>Night Crossing</em>{glyph("story-down")}</a>
    </section>"""


def journal():
    moments = []
    for i, entry in enumerate(CHAPTERS):
        links = ''.join(f'<button data-detail="{name}" aria-haspopup="dialog">{name}{glyph("next")}</button>' for name in entry['apps'])
        moments.append(f"""<article id="part-{i}" tabindex="-1"><p class="hour">{entry['time']}<i></i>{tr(entry['scene'])}</p>
          <h3>{tr(entry['title'])}</h3><p class="paragraph">{tr(entry['copy'])}</p>
          <div class="credits">{links}</div></article>""")
    return f"""<section id="story" class="wrap">
      <div class="shelf"><div class="art">
       <button data-toggle class="platter">
        <span class="disc"><span class="centre"></span></span>
        <span class="jacket"><img alt="" data-local="cover"><span class="ink">{tr(["夜 航", "Night Crossing"])}</span>
        <span class="edition">BUNLA　/　01</span></span>
       </button>
       <div class="caption"><button data-toggle class="turn">{glyph("play")}{glyph("pause")}</button>
        <h2>{tr(["夜航","Night Crossing"])} <small>{tr(["创作小样","Studio demo"])}　/　00:48</small></h2>
       </div>
      </div></div>
      <div class="journal">{"".join(moments)}</div>
    </section>"""


def sheets():
    modal = V6["viewer"]()
    for i,scene in enumerate(V6["STORY"]):
        old = tr(["创作示例 · "+scene["label"][0], "See example · "+scene["label"][1]])
        modal = modal.replace(old,tr(["读创作手记","Read the journal"]))
    for i,ch in enumerate(CHAPTERS):
        for app in ch["apps"]:
            modal = re.sub(f'(data-sheet="{app}".*?data-follow=")'+r'\d',r'\g<1>'+str(i),modal,count=1,flags=re.S)
    return modal


def build(out):
    with TemporaryDirectory() as tmp:
        BASE["preview"](Path(tmp),baseline=True)
        page = (Path(tmp)/"Original.html").read_text()
    page = page.replace('</style>', read('nocturne.css')+'\n</style>',1)
    marks = (HERE.parent/'site-v6/symbols.svg').read_text()+read('marks.svg')
    marks += """<symbol id="guitar-cue" viewBox="0 0 24 24"><path d="M5 5v14M10 5l10 7-10 7Z"/></symbol>
    <symbol id="story-down" viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></symbol>"""
    page = page.replace('</svg>\n<a class="skip"',marks+'</svg>\n<a class="skip"',1)
    page = page.replace('href="#listen"><span data-en="Skip to music">跳至试听','href="#play-take"><span data-en="Skip to demo">跳至试听')
    nav = '<a href="#products">'+tr(["全部产品","All apps"])+'<sup>9</sup></a><a href="#story">'+tr(["创作手记","Journal"])+'</a>'
    page = page[:page.index('    <a href="/#studio">')] + nav +page[page.index('    <a href="#listen">'):]
    page = page[:page.index('  <section class="wrap family"')]+opening()+dock()+journal()+page[page.index('  <section id="listen"'):]
    page = page.replace("</main>", "</main>"+sheets())
    page = page.replace('<body>', '<body><div class="film" aria-hidden="true"><img data-local="room" alt=""></div>')
    art = V6["assets"]()
    art.update({key:BASE['uri'](HERE/(key+'.webp')) for key in ('cover','room')})
    page = page.replace('const assets={', 'const assets='+json.dumps(art)[:-1]+',',1)
    page = page.replace('Bunla · 编曲、混音与乐器演奏','Bunla · 夜航｜一首歌的创作手记').replace('Bunla · Arrange, mix and play','Bunla · Night Crossing — Studio Journal')
    page = page.replace('</script></body>',read('night.js')+'\n</script></body>')
    assert page.count('data-app="') == len(APPS) == 9
    assert [name for ch in CHAPTERS for name in ch["apps"]] == ORDER
    out.mkdir(exist_ok=True,parents=True)
    (out/'Bunla.html').write_text(page)


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('output',type=Path)
    build(cli.parse_args().output)
