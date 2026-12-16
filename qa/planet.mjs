import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs planet')
const browser=await launchBrowser()
async function check(width,height){
 const {context,page:p,capture,checkResults}=await makeSession(browser,{width,height,mobile:width<710,name:'planet-'+width})
 const by=id=>p.getByTestId(id)
 const pins=by('planet-pin')
 const moons=p.locator('[data-place=moon]')
 const press=async el=>width<710?el.tap():el.click()
 const close=()=>p.keyboard.press('Escape')
 const progress=async (n,percent)=>{
   await by('planet-progress').getByText(percent+'% плана',{exact:true}).waitFor()
   assert.equal(await pins.count(),n)
   assert.equal(await moons.count(),3)
   assert.equal(await p.locator('[data-place=moon][data-filled]').count(),n)
   assert.equal(await p.locator('[data-place=earth]').count(),0)
   assert.equal(await p.locator('.gCheck[aria-checked=true]').count(),n)
   const steps=await p.locator('.gCheck').evaluateAll(nodes=>nodes.map((el,i)=>
     el.getAttribute('aria-checked')==='true'?String(i+1):null))
   const slots=await moons.evaluateAll(nodes=>nodes.map(el=>
     el.hasAttribute('data-filled')?el.querySelector('.pinHead')?.textContent:null))
   assert.deepEqual(slots,steps,'each step keeps its own moon, even when an earlier step is undone')
   for(const pin of await pins.all()){
     await pin.waitFor({state:'visible'})
     assert(await pin.evaluate(el=>{
       const r=el.getBoundingClientRect()
       return r.width>=44&&r.height>=44&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
     }),'Marker cannot be reached')
   }
 }
 async function checkCaption(){
   const pin=moons.first()
   const label=pin.locator('.pinText')
   const labels=p.locator('[data-place=moon] .pinText:visible')
   const checkVisible=async()=>{
     await label.waitFor({state:'visible'})
     assert.ok((await label.innerText()).trim(),'a caption must name the step')
     assert.equal(await labels.count(),1)
     await capture('caption')
   }
   if(width>=710){
     await p.mouse.move(1,1)
     assert.equal(await labels.count(),0,'only numbers before hover')
     await pin.hover()
     await checkVisible()
     await p.mouse.move(1,1)
     await label.waitFor({state:'hidden'})
   }else if(browser.browserType().name()==='chromium'){
     assert.equal(await labels.count(),0,'only numbers before touch')
     const cdp=await context.newCDPSession(p)
     const r=await pin.boundingBox()
     const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
     await touch('touchStart',[{x:r.x+r.width/2,y:r.y+r.height/2}])
     try{
       await p.waitForTimeout(650)
       await checkVisible()
     }finally{
       await touch('touchEnd',[])
       await cdp.detach()
     }
     await p.waitForTimeout(250)
     assert.equal(await by('material').count(),0,'holding a pin must not open the material')
     assert.ok(await label.isVisible(),'a held caption should remain readable after release')
   }
 }
 try{
   await p.goto(url.href)
   await by('stage-student').waitFor()
   const result=await p.request.post(new URL('/api/v1/plan',url).href,{
     data:{answers:[{id:'interest',text:'Анализ данных и SQL'}]}
   })
   assert.ok(result.ok())
   const plan=await result.json()
   const first=plan.tracks[0]
   assert.equal(first.steps.length,3)
   await p.evaluate(plan=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
     step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
     journey:{plan,done:{},played:{}}
   })),plan)
   await p.reload()
   await by('choose').first().waitFor()
   await capture('roles')
   await press(by('choose').first())
   await by('next-material').waitFor()
   await progress(0,0)
   await capture('start')
   for(const [index,n] of [33,67,100].entries()){
     await press(by('step-done'))
     await p.evaluate(()=>scrollTo(0,0))
     await progress(index+1,n)
     if(index<2)await by('next-material').waitFor()
     await capture('plan-'+(index+1))
   }
   await p.reload()
   await progress(3,100)
   await checkCaption()
   for(const [i,item] of first.steps.entries()){
     await press(pins.nth(i))
     const dialog=p.getByRole('dialog')
     await by('material').waitFor()
     assert.equal(await dialog.locator('h2').last().textContent(),item.title)
     assert.equal(await by('material').getAttribute('href'),item.url)
     if(!i)await capture('repeat')
     await close()
     await progress(3,100)
   }
   const earth=by('earth').first(),ring=p.locator('.orbitProgress')
   const angle=await ring.getAttribute('style')
   const initial=await moons.first().boundingBox()
   await earth.focus()
   for(let i=0;i<5;i++)await p.keyboard.press('ArrowDown')
   await p.waitForFunction(()=>Math.abs(Number(document.querySelector('[data-testid=globe]').dataset.pitch)-.425)<.002)
   const tilted=await moons.first().boundingBox()
   assert(Math.hypot(tilted.x-initial.x,tilted.y-initial.y)>5,'numbered moons move with the planet')
   assert.notEqual(await ring.getAttribute('style'),angle,'the orbit must tilt with the planet')
   assert.equal(await p.locator('[data-place=moon][data-filled]:visible').count(),3)
   await earth.press('Home')
   await press(by('tab-skills'))
   await press(pins.nth(1))
   await p.getByRole('button',{name:'Вернуть в работу'}).click()
   assert.equal(await by('tab-plan').getAttribute('aria-pressed'),'true')
   await progress(2,67)
   assert.equal(await by('next-material').getAttribute('href'),first.steps[1].url)
   await press(moons.nth(2))
   await by('material').waitFor()
   assert.equal(await by('material').getAttribute('href'),first.steps[2].url)
   await close()
   const role=id=>p.locator('[data-testid="switch-track"][data-direction="'+id+'"]')
   await press(by('all-roles'))
   await role(first.id).waitFor()
   await capture('return')
   await press(role(plan.tracks[1].id))
   await progress(0,0)
   await press(by('all-roles'))
   await press(role(first.id))
   await progress(2,67)
   for(const name of ['skills','extra']){
     await press(by('tab-'+name))
     await capture(name)
   }
   await press(by('feed'))
   await by('materials-page').getByRole('group',{name:'Формат материала'}).waitFor()
   await capture('materials')
   await press(by('tab-plan'))
   await by('materials-page').waitFor({state:'hidden'})
   await capture('plan')
   const event=by('tab-event')
   assert.equal(await event.evaluate(el=>el.matches('details > summary')),true)
   await press(event)
   const meeting=first.event===undefined?plan.event:first.event
   if(meeting)await by('preview-ics').waitFor()
   else await p.getByText('Здесь появятся встречи по направлению',{exact:false}).waitFor()
   assert.equal(await by('tab-plan').getAttribute('aria-pressed'),'true')
   await capture('event')
   await checkResults()
 } finally {await context.close()}
}
try{
 for(const [w,h] of [[1440,900],[390,844],[320,568],[768,1024]])await check(w,h)
} finally {await browser.close()}
