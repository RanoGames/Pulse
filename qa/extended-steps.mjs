// node qa/isolated.mjs extended-steps
import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const browser=await launchBrowser()
try{
 const page=await browser.newPage({viewport:{width:1366,height:900},locale:'ru-RU',serviceWorkers:'block',reducedMotion:'reduce'})
 page.setDefaultTimeout(15000)
 await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin||r.request().url().startsWith('data:')?r.continue():r.abort())
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const by=id=>page.getByTestId(id)
 const hit=async el=>{if(typeof el==='string')el=by(el);await el.waitFor();await el.evaluate(n=>n.click())}
 const journey=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey)
 const count=async n=>page.waitForFunction(n=>document.querySelectorAll('.gStep .gCheck').length===n,n)
 const checks=page.locator('.gStep .gCheck')
 await page.goto(url.href)
 await hit('stage-student')
 await hit(page.getByRole('combobox'))
 await hit(page.getByRole('option').nth(1))
 await page.locator('[name=area]').fill('Бизнес-информатика')
 await hit('adult')
 await hit('next')
 for(let i=0;i<8;i++){
   await page.locator('[data-testid="review"],[data-testid="example"]:not(:disabled)').first().waitFor()
   if(await by('review').count())break
   const [r]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&r.url().startsWith(url.href+'api/')),hit(by('example').first())])
   await r.finished()
 }
 await hit('match-5')
 await hit('confirm')
 await hit(by('choose').first())
 await count(10)
 const first=await journey()
 assert.equal(first.plan.stepLimit,10)
 assert.ok(first.plan.tracks.every(t=>t.steps.length===10))
 for(let n=0;n<10;n++){
   const control=checks.nth(n)
   await hit(control)
   await page.waitForFunction(n=>document.querySelectorAll('.gCheck[aria-checked=true]').length===n,n+1)
 }
 const pins=async()=>assert.deepEqual(await by('planet-pin').evaluateAll(nodes=>nodes.map(el=>el.dataset.place)),[
   'moon','moon','moon','earth','earth','earth','earth','earth','earth','earth'])
 await pins()
 await page.reload()
 await count(10)
 await pins()
 await hit('all-roles')
 await hit('path-add')
 await by('path-search').fill('Python')
 await hit(page.locator('[data-testid="path-start"][data-direction="14"]'))
 await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey.selected==='14')
 await count(10)
 const multiple=await journey()
 assert.equal(multiple.done[first.selected].length,10)
 assert.equal(multiple.plan.tracks.find(t=>t.id==='14').steps.length,10)
 assert.equal(await page.locator('.gCheck[aria-checked=true]').count(),0)
 // Old clients never sent a length preference. Preserve their signed state.
 const response=await page.request.post(new URL('/api/v1/plan',url).href,{
   data:{minor:false,answers:[{id:'interest',text:'Анализ данных и дизайн интерфейсов'}]}})
 assert.equal(response.status(),200)
 const plan=await response.json()
 const track=plan.tracks[0]
 assert.equal(track.steps.length,3)
 const selected=track.id,marks=[track.steps[1].id]
 await page.evaluate(journey=>{
   const key='pulse.gallery.v1'
   sessionStorage.setItem(key,JSON.stringify({...JSON.parse(sessionStorage.getItem(key)),journey}))
 },{plan,selected,done:{[selected]:marks},played:{}})
 await page.setViewportSize({width:390,height:844})
 await page.reload()
 await count(3)
 await hit('extend-plan')
 await count(10)
 assert.deepEqual((await journey()).done[selected],marks)
 assert.equal(await checks.nth(1).getAttribute('aria-checked'),'true')
 assert.deepEqual(errors,[])
 console.log('PASS student interview, 10 steps, 3 satellite and 7 planet markers, reload, Python, mobile upgrade')
}finally{await browser.close()}
