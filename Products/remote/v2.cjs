// Local WebRTC control path with a fake, manually armed Studio. No microphone.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const path = require('node:path')

async function exercise() {
  const browser = await chromium.launch({channel:'chrome',args:['--mute-audio']})
  try {
    const ctx = await browser.newContext({hasTouch:true})
    ctx.setDefaultTimeout(8500)
    const host=await ctx.newPage(), phone=await ctx.newPage()
    const errors=[]
    for (const p of [host,phone]) p.on('pageerror',err=>errors.push(err.message))
    await host.addInitScript(()=>{
      window.ops=[]
      Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia(){throw Error('Unexpected mic')}}})
      window.webkit={messageHandlers:{studioCapture:{postMessage({op,permit}){
        ops.push([op,permit])
        if(op==='start') setTimeout(()=>setStudioState('rec',permit,0),20)
        if(op==='stop'||op==='cancel') setTimeout(()=>setStudioState('idle','',0),20)
      }}}}
    })
    const url=pathToFileURL(path.resolve(process.argv[2])).href
    await host.goto(url)
    await phone.setViewportSize({width:390,height:810})
    await phone.goto(url+'#control')
    const wait = async (selector,text)=>phone.waitForFunction(([s,t])=>document.querySelector(s).textContent.includes(t),[selector,text])
    await host.click('#remInvite')
    await host.waitForSelector('#remShare')
    await phone.tap('#remLink')
    await phone.fill('#remSignal',await host.inputValue('#remShare'))
    await phone.tap('#remAccept')
    await phone.waitForSelector('#remShare')
    await host.fill('#remSignal',await phone.inputValue('#remShare'))
    await host.click('#remAccept')
    await host.click('#remAllow')
    await wait('#remTake','未授权')
    assert(await phone.isDisabled('#remTransport'))
    const arm = async permit=>{
      await host.evaluate(id=>window.setStudioState('ready',id,0),permit)
      await wait('#remTransportCaption','倒数开录')
      await phone.tap('#remTransport')
      await wait('#remTransportCaption','取消倒数')
    }
    await arm('take-1')
    await phone.tap('#remTransport')
    await wait('#remTake','未授权')
    await arm('take-2')
    await wait('#remTransportCaption','停止')
    await phone.tap('#remFlag')
    await wait('#remPosition','1 个标记')
    await phone.tap('#remTransport')
    await wait('#remTake','未授权')
    await arm('take-3')
    await wait('#remTransportCaption','停止')
    await phone.tap('#remLink')
    await host.waitForFunction(()=>ops.at(-1)?.[0]==='drop')
    assert(await host.isDisabled('#remLink'))
    assert.deepEqual(await host.evaluate(()=>ops),[
      ['paired',''],['cancel','take-1'],['start','take-2'],['flag','take-2'],
      ['stop','take-2'],['start','take-3'],['drop','take-3'],
    ])
    assert.deepEqual(errors,[])
    console.log('PASS Studio bridge · paired, explicit arm, cancel, flag, stop, disconnect without stop')
  } finally { await browser.close() }
}
exercise().catch(e=>{ console.error(e);process.exitCode=1 })
