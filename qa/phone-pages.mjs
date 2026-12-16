import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs phone-pages')
const browser=await launchBrowser()
const tabs=['map-top','ask','cabinet-open','tab-jobs','menu']
try{
  for(const [width,height] of [[390,844],[320,568]])await check(width,height)
}finally{await browser.close()}

async function check(width,height){
  const {context,page,capture,checkResults}=await makeSession(browser,{width,height,mobile:true,name:'pages-'+width})
  const by=id=>page.getByTestId(id)
  const nav=by('phone-nav')
  const trackButton=id=>page.locator('[data-testid="switch-track"][data-direction="'+id+'"]')
  const materials=by('materials-page')
  const format=materials.getByRole('group',{name:'Формат материала'}).getByRole('button',{name:'Статья'})
  const views={
    'map-top':page.locator('.gMapTop:visible').or(by('paths-page')),'tab-jobs':by('jobs-page'),ask:by('chat-page'),
    menu:by('more-page'),'cabinet-open':by('profile-page')
  }
  async function screen(id){
    await views[id].waitFor()
    await by(id).and(page.locator('[aria-current=page]')).waitFor()
    assert.equal(await by('cabinet-open').count(),1,'Only one profile entry')
    if(id!=='map-top')assert.equal(await materials.isVisible(),false)
    assert.equal(await page.locator('dialog[open]').count(),0,'The page must not be a modal')
    for(const [key,view] of Object.entries(views)){
      assert.equal(await view.isVisible(),key===id,'Unexpected view '+key+' on '+id)
    }
    const layout=await nav.evaluate(el=>{
      const buttons=[...el.querySelectorAll('button')]
      const clickable=buttons.every(button=>{
        const r=button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
      })
      const root=document.documentElement
      return {tabs:buttons.map(b=>b.dataset.testid),clickable,
        overflow:root.scrollWidth>root.clientWidth+1,bottom:Math.round(innerHeight-el.getBoundingClientRect().bottom)}
    })
    assert.deepEqual(layout,{tabs,clickable:true,overflow:false,bottom:0},'Navigation on '+id)
  }
  async function visit(id){
    await by(id).tap()
    await screen(id)
  }
  async function tap(target){
    await target.waitFor()
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await target.tap()
  }
  async function openMaterials(track){
    const group=page.getByRole('group',{name:'Разделы плана'})
    await group.waitFor()
    assert.deepEqual(await group.getByRole('button').evaluateAll(nodes=>nodes.map(b=>b.dataset.testid)),
      ['tab-plan','tab-skills','tab-extra','feed'])
    const [feed]=await Promise.all([
      page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/plan/feed'),
      tap(group.getByTestId('feed'))
    ])
    assert.equal(feed.status(),200)
    assert.equal(feed.request().postDataJSON().track_id,track.id)
    await format.waitFor()
    await screen('map-top')
    assert.equal(await by('feed').getAttribute('aria-pressed'),'true')
    const links=await materials.getByRole('link').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')))
    for(const step of track.steps)assert.ok(links.includes(step.url),'Missing course material: '+step.title)
    assert.doesNotMatch(await materials.innerText(),/смежные роли/i)
  }
  try{
    await page.goto(url.href)
    await by('stage-student').waitFor()
    const response=await page.request.post(new URL('/api/v1/plan',url).href,{
      data:{answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]}
    })
    assert.equal(response.status(),200)
    const plan=await response.json()
    assert.ok(plan.tracks.length>=2)
    await page.evaluate(plan=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
      step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
      journey:{plan,selected:plan.tracks[0].id,done:{},played:{}}
    })),plan)
    await page.reload()
    await screen('map-top')
    await capture('map')
    const scroll=await page.evaluate(()=>{
      const el=document.scrollingElement
      const bar=getComputedStyle(el,'::-webkit-scrollbar')
      el.scrollTo({top:el.scrollHeight,behavior:'instant'})
      return {hidden:getComputedStyle(el).scrollbarWidth==='none'||bar.display==='none'||bar.width==='0px',
        scrolled:el.scrollTop>0}
    })
    assert.ok(scroll.hidden,'Hide the scrollbar')
    if(width===320)assert.ok(scroll.scrolled,'Keep the map scrollable')
    await screen('map-top')
    await visit('tab-jobs')
    await capture('jobs')
    await visit('ask')
    const input=views.ask.getByLabel('Вопрос наставнику')
    const draft='Помоги подобрать практику на выходные'
    await input.fill(draft)
    await capture('chat')
    await visit('map-top')
    await tap(trackButton(plan.tracks[0].id))
    await openMaterials(plan.tracks[0])
    await capture('materials')
    await tap(format)
    await visit('ask')
    assert.equal(await input.inputValue(),draft)
    await page.goBack()
    await screen('map-top')
    await format.waitFor()
    assert.equal(await format.getAttribute('aria-pressed'),'true','Keep the material filter when navigating')
    await tap(by('tab-plan'))
    await materials.waitFor({state:'hidden'})
    await page.goForward()
    await screen('ask')
    assert.equal(await input.inputValue(),draft)
    await visit('menu')
    await capture('more')
    await visit('cabinet-open')
    await capture('profile')
    await tap(by('profile-interests').locator('summary'))
    await by('profile-interests').getByTestId('tune').waitFor()
    await visit('map-top')
    const before=plan.tracks[0].title
    await trackButton(plan.tracks[0].id).waitFor()
    assert.equal(await by('switch-track').count(),plan.tracks.length)
    assert.equal(await trackButton(plan.tracks[0].id).getAttribute('aria-current'),'true')
    await capture('switch')
    await tap(trackButton(plan.tracks[1].id))
    await page.waitForFunction(id=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey.selected===id,plan.tracks[1].id)
    await screen('map-top')
    assert.notEqual(await page.locator('.gMapTop h1').innerText(),before)
    await openMaterials(plan.tracks[1])
    await visit('cabinet-open')
    await by('profile-search').fill(plan.tracks[1].title)
    await tap(by('profile-track'))
    await tap(by('profile-map'))
    await screen('map-top')
    assert.equal(await by('tab-plan').getAttribute('aria-pressed'),'true')
    assert.equal(await materials.isVisible(),false)
    await checkResults()
  }finally{await context.close()}
}
