import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs city-explore')
assert.equal(url.hostname,'127.0.0.1')
async function post(path,data){
  const response=await fetch(new URL('/api/v1/'+path,url),{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  })
  assert.equal(response.status,200,path)
  return response.json()
}

const python='14'
let plan=await post('plan',{minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]})
for(const id of ['16','3',python]){
  if(plan.tracks.some(t=>t.id===id))continue
  plan=(await post('plan/add-direction',{plan,track_id:plan.tracks[0].id,done:[],direction_id:id})).plan
}

const browser=await launchBrowser()
try{
  // An untouched owner and an owner who finished the previous four-mission game.
  await check(390,844,'16',0)
  await check(1280,840,'3',4)
}finally{await browser.close()}

async function check(width,height,id,pythonLevel){
  const mobile=width<920
  const {context,page,checkResults}=await makeSession(browser,{width,height,mobile,name:'city-explore-'+width})
  const by=testId=>page.getByTestId(testId)
  const entry=by('legacy-open'),marker=by('city-marker'),game=by('legacy-game')
  const scene=game.locator('canvas[data-testid="legacy-scene"][data-buildings][data-zoom]')
  const district=by('city-district')
  const graphicsErrors=[]
  page.on('console',message=>{
    if(/GL_INVALID|WebGL: too many errors|GL_OUT_OF_MEMORY/.test(message.text()))graphicsErrors.push(message.text())
  })
  async function press(target){
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    if(mobile)await target.tap()
    else await target.click()
  }
  async function progress(){
    return page.evaluate(()=>{
      const {selected,started,done,played,plan}=JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey
      const cities=storage=>Object.fromEntries(Object.keys(storage)
        .filter(key=>/^pulse\.(demo\.)?aurora\./.test(key)).map(key=>[key,storage.getItem(key)]))
      return {selected,started,done,played,signature:plan.signature,local:cities(localStorage),session:cities(sessionStorage)}
    })
  }
  try{
    await page.goto(url.href)
    await by('stage-student').waitFor()
    const seed=await page.evaluate(()=>localStorage.getItem('pulse.planet.guest.v1'))
    assert.match(seed,/^[a-f0-9]{32}$/)
    const key='pulse.aurora.v1.'+seed
    const journey={plan,selected:id,started:[id,python],done:{[id]:[],[python]:[]},played:{}}
    await page.evaluate(({key,pythonLevel,journey})=>{
      if(pythonLevel)localStorage.setItem(key,String(pythonLevel))
      sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
        step:'results',restored:true,person:{minor:false,year:'1'},answers:[],journey
      }))
    },{key,pythonLevel,journey})
    await page.reload()
    await entry.waitFor()
    await marker.waitFor()
    assert.equal(await page.locator('.gMapTop h1').innerText(),plan.tracks.find(t=>t.id===id).title)
    assert.equal(await marker.getAttribute('data-level'),'0')
    assert.match(await entry.innerText(),/0\s*из\s*10/)
    const before=await progress()
    assert.deepEqual(before.local,pythonLevel?{[key]:String(pythonLevel)}:{})
    assert.deepEqual(before.session,{})
    await press(entry)
    await game.waitFor()
    assert.equal(await game.getAttribute('data-mode'),'quest')
    assert.equal(await scene.getAttribute('data-work'),'0')
    await by('quest-run').waitFor()
    await press(by('quest-tour'))
    assert.equal(await game.getAttribute('data-mode'),'explore')
    await scene.waitFor()
    assert.equal(await scene.getAttribute('data-tone'),id)
    assert.equal(await scene.getAttribute('data-buildings'),'700')
    assert.equal(await scene.getAttribute('data-restored'),'4')
    assert.equal(await scene.getAttribute('data-night'),'true')
    assert.equal(await game.locator('form:visible,textarea:visible,[data-testid^="legacy-step-"],[data-testid="legacy-code"],[data-testid="legacy-run"],[data-testid="legacy-complete"],[data-testid="legacy-replay-bus"],[data-testid="city-bus-status"]').count(),0)
    const target=(await district.inputValue())==='port'?'center':'port'
    await district.selectOption(target)
    assert.equal(await scene.getAttribute('data-district'),target)
    assert.deepEqual(await progress(),before,'Exploring the city changed study or Python progress')
    await press(by('legacy-back'))
    await game.waitFor({state:'hidden'})
    await entry.waitFor()
    assert.deepEqual(await progress(),before,'Closing the city recorded a false achievement')

    // Switch through the UI without reloading so an in-memory level leak is visible too.
    await press(by(mobile?'map-top':'all-roles'))
    await by('paths-page').waitFor()
    await press(by('switch-track').and(page.locator('[data-direction="'+python+'"]')))
    await by('paths-page').waitFor({state:'hidden'})
    await marker.waitFor()
    assert.equal(await marker.getAttribute('data-level'),String(pythonLevel))
    assert.match(await entry.innerText(),new RegExp(pythonLevel+'\\s*из\\s*10'))
    await press(entry)
    await by('legacy-code').waitFor()
    await scene.waitFor()
    assert.equal(await game.getAttribute('data-level'),String(pythonLevel))
    assert.equal(await scene.getAttribute('data-restored'),String(pythonLevel))
    assert.equal(await by('legacy-step-'+pythonLevel).getAttribute('aria-current'),'step')
    assert.equal(await by('legacy-complete').isVisible(),false)
    await press(by('legacy-back'))
    await game.waitFor({state:'hidden'})
    assert.deepEqual((await progress()).local,before.local)
    assert.deepEqual(graphicsErrors,[])
    await checkResults()
  }finally{await context.close()}
}
