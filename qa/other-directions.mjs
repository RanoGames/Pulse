// Run node qa/isolated.mjs other-directions. Offline fixtures only.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {launchBrowser} from './browser.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.match(process.env.PULSE_URL||'',/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/$/)
const base=new URL(process.env.PULSE_URL)
const health=await fetch(new URL('/api/health',base),{redirect:'error',signal:AbortSignal.timeout(6000)})
assert.equal(health.status,200)
assert.equal((await health.json()).mode,'local')
const pathOf=r=>new URL(r.url()).pathname
const browser=await launchBrowser()
async function run(width,registered,chooseSuggestion=false){
  const ctx=await browser.newContext({viewport:{width,height:width<600?812:720},locale:'ru-RU',
    serviceWorkers:'block',reducedMotion:'reduce',permissions:[],hasTouch:width<600})
  ctx.setDefaultTimeout(15500)
  const errors=[],adds=[]
  let closing=false
  ctx.on('page',p=>p.on('pageerror',err=>errors.push(err.message)))
  await ctx.routeWebSocket('**/*',socket=>socket.close())
  await ctx.route('**/*',async route=>{
    const req=route.request(),target=new URL(req.url()),headers=req.headers()
    if(target.protocol==='data:'||target.protocol==='blob:'&&target.origin===base.origin)return route.continue()
    if(target.origin!==base.origin||target.username||target.password)return route.abort()
    if(['/api/v1/plan/directions','/api/v1/plan/add-direction'].includes(target.pathname)){
      if(registered?!headers.authorization?.startsWith('Bearer ps1.'):headers.authorization||headers['x-pulse-guest']!=='1')errors.push('Wrong credentials')
      if(target.pathname.endsWith('/add-direction'))adds.push(req.postDataJSON().direction_id)
    }
    // Visit beacons may still be in flight while an isolated context closes.
    try{
      const response=await route.fetch({maxRedirects:0})
      if(response.status()>=300&&response.status()<400&&response.status()!==304){
        errors.push('Redirect '+target.pathname)
        await route.abort()
      }else await route.fulfill({response})
    }catch{
      if(closing)return
      errors.push('Request failed '+target.pathname)
      await route.abort().catch(()=>{})
    }
  })
  const p=await ctx.newPage()
  const by=id=>p.getByTestId(id)
  const wait=path=>p.waitForResponse(r=>pathOf(r)===path&&r.request().method()==='POST')
  const noOverflow=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  async function next(button){
    const waiting=wait('/api/interview')
    await button.click()
    const response=await waiting
    assert.ok(response.ok())
    return response.json()
  }
  async function checkMap(page,title){
    await page.getByTestId('map').waitFor()
    await page.locator('.gMapTop h1').waitFor()
    assert.equal(await page.locator('.gMapTop h1').innerText(),title)
    assert.equal(await page.locator('.gRoad .gStep').count(),10)
  }
  try{
    await p.goto(new URL(registered?'#register':'#guest',base).href)
    if(registered){
      await by('auth-login').fill('Study_'+randomBytes(5).toString('hex'))
      await by('auth-password').fill(randomBytes(17).toString('hex'))
      await by('auth-consent').check()
      await by('auth-submit').click()
      await by('student-login').waitFor()
    }
    await by('stage-student').click()
    await p.getByRole('combobox',{name:'Курс'}).click()
    await p.getByRole('option',{name:'1 курс',exact:true}).click()
    const initial=wait('/api/v1/plan')
    let survey=await next(by('next'))
    for(let n=0;survey.question;n++){
      assert.ok(n<10)
      await by('interview').getByRole('heading',{name:survey.question.text,exact:true}).waitFor()
      survey=await next(by('example').first())
    }
    const plan=await (await initial).json()
    await by('match-5').click()
    await by('confirm').click()
    await by('other-directions').waitFor()
    const cards=by('results').locator('article.gCard h2')
    const titles=await cards.allInnerTexts()
    assert.equal(titles.length,plan.tracks.length)
    await noOverflow()
    const catalog=p.getByRole('dialog',{name:'Каталог направлений'})
    const search=by('path-search')
    async function open(){
      const loading=p.waitForResponse(r=>pathOf(r)==='/api/v1/plan/directions')
      await by('other-directions').click()
      await catalog.waitFor()
      await by('catalog-list').waitFor()
      const response=await loading
      assert.equal(response.status(),200)
      const {directions}=await response.json()
      assert.equal(await by('path-continue').count(),plan.tracks.length)
      assert.equal(await by('catalog-list').locator('button[data-direction]').count(),directions.length)
      assert.ok(await catalog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().width<=innerWidth+1))
      await noOverflow()
      return directions
    }
    const options=await open()
    await search.fill('неттакойпрофессии')
    await catalog.getByText('Попробуй другое название или навык.').waitFor()
    await catalog.getByRole('button',{name:'Закрыть'}).click()
    assert.deepEqual(await cards.allInnerTexts(),titles)
    assert.deepEqual(adds,[])
    await open()
    const suggestions=plan.tracks.map(t=>t.id)
    const extra=options.filter(d=>!suggestions.includes(d.id))
    const target=chooseSuggestion?plan.tracks.at(-1):extra.find(d=>d.id==='14')??extra.find(d=>d.id==='16')??extra[0]
    await search.fill(target.id==='14'?'Питон':target.title)
    const row=by('catalog-list').locator('button[data-direction="'+target.id+'"]')
    await row.waitFor()
    const added=chooseSuggestion?null:wait('/api/v1/plan/add-direction')
    const saved=registered?wait('/api/v1/cabinet/versions'):null
    await row.click()
    if(added){
      const result=await added
      assert.equal(result.status(),200)
      const snapshot=(await result.json()).plan
      assert.deepEqual(snapshot.tracks.slice(0,-1),plan.tracks)
      assert.equal(snapshot.tracks.at(-1).id,target.id)
    }
    await checkMap(p,target.title)
    assert.deepEqual(adds,chooseSuggestion?[]:[target.id])
    if(saved){
      const response=await saved
      assert.equal(response.status(),200)
      const journey=response.request().postDataJSON().journey
      assert.equal(journey.selected,target.id)
      assert.deepEqual(journey.started,[target.id])
    }
    await by('map-top').click()
    await by('paths-page').waitFor()
    assert.equal(await by('paths-solar').getAttribute('data-count'),'1')
    for(const id of suggestions.filter(id=>id!==target.id))await by('suggestions').locator('[data-direction="'+id+'"]').waitFor()
    await noOverflow()
    const page=registered?p:await ctx.newPage()
    await page.goto(base.href)
    await checkMap(page,target.title)
    assert.deepEqual(errors,[])
    console.log('PASS',width,registered?'student':'guest',options.length,'directions, first enrolment',target.title,'10 steps and recommendations retained')
  }finally{closing=true;await ctx.close()}
}
try{
  await run(390,false)
  await run(1280,true)
  await run(1280,false,true)
  await run(390,true,true)
}finally{await browser.close()}
