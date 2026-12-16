// Exercise a local, offline build without interacting with the desktop.
import {launchBrowser} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const browser=await launchBrowser()
try{
  for(const [width,height,id] of [[1280,820,14],[390,844,16],[320,640,14]]){
    const mobile=width<600
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,serviceWorkers:'block',reducedMotion:'reduce'})
    page.setDefaultTimeout(16000)
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    await page.route(/https?:.*/,r=>{errors.push(r.request().url());return r.abort()})
    const by=test=>page.getByTestId(test)
    const hit=async name=>mobile?by(name).tap():by(name).click()
    const canvas=by('legacy-scene'),game=by('legacy-game'),panel=by('life-panel')
    const save=async state=>{
      await page.screenshot({path:'tmp/living-'+width+'-'+state+'.jpg',quality:92})
      const excess=await game.evaluate(el=>Math.max(el.scrollWidth-el.clientWidth,...[...el.querySelectorAll('.lcResidents,.lcTop,.lcWrap')].map(e=>e.scrollWidth-e.clientWidth)))
      assert.ok(excess<=1,state+' overflow '+excess)
    }
    await page.goto(pathToFileURL('tmp/Aurora/Pulse-Aurora.html').href+'#'+id)
    const draft=width===320
    await page.locator('.actions button').nth(draft?0:1).click()
    await canvas.waitFor()
    if(draft)await by('legacy-code').fill('print("проверка")')
    await hit('city-life')
    await panel.waitFor()
    await hit('life-speed-0')
    const t=await canvas.getAttribute('data-life-time')
    const name=await by('life-name').innerText()
    await save('door')
    await page.waitForTimeout(300)
    assert.equal(await canvas.getAttribute('data-life-time'),t)
    await hit('life-speed-4')
    const phases=new Set()
    const start=Date.now()
    while(Date.now()-start<26000){
      const phase=await panel.getAttribute('data-phase')
      if(!phases.has(phase)){
        phases.add(phase)
        if(['waiting','aboard','queue'].includes(phase))await save(phase)
      }
      if(phase==='inside'||draft&&phase==='waiting')break
      await page.waitForTimeout(65)
    }
    console.log(width,name,[...phases],await panel.getAttribute('data-arrivals'),errors)
    if(!draft)assert.ok(phases.has('aboard')&&phases.has('inside'))
    await hit('life-speed-1')
    await hit('life-stop-0')
    await by('life-center').waitFor()
    await hit('life-invite')
    await by('life-guest').waitFor()
    assert.ok(Number(await by('life-meeting').getAttribute('data-count'))>0)
    await save('street')
    await hit('life-guest')
    await by('life-center').waitFor({state:'hidden'})
    await hit('life-stop-1')
    await hit('life-center')
    await hit('life-next')
    assert.notEqual(await by('life-name').innerText(),name)
    await hit('city-expand')
    await save('full')
    await hit('city-expand')
    await hit('life-exit')
    await by('city-life').waitFor()
    if(draft)assert.equal(await by('legacy-code').inputValue(),'print("проверка")')
    if(!mobile)await by('city-bus-status').waitFor()
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
