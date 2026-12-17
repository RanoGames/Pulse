// Start scripts/preview_window.py first. Only the local disposable student is used.
import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {checkAppearance,setGlass} from './glass-controls.mjs'

const origin='http://127.0.0.1:8898'
const clear=process.argv.includes('--clear')
const tabs=['map-top','ask','cabinet-open','tab-jobs','menu']
const browser=await launchBrowser()
try{
  for(const [width,height] of [[1280,720],[1440,900]])await check(width,height)
}finally{await browser.close()}

async function check(width,height){
  const context=await browser.newContext({
    locale:'ru-RU',viewport:{width,height},reducedMotion:'no-preference',serviceWorkers:'block'
  })
  const page=await context.newPage()
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin||url.protocol==='data:')return route.continue()
    errors.push('Unexpected request outside the local preview')
    return route.abort()
  })
  const by=id=>page.getByTestId(id)
  const frame=clear?page.locator('#root'):by('window-frame'),zoom=by('window-zoom'),nav=by('desktop-nav')
  let glass=false
  const map=frame.locator('.gMapTop h1')
  const main=frame.locator('.gMain')
  const views={
    'map-top':by('paths-page'),ask:by('chat-page'),'cabinet-open':by('profile-page'),
    'tab-jobs':by('jobs-page'),menu:by('more-page')
  }
  const editor=views.ask.getByLabel('Вопрос наставнику')

  // Allow the finite surface transitions to settle. Orbit and planet animations run continuously.
  async function layout(label,current='map-top'){
    await nav.getByTestId(current).and(page.locator('[aria-current=page]')).waitFor()
    await page.evaluate(async()=>{
      await document.fonts.ready
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const finite=document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getComputedTiming().endTime<1400)
      await Promise.allSettled(finite.map(a=>a.finished))
    })
    assert.equal(await by('phone-nav').count(),0,'Desktop navigation only')
    assert.equal(await page.locator('dialog[open]').count(),0,'Main sections should stay on their own pages')
    // The full page may scroll the header away, unlike the old fixed window.
    if(clear)await nav.scrollIntoViewIfNeeded()
    const state=await nav.evaluate((el,fullPage)=>{
      const root=document.documentElement
      const buttons=[...el.querySelectorAll('button')]
      return {
        tabs:buttons.map(b=>b.dataset.testid),
        covered:buttons.filter(b=>{
          const r=b.getBoundingClientRect()
          return !b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
        }).map(b=>b.dataset.testid),
        windowScroll:!!(scrollX||root.scrollWidth>innerWidth+1||(!fullPage&&(scrollY||root.scrollHeight>innerHeight+1)))
      }
    },clear)
    assert.deepEqual(state,{tabs,covered:[],windowScroll:false},label+' at '+width)
    if(clear){
      if(current!=='cabinet-open')await checkAppearance(page,glass)
      if(glass){
        const active=await nav.locator('button[aria-current=page]').boundingBox()
        const pill=await nav.locator('.phoneTrack>i').boundingBox()
        assert.ok(active&&pill&&Math.abs(active.x-pill.x)<1.5,'Selection follows '+current)
      }
      const blur=await main.evaluate(el=>Array.from(el.querySelectorAll('.gMenu,.skyPanel,.gRoad,.profileSection,.jobCard,.mCompose,.rankTable,.pathOptions'))
        .filter(node=>node.offsetWidth&&getComputedStyle(node).backdropFilter!=='none')
        .map(node=>node.className))
      assert.deepEqual(blur,[],'Heavy backdrop filters on '+label)
      return
    }
    const box=await frame.boundingBox()
    assert.ok(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,label+' outside viewport')
    return box
  }
  async function visit(id){
    await nav.getByTestId(id).click()
    await views[id].waitFor()
    await layout(id,id)
  }
  async function openPython(){
    const sky=by('paths-system')
    await sky.getByRole('button',{name:'Приостановить вращение'}).click()
    await sky.getByRole('button',{name:/Python/i}).click()
    await map.waitFor()
    assert.match(await map.innerText(),/Python/i)
    await layout('Reopened course')
  }
  async function checkLastPlanet(list){
    const last=list.locator('canvas').last()
    await last.scrollIntoViewIfNeeded()
    const rendered=await last.evaluate(async canvas=>{
      const ctx=canvas.getContext('2d')
      for(let i=0;i<60;i++){
        if(ctx.getImageData(canvas.width/2,canvas.height/2,1,1).data[3])return true
        await new Promise(resolve=>requestAnimationFrame(resolve))
      }
      return false
    })
    assert.ok(rendered,'Missing planet after scrolling')
  }
  async function course(id,target){
    await by(id).click()
    await target.waitFor()
    assert.equal(await by(id).getAttribute('aria-pressed'),'true',id)
    await layout(id)
  }
  async function checkProfile(){
    const profile=by('profile-page'),demo=by('profile-demo')
    const fill=card=>card.evaluate(el=>{
      const css=getComputedStyle(el)
      return {image:css.backgroundImage,base:css.backgroundColor,ink:Number(css.getPropertyValue('--panel-ink'))}
    })
    const report=await fill(profile.locator('.profileReport')),identity=await fill(demo)
    assert.equal(report.ink,.2)
    assert.equal(identity.ink,.2)
    assert.ok(report.image.includes('gradient('),'Missing gradient on achievements')
    assert.ok(identity.image===report.image&&identity.base===report.base,'Identity and achievements use the same glass')
    const fold=demo.locator('details'),summary=fold.locator('summary',{hasText:'Личные данные'})
    async function toggle(open,clickCount=1){
      await summary.click({clickCount,delay:24})
      await layout('Profile details','cabinet-open')
      assert.equal(await fold.evaluate(el=>el.open),open)
      await fold.locator('dl').waitFor({state:open?'visible':'hidden'})
    }
    await toggle(true)
    await toggle(false)
    const group=profile.getByRole('group',{name:'Разделы кабинета'})
    for(const name of ['Портфолио','Карта']){
      const tab=group.getByRole('button',{name,exact:true})
      await tab.click()
      await layout(name,'cabinet-open')
      assert.equal(await tab.getAttribute('aria-pressed'),'true')
      await demo.waitFor({state:name==='Карта'?'visible':'hidden'})
    }
    await toggle(true)
    await toggle(false,3)
  }
  try{
    await page.goto(origin+(clear?'/clear.html':'/'))
    await map.waitFor()
    assert.match(await map.innerText(),/Python/i)
    const compact=await layout('Initial plan')
    const draft='Подскажи, как начать практику по Python'
    if(clear){
      await visit('ask')
      await editor.fill(draft)
      await visit('cabinet-open')
      await setGlass(page,true)
      glass=true
      await visit('ask')
      assert.equal(await editor.inputValue(),draft,'Draft after enabling glass')
      await visit('cabinet-open')
      await page.reload()
      await by('profile-demo').waitFor()
      await checkAppearance(page,true,true)
      await checkProfile()
      const profileSky=by('profile-system')
      await profileSky.getByRole('button',{name:'Приостановить вращение'}).click()
      await profileSky.getByRole('button',{name:/Python/i}).click()
      await by('profile-direction').waitFor()
      await checkAppearance(page,true,false)
      await by('profile-direction-back').click()
      await by('profile-demo').waitFor()
      await checkAppearance(page,true,true)
      await visit('map-top')
      await openPython()
    }else{
      assert.ok(compact.width<width&&compact.height<height)
      assert.equal(await zoom.getAttribute('aria-pressed'),'false')
      for (const id of ['step-done','ranking-open','legacy-open','tab-event']){
        const rect=await by(id).boundingBox()
        assert.ok(rect&&rect.y+rect.height<compact.y+compact.height,id+' off the bottom of the window')
      }
      const prefs=page.locator('#glassPrefs')
      await by('window-settings').click()
      await prefs.waitFor()
      await prefs.getByRole('checkbox').uncheck()
      await page.locator('html[data-window-still]').waitFor()
      await prefs.locator('.restorePane').click()
      await prefs.waitFor({state:'hidden'})
      await page.locator('html:not([data-window-still])').waitFor()
      const logo=frame.locator('.gLogo')
      await logo.dblclick()
      await layout('Title bar zoom')
      assert.equal(await zoom.getAttribute('aria-pressed'),'true','Double click on the logo')
      await logo.dblclick()
      await layout('Restore')
      assert.equal(await zoom.getAttribute('aria-pressed'),'false')
    }
    await by('step-open').first().click()
    const info=page.locator('dialog.gSheet[open]')
    await info.getByRole('button',{name:'Закрыть'}).click()
    await info.waitFor({state:'hidden'})
    await course('tab-skills',frame.locator('.gAsideBody'))
    await course('tab-plan',frame.locator('.gRoad'))
    await course('feed',by('materials-page').getByRole('group',{name:'Формат материала'}))
    const reached=await main.evaluate(el=>{
      el.scrollTo({top:el.scrollHeight,behavior:'instant'})
      return el.scrollHeight<=el.clientHeight+1||el.scrollTop>0
    })
    assert.ok(reached,'Tall pages must scroll inside the window')
    await layout('Scrolled materials')
    await main.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}))
    await course('tab-plan',frame.locator('.gRoad'))
    if(clear&&width===1440){
      await by('ranking-open').click()
      await by('ranking').waitFor()
      await layout('Rating')
      await checkLastPlanet(frame.locator('.rankTable'))
      await by('ranking-close').click()
      await map.waitFor()
      await visit('map-top')
      await by('path-add').click()
      await by('catalog-list').waitFor()
      await layout('Catalogue')
      await checkLastPlanet(by('catalog-list'))
    }
    await visit('ask')
    await editor.fill(draft)
    await visit('cabinet-open')
    for(const id of ['tab-jobs','menu','map-top'])await visit(id)
    await openPython()
    if(clear)await frame.locator('.planView .globeCanvas[data-ready=true]').first().waitFor()
    await visit('ask')
    if(clear){
      const planet=frame.locator('.planView[hidden] [data-testid=globe]').first()
      const angle=await planet.getAttribute('data-yaw')
      await page.waitForTimeout(140)
      assert.equal(await planet.getAttribute('data-yaw'),angle,'Hidden course globe should be idle')
    }
    assert.equal(await editor.inputValue(),draft,'Draft after section changes')
    if(clear){
      await visit('cabinet-open')
      await setGlass(page,false)
      glass=false
      await visit('ask')
      assert.equal(await editor.inputValue(),draft,'Draft after disabling glass')
      await page.reload()
      await layout('Reload classic','ask')
      await visit('cabinet-open')
      await checkAppearance(page,false,true)
    }else{
      await zoom.click()
      assert.equal(await zoom.getAttribute('aria-pressed'),'true')
      const expanded=await layout('Expanded chat','ask')
      assert.ok(expanded.width>compact.width||expanded.height>compact.height)
      assert.equal(await editor.inputValue(),draft,'Draft after expanding')
      await page.reload()
      await nav.waitFor()
      assert.equal(await zoom.getAttribute('aria-pressed'),'false')
      const current=await nav.locator('[aria-current=page]').getAttribute('data-testid')
      const reset=await layout('Reload',current)
      assert.ok(Math.abs(reset.width-compact.width)<2&&Math.abs(reset.height-compact.height)<2,'Reload restores compact size')
    }
    assert.deepEqual(errors,[])
    console.log('PASS',clear?'profile themes':'desktop window',width+'×'+height,'sections, course, orbit, draft and reload')
  }finally{await context.close()}
}
