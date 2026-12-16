import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'

// node qa/isolated.mjs chat-orbits, or node qa/chat-orbits.mjs against the local design preview.
const preview='http://127.0.0.1:8881/design?screen=plan&device=phone&role=designer&done=7&multi=python&section=chat'
const url=new URL(process.env.PULSE_URL||preview)
assert.equal(url.hostname,'127.0.0.1')
if(url.href!==preview)assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Use a disposable local site')
const health=await fetch(new URL('/api/health',url),{redirect:'error'}).then(r=>r.json())
assert.equal(health.mode,'local')
assert.equal(health.database,'sqlite')
const wrapped=url.pathname==='/design'
const count=36
const browser=await launchBrowser()
try{
  const {page,errors}=await openPreview()
  const app=wrapped?page.mainFrame().childFrames()[0]:page.mainFrame()
  const by=id=>app.getByTestId(id)
  const field=app.getByLabel('Вопрос наставнику')
  const solar=by('chat-solar')
  const options=by('chat-scope')
  const requests=[]
  const isAsk=req=>new URL(req.url()).pathname==='/api/v1/plan/ask'
  page.on('request',req=>{if(isAsk(req))requests.push(req.postDataJSON())})

  // Use only signed API responses. The initial recommendations and their progress stay intact.
  const {ids,titles,done,selected}=await app.evaluate(async count=>{
    const key='pulse.gallery.v1'
    async function planRequest(path,body){
      const response=await fetch('/api/v1/plan'+path,{redirect:'error',...(body&&{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
      })})
      if(!response.ok)throw Error('plan'+path+' HTTP '+response.status)
      return response.json()
    }
    const state=JSON.parse(sessionStorage.getItem(key)||'null')??{}
    if(!state.journey){
      const answers=[{id:'interest',text:'Исследования, дизайн интерфейсов и прототипирование'}]
      const plan=await planRequest('',{minor:false,answers})
      const selected=plan.tracks[0]
      Object.assign(state,{step:'results',restored:true,person:{minor:false,year:'1'},answers,
        journey:{plan,selected:selected.id,done:{[selected.id]:selected.steps.slice(0,1).map(s=>s.id)},played:{}}})
    }
    const j=state.journey
    const {directions,limit}=await planRequest('/directions')
    if(limit<count||directions.length<count)throw Error('Expected '+count+' directions, got '+directions.length+' with limit '+limit)
    for(const entry of directions){
      if(j.plan.tracks.length===count)break
      if(j.plan.tracks.some(t=>t.id===entry.id))continue
      j.plan=(await planRequest('/add-direction',{
        plan:j.plan,track_id:j.selected,done:j.done[j.selected]??[],direction_id:entry.id
      })).plan
    }
    const ids=j.plan.tracks.map(t=>t.id)
    j.started=ids
    sessionStorage.setItem(key,JSON.stringify(state))
    return {ids,selected:j.selected,titles:j.plan.tracks.map(t=>t.title),done:Object.fromEntries(ids.map(id=>[id,j.done[id]??[]]))}
  },count)
  assert.equal(new Set(ids).size,count)
  // Reload only the application, not the gallery that creates a fresh example.
  const target=new URL(app.url())
  target.searchParams.set('orbits','test')
  await app.goto(target.href)
  await enter()
  await scene(1,1,'single')
  await settings(1)
  const search=app.getByLabel('Поиск направления',{exact:true})
  await search.fill('python')
  assert.equal(await options.count(),1)
  assert.equal(await options.getAttribute('data-direction'),'14')
  await search.fill('')
  await by('chat-select-all').tap()
  await chosen(count)
  await layout('settings')
  await capture('settings')
  await finish()
  await scene(count,3,'phone')
  await settings(count)
  await by('chat-select-all').tap()
  await chosen(0)
  await finish()
  await scene(0,0)
  await settings(0)
  await by('chat-select-all').tap()
  await chosen(count)
  await leave(20)
  await scene(20,2,'twenty')
  await settings(20)
  await leave(8)
  await scene(8,1,'eight')
  await settings(8)
  await by('chat-select-all').tap()
  await chosen(count)
  await finish()
  await scene(count,3)
  assert.equal(requests.length,0,'Changing the selection must not submit a message')

  await field.fill('Какие направления я изучаю?')
  const [response]=await Promise.all([page.waitForResponse(isAsk),field.press('Enter')])
  assert.equal(response.status(),200)
  assert.equal(requests.length,1)
  assert.deepEqual([...requests[0].context_tracks].sort(),[...ids].sort())
  assert.deepEqual(requests[0].context_done,done)
  const result=await response.json()
  assert.notEqual(result.status,'filtered')
  for(const title of titles)assert.ok(result.answer.includes(title),'Missing profession in reply: '+title)
  await app.locator('.mMessage.assistant').last().waitFor()
  await solar.waitFor({state:'detached'})
  await layout('answer')
  await by('chat-new').tap()
  await scene(1,1)
  assert.equal(await app.locator('.mMessage').count(),0)
  await settings(1)
  await by('chat-select-all').tap()
  await finish()
  await scene(count,3)
  if(wrapped)await page.locator('#desktop').click()
  else await page.setViewportSize({width:1440,height:950})
  await enter()
  await by('chat-settings').click()
  await options.first().waitFor()
  if(await selectedCount()!==count)await by('chat-select-all').click()
  await chosen(count)
  await finish()
  await scene(count,3,'desktop')
  assert.equal(requests.length,1)
  assert.deepEqual(errors,[])
  console.log('PASS 1 / 36 / 0 / 20 / 8 / 36 planets, hover names, touch hold and drag cancellation, chat scope, new chat, mobile and desktop')

  async function enter(){
    await by('ask').waitFor()
    if(!await field.isVisible())await by('ask').click()
    await field.waitFor()
  }
  async function layout(tag){
    const overflow=await app.evaluate(async()=>{
      await document.fonts.ready
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const elements=[document.documentElement,...document.querySelectorAll('dialog[open],.aiOptionList,.aiPanel,.mScroll,.mCompose')]
      const scroll=elements.filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1)
      const clipped=[...document.querySelectorAll('.aiWelcome button,.aiSolar canvas,.aiOverlay button')].filter(el=>{
        const bounds=el.getBoundingClientRect()
        return bounds.left < -1 || bounds.right > innerWidth+1
      })
      return [...scroll,...clipped].map(el=>el.className||el.tagName)
    })
    assert.deepEqual(overflow,[],tag+': horizontal overflow in '+overflow)
  }
  async function capture(tag){
    const path=fileURLToPath(new URL('../tmp/chat-orbits-'+(wrapped?'':'app-')+tag+'.png',import.meta.url))
    if(wrapped)await page.locator('iframe').screenshot({path})
    else await page.screenshot({path})
  }
  async function scene(n,rings,tag){
    const canvas=solar.and(app.locator('[data-count="'+n+'"][data-orbits="'+rings+'"]')).locator('canvas[data-ready=true]')
    await canvas.waitFor()
    assert.equal(await by('chat-choose').count(),0,'The large picker belongs in chat settings only')
    assert.equal(await app.locator('.aiWelcome button:not(.aiSolarPause)').count(),0,'No prompt actions below the sun')
    assert.equal(await options.count(),0,'The settings panel should be closed')
    await layout(tag||String(n))
    if(tag){
      const pause=by('chat-solar-pause')
      await pause.tap()
      await layout(tag)
      const bodies=await canvas.evaluate(discs)
      assert.equal(bodies.length,n+1,'Expected one sun and '+n+' distinct planets')
      const bounds=await canvas.evaluate(el=>({width:el.clientWidth,height:el.clientHeight}))
      if(n>1)checkScatter(bodies,bounds,rings)
      const planets=bodies.filter(p=>Math.hypot(p.x-bounds.width/2,p.y-bounds.height/2)>5)
      const label=by('chat-planet-name')
      if(tag==='single'||tag==='desktop'){
        const seen=new Set()
        for(const position of planets){
          await canvas.hover({position})
          // Pointer moves are batched. Let the previous tooltip update before reading it.
          await app.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)))
          seen.add(await checkName(label))
        }
        assert.deepEqual(seen,new Set(n===1?[selected]:ids),'Each planet should identify one distinct profession')
        await canvas.hover({position:{x:bounds.width/2,y:bounds.height/2}})
        await label.waitFor({state:'hidden'})
      }
      if(tag==='phone'){
        const position=planets[0]
        await canvas.tap({position})
        const id=await checkName(label)
        await capture('label')
        await canvas.tap({position})
        await label.waitFor({state:'hidden'})
        await checkTouch(canvas,position,label,id)
      }
      assert.equal(await solar.getAttribute('data-count'),String(n),'Inspecting a name must not change the chat scope')
      assert.deepEqual(await canvas.evaluate(discs),bodies,'The pause button must freeze the orbits')
      await pause.tap()
      await capture(tag)
      if(tag==='phone')assert.notDeepEqual(await canvas.evaluate(discs),bodies,'The orbits should move again')
    }
  }
  async function checkName(label){
    await label.waitFor()
    const id=await label.getAttribute('data-direction')
    assert.ok(ids.includes(id),'Unknown planet')
    assert.equal(await label.innerText(),titles[ids.indexOf(id)])
    assert.ok(await label.evaluate(el=>{
      const box=el.getBoundingClientRect(),scroll=el.closest('.mScroll').getBoundingClientRect()
      return box.left>=scroll.left-1&&box.right<=scroll.right+1&&box.top>=scroll.top-1&&box.bottom<=scroll.bottom+1
    }),'Planet name is clipped')
    return id
  }
  async function checkTouch(canvas,point,label,id){
    // Chromium also generates the compatibility click after touchend. A hold
    // must not toggle the pinned label, and scrolling must cancel the timer.
    const cdp=browser.browserType().name()==='chromium'?await page.context().newCDPSession(page):null
    const box=await canvas.boundingBox()
    async function touch(type,dx=0){
      const x=box.x+point.x+dx,y=box.y+point.y
      if(cdp)return cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]})
      await canvas.evaluate((el,{type,x,y})=>{
        const rect=el.getBoundingClientRect()
        el.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerType:'touch',pointerId:10,
          clientX:rect.left+x,clientY:rect.top+y}))
      },{type:{touchStart:'pointerdown',touchMove:'pointermove',touchEnd:'pointerup'}[type],x:point.x+dx,y:point.y})
    }
    try{
      await touch('touchStart')
      await touch('touchMove',point.x>box.width/2?-32:32)
      await page.waitForTimeout(550)
      assert.equal(await label.isVisible(),false,'A swipe must not show a profession')
      await touch('touchEnd')
      await touch('touchStart')
      assert.equal(await label.isVisible(),false,'Touch down alone is not a long press')
      assert.equal(await checkName(label),id)
      await touch('touchEnd')
      await page.waitForTimeout(150)
      assert.equal(await label.isVisible(),true,'The name must remain readable after lifting the finger')
      await label.waitFor({state:'hidden',timeout:3000})
    }finally{await cdp?.detach()}
  }
  function selectedCount(){return options.and(app.locator('[aria-pressed=true]')).count()}
  async function chosen(n){
    assert.equal(await selectedCount(),n)
    assert.deepEqual((await options.evaluateAll(rows=>rows.map(el=>el.dataset.direction))).sort(),[...ids].sort())
  }
  async function settings(n){
    await by('chat-settings').tap()
    await options.first().waitFor()
    await chosen(n)
  }
  async function leave(n){
    const checked=options.and(app.locator('[aria-pressed=true]'))
    for(let i=await selectedCount();i>n;i--)await checked.last().tap()
    await chosen(n)
    await finish()
  }
  async function finish(){
    await by('chat-scope-done').tap()
    await by('chat-scope-done').waitFor({state:'hidden'})
  }
}finally{await browser.close()}

async function openPreview(){
  const context=await browser.newContext({locale:'ru-RU',serviceWorkers:'block',hasTouch:true,
    viewport:wrapped?{width:1440,height:950}:{width:390,height:844},reducedMotion:'no-preference'})
  const errors=[]
  await context.route('**/*',route=>{
    const target=new URL(route.request().url())
    if(target.origin===url.origin||['data:','blob:','about:'].includes(target.protocol))return route.continue()
    errors.push('External request to '+target.origin)
    return route.abort()
  })
  const page=await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{
    const path=new URL(r.url()).pathname
    if(r.status()>=400&&path!=='/favicon.ico')errors.push(r.status()+' '+path)
  })
  await page.goto(url.href)
  if(wrapped)await page.frameLocator('iframe').getByTestId('chat-solar').waitFor()
  else await page.getByTestId('stage-student').waitFor()
  return {page,errors}
}

// Undo the projection before measuring spacing. Evenly spaced points on an ellipse
// already look uneven in screen coordinates, so check the angles of the actual discs.
function checkScatter(bodies,{width,height},rings){
  const radii=rings===3?[63,99,137]:rings===2?[76,132]:[106]
  const angles=radii.map(()=>[])
  const c=Math.cos(.145),s=Math.sin(.145)
  for(const body of bodies){
    const x=(body.x/width-.5)*320,y=(body.y/height-.5)*240
    const u=x*c-y*s,v=(x*s+y*c)/.70
    const r=Math.hypot(u,v)
    if(r<5)continue
    const index=radii.findIndex(radius=>Math.abs(radius-r)<3)
    assert.ok(index>=0,'Planet off its orbit')
    angles[index].push(Math.atan2(v,u))
  }
  for(const ring of angles){
    ring.sort((a,b)=>a-b)
    const gaps=ring.map((a,i)=>(ring[i+1]??(ring[0]+2*Math.PI))-a)
    assert.ok(Math.max(...gaps)-Math.min(...gaps)>.12,'Planets fell back into a regular grid')
  }
}

// Count opaque connected surfaces, omitting orbit lines, glow and decorative stars.
// A single overlapping belt should fail even if the DOM reports 36 selected roles.
function discs(canvas){
  const {width:w,height:h}=canvas
  const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data
  const pending=[]
  const bodies=[]
  function visit(i){
    if(pixels[i*4+3]>220){pixels[i*4+3]=0;pending.push(i)}
  }
  for(let i=0;i<w*h;i++){
    visit(i)
    let size=0,x=0,y=0
    while(pending.length){
      const p=pending.pop()
      size++
      x+=p%w
      y+=Math.floor(p/w)
      visit(p-1);visit(p+1);visit(p-w);visit(p+w)
    }
    if(size>w*w*.0007)bodies.push({x:x/size*canvas.clientWidth/w,y:y/size*canvas.clientHeight/h})
  }
  return bodies
}
