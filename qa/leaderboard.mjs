import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

// node qa/isolated.mjs leaderboard
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Use a disposable local site')
assert.equal(url.hostname,'127.0.0.1')
const response=await fetch(new URL('/api/v1/plan',url),{
  method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]})
})
assert.equal(response.status,200)
const plan=await response.json()
const [design,analytics]=['16','3'].map(id=>plan.tracks.find(track=>track.id===id))
assert.ok(design&&analytics,'Expected design and analytics in the local plan')
const done={[design.id]:[design.steps[0].id],[analytics.id]:[]}

const browser=await launchBrowser()
try{
  for(const [width,height] of [[390,844],[320,568],[1440,900]])await check(width,height)
}finally{await browser.close()}

// Only hash the opaque centre. Translucent pixels at the rim may be rounded
// differently after a GPU readback, even for the same underlying terrain.
async function surfaces(canvases){
  return Promise.all(canvases.map(async canvas=>{
    const side=Math.floor(canvas.width*.65),margin=Math.floor((canvas.width-side)/2)
    const pixels=canvas.getContext('2d').getImageData(margin,margin,side,side).data
    if(!pixels[3])throw Error('Missing planet surface')
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))).join('.')
  }))
}

async function check(width,height){
  const mobile=width<920
  const {context,page,checkResults}=await makeSession(browser,{width,height,mobile,name:'leaderboard-'+width})
  const by=id=>page.getByTestId(id)
  const board=by('ranking')
  const rows=board.getByTestId('ranking-entry')
  async function press(target){
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    if(mobile)await target.tap()
    else await target.click()
  }
  async function switchTo(track){
    await press(by(mobile?'map-top':'all-roles'))
    await by('paths-page').waitFor()
    await press(by('switch-track').and(page.locator('[data-direction="'+track.id+'"]')))
    await by('paths-page').waitFor({state:'hidden'})
  }
  async function readBoard(track){
    const heading=page.locator('.gMapTop h1')
    await heading.waitFor()
    assert.equal(await heading.innerText(),track.title)
    const moon=by('planet-progress').locator('[data-place=moon] canvas').first()
    await moon.waitFor({state:'attached'})
    const [mine]=await moon.evaluateAll(surfaces)
    await press(by('ranking-open'))
    await board.waitFor()
    assert.equal(await board.getAttribute('data-direction'),track.id)
    assert.ok((await board.textContent()).includes(track.title),'Missing profession name')
    await rows.first().waitFor()
    await page.evaluate(()=>document.fonts.ready)
    const entries=await rows.evaluateAll(items=>items.map(row=>({
      place:Number(row.dataset.place),score:Number(row.dataset.score),self:row.dataset.self==='true',
      planets:row.querySelectorAll('canvas').length
    })))
    assert.deepEqual(entries.map(row=>row.place).sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+1))
    assert.equal(entries.filter(row=>row.self).length,1)
    const ordered=entries.slice().sort((a,b)=>a.place-b.place)
    assert.ok(ordered.every((row,i)=>i===0||row.score<=ordered[i-1].score))
    assert.equal(entries.find(row=>row.self).score,Math.round(done[track.id].length*1000/track.steps.length))
    assert.ok(entries.every(row=>row.planets===1),'Expected a planet for every participant')
    const icons=await rows.locator('canvas').evaluateAll(surfaces)
    assert.equal(new Set(icons).size,entries.length,'Participants share the same terrain')
    assert.equal(icons[entries.findIndex(row=>row.self)],mine,'My terrain differs from the learning map')
    const fits=await board.evaluate(el=>{
      const root=document.documentElement
      return [root,el,...el.querySelectorAll('[data-testid="ranking-entry"],canvas,button')].every(node=>{
        const box=node.getBoundingClientRect()
        return node.scrollWidth<=node.clientWidth+1&&box.left>=-1&&box.right<=root.clientWidth+1
      })
    })
    assert.ok(fits,'Leaderboard clipped at '+width+'px')
    await press(board.getByTestId('ranking-close'))
    await board.waitFor({state:'hidden'})
    await by('ranking-open').waitFor()
    assert.equal(await heading.innerText(),track.title)
    const state=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey)
    assert.equal(state.selected,track.id)
    assert.deepEqual(state.done,done,'Viewing the leaderboard changed progress')
    return entries.map((entry,i)=>({...entry,icon:icons[i]})).sort((a,b)=>a.place-b.place)
  }
  try{
    await page.goto(url.href)
    await by('stage-student').waitFor()
    await page.evaluate(journey=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
      step:'results',restored:true,person:{minor:false,year:'1'},answers:[],journey
    })),{plan,selected:design.id,started:[design.id,analytics.id],done,played:{}})
    await page.reload()
    const original=await readBoard(design)
    await switchTo(analytics)
    const other=await readBoard(analytics)
    assert.notEqual(other.find(row=>row.self).icon,original.find(row=>row.self).icon)
    await switchTo(design)
    assert.deepEqual(await readBoard(design),original,'Places or planets changed on reopening')
    for(let i=1;i<design.steps.length;i++)await press(by('step-done'))
    await press(by('ranking-open'))
    const mine=rows.and(page.locator('[data-self=true]'))
    assert.equal(await mine.getAttribute('data-place'),'1')
    assert.equal(await mine.getAttribute('data-score'),'1000')
    await press(mine)
    const viewer=by('ranking-viewer')
    await viewer.locator('.globeCanvas[data-ready]').waitFor()
    assert.equal(await viewer.getAttribute('data-place'),'1')
    await press(viewer.getByRole('button',{name:'Предыдущий участник'}))
    assert.equal(await viewer.getAttribute('data-place'),'12')
    await press(page.getByRole('button',{name:'Закрыть',exact:true}))
    await viewer.waitFor({state:'hidden'})
    await page.goBack()
    await board.waitFor({state:'hidden'})
    await by('ranking-open').waitFor()
    await checkResults()
  }finally{await context.close()}
}
