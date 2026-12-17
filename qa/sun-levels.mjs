// node qa/isolated.mjs sun-levels — check actual plan totals on both sides of each stage.
import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
async function request(path,data){
  const r=await fetch(new URL('/api/v1/plan'+path,url),{
    redirect:'error',...(data&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  })
  assert.equal(r.status,200,path)
  return r.json()
}
let plan=await request('',{minor:false,answers:[{id:'interest',text:'Хочу программировать на Python'}]})
for(const {id} of (await request('/directions')).directions){
  if(plan.tracks.some(t=>t.id===id))continue
  plan=(await request('/add-direction',{plan,track_id:plan.tracks[0].id,direction_id:id,done:[]})).plan
}
assert.equal(plan.tracks.length,36)
const all=plan.tracks.reduce((n,t)=>n+t.steps.length,0)
assert.ok(all>=100)
const browser=await launchBrowser()
try{
  const {context,page,checkResults}=await makeSession(browser,{width:390,height:844,mobile:true,name:'sun-levels'})
  try{
    const by=id=>page.getByTestId(id)
    await page.goto(url.href)
    await by('stage-student').waitFor()
    const stages=[[0,0],[1,1],[10,1],[11,2],[25,2],[26,3],[50,3],[51,4],[99,4],[100,5],[all,5]]
    for(const [count,stage] of stages){
      await page.evaluate(({plan,count})=>{
        let left=count
        const done={}
        for(const t of plan.tracks){
          done[t.id]=t.steps.slice(0,left).map(s=>s.id)
          left-=done[t.id].length
        }
        sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({step:'results',restored:true,
          person:{minor:false,year:'1'},answers:[],
          journey:{plan,selected:plan.tracks[0].id,started:plan.tracks.map(t=>t.id),done,played:{}}}))
      },{plan,count})
      await page.reload()
      await by('map-top').waitFor()
      if(!await by('paths-solar').isVisible())await by('map-top').tap()
      const canvas=by('paths-solar').locator('canvas[data-ready=true]')
      await canvas.waitFor()
      assert.equal(await canvas.getAttribute('data-star-level'),String(Math.min(100,count)))
      assert.equal(await canvas.getAttribute('data-energy'),null)
      assert.equal(await by('switch-track').count(),36)
      await by('paths-sun').tap()
      await by('sun-steps').waitFor()
      assert.equal(await by('sun-steps').getAttribute('data-completed'),String(count))
      assert.equal(await by('sun-direction').count(),36)
      const hero=by('sun-overview').locator('.sunHero')
      assert.equal(await hero.getAttribute('data-stage'),String(stage))
      console.log('Level',Math.min(100,count),'stage',stage)
      assert.ok((await hero.innerText()).includes((count*10)+' XP'))
      assert.ok(await by('sun-overview').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
      if(process.env.SUN_QA_ART_DIR&&[0,1,11,26,51,100].includes(count)){
        await hero.screenshot({path:process.env.SUN_QA_ART_DIR+'/sun-'+stage+'.png'})
      }
      await by('sun-close').tap()
    }
    await checkResults()
  }finally{await context.close()}
}finally{await browser.close()}
