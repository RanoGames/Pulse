import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'

// node qa/isolated.mjs planet-owners — synthetic cabinets on an isolated local database.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const browser=await launchBrowser()
const errors=[]
async function device(width){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<600,locale:'ru-RU',
    serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',route=>{
    const dest=new URL(route.request().url())
    if(dest.origin===url.origin||['data:','blob:','about:'].includes(dest.protocol))return route.continue()
    errors.push('Unexpected request outside the test site')
    return route.abort()
  })
  await page.goto(url.href)
  await page.getByTestId('stage-student').waitFor()
  return page
}
async function shape(page){
  const map=page.getByTestId('planet-progress').getByTestId('globe')
  await map.locator('.globeCanvas[data-ready]').waitFor()
  return map.locator('[data-place=moon] canvas').first().evaluate(async canvas=>{
    // Hash only opaque pixels. GPU and software readback round the translucent rim differently.
    const side=Math.floor(canvas.width*.65),margin=Math.floor((canvas.width-side)/2)
    const pixels=canvas.getContext('2d').getImageData(margin,margin,side,side).data
    if(!pixels[3])throw Error('Missing planet surface')
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))).join('.')
  })
}
async function enter(page,plan){
  await page.evaluate(plan=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
    step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
    journey:{plan,selected:plan.tracks[0].id,started:[plan.tracks[0].id],done:{},played:{}}
  })),plan)
  await page.reload()
  return shape(page)
}
const button=(page,name)=>page.getByRole('button',{name,exact:true})
async function signUp(page){
  await page.getByTestId('cabinet-open').click()
  await page.locator('.cbConsent input').first().check()
  const [created]=await Promise.all([
    page.waitForResponse(r=>r.url().endsWith('/cabinet/create')),
    button(page,'Создать кабинет и сохранить').click()
  ])
  assert.equal(created.status(),200)
  const {token,state}=await created.json()
  const data=created.request().postDataJSON()
  assert.match(data.planet_seed,/^[a-f0-9]{32}$/)
  assert.equal(state.planet_seed,data.planet_seed)
  assert.ok(created.request().postData().length<180,'Only send a small seed')
  await page.getByText('Карта сохранена. Скопируй ключ',{exact:false}).waitFor()
  return token
}
async function signIn(page,token){
  await page.getByTestId('cabinet-open').click()
  const fold=page.locator('.cbFold').filter({has:page.locator('.cbSignIn')})
  if(await fold.count())await fold.locator('summary').click()
  await page.getByLabel('Ключ доступа',{exact:true}).fill(token)
  await button(page,'Войти').click()
  await page.locator('.cbHome').waitFor()
}
async function signOut(page){
  await button(page,'Доступ').click()
  await button(page,'Выйти').click()
  await page.locator('.cbWelcome').waitFor()
  await button(page,'Закрыть профиль').click()
}
try{
  const first=await device(1440)
  const response=await first.request.post(new URL('/api/v1/plan',url).href,{
    data:{minor:false,answers:[{id:'interest',text:'Исследования, дизайн интерфейсов и прототипирование'}]}
  })
  assert.ok(response.ok())
  const plan=await response.json()
  const guest=await enter(first,plan)
  await first.reload()
  assert.equal(await shape(first),guest)
  const alice=await signUp(first)
  await button(first,'Закрыть профиль').click()
  assert.equal(await shape(first),guest,'Signup must preserve guest terrain')
  await first.reload()
  assert.equal(await shape(first),guest)
  const phone=await device(390)
  await signIn(phone,alice)
  await phone.locator('.cbLatest .cbAction').click()
  assert.equal(await shape(phone),guest,'Restoring a saved map on a phone')
  await first.getByTestId('cabinet-open').click()
  await signOut(first)
  const second=await shape(first)
  assert.notEqual(second,guest,'Logout should release the previous terrain')
  const bob=await signUp(first)
  await signOut(first)
  await signIn(first,alice)
  await button(first,'Закрыть профиль').click()
  assert.equal(await shape(first),guest,'Switching users must update cached icon textures')
  await first.getByTestId('cabinet-open').click()
  await signOut(first)
  await signIn(first,bob)
  await button(first,'Закрыть профиль').click()
  assert.equal(await shape(first),second)
  const {token}=await (await phone.request.post(new URL('/api/v1/cabinet/create',url).href,{data:{consent:true}})).json()
  const legacy=await device(1440)
  let migrations=0
  legacy.on('request',req=>{if(req.url().endsWith('/cabinet/planet'))migrations++})
  await legacy.route('**/cabinet/planet',route=>route.abort('internetdisconnected'),{times:1})
  await signIn(legacy,token)
  assert.equal(migrations,1)
  const pending=legacy.getByText('Рельеф пока сохранён',{exact:false})
  await pending.waitFor()
  await button(legacy,'Обновить').click()
  await legacy.locator('.cbHome').waitFor()
  await pending.waitFor({state:'hidden'})
  assert.equal(migrations,2,'Retry after a failed initialization')
  await signOut(legacy)
  await signIn(legacy,token)
  assert.equal(migrations,2,'An initialized cabinet must not keep writing the seed')
  assert.deepEqual(errors,[])
  console.log('PASS guest, signup, reload, second device, same plan with two owners, user switching, legacy initialization')
}finally{await browser.close()}
