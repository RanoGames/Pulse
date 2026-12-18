// node qa/isolated.mjs streak-ui — disposable local accounts only.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const hex=()=>randomBytes(16).toString('hex')
const seed=hex()
const credentials={login:'Test_'+hex().slice(0,12),password:hex()}
async function api(path,token,body){
  const res=await fetch(new URL('/api/v1/'+path,url),{method:body?'POST':'GET',redirect:'error',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:body?JSON.stringify(body):undefined})
  assert.equal(res.status,200,path)
  return res.json()
}
const {token}=await api('cabinet/register',null,{...credentials,consent:true,planet_seed:seed})
const plan=await api('plan',token,{minor:false,answers:[{id:'interest',text:'Хочу писать код на Python и создавать сервисы'}]})
await api('cabinet/versions',token,{version:0,journey:{plan,selected:'14',started:['14'],done:{},played:{}}})
const server=()=>api('cabinet/streak',token)
const initial=await server()
assert.equal(initial.length,0)
const days=Array.from({length:352},(_,i)=>new Date(Date.parse(initial.today)-86400000*i).toISOString().slice(0,10)).reverse()
const legacy={days,steps:[]}
assert.deepEqual(await api('cabinet/streak',token,{planet_seed:seed,...legacy}),initial)
const browser=await launchBrowser()
const sessions=[]
async function device(width,key){
  const client=await makeSession(browser,{width,height:840,mobile:width<920,name:'streak-'+width})
  sessions.push(client)
  const {page}=client
  page.setDefaultTimeout(15000)
  const reads=[]
  page.on('request',req=>{if(req.url().endsWith('/cabinet/streak'))reads.push(req.method())})
  await page.addInitScript(({key,seed,legacy})=>{
    sessionStorage.setItem('pulse.cabinet.session',key)
    localStorage.setItem('pulse.streak.v1.'+seed,JSON.stringify(legacy))
  },{key,seed,legacy})
  await page.goto(url.href)
  const by=id=>page.getByTestId(id)
  const check=async (n,profile=false)=>{
    await by(profile?'profile-streak':'study-streak').and(
      page.locator('[data-days="'+n+'"][data-freezes="5"][data-today="'+(n>0)+'"]')
    ).waitFor({state:'attached'})
    assert.ok(reads.length>0&&reads.every(m=>m==='GET'))
  }
  await by('ask').waitFor()
  return {...client,by,check}
}
try{
  const {page,by,check}=await device(1280,token)
  await check(0)
  await page.reload()
  await check(0)
  assert.deepEqual(await server(),initial)
  console.log('PASS 352 locally stored days ignored after a reload and a legacy sync')
  await by('legacy-open').click()
  await by('legacy-code').fill('print("Другой город")')
  await by('legacy-run').click()
  await by('legacy-output').waitFor()
  assert.equal((await server()).length,0)
  await by('legacy-code').fill('print("Аврора")')
  const posted=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/cabinet/game'))
  await by('legacy-run').click()
  const save=await posted
  assert.equal(save.status(),200)
  assert.deepEqual(save.request().postDataJSON(),{planet_seed:seed,track:'14',id:1,answers:['print("Аврора")']})
  await by('legacy-next').waitFor()
  await by('legacy-back').click()
  await check(1)
  const version=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/cabinet/versions'))
  await page.locator('.gStep .gCheck').first().click()
  assert.equal((await version).status(),200)
  assert.equal((await server()).length,1)
  const login=await api('cabinet/login',null,credentials)
  const phone=await device(390,login.token)
  await phone.check(1)
  await phone.by('cabinet-open').click()
  await phone.check(1,true)
  const card=phone.by('profile-streak')
  await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  if(process.env.QA_CAPTURE==='1')await card.screenshot({path:'qa/reports/streak-390/calendar-card.png',animations:'disabled'})
  await page.clock.setFixedTime(new Date(2031,1,7,12))
  await page.reload()
  await check(1)
  await by('cabinet-open').click()
  await check(1,true)
  assert.deepEqual((await server()).days,[initial.today])
  for(const client of sessions)await client.checkResults()
  console.log('PASS city credit, once per day, second device, profile and local clock isolation')
}finally{
  await browser.close()
}
