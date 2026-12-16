import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
const browser=await launchBrowser()
async function run(width,height,fallback=false){
 const name='orbit-'+width+(fallback?'-fallback':'')
 const mobile=width<700
 const {page,context,capture,checkResults}=await makeSession(browser,{width,height,mobile,name})
 const by=id=>page.getByTestId(id)
 try{
   if(fallback)await page.addInitScript(()=>{
     const get=HTMLCanvasElement.prototype.getContext
     HTMLCanvasElement.prototype.getContext=function(type,...args){
       return type==='webgl'?null:get.call(this,type,...args)
     }
   })
   await page.emulateMedia({reducedMotion:fallback?'reduce':'no-preference'})
   await page.goto(url.href)
   const globe=by('globe').first()
   const earth=by('earth').first()
   const moon=by('moon').first()
   const yaw=async()=>Number(await globe.getAttribute('data-yaw'))
   const pitch=async()=>Number(await globe.getAttribute('data-pitch'))
   const stage=async()=>Number(await globe.getAttribute('data-stage'))
   const ready=async()=>{
      await earth.locator('.globeCanvas[data-ready]').waitFor()
      await page.waitForTimeout(fallback?120:850)
      assert((await earth.boundingBox()).width>35)
   }
   const center=async el=>{
     const r=await el.boundingBox()
     return {x:r.x+r.width/2,y:r.y+r.height/2}
   }
   const rim=async()=>{
     await globe.scrollIntoViewIfNeeded()
     const {x,y,hit,corner}=await globe.evaluate(el=>{
       const box=el.getBoundingClientRect()
       const x=box.left+box.width*.5,y=box.top+box.height*.035
       const grip=el.querySelector('.orbitGrip')
       return {x,y,hit:document.elementFromPoint(x,y)===grip,
         corner:document.elementFromPoint(box.left+4,box.top+4)===grip}
     })
     assert.ok(hit,'grab starts beyond the 43% orbital radius')
     assert.ok(!corner,'the empty corner must allow scrolling')
     return {x,y}
   }
   const cdp=mobile&&browser.browserType().name()==='chromium'?await context.newCDPSession(page):null
   async function drag(from,dx,dy){
     const pointAt=t=>({x:from.x+t*dx,y:from.y+t*dy})
     if(cdp){
       const event=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
       await event('touchStart',[from])
       for(let i=1;i<=5;i++)await event('touchMove',[pointAt(i/5)])
       await event('touchEnd',[])
     }else{
       await page.mouse.move(from.x,from.y)
       await page.mouse.down()
       await page.mouse.move(from.x+dx,from.y+dy,{steps:5})
       await page.mouse.up()
     }
     await page.waitForTimeout(140)
   }
   await ready()
   const started=performance.now(),start=await yaw()
   await page.waitForTimeout(500)
   const idle=await yaw()-start
   if(fallback)assert.equal(idle,0)
   else assert.ok(idle>0&&idle*1000/(performance.now()-started)<.034,'slow idle spin')
   await capture('home')
   const choices=by(mobile?'preview-short':'preview-role-0')
   assert(await choices.evaluate(el=>{
     const r=el.getBoundingClientRect()
     return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
   }),'practice controls must be above the grab area')
   const beforeTap=await center(moon)
   if(mobile)await moon.tap()
   else await moon.click()
   await page.waitForTimeout(120)
   const satellite=await center(moon)
   assert(Math.hypot(beforeTap.x-satellite.x,beforeTap.y-satellite.y)<3,'tap must not jump the moon')
   await drag(satellite,40,-45)
   assert.ok(Math.abs((await center(moon)).x-satellite.x)>9,'moon drag')
   const after=await center(moon)
   if(!fallback){
     await earth.press('Space')
     const now=await yaw()
     await page.waitForTimeout(450)
     assert.equal(await yaw(),now,'pause')
   }
   // Exclude the free spin and inertia when comparing equal swipes on both axes.
   const travel=(await earth.boundingBox()).width*.40
   const before=await yaw()
   // Start at the outer rim and leave the disk to exercise pointer capture.
   await drag(await rim(),travel,0)
   const xTurn=await yaw()-before
   assert.ok(xTurn>.28&&xTurn<.36,'a 40% horizontal drag turns about .32 radians')
   const end=await center(moon)
   assert.ok(Math.hypot(end.x-after.x,end.y-after.y)>10,'moon follows earth')
   await earth.press('Home')
   await page.waitForTimeout(100)
   await drag(await center(earth),0,travel)
   assert.ok(Math.abs(await pitch()-xTurn)<.025,'equal horizontal and vertical sensitivity')
   for(let i=0;i<5;i++)await drag(await center(earth),0,travel)
   assert(await pitch()>1.7,'drag past a pole')
   if(!fallback){
     const now=await yaw()
     await earth.press('ArrowRight')
     await page.waitForTimeout(160)
     assert.notEqual(await yaw(),now)
     await earth.press('Space')
   }
   await earth.press('Home')
   await by('demo').click()
   await ready()
   assert.ok((await stage())>=.10)
   await capture('sphere')
   await by('next').click()
   await by('example').first().waitFor()
   let prev=await stage()
   for(let i=0;i<9;i++){
     if(await by('review').count())break
     await ready()
     if(i===0)await rim()
     const current=await stage()
     assert.ok(current>=prev)
     prev=current
     await capture('question-'+i)
     await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/interview')),by('example').first().click()])
     await page.locator('main[aria-busy=false]').waitFor()
   }
   await by('review').waitFor()
   await ready()
   assert.ok((await stage())>=.98)
   await capture('profile')
   await by('match-5').click()
   await by('confirm').click()
   await by('choose').first().click()
   await by('step-done').click()
   await by('planet-pin').waitFor()
   await ready()
   await rim()
   await capture('map')
   await by('planet-pin').click()
   await by('material').waitFor()
   await page.keyboard.press('Escape')
   assert.equal(await by('more').count(),0)
   await by('menu').click()
   await by('jobs').waitFor()
   await capture('menu')
   await page.keyboard.press('Escape')
   if(mobile)await page.locator('.gMapTop').waitFor()
   await by('cabinet-open').click()
   await by('profile-overview').first().waitFor()
   await capture('account')
   await page.keyboard.press('Escape')
   if(mobile)await page.locator('.gMapTop').waitFor()
   await by('tab-skills').click()
   await by('lab-open').click()
   await page.locator('dialog[open] [data-testid=earth]').waitFor()
   await by('lab-option').first().waitFor()
   await capture('lab')
   await checkResults()
 }finally{await context.close()}
}
try{
 await run(390,844)
 await run(1440,900)
 await run(390,844,true)
}finally{await browser.close()}
