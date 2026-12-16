import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'
import {mkdir} from 'node:fs/promises'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs catalog-link')
const browser=await launchBrowser()
const out=new URL('../output/',import.meta.url)
await mkdir(out,{recursive:true})
try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const by=id=>page.getByTestId(id)
  await page.goto(url.href)
  const result=await page.request.post(new URL('/api/v1/plan',url).href,{
    data:{answers:[{id:'interest',text:'Анализ данных и SQL'}]}
  })
  assert.ok(result.ok())
  const plan=await result.json()
  const first=plan.tracks[0].steps[0]
  await page.evaluate(plan=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
    step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
    journey:{plan,selected:plan.tracks[0].id,done:{},played:{}}
  })),plan)
  let mode='missing'
  await page.route('**'+first.url,async route=>{
    if(mode==='missing')return route.fulfill({status:404,json:{detail:'Записи нет в каталоге.'}})
    if(mode==='offline')return route.abort()
    if(mode==='changed')return route.fulfill({json:{...first,title:'Другое название'}})
    await route.continue()
  })
  await page.reload()
  const unavailable=by('catalog-unavailable')
  const retry=()=>unavailable.getByRole('button').click()
  await unavailable.getByText(/больше нет/).waitFor()
  assert.equal(await by('next-material').count(),0)
  await page.screenshot({path:'output/catalog-missing.png'})
  mode='changed'
  await retry()
  await unavailable.getByText(/изменилась/).waitFor()
  assert.equal(await by('next-material').count(),0)
  mode='offline'
  await retry()
  await unavailable.getByText(/связаться/).waitFor()
  mode='ok'
  await retry()
  assert.equal(await by('next-material').getAttribute('href'),first.url)
  await by('step-open').first().click()
  await by('catalog-source').waitFor()
  assert.ok((await by('catalog-source').innerText()).includes('строка '+first.id.slice(4)))
  assert.equal(await by('material').getAttribute('href'),first.url)
  assert.match(await by('material').innerText(),/аннотацию/i)
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:'output/catalog-verified.png',animations:'disabled'})
  console.log('PASS missing, changed, offline, retry, verified source and link')
}finally{await browser.close()}
