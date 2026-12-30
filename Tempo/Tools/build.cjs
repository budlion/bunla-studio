'use strict'
// Produce a self-contained offline file without opening inline script execution.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const web = path.resolve(__dirname, '../Web')
const output = path.resolve(process.argv[2] || path.join(__dirname, '../build/Bunla-Tempo.html'))
const read = (name) => fs.readFileSync(path.join(web, name), 'utf8')
const binary = (name, type) =>
  `data:${type};base64,${fs.readFileSync(path.join(web, name)).toString('base64')}`
const art = Object.fromEntries(
  ['classic.png', 'pocket.png', 'fader.png', 'bunny.png', 'badges.png'].map((n) => [
    n,
    binary(n, 'image/png'),
  ]),
)
// Large CSS custom properties can be truncated. Use ordinary image rules.
const init = `globalThis.TempoArt=${JSON.stringify(art)};
{
const styles=document.createElement("style")
styles.textContent=[".medal:badges"].map(pair=>{
  const [cls,file] = pair.split(":")
  return cls+"{background-image:url("+TempoArt[file+".png"]+")}"
}).join("")
document.head.append(styles)
}`
const doc = read('index.html')
  .replace('href="icon.png"', 'href="' + binary('icon.png', 'image/png') + '"')
  .replace('</head>', () => '<!--\n' + read('jakarta-OFL.txt') + '\n-->\n</head>')
const styles = doc.replace(/<link rel="stylesheet" href="([^"]+)"\s*\/?>/g, (_, sheet) => {
  const css = read(sheet).replace(/url\(([^)]+)\)/g, (_, name) => {
    const file = name.replaceAll(/['"]/g, '')
    if (file.endsWith('.woff2')) return `url(${binary(file, 'font/woff2')})`
    if (!art[file]) throw Error(`Unexpected reference ${name}`)
    return 'none'
  })
  return `<style>${css}</style>`
})
const hashes = []
function script(source) {
  if (/<\/script/i.test(source)) throw Error('Embedded script terminator')
  hashes.push(`'sha256-${crypto.createHash('sha256').update(source).digest('base64')}'`)
  return `<script>${source}</script>`
}
const html = styles.replace(
  /<script src="([^"]+)"><\/script>/g,
  (_, name) => (hashes.length ? '' : script(init)) + script(read(name)),
)
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, html.replace("script-src 'self' blob:", `script-src blob: ${hashes.join(' ')}`))
console.log(`Created ${output}`)
