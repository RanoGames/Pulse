import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
import {setGlass} from './glass-controls.mjs'

// node qa/isolated.mjs rating-projects
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
async function post(path,data,token){
  const res=await fetch(new URL('/api/v1/'+path,url),{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)})
  assert.equal(res.status,200,path)
  return res.json()
}
const browser=await launchBrowser()
try{
  for(const width of [390,1280]){
    const {context,page,checkResults}=await makeSession(browser,{width,height:840,mobile:width<920,name:'rating-projects-'+width})
    try{
      const seed=randomBytes(16).toString('hex')
      const {token,state}=await post('cabinet/register',{consent:true,login:'Reader'+randomBytes(6).toString('hex'),
        password:randomBytes(12).toString('hex'),planet_seed:seed})
      const plan=await post('plan',{minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]},token)
      const [first,second]=plan.tracks.filter(t=>t.steps.length)
      const journey={plan,selected:first.id,started:[first.id,second.id],played:{},
        done:{[first.id]:[first.steps[0].id],[second.id]:[second.steps[0].id]}}
      await post('cabinet/versions',{version:state.version,journey},token)
      const by=id=>page.getByTestId(id)
      const mine=by('ranking-entry').and(page.locator('[data-self=true]'))
      const refresh=()=>page.evaluate(()=>window.dispatchEvent(new Event('pulse:portfolio-changed')))
      async function expectScore(bonus){
        await by('ranking-projects').filter({hasText:'+'+bonus}).waitFor()
        assert.equal(await by('ranking-training').innerText(),'2')
        assert.equal(await mine.getAttribute('data-score'),String(2+bonus))
        assert.equal(new URL(page.url()).hash,'#ranking/all')
        return Number(await mine.getAttribute('data-place'))
      }
      // The server tests verify each repository signature and fork status.
      // Here replay its board, including a tie and a rank outside the page.
      let bonus=3,denied=false,outside=false
      await page.route('**/api/v1/cabinet/leaderboard?*',route=>{
        assert.equal(route.request().method(),'GET')
        assert.ok(route.request().headers().authorization==='Bearer '+token)
        if(denied)return route.abort()
        const track=new URL(route.request().url()).searchParams.get('track')
        const personal={name:'Мира · 0C129B',seed,self:true,track:first.id}
        if(track!== 'all'){
          assert.equal(track,first.id)
          const row={...personal,place:1,completed:1,total:first.steps.length,score:Math.round(1000/first.steps.length)}
          return route.fulfill({json:{total:1,enabled:true,mine:row,entries:[row]}})
        }
        const score=2+bonus
        const me={...personal,place:outside?32:score>=6?1:2,completed:2,total:first.steps.length+second.steps.length,projects:bonus,score}
        const peer={name:'Вега · 4D5C9E',seed,self:false,track:second.id,completed:6,total:9,projects:0,score:6,place:score>6?2:1}
        const entries=outside?Array.from({length:30},(_,i)=>({...peer,name:'Спика · '+String(i).padStart(6,'0')})):
          score>=6?[me,peer]:[peer,me]
        return route.fulfill({json:{total:outside?32:entries.length,enabled:true,mine:me,entries}})
      })
      await page.goto(url.href)
      await by('auth-consent').waitFor()
      assert.equal(await by('stage-student').count(),0)
      await page.evaluate(token=>sessionStorage.setItem('pulse.cabinet.session',token),token)
      await page.reload()
      await by('cabinet-open').click()
      if(width>920)await setGlass(page,true)
      await by('profile-ranking').click()
      const original=await expectScore(3)
      assert.equal(original,2)
      const tones=await by('ranking-entry').locator('[data-planet-terrain]').evaluateAll(nodes=>nodes.map(el=>el.dataset.planetTerrain))
      assert.deepEqual(tones,[second.id,first.id])
      assert.ok(await by('ranking').evaluate(board=>[board,...board.querySelectorAll('button')].every(el=>el.scrollWidth<=el.clientWidth+1)))
      await by('ranking-direction').click()
      await page.locator('[data-testid=ranking][data-direction="'+first.id+'"] [data-self=true]').waitFor()
      assert.equal(await mine.getAttribute('data-score'),String(Math.round(1000/first.steps.length)))
      await by('ranking-overall').click()
      await expectScore(3)
      await by('ranking-close').click()
      await by('profile-ranking').click()
      await expectScore(3)
      bonus=6
      await refresh()
      assert.ok((await expectScore(bonus))<original,'New reviews must improve the overall rank')
      await page.reload()
      await expectScore(bonus)
      bonus=4
      await page.evaluate(()=>{const bus=new BroadcastChannel('pulse:portfolio-changed');bus.postMessage(null);bus.close()})
      await expectScore(bonus)
      assert.equal(await by('ranking').locator('.rankCrown').count(),2)
      bonus=1
      await refresh()
      await expectScore(bonus)
      denied=true
      await refresh()
      await by('ranking-retry').waitFor()
      assert.equal(await mine.count(),0,'Failed requests must not silently show a zero score')
      denied=false
      await by('ranking-retry').click()
      await expectScore(bonus)
      outside=true
      await refresh()
      await by('ranking-mine').filter({hasText:'32 из 32'}).waitFor()
      assert.equal(await by('ranking-entry').count(),30)
      assert.equal(await mine.count(),0)
      await by('ranking-mine').click()
      assert.equal(await by('ranking-viewer').getAttribute('data-place'),'32')
      await page.evaluate(()=>sessionStorage.removeItem('pulse.cabinet.session'))
      await page.reload()
      await by('auth-consent').waitFor()
      assert.equal(await by('ranking').count(),0)
      assert.equal(await by('ranking-entry').count(),0)
      assert.equal(await by('ranking-viewer').count(),0)
      await checkResults()
    }finally{await context.close()}
  }
}finally{await browser.close()}
