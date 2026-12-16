import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

// Start with a signed, local plan. Exercise profile edits on an anonymous
// student without a cabinet, external services or applications to employers.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs paths')
const browser=await launchBrowser()
try{
  for(const [width,height] of [[390,844],[320,568]])await check(width,height)
}finally{await browser.close()}

async function check(width,height){
  const {context,page,capture,checkResults}=await makeSession(browser,{width,height,mobile:true,name:'paths-'+width})
  const by=id=>page.getByTestId(id)
  const journey=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey)
  const onMap=page.locator('.gMapTop h1')
  const trackButton=id=>page.locator('[data-testid="switch-track"][data-direction="'+id+'"]')
  async function tap(target){
    // Leave space for the fixed tab bar on short screens.
    await target.waitFor()
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await target.tap()
  }
  async function map(id,done){
    await onMap.waitFor()
    await page.waitForFunction(key=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey.selected===key,id)
    const j=await journey()
    const track=j.plan.tracks.find(t=>t.id===id)
    assert.equal(await onMap.innerText(),track.title)
    assert.deepEqual(j.done[id]??[],done?[track.steps[0].id]:[])
    assert.equal(await page.locator('.gCheck[aria-checked=true]').count(),done?1:0)
    return track
  }
  async function completeFirst(id){
    await map(id,false)
    await tap(by('step-done'))
    await page.waitForFunction(key=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey.done[key]?.length===1,id)
    return map(id,true)
  }
  try{
    await page.goto(url.href)
    await by('stage-student').waitFor()
    const response=await page.request.post(new URL('/api/v1/plan',url).href,{
      data:{minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]}
    })
    assert.equal(response.status(),200)
    const plan=await response.json()
    assert.equal(plan.tracks.length,2)
    assert.ok(!plan.tracks.some(t=>t.id==='14'))
    const selected=(plan.tracks.find(t=>t.id==='16')??plan.tracks[0]).id
    await page.evaluate(({plan,selected})=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
      step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
      journey:{plan,selected,done:{},played:{}}
    })),{plan,selected})
    await page.reload()
    const first=await completeFirst(selected)
    await tap(by('all-roles'))
    await by('paths-page').waitFor()
    assert.equal(await page.locator('dialog[open]').count(),0)
    await tap(by('path-add'))
    await by('path-search').fill('Python')
    const start=page.locator('[data-testid="path-start"][data-direction="14"]')
    await start.waitFor()
    assert.match(await start.innerText(),/Python/)
    await capture('catalog')
    await tap(start)
    const python=await completeFirst('14')
    assert.match(python.title,/Python/)
    await capture('python')
    await tap(by('cabinet-open'))
    await by('profile-page').waitFor()
    await by('profile-track').nth(1).waitFor()
    assert.equal(await by('profile-track').count(),2)
    const skills=by('skill-overview')
    await skills.waitFor()
    assert.equal(await skills.evaluate(el=>el.open),false)
    await tap(skills.locator('summary'))
    const learned=skills.locator('.profileSkills').filter({hasText:'Пройдены материалы'})
    for(const track of [first,python]){
      await learned.getByText(track.steps[0].skill,{exact:true}).waitFor()
    }
    await tap(skills.locator('summary'))
    for(const track of [first,python]){
      const planet=page.locator('[data-testid="profile-track"][data-direction="'+track.id+'"]')
      assert.ok((await planet.getAttribute('aria-label')).includes(track.title))
      await tap(planet)
      const detail=by('profile-direction')
      await detail.waitFor()
      assert.ok((await detail.innerText()).includes(track.title))
      assert.match(await detail.innerText(),/1 из 3 шагов/)
      await by('profile-map').waitFor()
      await tap(by('profile-direction-back'))
      await detail.waitFor({state:'hidden'})
    }
    await tap(by('edit-search'))
    await by('job-status').selectOption('looking')
    await by('experience-years').fill('2')
    await tap(by('save-job-status'))
    await by('edit-search').getByText('Ищу работу').waitFor()
    assert.match(await by('edit-search').innerText(),/2 года/)
    await capture('profile')
    const interests=by('profile-interests')
    if(!await interests.evaluate(el=>el.open))await tap(interests.locator('summary'))
    await tap(interests.getByTestId('tune'))
    await by('correction').fill('Хочу больше практики с данными и таблицами')
    const before=await journey()
    const [adjust]=await Promise.all([
      page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/plan/adjust'),
      tap(by('preview-change'))
    ])
    assert.equal(adjust.status(),200)
    assert.equal(adjust.request().postDataJSON().keep_directions,true)
    const proposed=(await adjust.json()).proposal
    assert.deepEqual(proposed.plan.tracks,before.plan.tracks,'Interest edit discarded an existing path')
    assert.equal(proposed.track_id,python.id)
    await by('profile-proposal').waitFor()
    await tap(by('profile-proposal').getByRole('button',{name:'Применить изменения'}))
    await by('profile-proposal').waitFor({state:'hidden'})
    await tap(by('map-top'))
    await by('paths-page').waitFor()
    const updated=await journey()
    for(const track of [first,python]){
      await trackButton(track.id).waitFor()
      assert.ok((await trackButton(track.id).getAttribute('aria-label')).includes(track.title))
      assert.deepEqual(updated.done[track.id],before.done[track.id])
    }
    await capture('learning')
    await by('paths-search').fill('Нет такого направления')
    assert.equal(await by('paths-solar').isVisible(),false)
    await tap(page.getByRole('button',{name:'Показать все планеты'}))
    await by('paths-search').fill(first.title)
    assert.equal(await by('paths-solar').getAttribute('data-count'),'1')
    await tap(trackButton(first.id))
    await map(first.id,true)
    await tap(by('all-roles'))
    assert.equal(await by('paths-search').inputValue(),'')
    assert.equal(await by('paths-solar').getAttribute('data-count'),'2')
    await tap(trackButton(first.id))
    await map(first.id,true)
    await page.reload()
    await map(first.id,true)
    const restored=await journey()
    for(const id of [first.id,python.id])assert.deepEqual(restored.done[id],before.done[id])
    assert.equal(restored.job_status,'looking')
    assert.equal(restored.experience_months,24)
    assert.equal(restored.plan.signature,proposed.plan.signature)
    await tap(by('map-top'))
    await tap(trackButton(python.id))
    await map(python.id,true)
    await checkResults()
  }finally{await context.close()}
}
