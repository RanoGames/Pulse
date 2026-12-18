import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
import {passStep,verifyStep} from './step-checks.mjs'
import {setGlass} from './glass-controls.mjs'

// node qa/isolated.mjs leaderboard
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Use a disposable local site')
assert.equal(url.hostname,'127.0.0.1')
async function post(path,data,token){
  const res=await fetch(new URL('/api/v1/'+path,url),{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)})
  assert.equal(res.status,200,path)
  return res.json()
}
async function register(){
  const {token}=await post('cabinet/register',{login:'Private'+randomBytes(5).toString('hex'),
    password:randomBytes(12).toString('hex'),consent:true,planet_seed:randomBytes(16).toString('hex')})
  return token
}
const first=await register()
const plan=await post('plan',{minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]},first)
const [design,analytics]=['16','3'].map(id=>plan.tracks.find(track=>track.id===id))
assert.ok(design&&analytics,'Expected design and analytics in the local plan')
function journey(count){
  return {plan,selected:design.id,started:[design.id,analytics.id],played:{},
    done:{[design.id]:design.steps.slice(0,count).map(step=>step.id),[analytics.id]:[]}}
}
async function account(count,existing){
  const token=existing??await register()
  await post('cabinet/versions',{version:0,journey:journey(count)},token)
  return token
}
const join=(token,enabled)=>post('cabinet/leaderboard',{enabled},token)
const [peer,third,fourth]=await Promise.all([account(1,first),account(2),account(0)])
await verifyStep(post,third,plan,design,design.steps[0])
const browser=await launchBrowser()
try{
  for(const [width,height] of [[390,844],[320,568],[1440,900]])await check(width,height)
}finally{await browser.close()}

async function surfaces(canvases){
  return Promise.all(canvases.map(async canvas=>{
    const side=Math.floor(canvas.width*.65),margin=Math.floor((canvas.width-side)/2)
    const pixels=canvas.getContext('2d').getImageData(margin,margin,side,side).data
    if(!pixels[3])throw Error('Missing planet surface')
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))).join('.')
  }))
}

async function check(width,height){
  const token=await account(1)
  const mobile=width<920
  const {context,page,checkResults}=await makeSession(browser,{width,height,mobile,name:'leaderboard-'+width})
  const by=id=>page.getByTestId(id)
  const board=by('ranking')
  const rows=board.getByTestId('ranking-entry')
  const mine=rows.and(page.locator('[data-self=true]'))
  async function press(target){
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    if(mobile)await target.tap()
    else await target.click()
  }
  async function fits(){
    await page.evaluate(()=>document.fonts.ready)
    const clipped=await board.evaluate(el=>{
      const root=document.documentElement
      return [root,el,...el.querySelectorAll('canvas,button,h2')].filter(node=>{
        const box=node.getBoundingClientRect()
        return node.scrollWidth>node.clientWidth+1||box.left< -1||box.right>root.clientWidth+1
      }).map(el=>el.className)
    })
    assert.deepEqual(clipped,[],'Leaderboard clipped at '+width+'px '+clipped)
    assert.doesNotMatch(await board.innerText(),/Private|вымышлены|Демо/)
  }
  async function focus(){
    const updated=page.waitForResponse(r=>r.url().includes('/cabinet/leaderboard?'))
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await updated
  }
  async function close(){
    await press(by('ranking-close'))
    await board.waitFor({state:'hidden'})
    await by('ranking-open').waitFor()
  }
  try{
    // Neither a direct ranking link nor an old guest map grants access.
    await page.goto(new URL('#ranking/all',url).href)
    await by('auth-consent').waitFor()
    await page.evaluate(journey=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
      step:'results',restored:true,person:{minor:false,year:'1'},answers:[],journey
    })),journey(1))
    await page.reload()
    await by('auth-consent').waitFor()
    assert.equal(await by('stage-student').count(),0)
    assert.equal(await board.count(),0)
    assert.equal(await by('ranking-open').count(),0)
    // Withdrawal remains available from the profile without a selected map.
    if(width===390){
      const {token:other}=await post('cabinet/register',{login:'Hidden'+randomBytes(5).toString('hex'),
        password:randomBytes(12).toString('hex'),consent:true})
      await join(other,true)
      await page.evaluate(key=>{
        history.replaceState(null,'',location.pathname+'#profile')
        sessionStorage.setItem('pulse.cabinet.session',key)
      },other)
      await page.reload()
      await press(by('ranking-leave'))
      await page.getByText('Участие отключено. Прогресс сохранён.').waitFor()
      const response=await fetch(new URL('/api/v1/cabinet/leaderboard',url),
        {redirect:'error',headers:{Authorization:'Bearer '+other}})
      assert.equal((await response.json()).enabled,false)
    }
    await page.evaluate(token=>{
      history.replaceState(null,'',location.pathname)
      sessionStorage.setItem('pulse.cabinet.session',token)
    },token)
    await page.reload()
    await by('ranking-open').waitFor()
    if(width===1440||width===390){
      await by('cabinet-open').click()
      await setGlass(page,true)
      await page.goBack()
      await by('ranking-open').waitFor()
    }
    const moon=by('planet-progress').locator('[data-place=moon] canvas').first()
    await moon.waitFor({state:'attached'})
    const [planet]=await moon.evaluateAll(surfaces)
    await press(by('ranking-open'))
    await by('ranking-empty').waitFor()
    assert.equal(await rows.count(),0)
    assert.equal(await board.getAttribute('data-direction'),design.id)
    assert.ok((await board.textContent()).includes(design.title))
    await fits()
    await press(by('ranking-join'))
    await mine.waitFor()
    assert.equal(await rows.count(),1)
    assert.equal(await mine.getAttribute('data-place'),'1')
    assert.equal(await mine.getAttribute('data-score'),'0','Personal marks grant no ranking credit')
    assert.equal(await by('ranking-training').innerText(),'0')
    const alias=await mine.locator('strong').textContent()
    assert.match(alias,/ · [A-F0-9]{6}/)
    assert.deepEqual(await mine.locator('canvas').evaluateAll(surfaces),[planet])
    await fits()
    await press(mine)
    const viewer=by('ranking-viewer')
    await viewer.locator('.globeCanvas[data-ready]').waitFor()
    assert.equal(await viewer.getByRole('button',{name:'Следующий участник'}).count(),0)
    await press(page.getByRole('button',{name:'Закрыть',exact:true}))
    await viewer.waitFor({state:'hidden'})
    await join(peer,true)
    await focus()
    await rows.nth(1).waitFor()
    assert.deepEqual(await rows.evaluateAll(items=>items.map(row=>row.dataset.place)),['1','1'])
    assert.equal(await board.locator('.rankCrown').count(),2)
    await fits()
    await Promise.all([join(third,true),join(fourth,true)])
    await focus()
    await rows.nth(3).waitFor()
    assert.deepEqual(await rows.evaluateAll(items=>items.map(row=>row.dataset.place)),['1','2','2','2'])
    const icons=await rows.locator('canvas').evaluateAll(surfaces)
    assert.equal(new Set(icons).size,4,'Students share the same terrain')
    await fits()
    await press(rows.first())
    await viewer.locator('.globeCanvas[data-ready]').waitFor()
    await press(viewer.getByRole('button',{name:'Предыдущий участник'}))
    assert.equal(await viewer.getAttribute('data-place'),'2')
    await press(page.getByRole('button',{name:'Закрыть',exact:true}))
    await close()
    await by('ranking-open').filter({hasText:'2-е место'}).waitFor()
    for(let i=1;i<design.steps.length;i++)await press(by('step-done'))
    await passStep(page,design,design.steps[0],false)
    assert.equal(await by('study-streak').getAttribute('data-today'),'false')
    assert.equal(await by('step-confirmed-count').innerText(),'0 из '+design.steps.length)
    await by('ranking-open').filter({hasText:'2-е место'}).waitFor()
    for(const step of design.steps)await passStep(page,design,step)
    await by('study-streak').and(page.locator('[data-today=true]')).waitFor()
    await by('ranking-open').filter({hasText:'1-е место'}).waitFor()
    const saved=page.waitForResponse(r=>r.url().endsWith('/cabinet/versions')&&r.request().method()==='POST')
    await press(page.locator('.gCheck').first())
    assert.equal((await saved).status(),200)
    await page.reload()
    await by('step-confirmed-count').filter({hasText:design.steps.length+' из '+design.steps.length}).waitFor()
    assert.equal(await page.locator('.gCheck').first().getAttribute('aria-checked'),'false')
    assert.equal(await by('step-verified').count(),design.steps.length)
    await press(by('ranking-open'))
    await mine.waitFor()
    assert.equal(await mine.getAttribute('data-score'),'1000')
    assert.equal(await mine.getAttribute('data-place'),'1')
    assert.equal(await mine.locator('strong').textContent(),alias)
    await press(by('ranking-overall'))
    await by('ranking-training').waitFor()
    assert.equal(await mine.getAttribute('data-score'),String(design.steps.length))
    assert.deepEqual(await mine.locator('canvas').evaluateAll(surfaces),[planet])
    await press(by('ranking-leave'))
    await by('ranking-join').waitFor()
    assert.equal(await mine.count(),0)
    assert.equal(await rows.count(),3)
    await press(by('ranking-direction'))
    await by('ranking-join').waitFor()
    assert.equal(await mine.count(),0)
    await press(by('ranking-join'))
    await mine.waitFor()
    assert.equal(await mine.locator('strong').textContent(),alias)
    await press(by('ranking-leave'))
    await by('ranking-join').waitFor()
    await checkResults()
  }finally{
    await context.close()
    await Promise.all([token,peer,third,fourth].map(key=>join(key,false)))
  }
}
