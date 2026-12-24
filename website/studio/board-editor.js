// SPDX-License-Identifier: Apache-2.0
// Shared board surface. Shadow DOM keeps the hosts' lessons, instrument
// gestures, translations and CSS out of the editor without another WebView.
;(() => {
  'use strict'
  const { validate, maxBytes, decode, blank, insert, remove, wire, inspect, catalog, ranges, layout } =
    globalThis.BunlaBoard
  const css = `
:host{position:fixed;z-index:9998;top:calc(10px + env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right));margin:auto;max-width:1420px;color:#f9f8ff;background:#292748;border:1px solid #656080;box-shadow:0 20px 42px #09071c88;border-radius:18px;font:13px/1.25 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;letter-spacing:normal;text-align:left;display:flex;flex-direction:column;overflow:hidden;max-height:calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom));color-scheme:dark}
:host([desktop]){top:48px;max-height:calc(100dvh - 60px)}
*{box-sizing:border-box}button,input,select{font:inherit;color:inherit;min-height:34px;min-width:0}
button,select,input:not([type=range]){background:#454267;border:1px solid #ffffff1e;border-radius:10px;font-weight:600;padding:6px 10px;white-space:nowrap}
button,select{cursor:pointer}button:hover,select:hover{background-color:#575482}
button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #ffdb83;outline-offset:-2px}button:disabled{cursor:default;opacity:.44}
button[aria-pressed=true],.primary{color:#19172e;background:#8cf2d5}.primary:hover{background:#b3ffe9}
[hidden]{display:none!important}.row,header,footer,.options,.detail{display:flex;align-items:center;gap:7px}
header,footer,.options{padding:9px 12px;flex:none;overflow-x:auto}header{background:linear-gradient(108deg,#39365e,#2c284f);border-bottom:1px solid #ffffff18}
header strong{max-width:29vw;min-width:94px;flex:1;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}strong small{display:block;color:#8cf2d5;font-size:11px}
.grow{flex:1}.round{border-radius:50%;width:34px;height:34px;font-size:18px;padding:0;flex:none}select{max-width:165px}input[type=range]{accent-color:#92f3d8;width:100%;flex:1;min-width:75px}
.options{border-bottom:1px solid #ffffff22;flex-wrap:wrap}.options input{flex:1;min-width:125px}
main{overflow:auto;overscroll-behavior:contain;background:radial-gradient(#625d8a50 .9px,transparent 1px) center / 20px 20px,#201f40;position:relative;height:clamp(196px,37vh,345px);min-height:90px}
#world{position:relative;overflow:hidden}#canvas{position:absolute;left:0;top:0;transform-origin:top left}svg{position:absolute;overflow:visible;pointer-events:none}
.terminal,.unit{position:absolute;display:flex;justify-content:center;align-items:center}
.terminal{
  --lamp:#88ffe0;--screw:radial-gradient(circle,#212529 1px,#d8ddda 1.7px,#101619 3px,transparent 3.5px);
  width:100px;height:86px;flex-direction:column;gap:5px;border-radius:10px;
  background:var(--screw) 6px 6px/8px 8px no-repeat,var(--screw) right 6px top 6px/8px 8px no-repeat,
    repeating-linear-gradient(#fff1 0 1px,transparent 1px 3px),linear-gradient(145deg,#397070,#133639 80%);
  box-shadow:inset 0 1px 2px #fffc,inset 0 -2px 2px #0006,0 4px #11191c,0 9px 12px #09071cb3;
  color:#fff9e9;font-weight:800;font-size:14px;text-shadow:0 1px 2px #000;
}
.terminal:after{content:"";position:absolute;right:10px;bottom:12px;width:6px;height:6px;border-radius:50%;
  background:radial-gradient(circle at 40% 32%,white,var(--lamp) 55%,#171c22);box-shadow:0 0 0 1px #15171d,0 0 6px var(--lamp)}
.terminal[data-linked=false]:after{background:#141a1c;box-shadow:0 0 0 1px #ffffff38}
.terminal:before{content:"";width:46px;height:46px;
  clip-path:polygon(25% 6%,75% 6%,100% 50%,75% 94%,25% 94%,0 50%);
  background:radial-gradient(circle,#05070b 7px,#372d22 9px,#ffc876 10px,#785431 11px,#070e12 12px,#fff9 13px,transparent 14px),
    conic-gradient(#fdfdfa,#92989f,#faf9f3,#676b71,#d7dee4,#989c9f,#fdfdfa)}
.terminal.monitor{--lamp:#ff9cb5;background:radial-gradient(#05070a9c 1px,transparent 1.2px) 0 0/4px 4px,linear-gradient(145deg,#514d4e,#232226 75%)}
.terminal.monitor:before{clip-path:none;border-radius:50%;box-shadow:0 1px 1px #fff5,0 -1px 2px #000;
  background:radial-gradient(circle at 45% 44%,#827971,transparent 6px),
    radial-gradient(circle,#262529 6px,#0a090c 7px,#49454a 15px,#111217 16px,#373739 18px,#0a0a0d 20px,#bd9463 21px,#141518 22px)}
.unit{--case:#b9d3df;--ink:#28212d;color:var(--ink);border-radius:12px;background:linear-gradient(145deg,#ffffff55,transparent 28%,#0001 60%,#0003),var(--case);border:2px solid #ffffff7a;border-right-color:#1113;border-bottom-color:#1114;box-shadow:inset 2px 2px 3px #fff7,inset -2px -2px 4px #1113,0 6px 0 color-mix(in srgb,var(--case),black 40%),0 13px 18px #050411ac;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}
.unit:before,.unit:after{content:"";position:absolute;top:8px;width:6px;height:6px;background:linear-gradient(45deg,#fefeff,#4f4f50 39%,#212126 53%,silver 56%,#555);border-radius:50%;box-shadow:0 1px 1px #fff9,1px -1px 1px #000a}
.unit:before{left:8px}.unit:after{right:8px}
.unit.selected{outline:2px solid #83edd0;outline-offset:4px}
.fuzz{--case:#af3d55;--ink:#fff2db;border-radius:50%}.fuzz:before,.fuzz:after{display:none}
.overdrive{--case:#227458;--ink:#fff2db}.distortion{--case:#f6893a}.wah,.gate{--case:#38373d;--ink:#fff2db}.wah{border-radius:24px}
.compressor{--case:#e8a470}.eq{--case:#344252;--ink:#ffefce}.amp{--case:#212026;--ink:#1a1418;border:4px solid #15151b;box-shadow:0 0 0 2px silver,0 10px 15px #0c0818}
.chorus{--case:#81ccbb}.flanger{--case:#315891;--ink:#ffefce}.tremolo{--case:#ecd5ae}.reverb{--case:#623f80;--ink:#ffefce}.blend{--case:#87e0c9}
.controls{position:absolute;top:14px;left:5px;right:5px;display:flex;align-items:flex-start;justify-content:space-evenly}
.unit em{position:absolute;top:48%;font-size:18px;font-weight:900;letter-spacing:.04em;text-transform:uppercase;font-style:normal;text-shadow:0 1px 1px #0003}
.unit small{position:absolute;bottom:8px;font:bold 9px monospace;letter-spacing:2px}.overdrive em{width:93%;text-align:center;color:#17151c;background:linear-gradient(#ded5c0,#a3988b,#e9dec5);box-shadow:0 3px 4px #0005;padding:4px;border-radius:5px}
.fuzz em,.reverb em,.tremolo em{font:italic 900 22px Georgia,serif}.fuzz em{top:50%}
.fuzz .controls{top:15%}.distortion .controls,.amp .controls{background:#262327;border:1px solid #111;box-shadow:0 1px 1px #fff9,inset 0 1px 4px #020203;border-radius:6px;padding:3px 0;color:white;top:7px}
.amp .controls{color:#171415;background:linear-gradient(#e5cb90,#ae8542,#e6c884);padding-right:43px}.amp em{display:flex;align-items:center;justify-content:center;bottom:7px;top:49%;left:6px;right:6px;background:repeating-linear-gradient(45deg,#b9a47e88 0 2px,#47382a77 2px 5px),repeating-linear-gradient(-45deg,#977e5c 0 2px,#514334 2px 5px);color:#fff1cf;border:4px solid #100c08;border-radius:4px;font:italic bold 24px Georgia,serif;text-transform:none;text-shadow:0 2px 3px black}
.amp:before{width:100px;height:10px;top:-15px;left:calc(50% - 50px);background:linear-gradient(#555,#15151b);border-radius:4px}
.amp:after{display:none}.wah em,.distortion em{top:36%}
.chorus,.delay,.flanger,.tremolo,.reverb,.overdrive{background-image:linear-gradient(140deg,#ffffff44,transparent 44%,#0002),repeating-radial-gradient(ellipse 40% 22% at 50% 78%,transparent 0 6px,#ffffff44 7px,transparent 8px 10px);background-size:100% 100%,100% 81%;background-position:bottom;background-repeat:no-repeat}
.switch,.switch:hover{padding:0;position:absolute;bottom:24px;width:44px;height:44px;border-radius:50%;border:4px solid #222127;background:radial-gradient(#fff1 40%,#101016aa 47%,transparent 53%,#fff2 62%,#111b),conic-gradient(#8b888f,#fff,#76727f,#fff,#868491,#fff,#8b888f);box-shadow:0 3px 4px #0005}
.switch:active{transform:translateY(2px)}
.switch:before{position:absolute;content:"";left:calc(50% - 5px);top:-23px;width:9px;height:9px;border-radius:50%;background:#542128;border:1px solid #2c1c1c}
.switch.on:before{background:radial-gradient(circle at 42% 38%,white 10%,#ffb553 23%,#ff1712 60%);box-shadow:0 0 9px 2px #ff2e12}
.fuzz .switch:before,.compressor .switch:before,.gate .switch:before,.blend .switch:before{top:14px;left:-37px}
.amp .switch{top:38px;right:17px;width:23px;height:35px;min-height:0;border:3px solid #130e0c;background:linear-gradient(#381110,#861810);border-radius:4px}
.amp .switch.on{background:linear-gradient(#731306,#f2401c)}.amp .switch:after{content:"O";color:white}.amp .switch.on:after{content:"I"}
.wah .switch,.distortion .switch{width:76%;height:44%;bottom:10px;border-radius:11px;background:repeating-linear-gradient(90deg,#272627 0 2px,#111 3px 5px);box-shadow:inset 0 0 10px black,0 5px 0 #111}
.distortion .switch{width:88%;background:repeating-linear-gradient(0deg,#282628 0 2px,#111 3px 5px);height:42%}
.wah .switch:after,.distortion .switch:after{content:"BUNLA";color:#e9dcc0;font-weight:900;letter-spacing:3px;padding:4px;background:#171518}
.eq em{top:54%}.blend em{top:44%}.compressor em{top:49%}
.pin,.pin:hover,.join,.join:hover{display:grid;place-items:center;position:absolute;z-index:3;padding:0;width:38px;height:38px;min-height:0;border:0;border-radius:50%;color:#fff;font-size:15px;font-weight:bold;background:radial-gradient(circle,#9efae2 0 4px,#1b1925 5px 8px,#93efd9 9px 11px,#18162e 12px,transparent 13px);touch-action:none}
.pin.pending{box-shadow:0 0 12px #77ffed;outline:2px solid #8cf2d5}.pin.empty{filter:grayscale(1)}.pin small{position:absolute;left:32px;bottom:10px;font:bold 14px system-ui}
.join,.join:hover{background:#36345c;border:2px solid #76739e;font-size:21px;width:30px;height:30px}.join:hover{border-color:#93efd9}
.detail{padding:8px 12px;border-top:1px solid #ffffff1a;overflow-x:auto;flex:none}.detail label{display:grid;grid-template-columns:auto 1fr;flex:1;min-width:120px;gap:3px 6px;align-items:center;font-weight:bold;font-size:11px}.detail output{color:#ffcf84;text-align:right}.detail input{grid-column:1/3;width:100%;min-height:18px}
footer{background:#22213d}.hint{font-size:12px;color:#cfcde5;flex:1;min-width:100px}.hint.warn{color:#ffce80}
.chorus .controls,.flanger .controls,.overdrive .controls{top:10px}
:is(.overdrive,.flanger) .dial:nth-child(2){transform:translateY(24px) scale(.86)}
:is(.tremolo,.fuzz) .dial:nth-child(2){transform:translateY(-14px) scale(.82)}
:is(.gate,.reverb) .dial:first-child,.delay .dial:first-child{transform:scale(1.1)}.gate .controls,.reverb .controls,.tremolo .controls{top:23px}
:is(.gate,.reverb) .dial:not(:first-child){margin-top:22px;transform:scale(.8)}
:is(.gate,.reverb) .dial:nth-child(2){order:-1}

.dial {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  min-width: 56px;
  min-height: 56px;
  padding: 10px 0 4px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  appearance: none;
  cursor: grab;
  user-select: none;
  touch-action: none;
  box-sizing: border-box;
}

.dial::before {
  content: "";
  position: absolute;
  top: 3px;
  left: 50%;
  width: 52px;
  height: 52px;
  transform: translateX(-50%);
  border-radius: 50%;
  pointer-events: none;
  opacity: 0.72;
  background: repeating-conic-gradient(
    from -131.2deg,
    currentColor 0 2.4deg,
    transparent 2.4deg 26deg
  );
  -webkit-mask-image:
    radial-gradient(circle, transparent 21.5px, #000 22px),
    conic-gradient(from -131.4deg, #000 0 262.8deg, transparent 0);
  -webkit-mask-composite: source-in;
  mask-image:
    radial-gradient(circle, transparent 21.5px, #000 22px),
    conic-gradient(from -131.4deg, #000 0 262.8deg, transparent 0);
  mask-composite: intersect;
}

.dial i {
  position: relative;
  display: block;
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  border-radius: 50%;
  background:
    radial-gradient(circle, transparent 11.5px, rgba(255, 255, 255, 0.45) 12.2px, rgba(0, 0, 0, 0.7) 13.2px, #0a0b0d 14px),
    repeating-radial-gradient(circle, rgba(255, 255, 255, 0.06) 0 1px, rgba(0, 0, 0, 0.05) 1px 2px),
    conic-gradient(from -35deg, #d8dde3, #8c929b 65deg, #e7ebef 145deg, #7d838c 220deg, #cfd5dc 300deg, #d8dde3);
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.88),
    0 2px 3px rgba(0, 0, 0, 0.65),
    0 6px 10px -2px rgba(0, 0, 0, 0.55),
    0 10px 14px -4px rgba(0, 0, 0, 0.35);
}

.dial i::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 50%;
  transform: rotate(var(--angle, 0deg));
  background:
    radial-gradient(circle, #060708 13.4px, rgba(255, 255, 255, 0.16) 14.5px, transparent 16.5px, rgba(0, 0, 0, 0.55) 19px),
    repeating-conic-gradient(#090a0c 0 4deg, #343942 5deg, #171a1f 7deg, #090a0c 10deg);
  -webkit-mask-image: radial-gradient(circle, transparent 13px, #000 13.8px);
  mask-image: radial-gradient(circle, transparent 13px, #000 13.8px);
}

.dial i::after {
  content: "";
  position: absolute;
  top: 5px;
  left: 50%;
  width: 2px;
  height: 10px;
  margin-left: -1px;
  border-radius: 1px;
  transform-origin: 50% 14px;
  transform: rotate(var(--angle, 0deg));
  background: #14171c;
  box-shadow:
    0 0 0 0.5px rgba(255, 255, 255, 0.35),
    inset 0 1px 1px rgba(0, 0, 0, 0.85);
}

.dial.cream i::after {
  background: #f3ead3;
  box-shadow:
    0 0 0 1px rgba(12, 14, 18, 0.65),
    0 1px 1px rgba(0, 0, 0, 0.45);
}

.dial span {
  font: 600 10px/1.1 system-ui, -apple-system, sans-serif;
  letter-spacing: 0.01em;
  text-transform: none;
  white-space: nowrap;
}

.dial:active {
  cursor: grabbing;
}

.dial:active i {
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 1px 2px rgba(0, 0, 0, 0.65),
    0 3px 6px -1px rgba(0, 0, 0, 0.5);
}

.dial:focus-visible {
  outline: 2px solid #e59a24;
  outline-offset: 2px;
}
.dial{max-width:62px}.eq .dial:before,.eq .dial i:before,.eq .dial i:after{display:none}.eq .dial i{background:repeating-linear-gradient(#a6acb5 0 1px,transparent 1px 9px);width:32px;height:80px;flex-basis:80px;box-shadow:none;border-radius:0}.eq .dial i:before{display:block;inset:-4px 11px;background:#12141f;mask:none;border-radius:4px;transform:none}.eq .dial i:after{display:block;top:var(--pos);transform:translate(-50%,-50%);width:26px;height:16px;background:linear-gradient(white,gray 40%,#111 45%,#9efae2 55%,silver 57%,white);box-shadow:0 2px 4px #111}
.detail select{max-width:134px}.detail button{flex:none}
#route{display:flex;align-items:center;gap:8px;overflow:auto;padding:6px 12px;background:#252340;flex:none}
#route small{white-space:nowrap}
#route label{display:flex;align-items:center;gap:5px;font-weight:600}
#route select{min-width:80px}
@media(pointer:coarse),(max-width:680px){
button,select,input{min-height:44px}.round{width:44px;height:44px}
header,footer,.detail{padding:6px 8px;gap:5px}
header strong{font-size:12px;min-width:82px}
header .grow{display:none}
:host{border-radius:13px;left:max(3px,env(safe-area-inset-left));right:max(3px,env(safe-area-inset-right))}
main{height:min(36dvh,316px)}.detail label{min-width:120px}.hint{font-size:11px}
}
@media(max-width:600px){.detail{flex-wrap:wrap}.detail label{min-width:100px}.detail input{min-height:24px}#nodes{max-width:106px}footer .hint{max-height:46px;overflow:auto}header .wide{display:none}}
@media(max-width:520px){
header strong{position:absolute;width:1px;min-width:0;height:1px;clip-path:inset(50%)}
header #add{flex:1;min-width:80px;max-width:none;padding:5px}
footer .hint{min-width:56px}
}
@media(max-height:560px){main{height:46dvh}.detail{flex-wrap:nowrap}.options{flex-wrap:nowrap;overflow:auto}:host{overflow:auto}header,footer{padding:3px 8px}}
:host([compact]) main,:host([compact]) #route{display:none}
`
  const dimensions = {
    gate: [182, 230],
    compressor: [256, 203],
    fuzz: [227, 227],
    amp: [264, 209],
    wah: [183, 278],
    eq: [195, 254],
    overdrive: [188, 245],
    distortion: [189, 258],
    reverb: [193, 248],
    tremolo: [197, 236],
    delay: [221, 219],
    flanger: [184, 244],
    chorus: [204, 222],
    blend: [145, 190],
  }
  function display(k, i, v) {
    if (k === 'eq') return v.toFixed(1) + ' dB'
    if (k === 'compressor')
      return [v.toFixed(1) + ' dB', v.toFixed(1) + ':1', Math.round(v) + ' ms', Math.round(v) + ' ms'][i]
    if (k === 'gate')
      return [
        Math.round(-72 + 54 * v) + ' dB',
        Math.floor(v * 150) + ' ms',
        Math.floor(20 + v * 550) + ' ms',
      ][i]
    if (k === 'blend') return 'A ' + (100 - Math.round(v * 100)) + '% · B ' + Math.round(v * 100) + '%'
    if (!i && k === 'delay') return Math.round(40 + 860 * v) + ' ms'
    if (!i && k === 'tremolo') return (0.5 + 11 * v).toFixed(1) + ' Hz'
    if (!i && ['wah', 'flanger', 'chorus'].includes(k)) return (0.08 + 4 * v * v).toFixed(2) + ' Hz'
    return Math.round(v * 100) + '%'
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
  function open({ title, zh, preset, preview, commit, current = () => true, closed = () => {} }) {
    globalThis.BunlaBoardEditor.cancel()
    const t = (en, cn) => (zh ? cn : en),
      originalFocus = document.activeElement
    let draft = preset ? validate(preset) : blank(t('My board', '我的效果板'))
    let active = draft.graph.output || 0,
      link = null,
      port = null,
      live = false,
      scale = 1,
      gesture = null
    const prev = [],
      next = []
    const host = document.createElement('section')
    host.id = 'bunla-board'
    if (globalThis.bunlaPlatform === 'mac') host.setAttribute('desktop', '')
    const root = host.attachShadow({ mode: 'open' })
    const $ = (id) => root.getElementById(id)
    const button = (id, text, label, cls = '') =>
      '<button id="' +
      id +
      '" class="' +
      cls +
      '" title="' +
      label +
      '" aria-label="' +
      label +
      '">' +
      text +
      '</button>'
    root.innerHTML =
      '<style>' +
      css +
      '</style><header><strong><small>' +
      t('Pedalboard', '效果板') +
      '</small><span id="owner"></span></strong>' +
      button('menu', '•••', t('Import, save and layout', '导入、保存与布局'), 'round') +
      button('undo', '↶', t('Undo', '撤销'), 'round') +
      button('redo', '↷', t('Redo', '重做'), 'round') +
      '<div class="grow"></div><select id="add" aria-label="' +
      t('Add pedal', '添加效果') +
      '"></select>' +
      button('compact', '⌃', t('Show or hide the board', '展开或收起效果板'), 'round') +
      button('close', '×', t('Cancel', '取消'), 'round') +
      '</header>' +
      '<div class="options" hidden id="more"><input id="name" maxlength="128" aria-label="' +
      t('Preset name', '预设名称') +
      '">' +
      button('load', t('Import', '导入'), t('Import JSON', '导入 JSON')) +
      button('save', t('Save a copy', '存为副本'), t('Save a JSON preset', '保存 JSON 预设')) +
      '<input type="file" accept=".json,application/json" id="file" hidden>' +
      button('arrange', t('Arrange', '自动布局'), t('Arrange pedals', '自动布局')) +
      button('fit', t('Fit', '适应'), t('Fit board to view', '显示完整效果板')) +
      button('smaller', '−', t('Zoom out', '缩小'), 'round') +
      button('larger', '+', t('Zoom in', '放大'), 'round') +
      button(
        'restore',
        t('Use original rack', '使用原效果链'),
        t('Return to the original rack', '还原原效果链'),
      ) +
      '</div><main id="viewport"><div id="world"><div id="canvas"></div></div></main>' +
      '<div id="route" hidden></div><div id="details" class="detail"></div>' +
      '<footer><span class="hint" role="status" id="hint"></span>' +
      button('bypass', '⏻', t('Bypass board', '整板旁通'), 'round') +
      button('listen', t('Audition', '试听'), t('Audition the draft', '试听草稿')) +
      button('apply', t('Apply', '应用'), t('Apply to this destination', '应用到当前目标'), 'primary') +
      '</footer>'
    $('owner').textContent = title
    document.body.append(host)
    host.setAttribute('role', 'region')
    host.setAttribute('aria-label', t('Pedalboard', '效果板'))
    const name = (k) => catalog[k][zh ? 1 : 0],
      labels = (k) => catalog[k][zh ? 3 : 2].split(' ')
    const label = (n) => name(n.kind) + ' ' + n.id
    const graph = () => draft.graph,
      node = (id) => graph().nodes.find((n) => n.id === id)
    const hint = (s, warn = false) => {
      $('hint').textContent = s
      $('hint').classList.toggle('warn', warn)
    }
    const errors = {
      limit: t('Limit of 16. Blend needs two free slots.', '上限 16。混合需要两个空位。'),
      cycle: t('This connection would feed back.', '连线会形成回路。'),
      incomplete: t('Connect every empty input.', '请连接所有空输入端。'),
      duplicate: t('Choose a different source for B.', 'B 路请选择不同的音源。'),
      orphan: t('Connect every pedal to the output.', '请将所有效果器接入输出。'),
      name: t('Enter a shorter, non-empty name.', '请使用简短的非空名称。'),
      size: t('Choose a board under 64 KB.', '请选择 64 KB 以内的效果板。'),
      stale: t('Destination changed. Reopen the board.', '目标已更改，请重新打开。'),
      save: t('Could not save. Original kept.', '保存失败，原设置已保留。'),
    }
    function error(e) {
      hint(
        errors[e?.message] ||
          t('Unsupported board. Current sound kept.', '不支持的效果板。当前音色已保留。'),
        true,
      )
    }
    function issue() {
      try {
        validate(draft)
      } catch (e) {
        return e
      }
      return null
    }
    function history(before) {
      if (JSON.stringify(before) === JSON.stringify(draft)) return
      prev.push(before)
      if (prev.length > 40) prev.shift()
      next.length = 0
    }
    function edit(fn, focus = false) {
      const before = structuredClone(draft)
      try {
        fn()
        inspect(graph(), true)
        history(before)
        link = port = null
        render(focus)
      } catch (e) {
        draft = before
        error(e)
      }
    }
    function signal() {
      const problem = issue()
      $('apply').disabled = $('save').disabled = !!problem
      $('listen').disabled = !!problem && !live
      $('undo').disabled = !prev.length
      $('redo').disabled = !next.length
      $('listen').setAttribute('aria-pressed', String(live))
      $('bypass').setAttribute('aria-pressed', String(draft.bypass))
      if (live && !problem) {
        try {
          if (!current()) throw Error('stale')
          preview(validate(draft))
        } catch (e) {
          live = false
          $('listen').setAttribute('aria-pressed', 'false')
          preview(null)
          error(e)
          return
        }
      }
      if (problem) {
        error(problem)
        return
      }
      if (!graph().nodes.length && !live && !draft.bypass) {
        hint(t('Add a pedal or import a preset from •••', '添加效果，或从 ••• 导入预设'))
        return
      }
      hint(
        graph().nodes.length +
          '/16 · ' +
          (draft.bypass
            ? t('Bypassed', '已旁通')
            : live
              ? t('Auditioning', '正在试听')
              : t('Draft', '草稿')),
      )
    }
    function showSourceMenu() {
      const options = $('route')
      options.replaceChildren()
      const title = document.createElement('small')
      title.textContent = t('Inputs', '输入')
      options.append(title)
      for (const key of node(active)?.kind === 'blend' ? ['a', 'b'] : active ? ['a'] : ['output']) {
        const target = node(active) || graph()
        const row = document.createElement('label'),
          sel = document.createElement('select')
        row.textContent = active ? key.toUpperCase() : t('Out', '输出')
        sel.add(new Option(t('Unplug', '断开'), -1))
        sel.add(new Option(t('Input', '输入'), 0))
        for (const n of graph().nodes) if (n.id !== active) sel.add(new Option(label(n), n.id))
        sel.value = String(target[key])
        sel.onchange = () => {
          const id = +sel.value
          sel.value = String(target[key])
          edit(() => {
            draft.graph = wire(graph(), id, active, key)
          })
        }
        row.append(sel)
        options.append(row)
      }
    }
    function setKnob(n, i, v) {
      const [lo, hi] = ranges(n.kind, i)
      n.values[i] = clamp(v, lo, hi)
      const ratio = (n.values[i] - lo) / (hi - lo)
      const dial = $('dial-' + n.id + '-' + i)
      dial.style.setProperty('--angle', ratio * 260 - 130 + 'deg')
      dial.style.setProperty('--pos', 100 - 100 * ratio + '%')
      const value = display(n.kind, i, n.values[i])
      dial.title = labels(n.kind)[i] + ' · ' + value
      dial.setAttribute('aria-label', dial.title)
      if (active === n.id) {
        $('value-' + i).textContent = value
        $('param-' + i).value = n.values[i]
      }
    }
    function inspector() {
      const n = node(active)
      const details = $('details')
      details.innerHTML =
        '<select id="nodes" aria-label="' +
        t('Select pedal', '选择效果') +
        '"></select>' +
        button('wiring', '⑂', t('Input connections', '输入接线'), 'round')
      $('nodes').add(new Option(t('Output', '输出'), 0))
      for (const p of graph().nodes) $('nodes').add(new Option(label(p), p.id))
      $('nodes').value = String(active)
      $('nodes').onchange = () => {
        active = +$('nodes').value
        render(true)
      }
      $('wiring').onclick = () => {
        $('route').hidden = !$('route').hidden
      }
      showSourceMenu()
      if (!n) return
      for (const [i, caption] of labels(n.kind).entries()) {
        const [lo, hi] = ranges(n.kind, i)
        const row = document.createElement('label')
        row.innerHTML =
          caption +
          '<output id="value-' +
          i +
          '"></output><input type="range" min="' +
          lo +
          '" max="' +
          hi +
          '" step="' +
          (hi - lo) / 1000 +
          '" id="param-' +
          i +
          '">'
        details.append(row)
        const r = $('param-' + i)
        let before = null
        r.oninput = () => {
          before ??= structuredClone(draft)
          setKnob(n, i, +r.value)
          signal()
        }
        r.onchange = () => {
          if (before) history(before)
          before = null
          signal()
        }
      }
      details.insertAdjacentHTML(
        'beforeend',
        button('delete', '−', t('Remove pedal', '删除当前效果'), 'round'),
      )
      $('delete').onclick = () =>
        edit(() => {
          draft.graph = remove(graph(), active)
          active = graph().output > 0 ? graph().output : 0
        })
    }

    const xy = (x, y) => 'left:' + x + 'px;top:' + y + 'px;'
    function render(focus = false) {
      $('name').value = draft.name
      if (!node(active)) active = 0
      const canvas = $('canvas')
      const g = graph()
      // 0 on the left is the global input, 0 as a destination is the output.
      const centers = g.nodes.map((n) => n.y + dimensions[n.kind][1] / 2)
      const mid = centers.length ? (Math.min(...centers) + Math.max(...centers)) / 2 : 145
      const outputX = Math.max(375, ...g.nodes.map((n) => n.x + dimensions[n.kind][0] + 66))
      const width = outputX + 125,
        height = Math.max(292, ...g.nodes.map((n) => n.y + dimensions[n.kind][1] + 28))
      const inputSpot = (id) => {
        const n = node(id)
        return n ? [n.x, n.y + dimensions[n.kind][1] / 2] : [outputX, mid]
      }
      function outlet(id) {
        const n = node(id)
        return n ? [n.x + dimensions[n.kind][0], inputSpot(id)[1]] : [124, mid]
      }
      const pin = (src, id, key, pt, caption = '') => {
        const has = src || (node(id) || g)[key] !== -1
        const text =
          (id ? label(node(id)) : src ? t('Input', '输入') : t('Output', '输出')) +
          ' ' +
          (src ? t('outlet', '输出端') : t('inlet ', '输入端 ') + caption)
        return (
          '<button aria-label="' +
          text +
          '" title="' +
          text +
          '" data-id="' +
          id +
          '" data-pin="' +
          key +
          '" class="pin ' +
          (src && link === id ? 'pending' : '') +
          (has ? '' : ' empty') +
          '" style="' +
          xy(pt[0] - 19, pt[1] - 19) +
          '"><small>' +
          caption +
          '</small></button>'
        )
      }
      let wires = '',
        ports = pin(true, 0, 'out', outlet(0))
      for (const n of [...g.nodes, { id: 0, output: g.output }]) {
        if (n.id) ports += pin(true, n.id, 'out', outlet(n.id))
        const split = n.kind === 'blend'
        for (const key of split ? ['a', 'b'] : n.id ? ['a'] : ['output']) {
          const [x, c] = inputSpot(n.id),
            y = c + (!split ? 0 : key === 'a' ? -47 : 47)
          ports += pin(false, n.id, key, [x, y], split ? key.toUpperCase() : '')
          if (n[key] < 0) continue
          const [sx, sy] = outlet(n[key]),
            dx = Math.max(34, (x - sx) * 0.47)
          // A dry branch that skips one or more boxes needs a visible cable
          // and an insertion button clear of the skipped controls.
          const between = g.nodes.filter(
            (u) => u.id !== n.id && u.id !== n[key] && u.x > sx && u.x + dimensions[u.kind][0] < x,
          )
          let d = 'M' + sx + ' ' + sy,
            center = (sy + y) / 2
          if (between.length) {
            center =
              key === 'b'
                ? Math.max(...between.map((u) => u.y + dimensions[u.kind][1])) + 21
                : Math.max(16, Math.min(...between.map((u) => u.y)) - 24)
            const l = sx + 52,
              r = x - 52
            d +=
              ' C' +
              l +
              ' ' +
              sy +
              ' ' +
              (l - 20) +
              ' ' +
              center +
              ' ' +
              (l + 22) +
              ' ' +
              center +
              ' H' +
              (r - 22) +
              ' C' +
              (r + 20) +
              ' ' +
              center +
              ' ' +
              r +
              ' ' +
              y +
              ' ' +
              x +
              ' ' +
              y
          } else d += ' C' + (sx + dx) + ' ' + sy + ' ' + (x - dx) + ' ' + y + ' ' + x + ' ' + y
          const color = key === 'b' ? '#ffb5cf' : split ? '#ffd682' : '#84efcf'
          wires +=
            '<path stroke="#120f2c" stroke-width="9" d="' +
            d +
            '"/><path stroke="' +
            color +
            '" stroke-width="4" d="' +
            d +
            '"/>'
          const at =
            t('Insert before ', '插入到 ') +
            (n.id ? label(n) : t('Output', '输出')) +
            (split ? ' ' + key.toUpperCase() : '')
          ports +=
            '<button title="' +
            at +
            '" aria-label="' +
            at +
            '" data-id="' +
            n.id +
            '" data-join="' +
            key +
            '" class="join" style="' +
            xy((sx + x) / 2 - 15, center - 15) +
            '">+</button>'
        }
      }
      const panel = (n) => {
        const { id, kind: k } = n,
          [w, h] = dimensions[k]
        const sw = t('Bypass ', '旁通 ') + label(n)
        const knobs = labels(k)
          .map(
            (caption, i) =>
              '<button id="dial-' +
              id +
              '-' +
              i +
              '" class="dial ' +
              (['overdrive', 'wah', 'flanger', 'tremolo'].includes(k) ? 'cream' : '') +
              '" data-i="' +
              i +
              '"><i></i><span>' +
              caption +
              '</span></button>',
          )
          .join('')
        return (
          '<div class="unit ' +
          k +
          (id === active ? ' selected' : '') +
          '" data-id="' +
          id +
          '" style="' +
          xy(n.x, n.y) +
          'width:' +
          w +
          'px;height:' +
          h +
          'px"><div class="controls">' +
          knobs +
          '</div><em>' +
          name(k) +
          '</em><button class="switch ' +
          (n.bypassed || draft.bypass ? '' : 'on') +
          '" aria-pressed="' +
          n.bypassed +
          '" aria-label="' +
          sw +
          '" title="' +
          sw +
          '"></button>' +
          (['amp', 'distortion', 'wah', 'fuzz'].includes(k) ? '' : '<small>BUNLA · ' + id + '</small>') +
          '</div>'
        )
      }
      const hasInput = g.output === 0 || g.nodes.some(n => n.a === 0 || (n.kind === 'blend' && n.b === 0))
      canvas.innerHTML =
        '<svg width="' +
        width +
        '" height="' +
        height +
        '" fill="none" aria-hidden="true">' +
        wires +
        '</svg>' +
        '<div class="terminal" data-linked="' + hasInput + '" style="' +
        xy(24, mid - 43) +
        '">' +
        t('Input', '输入') +
        '</div><div class="terminal monitor" data-linked="' + (g.output >= 0) + '" style="' +
        xy(outputX, mid - 43) +
        '">' +
        t('Output', '输出') +
        '</div>' +
        g.nodes.map(panel).join('') +
        ports
      canvas.style.cssText =
        'width:' + width + 'px;height:' + height + 'px;transform:scale(' + scale + ')'
      $('world').style.cssText =
        'width:' + Math.ceil(width * scale) + 'px;height:' + Math.ceil(height * scale) + 'px'
      inspector()
      for (const n of g.nodes) n.values.forEach((v, i) => setKnob(n, i, v))
      signal()
      if (focus) {
        const n = node(active),
          vp = $('viewport')
        const cx = n ? n.x + dimensions[n.kind][0] / 2 : outputX + 50
        vp.scrollLeft = cx * scale - vp.clientWidth / 2
        vp.scrollTop = inputSpot(active)[1] * scale - vp.clientHeight / 2
      }
    }
    function recenter() {
      graph().nodes = layout(graph().nodes, graph().output)
      for (const n of graph().nodes) {
        const [w, h] = dimensions[n.kind]
        n.x += (264 - w) / 2
        n.y += (278 - h) / 2
      }
    }
    function connect(id, key) {
      if (link === null && (node(id) || graph())[key] === -1) {
        hint(t('Select an outlet first.', '先选择输出端。'))
        return
      }
      edit(() => {
        draft.graph = wire(graph(), link === null ? -1 : link, id, key)
        active = id
      })
    }
    const canvas = $('canvas')
    canvas.onclick = (e) => {
      const button = e.target.closest('button'),
        unit = e.target.closest('.unit')
      if (button?.hasAttribute('data-join')) {
        port = [+button.dataset.id, button.dataset.join]
        $('add').focus()
        hint(t('Choose the effect to insert', '选择要插入的效果'))
        try {
          $('add').showPicker?.()
        } catch {}
        return
      }
      if (button?.dataset.pin) {
        const id = +button.dataset.id
        if (button.dataset.pin === 'out') {
          link = id === link ? null : id
          render()
          if (link !== null) hint(t('Choose an inlet', '请选择输入端'))
        } else connect(id, button.dataset.pin)
        return
      }
      if (!unit) return
      active = +unit.dataset.id
      if (button?.classList.contains('switch'))
        edit(() => {
          node(active).bypassed = !node(active).bypassed
        })
      else if (!button?.classList.contains('dial')) render()
    }
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || gesture) return
      const unit = e.target.closest('.unit'),
        dial = e.target.closest('.dial'),
        pin = e.target.closest('[data-pin="out"]')
      if (!pin && (!unit || e.target.closest('.switch'))) return
      const id = +(pin || unit).dataset.id
      if (!pin) {
        active = id
        inspector()
        for (const u of root.querySelectorAll('.unit'))
          u.classList.toggle('selected', +u.dataset.id === active)
        node(id).values.forEach((v, i) => setKnob(node(id), i, v))
      }
      gesture = {
        id,
        unit,
        dial,
        pin,
        pointer: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        before: structuredClone(draft),
        moved: false,
      }
      ;(pin || dial || unit).setPointerCapture(e.pointerId)
    }
    canvas.onpointermove = (e) => {
      const g = gesture
      if (!g || g.pointer !== e.pointerId) return
      const dx = (e.clientX - g.x) / scale,
        dy = (e.clientY - g.y) / scale
      if (!g.moved && Math.abs(dx) + Math.abs(dy) < 2) return
      g.moved = true
      if (g.pin) return
      const old = g.before.graph.nodes.find((n) => n.id === g.id),
        n = node(g.id)
      if (g.dial) {
        const i = +g.dial.dataset.i,
          [lo, hi] = ranges(n.kind, i)
        setKnob(
          n,
          i,
          old.values[i] + (((n.kind === 'eq' ? 0 : dx) - dy) * (hi - lo)) / (e.shiftKey ? 650 : 125),
        )
        signal()
      } else {
        n.x = clamp(old.x + dx, 28, 6000)
        n.y = clamp(old.y + dy, 24, 6000)
        g.unit.style.left = n.x + 'px'
        g.unit.style.top = n.y + 'px'
      }
    }
    canvas.onpointerup = (e) => {
      const g = gesture
      if (!g || g.pointer !== e.pointerId) return
      gesture = null
      if (!g.moved) return
      if (g.pin) {
        const dest = root.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pin]')
        if (dest && dest.dataset.pin !== 'out') {
          link = g.id
          connect(+dest.dataset.id, dest.dataset.pin)
        }
        return
      }
      history(g.before)
      if (!g.dial) render()
      else signal()
    }
    canvas.onpointercancel = (e) => {
      if (gesture?.pointer !== e.pointerId) return
      draft = gesture.before
      gesture = null
      render()
    }
    const listen = (on) => {
      live = on
      if (!on) preview(null)
      signal()
    }
    function finish(apply) {
      if (!host.isConnected) return
      if (apply && (!current() || commit(validate(draft)) === false)) {
        error(Error('stale'))
        return
      }
      if (!apply) preview(null)
      host.remove()
      document.removeEventListener('keydown', shortcut, true)
      globalThis.BunlaBoardEditor.cancel = () => {}
      globalThis.BunlaBoardEditor.receive = () => {}
      if (originalFocus?.isConnected) originalFocus.focus({ preventScroll: true })
      closed()
    }
    function back(from, to) {
      if (!from.length || gesture) return
      to.push(draft)
      draft = from.pop()
      link = port = null
      render(true)
    }
    function shortcut(e) {
      if (e.isComposing) return
      const field = e.composedPath()[0]
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (link !== null || port) {
          port = link = null
          render()
        } else finish(false)
        return
      }
      if (field === $('name')) {
        e.stopImmediatePropagation()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (e.shiftKey) back(next, prev)
        else back(prev, next)
        return
      }
      if (!root.contains(field)) return
      if (field.classList.contains('dial') && /^Arrow/.test(e.key)) {
        const id = +field.closest('.unit').dataset.id,
          i = +field.dataset.i,
          [lo, hi] = ranges(node(id).kind, i)
        e.preventDefault()
        e.stopImmediatePropagation()
        const before = structuredClone(draft)
        setKnob(
          node(id),
          i,
          node(id).values[i] +
            (/Up|Right/.test(e.key) ? 1 : -1) * (hi - lo) * (e.shiftKey ? 0.001 : 0.01),
        )
        history(before)
        signal()
        return
      }
      if (
        field.matches('input,select') ||
        [' ', 'Enter', 'Delete', 'Backspace'].includes(e.key) ||
        /^Arrow/.test(e.key)
      )
        e.stopImmediatePropagation()
    }
    document.addEventListener('keydown', shortcut, true)
    globalThis.BunlaBoardEditor.cancel = () => finish(false)
    $('undo').onclick = () => back(prev, next)
    $('redo').onclick = () => back(next, prev)
    $('apply').onclick = () => {
      try {
        finish(true)
      } catch (e) {
        error(e)
      }
    }
    $('close').onclick = () => finish(false)
    $('listen').onclick = () => listen(!live)
    $('menu').onclick = () => {
      $('more').hidden = !$('more').hidden
    }
    $('compact').onclick = () => {
      const mini = host.toggleAttribute('compact')
      $('compact').textContent = mini ? '⌄' : '⌃'
    }
    $('restore').onclick = () => {
      if (!current() || commit(null) === false) {
        error(Error('stale'))
        return
      }
      live = false
      finish(false)
    }
    $('arrange').onclick = () => edit(recenter, true)
    $('bypass').onclick = () =>
      edit(() => {
        draft.bypass = !draft.bypass
      })
    $('fit').onclick = () => {
      const vp = $('viewport')
      scale = Math.min(1, vp.clientWidth / canvas.offsetWidth, vp.clientHeight / canvas.offsetHeight)
      render(true)
    }
    $('larger').onclick = () => {
      scale = Math.min(1.4, scale + 0.15)
      render(true)
    }
    $('smaller').onclick = () => {
      scale = Math.max(0.15, scale - 0.15)
      render(true)
    }
    $('name').onchange = () =>
      edit(() => {
        draft.name = $('name').value
      })
    $('add').add(new Option(t('＋ Add pedal', '＋ 添加效果'), ''))
    for (const k of Object.keys(catalog)) $('add').add(new Option(name(k), k))
    $('add').onchange = () => {
      const kind = $('add').value
      $('add').value = ''
      if (!kind) return
      edit(() => {
        const [id, key] = port || [0, 'output']
        draft.graph = insert(graph(), kind, id, key)
        active = graph().nodes.at(-1).id
        recenter()
      }, true)
    }
    function imported(json) {
      if (!host.isConnected || !current()) return
      try {
        const copy = decode(json)
        listen(false)
        edit(() => {
          draft = copy
          active = copy.graph.output
        }, true)
        hint(t('Imported · audition or apply', '已导入，可试听或应用'))
      } catch (e) {
        error(e)
      }
    }
    const bridge = window.webkit?.messageHandlers?.playBoard
    $('load').onclick = () => {
      if (bridge) {
        bridge.postMessage({ action: 'import', token })
        return
      }
      $('file').click()
    }
    $('file').onchange = async () => {
      const file = $('file').files[0]
      $('file').value = ''
      if (!file) return
      try {
        if (file.size > maxBytes) throw Error('size')
        imported(await file.text())
      } catch (e) {
        error(e)
      }
    }
    const token = crypto.getRandomValues(new Uint32Array(2)).join('-')
    globalThis.BunlaBoardEditor.receive = (key, data) => {
      if (key !== token || !host.isConnected) return
      if (typeof data === 'string') imported(data)
      else if (data === false) error(Error('save'))
    }
    $('save').onclick = () => {
      try {
        const json = JSON.stringify(validate(draft))
        if (bridge) {
          bridge.postMessage({ action: 'export', token, json })
          return
        }
        const a = document.createElement('a')
        a.download = draft.name.replace(/[^\p{L}\p{N} ._-]/gu, '_') + '.bunla.json'
        a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      } catch (e) {
        error(e)
      }
    }
    render()
    if (graph().nodes.length) render(true)
  }
  globalThis.BunlaBoardEditor = { open, cancel: () => {}, receive: () => {} }
})()
