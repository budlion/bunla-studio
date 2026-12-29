// node test.cjs /path/to/Remote.html — all media is synthetic and never routed to a speaker.
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
async function exercise() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--disable-audio-output'] })
  const errors = []
  try {
    const context = await browser.newContext({ hasTouch: true, acceptDownloads: true })
    await context.addInitScript(() => {
      window.fixture = { asked: 0, tracks: [], deny: false }
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: async () => {
            fixture.asked++
            if (fixture.deny) throw new Error()
            const ctx = new AudioContext(),
              sink = ctx.createMediaStreamDestination(),
              signal = ctx.createOscillator()
            signal.connect(sink)
            signal.start()
            fixture.tracks.push(...sink.stream.getTracks())
            return sink.stream
          },
        },
      })
    })
    context.setDefaultTimeout(5000)
    context.on('page', (p) => {
      p.on('pageerror', (e) => {
        errors.push(e.message)
        console.log(e.message)
      })
      p.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text().slice(0, 100))
      })
      p.on('dialog', (d) => d.accept())
    })
    const host = await context.newPage()
    await host.goto(pathToFileURL(process.argv[2]).href)
    const waitText = (page, sel, text) =>
      page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [sel, text])
    const verify = async (page) => {
      assert.deepEqual(errors, [])
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    }
    for (const width of [320, 390, 820, 1180]) {
      await host.setViewportSize({ width, height: 850 })
      await verify(host)
    }
    assert.equal(await host.evaluate(() => fixture.asked), 0)
    await host.evaluate(() => (fixture.deny = true))
    await host.click('#remTransport')
    await waitText(host, '#remNotice', '未获得')
    await host.evaluate(() => (fixture.deny = false))
    await host.click('#remLink')
    const waiting = context.waitForEvent('page')
    await host.click('#remTab')
    const phone = await waiting
    await phone.setViewportSize({ width: 390, height: 844 })
    await host.waitForSelector('#remAllow')
    assert(await phone.isDisabled('#remTransport'))
    await host.click('#remAllow')
    await waitText(phone, '#remStatus', '已连接')
    console.log('paired after host approval')
    await verify(phone)
    await host.click('#remTransport')
    await waitText(phone, '#remTransportCaption', '倒数开录')
    await phone.tap('#remTransport')
    await waitText(phone, '#remTransportCaption', '取消倒数')
    await phone.tap('#remTransport')
    await waitText(host, '#remHostState', '麦克风已关闭')
    assert(await host.evaluate(() => fixture.tracks.every((t) => t.readyState === 'ended')))
    assert.equal(await host.locator('audio').count(), 0)
    await host.click('#remTransport')
    await waitText(phone, '#remTransportCaption', '倒数开录')
    await phone.tap('#remTransport')
    await waitText(phone, '#remTransportCaption', '停止')
    await phone.tap('#remFlag')
    await waitText(host, '#remCount', '1 个标记')
    await phone.tap('#remQuickUndo')
    await waitText(host, '#remCount', '0 个标记')
    await phone.tap('#remFlag')
    await waitText(host, '#remCount', '1 个标记')
    await phone.tap('#remLink')
    await waitText(phone, '#remTake', '状态未知')
    await phone.tap('#remTransport')
    await waitText(phone, '#remNotice', '未发送')
    assert(await phone.isDisabled('#remFlag'))
    await host.waitForTimeout(400)
    assert.equal(await host.innerText('#remHostState'), '录音中')
    assert.equal(await phone.evaluate(() => fixture.asked), 0)
    console.log('count, cancel, flag, undo, disconnect OK')
    async function pair() {
      await host.click('#remLink')
      await host.click('#remInvite')
      await host.waitForSelector('#remShare', { timeout: 15000 })
      await phone.tap('#remLink')
      await phone.fill('#remSignal', await host.inputValue('#remShare'))
      await phone.tap('#remAccept')
      await phone.waitForSelector('#remShare', { timeout: 15000 })
      await host.fill('#remSignal', await phone.inputValue('#remShare'))
      await host.click('#remAccept')
      await host.waitForSelector('#remAllow', { timeout: 12000 })
      assert.match(await host.innerText('#remPairInfo'), /[A-F0-9]{8} · [A-F0-9]{8}/)
      await host.click('#remAllow')
    }
    if (process.argv.includes('--rtc')) {
      await pair()
      await phone.waitForSelector('#remConfirm')
      assert.equal(await host.innerText('#remHostState'), '录音中')
      await phone.tap('#remConfirm')
      console.log('WebRTC explicit reconfirm OK')
    } else await host.click('#remTransport')
    await host.waitForSelector('#remFiles audio')
    assert(await host.evaluate(() => fixture.tracks.every((t) => t.readyState === 'ended')))
    for (const link of await host.locator('#remFiles a').all()) {
      const [download] = await Promise.all([host.waitForEvent('download'), link.click()])
      const data = []
      for await (const chunk of await download.createReadStream()) data.push(chunk)
      const bytes = Buffer.concat(data)
      if (download.suggestedFilename().endsWith('.json')) assert.equal(JSON.parse(bytes).markers.length, 1)
      else assert(bytes.length > 100)
      await download.delete()
    }
    await verify(host)
    console.log('audio and markers downloaded, mic released')
    if (process.argv.includes('--rtc')) {
      await host.click('#remTransport')
      await host.click('#remTransport')
      await waitText(phone, '#remTransportCaption', '取消倒数')
      await phone.tap('#remLink')
      await phone.tap('#remTransport')
      await waitText(phone, '#remNotice', '未发送')
      await host.click('#remTransport')
      await host.click('#remTransport')
      await host.click('#remTransport')
      await waitText(host, '#remHostState', '录音中')
      await pair()
      await waitText(phone, '#remNotice', '旧请求已失效')
      assert.equal(await host.innerText('#remHostState'), '录音中')
      assert.equal(await phone.locator('#remConfirm:visible').count(), 0)
      await phone.tap('#remTransport')
      await waitText(host, '#remHostState', '麦克风已关闭')
      await verify(phone)
      console.log('Stale intent discarded on different take')
    }
  } finally {
    await browser.close()
  }
}
exercise().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
