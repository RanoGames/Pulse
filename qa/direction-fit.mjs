import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs direction-fit')

const browser=await launchBrowser()
try{
  for(const [width,height] of [[390,844],[1280,840],[320,568]]){
    const mobile=width<920
    const {context,page,checkResults}=await makeSession(browser,{width,height,mobile,name:'fit-'+width})
    const by=id=>page.getByTestId(id)
    try{
      await page.goto(url.href)
      const result=await page.request.post(new URL('/api/v1/plan',url).href,{data:{answers:[
        {id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'},
        {id:'behavior',text:'Сравниваю данные и строю графики'}
      ]}})
      const plan=await result.json()
      const current=plan.tracks.find(t=>t.id==='16')
      const suggested=plan.tracks.find(t=>t.id==='3')
      const fit=plan.portrait.directionFit
      assert.equal(Object.keys(fit).length,36)
      assert.ok(fit[suggested.id]>fit[current.id])
      await page.evaluate(plan=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
        step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
        journey:{plan,done:{},played:{}}
      })),plan)
      await page.reload()
      await by('choose').first().waitFor()
      assert.equal(await by('fit-badge').count(),2)
      await page.locator('.gCard').filter({hasText:current.title}).getByTestId('choose').click()
      await by('cabinet-open').click()
      await by('profile-search').waitFor()
      if(mobile)assert.equal(await by('profile-page').getByRole('button',{name:'Назад',exact:true}).count(),0)
      const badge=by('profile-suggestion').getByTestId('fit-badge')
      assert.equal(await badge.getAttribute('data-score'),String(fit[suggested.id]))
      await by('profile-track').click()
      const detail=by('profile-direction')
      await detail.waitFor()
      assert.equal(await detail.getByTestId('fit-badge').getAttribute('data-score'),String(fit[current.id]))
      for(const id of ['profile-demo','edit-search','profile-interests','profile-suggestion','profile-jobs']){
        assert.equal(await by(id).count(),0,id+' should not be part of a direction')
      }
      assert.equal(await page.locator('.cbFirstSave').count(),0)
      if(mobile){
        assert.equal(new URL(page.url()).hash,'#profile/16')
        await page.goBack()
        await by('profile-search').waitFor()
        await page.goForward()
        await detail.waitFor()
        await by('cabinet-open').click()
      }else await by('profile-direction-back').click()
      await by('profile-interests').waitFor()
      await by('profile-suggestion').click()
      await detail.waitFor()
      assert.equal(await detail.getAttribute('data-direction'),suggested.id)
      await by('profile-direction-back').click()
      await by('profile-track').waitFor()
      if(!mobile)await page.getByLabel('Закрыть профиль').click()
      await by(mobile?'map-top':'all-roles').click()
      await by('paths-search').waitFor()
      assert.equal(await by('suggestions').getByTestId('fit-badge').getAttribute('data-score'),String(fit[suggested.id]))
      await by('path-add').click()
      const rows=by('catalog-list').locator('button[data-direction]')
      await rows.first().waitFor()
      const read=()=>rows.evaluateAll(els=>els.map(el=>({
        id:el.dataset.direction,name:el.querySelector('span.pathTitle')?.firstChild?.textContent??el.querySelector('span')?.firstChild?.textContent,
        value:Number(el.querySelector('[data-score]').dataset.score)
      })))
      const initial=await read()
      assert.equal(initial.length,36)
      for(const row of initial)assert.equal(row.value,fit[row.id])
      assert.ok(initial.every((r,i)=>i===0||initial[i-1].value>=r.value))
      const names=new Intl.Collator('ru',{sensitivity:'base',numeric:true})
      await by('sort-title').click()
      const sorted=await read()
      assert.deepEqual(sorted,[...initial].sort((a,b)=>names.compare(a.name,b.name)))
      assert.notDeepEqual(initial,sorted)
      await by('sort-fit').click()
      assert.deepEqual(await read(),initial)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await by('path-search').fill('пайтон')
      await rows.filter({hasText:'Разработчик Python'}).waitFor()
      await checkResults()
    }finally{await context.close()}
  }
}finally{await browser.close()}
