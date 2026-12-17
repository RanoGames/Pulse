// Run node qa/isolated.mjs visits. Only disposable credentials and synthetic report rows.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const key=process.env.PULSE_METHOD_TOKEN
assert.ok(key)
const endpoint='/api/v1/method/visits'
const dir=new URL('./reports/visits/',import.meta.url)
await mkdir(dir,{recursive:true})
const samples=[
  {at:'2026-12-17T19:15:32Z',device:'mobile',seconds:246,ip:'192.0.2.30'},
  {at:'2026-12-17T19:08:03Z',device:'desktop',seconds:3725,ip:'2001:0db8:9999:1011:8920:0011:7820:5310'},
  {at:'2026-12-17T19:01:07Z',device:'tablet',seconds:50,ip:'198.51.100.40'}
]
function report(days){
  const daily=Array.from({length:days},(_,i)=>({
    date:new Date(Date.UTC(2026,11,19-days+i)).toISOString().slice(0,10),
    visits:days===1?0:[16,20,19,32,28,40,22][i%7]}))
  const visits=daily.reduce((n,r)=>n+r.visits,0)
  return {visits,unique_ips:visits?73:0,avg_seconds:visits?206:0,ai_requests:visits?54:0,ai_blocked:visits?9:0,
          daily,recent:visits?samples:[]}
}
const history=new URL(endpoint+'?days=7',url)
assert.equal((await fetch(history)).status,401)
const access=token=>({headers:{Authorization:'Bearer '+token},redirect:'error'})
assert.equal((await fetch(history,access(process.env.PULSE_HR_TOKEN))).status,403)
const before=await fetch(history,access(key))
assert.equal(before.status,200)
assert.match(before.headers.get('cache-control'),/no-store/)
const previous=(await before.json()).visits
const id=randomBytes(16).toString('hex')
for(const seconds of [0,1]){
  const res=await fetch(new URL('/api/v1/visits',url),{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json','User-Agent':'QA Tablet'},body:JSON.stringify({id,seconds})})
  assert.equal(res.status,204)
}
const fresh=await (await fetch(history,access(key))).json()
assert.equal(fresh.visits,previous+1)
assert.equal(fresh.daily.length,7)
assert.ok(fresh.recent.some(row=>row.device==='tablet'&&row.ip==='127.0.0.1'&&row.seconds===1))
console.log('PASS visits API, one visit across updates, separate access, cache controls')
const browser=await launchBrowser()
try{
  for(const width of [1440,390,320]){
    const p=await browser.newPage({viewport:{width,height:width>600?960:844},locale:'ru-RU',serviceWorkers:'block',
      hasTouch:width<600,reducedMotion:'reduce'})
    const button=name=>name==='7 дней'?p.getByRole('group',{name:'Период отчёта'}).getByRole('button',{name,exact:true}):
      p.getByRole('button',{name,exact:true})
    const by=id=>p.getByTestId(id)
    p.setDefaultTimeout(13000)
    const calls=[],errors=[]
    let fail=false,real=width===1440
    p.on('pageerror',()=>errors.push('Page error'))
    await p.route('**/*',route=>{
      const req=route.request(),target=new URL(req.url())
      if(target.origin!==url.origin&&target.protocol!=='data:')return route.abort()
      if(target.pathname!==endpoint)return route.continue()
      const days=Number(target.searchParams.get('days'))
      if(![1,7,30].includes(days)||req.headers().authorization!=='Bearer '+key||req.method()!=='GET'){
        errors.push('Invalid request')
        return route.abort()
      }
      calls.push(days)
      if(real)return route.continue()
      return fail?route.fulfill({status:503,json:{}}):route.fulfill({status:200,json:report(days)})
    })
    await p.goto(new URL('/method',url).href)
    await p.getByLabel('Ключ методиста').fill(key)
    await button('Войти').click()
    await button('Посещения').waitFor()
    assert.deepEqual(calls,[],'Do not preload IP addresses on sign-in')
    await button('Посещения').click()
    const stats=by('visits-stats'),ips=by('visits-ip')
    await stats.waitFor()
    if(real){
      real=false
      await by('visits-ip').first().waitFor()
      assert.ok(!(await p.content()).includes('127.0.0.1</code>'))
      calls.length=0
      await button('Обновить').click()
      await stats.locator('dd').first().filter({hasText:'177'}).waitFor()
    }
    assert.deepEqual(calls,[7])
    assert.deepEqual(await stats.locator('dd').allTextContents(),['177','73','3 мин 26 с','54','9'])
    assert.match(await p.locator('.visitsLog time').first().innerText(),/18\.12\.(20)?26.*00:15:32/)
    const hidden=async()=>{
      const content=await p.content()
      assert.ok(samples.every(row=>!content.includes(row.ip)))
    }
    const fits=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow '+width)
    await hidden()
    await p.evaluate(()=>document.fonts.ready)
    await fits()
    assert.equal(await p.locator('input[type=password]').count(),0)
    await p.screenshot({path:fileURLToPath(new URL('visits-'+width+'.png',dir)),fullPage:true})
    await ips.nth(1).click()
    assert.ok(await p.locator('.visitsLog code').evaluate((node,ip)=>node.textContent===ip,samples[1].ip))
    await fits()
    await ips.nth(0).click()
    assert.equal(await p.locator('.visitsLog code').count(),1)
    await button('30 дней').click()
    await stats.waitFor()
    await hidden()
    const bars=p.getByRole('group',{name:'Число заходов по дням'}).getByRole('button')
    assert.equal(await bars.count(),30)
    await bars.first().click()
    assert.equal(await by('visits-selected').innerText(),'19 ноября · 16')
    await fits()
    await button('Сегодня').click()
    await by('visits-empty').waitFor()
    fail=true
    await button('Обновить').click()
    await p.locator('.visits [role=alert]').waitFor()
    fail=false
    await button('Обновить').click()
    await by('visits-empty').waitFor()
    assert.deepEqual(calls,[7,30,1,1,1])
    await button('7 дней').click()
    await ips.first().click()
    await button('Выйти').click()
    await p.getByLabel('Ключ методиста').waitFor()
    await hidden()
    assert.ok(await p.evaluate(key=>![sessionStorage,localStorage].some(s=>JSON.stringify(s).includes(key)),key))
    assert.deepEqual(errors,[])
    console.log('PASS visits',width,'on-demand, masked addresses, 1/7/30 days, retry, logout')
    await p.close()
  }
}finally{await browser.close()}
