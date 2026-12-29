'use strict'
const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const {pathToFileURL} = require('node:url')
const {resolve} = require('node:path')
const dir = process.env.O || __dirname
async function run(){
  const browser = await chromium.launch({channel:'chrome',args:['--mute-audio','--disable-audio-output']})
  try{
    const p=await browser.newPage({reducedMotion:'reduce',locale:'zh-CN'})
    p.setDefaultTimeout(3500)
    const errors=[]
    p.on('pageerror', e=>errors.push(e.message.slice(0,120)))
    p.on('console', m=>{if(m.type()==='error')errors.push(m.text().slice(0,100))})
    await p.route(/^https?:/,r=>{errors.push('unexpected network');return r.abort()})
    await p.goto(pathToFileURL(resolve(dir,'Bunla.html')).href)
    const idle=()=>p.evaluate(async()=>{
      await document.fonts.ready
      await Promise.all([...document.images].filter(i=>i.src).map(i=>i.decode()))
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    })
    const snap=async(name,fullPage=false)=>{
      await idle()
      await p.screenshot({path:resolve(dir,name+'.png'),fullPage,animations:'disabled'})
    }
    const resize=async(width,height)=>{await p.setViewportSize({width,height});await p.evaluate(()=>scrollTo(0,0))}
    await resize(1440,960)
    await snap('Desktop')
    if(errors.length)throw new Error(errors.join(' '))
    await snap('Home-ZH',true)
    await resize(390,844)
    await snap('Phone')
    await snap('Mobile-ZH',true)
    await p.locator('#menu').click()
    await snap('Menu')
    await p.keyboard.press('Escape')
    await resize(820,1180)
    await snap('Tablet')
    await resize(1320,855)
    for(const [sel,name] of [['#products','Products'],['#score','Score'],['#future','New']]){
      await p.locator(sel).evaluate(el=>el.scrollIntoView({block:'center'}))
      await snap(name)
    }
    for (const name of ['Audio','Play','Studio']){
      await p.locator('#p'+name).click()
      await p.locator('#products').evaluate(el=>el.scrollIntoView({block:'center'}))
      if(name!=='Studio')await snap(name)
    }
    await p.locator('#lang').click()
    await resize(1440,960)
    await snap('Desktop-EN')
    await snap('Home-EN',true)
    await resize(390,844)
    await snap('Mobile-EN',true)
    await resize(1180,820)
    await p.locator('[data-mode=line]').click()
    await p.locator('#score').evaluate(el=>el.scrollIntoView({block:'center'}))
    await snap('Playhead')
    await p.locator('#lang').click()
    await require('./verify.cjs')(p)
    assert.deepEqual(errors,[])
    console.log('PASS desktop, phone, tablet, both languages, keyboard, 3 tabs, 6 previews, dialog, offline')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(String(e.stack||e).slice(0,650));process.exitCode=1})
