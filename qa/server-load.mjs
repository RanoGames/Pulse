// Run with node qa/isolated.mjs server-load. Never creates visits on a live site.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const reports=new URL('./reports/server-load/',import.meta.url)
await mkdir(reports,{recursive:true})
const key=process.env.PULSE_METHOD_TOKEN
assert.ok(key)
const visit=await fetch(new URL('/api/v1/visits',url),{method:'POST',redirect:'error',
  headers:{'Content-Type':'application/json'},body:JSON.stringify({id:randomBytes(16).toString('hex'),seconds:0})})
assert.equal(visit.status,204)
const browser=await launchBrowser()
try{
  await check(1366)
  await check(390)
}finally{await browser.close()}

async function check(width){
  const mobile=width===390
  const p=await browser.newPage({locale:'ru-RU',serviceWorkers:'block',reducedMotion:'reduce',
    hasTouch:mobile,viewport:{width,height:mobile?844:920}})
  p.setDefaultTimeout(13000)
  const errors=[],calls=[]
  const by=id=>p.getByTestId(id)
  const click=el=>mobile?el.tap():el.click()
  p.on('pageerror',err=>errors.push(err.message))
  await p.clock.install()
  await p.route('**/*',route=>{
    const address=new URL(route.request().url())
    return address.origin===url.origin||address.protocol==='data:'?route.continue():route.abort()
  })
  // Use real access checks and server-aligned buckets. The disposable site
  // has just started, so supply a synthetic series for visual checks only.
  await p.route('**/api/v1/method/load?*',async route=>{
    const response=await route.fetch({maxRedirects:0})
    if(!response.ok()){
      errors.push('Load API '+response.status())
      return route.fulfill({response})
    }
    const query=new URL(route.request().url()).searchParams
    const minutes=Number(query.get('minutes'))
    const {end,step}=await response.json()
    calls.push({minutes,end:query.has('end')?Number(query.get('end')):undefined})
    const count=minutes*60/step
    const rows=[]
    for(let i=0;i<count;i++){
      const at=end-(count-i-1)*step
      if(at>Date.now()/1000||i===7)continue
      const extra=Math.exp(-((i-28)**2)/20)
      const active=Math.round(9+4*Math.sin(i/2.5)+18*extra+i%3)
      const ram=Math.round(47+Math.cos(i/6)*3+9*extra)
      rows.push({at,cpu:Math.round(4+active*2+Math.cos(i)*8),ram,
        ram_gb:ram*.08,total_gb:8,active,requests:active*6,actions:active*2,visits:Math.floor(active/3),
        errors:i===14?1:0,ai:i%4,avg_ms:active+21,peak_ms:125+active*6})
    }
    await route.fulfill({response,json:{end,step,rows}})
  })
  await p.goto(new URL('/method',url).href)
  await p.locator('.hrGate input[type=password]').fill(key)
  await click(p.getByRole('button',{name:'Войти',exact:true}))
  await click(p.getByRole('button',{name:'Посещения',exact:true}))
  const chart=by('load-chart'),panel=by('server-load')
  await chart.waitFor()
  assert.equal(calls[0].minutes,60)
  assert.equal(calls[0].end,undefined)
  await click(by('load-requests'))
  assert.equal(await by('load-requests').getAttribute('aria-pressed'),'true')
  await chart.focus()
  await chart.press('Home')
  await chart.press('ArrowRight')
  assert.equal(await chart.getAttribute('aria-valuenow'),'1')
  await chart.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  const box=await chart.boundingBox()
  const x=box.x+box.width*.507,y=box.y+55
  if(mobile)await p.touchscreen.tap(x,y)
  else await p.mouse.move(x,y)
  const selected=Number(await chart.getAttribute('aria-valuenow'))
  assert.ok(selected>=28&&selected<=30)
  const shot=async label=>{
    await p.evaluate(()=>document.fonts.ready)
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    const size=p.viewportSize()
    if(mobile)await p.setViewportSize({...size,height:1180})
    await chart.evaluate(el=>el.blur())
    await panel.screenshot({path:fileURLToPath(new URL(label+'.png',reports)),animations:'disabled'})
    if(mobile)await p.setViewportSize(size)
  }
  await shot(mobile?'phone':'desktop')
  const visit=by('visit-load').first()
  const at=Date.parse(await visit.locator('time').getAttribute('datetime'))/1000
  await click(visit)
  await by('load-now').waitFor()
  await chart.waitFor()
  assert.equal(calls.at(-1).end,at+1800)
  assert.equal(await chart.getAttribute('aria-valuenow'),'29')
  assert.equal(Date.parse(await by('load-time').getAttribute('datetime'))/1000,Math.floor(at/60)*60)
  const n=calls.length
  await p.clock.fastForward(31000)
  assert.equal(calls.length,n)
  if(mobile){
    await p.setViewportSize({width:320,height:640})
    await shot('phone-history')
  }
  for(const period of [1440,10080]){
    await click(by('load-period-'+period))
    await chart.waitFor()
    assert.equal(calls.at(-1).minutes,period)
  }
  await click(by('load-now'))
  await chart.waitFor()
  assert.deepEqual(calls.at(-1),{minutes:60,end:undefined})
  const next=p.waitForResponse(r=>r.url().includes('/method/load?'))
  await p.clock.fastForward(31000)
  assert.equal((await next).status(),200)
  assert.deepEqual(errors,[])
  console.log('PASS '+width+'px load chart, visit time, history, periods and live refresh')
  await p.close()
}
