import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
import {passStep} from './step-checks.mjs'

// node qa/isolated.mjs sun-progress
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
async function post(path,data,token){
  const response=await fetch(new URL('/api/v1/'+path,url),{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)})
  assert.equal(response.status,200,path)
  return response.json()
}
const browser=await launchBrowser()
try{
  for(const width of [390,1280]){
    const {token}=await post('cabinet/register',{login:'Sun'+randomBytes(6).toString('hex'),
      password:randomBytes(12).toString('hex'),consent:true,planet_seed:randomBytes(16).toString('hex')})
    const plan=await post('plan',{minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]},token)
    const [first,second]=plan.tracks.filter(track=>track.steps.length)
    assert.ok(first&&second)
    await post('cabinet/versions',{version:0,journey:{plan,selected:first.id,started:[first.id],done:{},played:{}}},token)
    const mobile=width<920
    const {context,page,checkResults}=await makeSession(browser,{width,height:840,mobile,name:'sun-progress-'+width})
    try{
      // Check touch with reduced motion and desktop with normal animation.
      if(!mobile)await page.emulateMedia({reducedMotion:'no-preference'})
      const by=id=>page.getByTestId(id)
      const overview=by('sun-overview')
      async function press(target){
        await target.waitFor()
        await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
        if(mobile)await target.tap()
        else await target.click()
      }
      async function summary(mode,completed,tracks,keyboard=false){
        const sun=by(mode+'-sun')
        await sun.waitFor()
        const level=await sun.getAttribute('data-level')
        assert.match(level,/^\d+$/)
        const before=page.url()
        if(keyboard)await sun.press('Enter')
        else await press(sun)
        await overview.waitFor()
        const steps=by('sun-steps')
        await steps.waitFor()
        assert.equal(await steps.getAttribute('data-completed'),String(completed))
        const ids=await by('sun-direction').evaluateAll(rows=>rows.map(row=>row.dataset.direction))
        assert.deepEqual(ids.sort(),tracks.map(t=>t.id).sort())
        assert.ok(await overview.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Overview must fit horizontally')
        if(keyboard)await page.keyboard.press('Escape')
        else await press(by('sun-close'))
        await overview.waitFor({state:'hidden'})
        await sun.waitFor()
        assert.equal(page.url(),before,'Closing the Sun should leave the same sky visible')
        return Number(level)
      }
      async function finishStep(track,mode){
        const title=page.locator('.gMapTop h1')
        await title.waitFor()
        assert.equal(await title.innerText(),track.title)
        const target=track===first?first.steps.find(step=>step.id!==second.steps[0].id):track.steps[0]
        const row=page.locator('.gStep').filter({has:by('step-open').filter({hasText:target.title})})
        await press(row.locator('.gCheck'))
        await row.locator('.gCheck[aria-checked=true]').waitFor()
        await row.getByTestId('step-test-start').waitFor()
        // A mark on its own produces no activity. The authenticated game
        // response following the successful test triggers the flight.
        const confirmed=page.waitForResponse(async response=>{
          if(!response.url().endsWith('/cabinet/game')||response.request().method()!=='GET')return false
          return (await response.json()).verified[track.id]?.includes(target.id)
        })
        await passStep(page,track,target)
        await confirmed
        await press(by(mode==='paths'?'all-roles':'cabinet-open'))
        const sky=by(mode+'-solar')
        await sky.waitFor()
        const flight=sky.locator('canvas[data-energy]')
        if(!mobile){
          await flight.waitFor({state:'attached'})
          assert.equal(await flight.getAttribute('data-energy'),track.id)
          await flight.waitFor({state:'detached'})
        }else assert.equal(await flight.count(),0)
      }
      await page.goto(url.href)
      await by('auth-consent').waitFor()
      assert.equal(await by('stage-student').count(),0)
      await page.evaluate(key=>sessionStorage.setItem('pulse.cabinet.session',key),token)
      await page.reload()
      await press(by('all-roles'))
      assert.equal(await summary('paths',0,[first]),0)
      // A recommended role becomes a second planet only after the user starts it.
      await press(by('suggestions').locator('[data-direction="'+second.id+'"]'))
      await finishStep(second,'paths')
      await by('paths-search').fill(first.title)
      assert.equal(await by('paths-solar').getAttribute('data-count'),'1')
      const level=await summary('paths',1,[first,second],!mobile)
      assert.ok(level>0)
      assert.equal(await by('paths-search').inputValue(),first.title)
      await by('paths-search').press('Enter')
      await finishStep(first,'profile')
      await by('profile-search').fill(second.title)
      assert.equal(await by('profile-solar').getAttribute('data-count'),'1')
      const next=await summary('profile',2,[first,second])
      assert.ok(next>=level)
      assert.equal(await by('profile-search').inputValue(),second.title)
      await press(by('map-top'))
      assert.equal(await summary('paths',2,[first,second]),next)
      await page.reload()
      await by('paths-sun').and(page.locator('[data-level="'+next+'"]')).waitFor()
      assert.equal(await summary('paths',2,[first,second]),next)
      assert.equal(await by('paths-solar').locator('canvas[data-energy]').count(),0)
      // Reverting a mark must keep verified XP. A mark immediately undone
      // should not emit a phantom flight when returning to the sky.
      await press(by('paths-sun'))
      await press(by('sun-direction').and(page.locator('[data-direction="'+first.id+'"]')))
      await page.locator('.gMapTop h1').waitFor()
      assert.equal(await page.locator('.gMapTop h1').innerText(),first.title)
      await press(page.locator('.gCheck[aria-checked=true]').first())
      await press(by('step-done'))
      await press(page.locator('.gCheck[aria-checked=true]').first())
      await press(by('all-roles'))
      assert.equal(await summary('paths',2,[first,second]),next)
      assert.equal(await by('paths-solar').locator('canvas[data-energy]').count(),0)
      await press(by('paths-sun'))
      await press(overview.locator('.sunRecords>button'))
      await press(by('ranking-join'))
      await by('ranking-training').waitFor()
      assert.equal(await by('ranking-training').innerText(),'2')
      await press(by('ranking-leave'))
      await by('ranking-join').waitFor()
      await press(by('ranking-close'))
      await by('paths-sun').waitFor()
      await checkResults()
    }finally{await context.close()}
  }
}finally{await browser.close()}
