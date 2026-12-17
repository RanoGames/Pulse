import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

// node qa/isolated.mjs rating-projects
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
async function post(path,data,token){
  const res=await fetch(new URL('/api/v1/'+path,url),{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)})
  assert.equal(res.status,200,path)
  return res.json()
}
const plan=await post('plan',{minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]})
const [first,second]=plan.tracks.filter(t=>t.steps.length)
const journey={plan,selected:first.id,started:[first.id,second.id],played:{},
  done:{[first.id]:[first.steps[0].id],[second.id]:[second.steps[0].id]}}
const browser=await launchBrowser()
try{
  for(const width of [390,1280]){
    const {context,page,checkResults}=await makeSession(browser,{width,height:840,mobile:width<920,name:'rating-projects-'+width})
    try{
      const {token,state}=await post('cabinet/create',{consent:true,minor:false,guardian:false})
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
      const github={url:'https://github.com/demo/example',review:{points:3,control_verified:true}}
      const gitlab={url:'https://gitlab.com/demo/example',review:{points:2,control_verified:true}}
      const gitverse={url:'https://gitverse.ru/demo/example',review:{points:1,control_verified:true}}
      let items=[github,{...github,url:'https://github.com/DEMO/Example.git/'},
        {url:'https://github.com/demo/legacy',review:{points:5}},
        {url:'https://github.com/demo/unverified',review:{points:5,control_verified:false}},
        {url:'https://github.com/demo/fork',review:{points:5,control_verified:true,fork:true}},{url:'',review:{points:5}}]
      let denied=false
      await page.route('**/api/v1/cabinet/portfolio',route=>{
        assert.equal(route.request().method(),'GET')
        assert.ok(route.request().headers().authorization==='Bearer '+token)
        if(denied)return route.abort()
        return route.fulfill({json:{items,sharing:false,skills:[]}})
      })
      await page.goto(url.href)
      await by('stage-student').waitFor()
      await page.evaluate(({journey,token})=>{
        sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({step:'results',restored:true,person:{minor:false,year:'1'},answers:[],journey}))
        sessionStorage.setItem('pulse.cabinet.session',token)
      },{journey,token})
      await page.reload()
      await by('cabinet-open').click()
      await by('profile-ranking').click()
      const original=await expectScore(3)
      assert.match(await by('ranking').innerText(),/Соперники вымышлены/)
      assert.ok(await by('ranking').evaluate(board=>[board,...board.querySelectorAll('button')].every(el=>el.scrollWidth<=el.clientWidth+1)))
      await by('ranking-direction').click()
      assert.equal(await mine.getAttribute('data-score'),String(Math.round(1000/first.steps.length)))
      await by('ranking-overall').click()
      await expectScore(3)
      await by('ranking-close').click()
      await by('profile-ranking').click()
      await expectScore(3)
      items=[github,gitlab,gitverse]
      await refresh()
      assert.ok((await expectScore(6))<original,'New reviews must improve the overall rank')
      await page.reload()
      await expectScore(6)
      // Another tab edited one entry (review removed), then deleted another.
      items=[{url:github.url},gitlab,gitverse]
      await page.evaluate(()=>{const bus=new BroadcastChannel('pulse:portfolio-changed');bus.postMessage(null);bus.close()})
      await expectScore(3)
      items=[gitverse]
      await refresh()
      await expectScore(1)
      denied=true
      await refresh()
      await by('ranking-retry').waitFor()
      assert.equal(await mine.count(),0,'Failed requests must not silently show a zero score')
      denied=false
      await by('ranking-retry').click()
      await expectScore(1)
      await page.evaluate(()=>{
        sessionStorage.setItem('pulse.cabinet.session','')
        window.dispatchEvent(new Event('pulse:progress-changed'))
      })
      await expectScore(0)
      await checkResults()
    }finally{await context.close()}
  }
}finally{await browser.close()}
