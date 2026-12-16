import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs profile-motion')

// Observe the first commit in the page itself. A round trip to Playwright can
// miss the initial face and several frames on a busy machine.
function followFlight(button,back){
  const selector=back?'[data-testid="profile-solar"]':'[data-testid="profile-direction"] [data-testid="globe"]'
  const attribute=back?'data-returning':'data-arriving'
  const angle=Number(button.dataset.longitude)
  const frames=[]
  return new Promise((resolve,reject)=>{
    let raf,start
    const observer=new MutationObserver(sample)
    const timer=setTimeout(()=>{stop();reject(Error('Missing or unfinished '+attribute))},3000)
    function stop(){
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
    function sample(){
      const scene=document.querySelector(selector)
      if(!scene)return
      const marker=scene.getAttribute(attribute)
      if(start===undefined&&marker===null)return
      start??=performance.now()
      const frame={ms:performance.now()-start,marker}
      if(back){
        frame.width=scene.querySelector('.planetReturn')?.getBoundingClientRect().width
      }else{
        frame.spin=Number(scene.dataset.longitude)
        frame.width=scene.querySelector('[data-testid="earth"]').getBoundingClientRect().width
        frame.moons=Array.from(scene.querySelectorAll('[data-place="moon"]'),moon=>{
          const transform=getComputedStyle(moon).transform
          return transform==='none'?1:new DOMMatrixReadOnly(transform).a
        })
      }
      frames.push(frame)
      if(marker===null){stop();resolve({angle,frames})}
    }
    function tick(){raf=requestAnimationFrame(tick);sample()}
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:[attribute]})
    raf=requestAnimationFrame(tick)
    button.click()
  })
}

function assertDuration(frames,ms){
  const elapsed=frames.at(-1).ms
  const gap=Math.max(16,...frames.slice(1).map((f,i)=>f.ms-frames[i].ms))
  assert.ok(frames.length>3&&elapsed>=ms-55&&elapsed<=ms+Math.min(180,2*gap+20),
    'Expected '+ms+' ms plus frame allowance, got '+elapsed.toFixed(1)+' ms')
  assert.equal(frames.at(-1).marker,null)
}

const browser=await launchBrowser()
try{
  for(const [width,height] of [[390,844],[1280,840]]){
    const {page,context,checkResults}=await makeSession(browser,{width,height,mobile:width<920,name:'profile-motion-'+width})
    const by=id=>page.getByTestId(id)
    try{
      await page.emulateMedia({reducedMotion:'no-preference'})
      await page.goto(url.href)
      const response=await page.request.post(new URL('/api/v1/plan',url).href,{
        data:{answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]}
      })
      assert.equal(response.status(),200)
      const plan=await response.json()
      await page.evaluate(plan=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
        step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
        journey:{plan,selected:plan.tracks[0].id,started:plan.tracks.map(t=>t.id),done:{},played:{}}
      })),plan)
      await page.reload()
      await by('cabinet-open').click()
      const id=plan.tracks[1].id
      const target=by('profile-track').and(page.locator('[data-direction="'+id+'"]'))
      await target.waitFor()
      // Wait until the original front meridian is actually on the far side.
      await page.waitForFunction(id=>Math.abs(Number(document.querySelector(
        '[data-testid="profile-track"][data-direction="'+id+'"]')?.dataset.longitude))>Math.PI/2,id,{timeout:16000})
      const {angle,frames}=await target.evaluate(followFlight,false)
      assertDuration(frames,420)
      const first=frames[0],last=frames.at(-1)
      assert.equal(await by('profile-direction').getAttribute('data-direction'),id)
      assert.ok(Math.abs(first.spin-angle)<.01,'The zoom should start on the selected face')
      assert.ok(frames.some(f=>Math.abs(f.spin)>.15&&Math.abs(f.spin)<Math.abs(angle)-.15),'Missing turn')
      assert.ok(Math.abs(last.spin)<.01,'The globe should face forward on arrival')
      assert.ok(last.width>first.width*2,'The globe should grow during the turn')
      assert.deepEqual(first.moons,[0,0,0])
      assert.ok(frames.some(({moons:[a,b,c]})=>a>b&&b>c&&c>0),'Moons should appear in sequence')
      assert.ok(frames.every(({moons},i)=>!i||moons.every((size,j)=>size>=frames[i-1].moons[j])))
      assert.deepEqual(last.moons,[1,1,1])

      const returned=await by('profile-direction-back').evaluate(followFlight,true)
      assertDuration(returned.frames,380)
      assert.ok(returned.frames.slice(0,-1).every(frame=>frame.marker===id))
      const widths=returned.frames.map(f=>f.width).filter(w=>w>0)
      assert.ok(widths.length>=3&&widths[0]>widths.at(-1)*2,'The globe should shrink back onto its orbit: '+widths.map(Math.round))
      assert.ok(widths.some(w=>w<widths[0]-5&&w>widths.at(-1)+5),'Missing intermediate return size')
      assert.equal(await by('profile-solar').locator('.planetReturn').count(),0)
      assert.equal(await by('profile-direction').count(),0)
      assert.equal(await by('profile-track').count(),plan.tracks.length)
      await target.waitFor()
      const initial=await target.getAttribute('data-longitude')
      await page.waitForFunction(({id,initial})=>{
        const node=document.querySelector('[data-testid="profile-track"][data-direction="'+id+'"]')
        return node?.dataset.longitude&&node.dataset.longitude!==initial
      },{id,initial})
      await checkResults()
    }finally{await context.close()}
  }
}finally{await browser.close()}
