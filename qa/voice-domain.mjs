import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'

// Intercept all traffic to a secure test origin. No real DNS, microphone or speech provider.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
const local = new URL(process.env.PULSE_URL)
assert.equal(local.hostname,'127.0.0.1')
const browser = await launchBrowser()
try {
  const c = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
  const page = await c.newPage()
  page.setDefaultTimeout(7500)
  let uploaded=0, checks=0, available=true
  await c.route('**/*',async route=>{
    const r=route.request()
    const u=new URL(r.url())
    if(u.hostname!=='voice.test')return route.abort()
    if(u.pathname==='/api/v1/voice/status'){
      checks++
      return route.fulfill({json:{available,engine:'gigaam-v4'}})
    }
    if(u.pathname==='/api/v1/voice/transcribe'){
      assert.equal(u.protocol,'https:')
      assert.ok(r.postDataBuffer().length>=8000)
      uploaded++
      return route.fulfill({json:{text:'Пример ответа',engine:'gigaam-v4'}})
    }
    const response=await route.fetch({url:local.origin+u.pathname+u.search,maxRedirects:0})
    return route.fulfill({response})
  })
  await page.addInitScript(()=>{
    window.voiceChecks={microphone:0,browser:0}
    Object.defineProperty(window,'SpeechRecognition',{value:class{
      start(){window.voiceChecks.browser++}
      abort(){}
    }})
    if(navigator.mediaDevices)Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
      window.voiceChecks.microphone++
      const ctx=new AudioContext()
      window.ctx=ctx
      await ctx.resume()
      const dest=ctx.createMediaStreamDestination()
      const oscillator=ctx.createOscillator()
      oscillator.connect(dest)
      oscillator.start()
      return dest.stream
    }})
  })
  const mic=page.getByTestId('voice')
  const consent=page.getByTestId('voice-allow')
  const notice=page.getByTestId('voice-notice')
  async function open(protocol){
    await page.goto(protocol+'://voice.test/')
    await page.getByTestId('demo').click()
    await page.getByTestId('next').click()
    await mic.click()
  }
  await open('http')
  await notice.getByText(/HTTPS/).waitFor()
  assert.equal(await consent.count(),0)
  await open('https')
  await consent.waitFor()
  assert.equal(checks,0)
  assert.equal(uploaded,0)
  assert.equal(await page.evaluate(()=>window.voiceChecks.microphone),0)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
  await notice.getByText('Отмена').click()
  await mic.click()
  await consent.click()
  await page.getByRole('button',{name:'Остановить запись'}).waitFor()
  await page.waitForTimeout(1000)
  await mic.click()
  await page.waitForFunction(()=>document.querySelector('[name=answer]').value.includes('Пример ответа'))
  await page.evaluate(()=>window.ctx.close())
  assert.equal(uploaded,1)
  available=false
  await mic.click()
  await consent.click()
  await notice.getByText(/поставщику/).waitFor()
  assert.equal(checks,2)
  assert.deepEqual(await page.evaluate(()=>window.voiceChecks),{microphone:1,browser:0})
  assert.equal(uploaded,1)
  console.log('PASS HTTPS dictation, explicit consent per recording, no automatic browser fallback, HTTP blocked')
} finally {
  await browser.close()
}
