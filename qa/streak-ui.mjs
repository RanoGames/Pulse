// node qa/isolated.mjs streak-ui — disposable cabinets, local time and local assets only.
import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const endpoint=route=>new URL('/api/v1/'+route,url).href
const response=await fetch(endpoint('plan'),{method:'POST',redirect:'error',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({minor:false,answers:[{id:'interest',text:'Хочу писать код на Python и создавать сервисы'}]})})
assert.equal(response.status,200)
const plan=await response.json()
const python='14',other=plan.tracks.find(track=>track.id!==python)?.id
assert.ok(other&&plan.tracks.some(track=>track.id===python))
const browser=await launchBrowser()
const devices=[]

async function device(width){
  const checks=await makeSession(browser,{width,height:820,mobile:width<920,name:'streak-'+width})
  const {page}=checks
  devices.push(checks)
  const by=id=>page.getByTestId(id)
  const card=by('study-streak')
  const press=async target=>{
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    if(width<920)await target.tap()
    else await target.click()
  }
  const day=n=>page.clock.setFixedTime(new Date(2024,1,n,12))
  async function check(length,freezes,today,target=card){
    const state='[data-days="'+length+'"][data-freezes="'+freezes+'"][data-today="'+today+'"]'
    await target.and(page.locator(state)).waitFor({state:'attached'})
    if(await target.isVisible())assert.ok(await target.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  }
  async function select(selected){
    await page.evaluate(selected=>{
      const current=JSON.parse(sessionStorage.getItem('pulse.gallery.v1'))
      sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({...current,journey:{...current.journey,selected}}))
    },selected)
    await page.goto(url.href)
    await page.reload()
    await card.waitFor()
  }
  async function login(token,seed){
    await page.evaluate(({token,seed})=>{
      sessionStorage.setItem('pulse.cabinet.session',token)
      sessionStorage.setItem('pulse.planet.account.v1',seed)
    },{token,seed})
    const received=page.waitForResponse(endpoint('cabinet/streak'))
    await page.reload()
    assert.equal((await received).status(),200)
  }
  await day(1)
  await page.goto(url.href)
  await by('stage-student').waitFor()
  await page.evaluate(({plan,python,other})=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
    step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
    journey:{plan,selected:python,started:[python,other],done:{},played:{}}
  })),{plan,python,other})
  await page.reload()
  await check(0,5,false)
  return {page,by,card,press,day,select,login,check}
}

try{
  const desktop=await device(1280)
  const {page,by,card,press,day,select,login,check}=desktop
  await press(by('legacy-open'))
  await by('legacy-code').fill('print("Другой город")')
  await press(by('legacy-run'))
  await by('legacy-output').waitFor()
  await check(0,5,false)
  await by('legacy-code').fill('print("Аврора")')
  await press(by('legacy-run'))
  await by('legacy-next').waitFor()
  await press(by('legacy-back'))
  await by('legacy-game').waitFor({state:'hidden'})
  await check(1,5,true)
  await press(by('all-roles'))
  await press(by('paths-sun'))
  assert.equal(await by('paths-sun').getAttribute('data-level'),'1')
  assert.equal(await by('sun-steps').getAttribute('data-completed'),'0')
  await press(by('sun-direction').and(page.locator('[data-direction="'+python+'"]')))
  await check(1,5,true)
  await press(by('step-done'))
  await page.reload()
  await check(1,5,true)
  await day(3)
  await page.reload()
  await check(1,4,false)
  await press(page.locator('.gCheck[aria-checked=true]').first())
  await press(by('step-done'))
  await check(1,4,false)
  await select(other)
  await press(by('step-done'))
  await check(2,4,true)
  await press(card.locator('summary'))
  assert.equal(await card.locator('[data-state=frozen]').count(),1)
  const seed=await page.evaluate(()=>localStorage.getItem('pulse.planet.guest.v1'))
  const created=await page.request.post(endpoint('cabinet/create'),{data:{consent:true,planet_seed:seed}})
  assert.equal(created.status(),200)
  const {token}=await created.json()
  await login(token,seed)
  await check(2,4,true)

  const phone=await device(320)
  await phone.day(8)
  await phone.login(token,seed)
  await phone.check(2,0,false)
  await phone.press(phone.by('cabinet-open'))
  const profile=phone.by('profile-streak')
  await phone.check(2,0,false,profile)
  assert.equal(await profile.locator('[data-state=frozen]').count(),5)
  await phone.day(9)
  await phone.page.reload()
  await phone.check(0,0,false)
  await phone.select(other)
  const saved=phone.page.waitForResponse(endpoint('cabinet/streak'))
  await phone.press(phone.page.locator('.gCheck').nth(1))
  assert.equal((await saved).status(),200)
  await phone.check(1,0,true)
  await day(9)
  await page.reload()
  await check(1,0,true)
  await page.goto(new URL('?design=plan',url).href)
  await check(0,5,false)
  await press(by('step-done'))
  await check(1,5,true)
  await page.goto(url.href)
  await check(1,0,true)
  for(const d of devices)await d.checkResults()
}finally{
  await browser.close()
}
