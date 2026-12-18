// Run alone with node qa/isolated.mjs planet-progress. No shared cookies or storage.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const reports=new URL('./reports/planet-progress/',import.meta.url)
await mkdir(reports,{recursive:true})
const hex=()=>randomBytes(16).toString('hex')
const seed=hex()
const pair={login:'QA_'+seed.slice(0,12),password:hex()}
async function api(route,body,key){
  const res=await fetch(new URL('/api/v1/'+route,url),{
    method:body?'POST':'GET',redirect:'error',headers:{'Content-Type':'application/json','X-Pulse-Steps':'10',
    ...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body)})
  assert.equal(res.status,200,route+' '+res.status)
  return res.json()
}
const {token:desktopKey}=await api('cabinet/register',{...pair,planet_seed:seed,consent:true})
const plan=await api('plan',{minor:false,answers:[{id:'interest',text:'Хочу писать код на Python и создавать сервисы'}]},desktopKey)
const track=plan.tracks.find(t=>t.id==='14')
assert.ok(track?.steps.length>=3)
async function save(token,n){
  const journey={plan,selected:'14',started:['14'],done:{14:track.steps.slice(0,n).map(s=>s.id)},played:{}}
  await api('cabinet/versions',{version:0,journey},token)
}
await save(desktopKey,0)
const phoneKey=(await api('cabinet/login',pair)).token
const browser=await launchBrowser()
const errors=[]
const submissions=[]
const isSave=r=>r.url().endsWith('/cabinet/game')&&r.request().method()==='POST'
async function device(width,token,existing=false){
  const p=await browser.newPage({viewport:{width,height:width>600?930:844},locale:'ru-RU',serviceWorkers:'block',
    hasTouch:width<600,reducedMotion:'reduce'})
  p.setDefaultTimeout(20000)
  await p.route('**/*',r=>new URL(r.request().url()).origin===url.origin||r.request().url().startsWith('data:')?r.continue():r.abort())
  p.on('pageerror',e=>{errors.push(e.message);console.log('Page error',e.message)})
  p.on('request',r=>{if(r.url().endsWith('/cabinet/game')&&r.method()==='POST')submissions.push(r.postDataJSON())})
  await p.goto(url.href)
  await p.getByTestId('auth-consent').waitFor()
  assert.equal(await p.getByTestId('stage-student').count(),0)
  await p.evaluate(({token,seed,existing})=>{
    sessionStorage.setItem('pulse.cabinet.session',token)
    localStorage.setItem('pulse.sun.exercises.v1.'+seed,JSON.stringify({14:existing?['quiz-0']:['lab-1']}))
    sessionStorage.setItem('pulse.demo.exercises.v1.'+seed,JSON.stringify({14:['interview-1']}))
    localStorage.setItem('pulse.aurora.v1.'+seed,'10')
    sessionStorage.setItem('pulse.aurora.v1.'+seed,'9')
    if(existing){
      const other='pulse.aurora.career.v1.'+seed+'.16'
      localStorage.setItem(other,'1')
      localStorage.setItem(other+'.log',JSON.stringify(['secret-draft']))
    }
  },{token,seed,existing})
  const saved=p.waitForResponse(r=>r.url().endsWith('/cabinet/game')&&r.request().method()==='GET')
  await p.reload()
  const response=await saved
  assert.equal(response.status(),200)
  await p.getByTestId('legacy-open').filter({hasText:'0 из 10'}).waitFor()
  return p
}
async function shot(p,title){
  await p.evaluate(()=>document.fonts.ready)
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  if(process.env.QA_CAPTURE==='1')await p.screenshot({path:fileURLToPath(new URL(title+'.png',reports)),fullPage:true})
}
async function sync(p){
  const pull=p.waitForResponse(r=>r.url().endsWith('/cabinet/game')&&r.request().method()==='GET')
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
  assert.equal((await pull).status(),200)
}
try{
  const pc=await device(1440,desktopKey,true)
  const phone=await device(390,phoneKey)
  const by=id=>pc.getByTestId(id),mobile=id=>phone.getByTestId(id)
  assert.deepEqual(submissions,[])
  console.log('Ignored browser levels, practice markers and journals on two devices')
  await by('legacy-open').click()
  await by('legacy-code').fill('print("Аврора")')
  // A failed check must leave the answer editable without granting any XP.
  let dropped=false
  await pc.route('**/cabinet/game',route=>{
    if(route.request().method()!=='POST'||dropped)return route.continue()
    dropped=true
    return route.fulfill({status:503,json:{detail:'QA outage'}})
  })
  const failed=pc.waitForResponse(r=>isSave(r)&&r.status()===503)
  await by('legacy-run').click()
  await failed
  await by('legacy-output').filter({hasText:'повтори проверку'}).waitFor()
  assert.equal(await by('legacy-next').count(),0)
  assert.equal(await by('legacy-game').getAttribute('data-level'),'0')
  assert.equal(await by('legacy-code').inputValue(),'print("Аврора")')
  await sync(pc)
  const expected={planet_seed:seed,track:'14',id:1,answers:['print("Аврора")']}
  assert.deepEqual(submissions,[expected])
  const uploaded=pc.waitForResponse(r=>isSave(r)&&r.status()===200)
  await by('legacy-run').click()
  assert.equal((await uploaded).status(),200)
  await by('legacy-next').waitFor()
  assert.deepEqual(submissions,[expected,expected])
  assert.equal(await pc.evaluate(seed=>localStorage.getItem('pulse.aurora.v1.'+seed),seed),'10')
  await by('legacy-back').click()
  const update=pc.waitForResponse(r=>r.url().endsWith('/cabinet/versions')&&r.request().method()==='POST')
  await by('step-done').click()
  assert.equal((await update).status(),200)
  const current=await api('cabinet/game',undefined,phoneKey)
  assert.deepEqual(current.cities,{14:1})
  assert.deepEqual(current.practice,{})
  assert.deepEqual(current.journals,{})
  assert.deepEqual(current.verified,{})
  console.log('Only the confirmed Python mission counts, the manual mark remains private')
  await sync(phone)
  await mobile('legacy-open').filter({hasText:'1 из 10'}).waitFor()
  await phone.locator('.gCheck[aria-checked=true]').first().waitFor()
  for(const p of [phone,pc]){
    await p.getByTestId('all-roles').click()
    await p.locator('[data-testid="paths-sun"][data-level="1"]').waitFor()
    await p.getByTestId('paths-sun').click()
    await p.locator('.sunNumbers').filter({hasText:'10 XP'}).waitFor()
    assert.equal(await p.getByTestId('sun-steps').getAttribute('data-completed'),'0')
    await p.getByTestId('sun-close').click()
    await p.getByTestId('paths-search').fill(track.title)
    await p.getByTestId('paths-search').press('Enter')
  }
  console.log('Both Suns show 10 XP with no page reload')
  await by('ranking-open').click()
  await by('ranking-join').click()
  await by('ranking-leave').waitFor()
  const peers=[]
  for(const n of [2,3]){
    const {token}=await api('cabinet/register',{login:'QA_'+hex().slice(0,12),password:hex(),planet_seed:hex(),consent:true})
    peers.push(token)
    await save(token,n)
    await api('cabinet/leaderboard',{enabled:true,track:'14'},token)
  }
  await sync(pc)
  await by('ranking-entry').nth(2).waitFor()
  await by('ranking-overall').click()
  await pc.locator('[data-testid="ranking-mine"][data-score="0"][data-place="1"]').waitFor()
  const board=await api('cabinet/leaderboard',undefined,phoneKey)
  assert.equal(board.total,3)
  assert.equal(board.mine.seed,seed)
  assert.equal(new Set(board.entries.map(row=>row.seed)).size,3)
  assert.ok(!JSON.stringify(board).includes(pair.login))
  assert.ok(!JSON.stringify(board).includes('journals'))
  await shot(pc,'ranking')
  await mobile('ranking-open').click()
  await mobile('ranking-entry').nth(2).waitFor()
  await shot(phone,'phone')
  await mobile('ranking-leave').click()
  await mobile('ranking-join').waitFor()
  const other=await api('cabinet/leaderboard',undefined,desktopKey)
  assert.equal(other.mine,null)
  assert.equal(other.total,2)
  for(const token of peers)await api('cabinet/leaderboard',{enabled:false},token)
  assert.deepEqual(errors,[])
  console.log('Three distinct planets, accurate points, privacy and cross-device withdrawal OK')
}finally{await browser.close()}
