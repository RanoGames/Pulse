import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs legacy-city')
assert.equal(url.hostname,'127.0.0.1')
const response=await fetch(new URL('/api/v1/plan',url),{
  method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({minor:false,answers:[{id:'interest',text:'Хочу писать код на Python и создавать сервисы'}]})
})
assert.equal(response.status,200)
const plan=await response.json()
const python=plan.tracks.find(track=>track.id==='14')
assert.ok(python,'Expected Python in the local plan')
const programs=[
  'print("Аврора")',
  'power = 100\nprint(power)',
  'for lamp in range(1, 5):\n    print(lamp)',
  'if lux < 30:\n    print("ВКЛ")\nelse:\n    print("ВЫКЛ")',
  'free = capacity - onboard\nprint(free)',
  'route = ["Вокзал", "Мэрия", "Парк"]\nfor stop in route:\n    print(stop)',
  'for stop in route:\n    print(waiting[stop])',
  'def board(waiting, free):\n    return min(waiting, free)',
  'def after_stop(onboard, waiting, capacity):\n    free = capacity - onboard\n    boarded = board(waiting, free)\n    return onboard + boarded',
  'onboard = 0\ntotal = 0\nfor stop in route:\n    queue = waiting[stop]\n    total = total + queue\n    onboard = after_stop(onboard, queue, capacity)\n    print(onboard)\nprint(total - onboard)'
]

const browser=await launchBrowser()
try{
  for(const [width,height] of [[390,844],[1280,840],[320,568]])await check(width,height)
}finally{await browser.close()}

async function check(width,height){
  const mobile=width<920
  const {context,page,checkResults}=await makeSession(browser,{width,height,mobile,name:'legacy-city-'+width})
  const by=id=>page.getByTestId(id)
  const graphicsErrors=[]
  page.on('console',message=>{
    if(/GL_INVALID|WebGL: too many errors|GL_OUT_OF_MEMORY/.test(message.text()))graphicsErrors.push(message.text())
  })
  const game=by('legacy-game'),code=by('legacy-code'),next=by('legacy-next')
  const sceneSelector='canvas[data-testid="legacy-scene"][data-site], [data-testid="legacy-scene"] canvas[data-site]'
  const scene=page.locator(sceneSelector)
  const guestKey='pulse.planet.guest.v1'
  const saved=seed=>page.evaluate(key=>Number(localStorage.getItem('pulse.aurora.v1.'+key)),seed)
  async function press(target){
    await target.waitFor()
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    if(mobile)await target.tap()
    else await target.click()
  }
  async function night(restored){
    await scene.waitFor()
    assert.equal(await scene.getAttribute('data-night'),'true','The city must stay at night')
    assert.equal(await by('legacy-time').count(),0,'The day/night toggle should be gone')
    assert.equal(await scene.getAttribute('data-restored'),String(restored),'Wrong number of working systems')
    if(restored>=3)assert.equal(await scene.getAttribute('data-lights'),'1234','Street lamps went out')
  }
  async function level(n){
    await game.and(page.locator('[data-level="'+n+'"]')).waitFor()
    if(n===programs.length)await by('legacy-complete').waitFor()
    else {
      await code.waitFor()
      assert.equal(await by('legacy-step-'+n).getAttribute('aria-current'),'step','Incorrect mission after opening or navigating')
    }
    await night(n)
    assert.ok(await game.evaluate(el=>{
      const box=el.getBoundingClientRect()
      return box.left>=-1&&box.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1
    }),'Game clipped at '+width+'px on level '+n)
  }
  async function open(id,n){
    const heading=page.locator('.gMapTop h1')
    await heading.waitFor()
    assert.equal(await heading.innerText(),python.title)
    await press(by(id))
    await level(n)
  }
  async function close(){
    await press(by('legacy-back'))
    await game.waitFor({state:'hidden'})
  }
  async function site(){
    await scene.waitFor()
    const data=await scene.evaluate(el=>({site:el.dataset.site,width:el.width,height:el.height}))
    assert.ok(data.site.trim()&&data.width>0&&data.height>0,'Missing city scene')
    return data.site
  }
  async function dragCity(rotate=false){
    await scene.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    const box=await scene.boundingBox()
    const point=t=>({x:box.x+box.width*(.34+.32*t),y:box.y+box.height*(.42+.12*t)})
    if(mobile&&browser.browserType().name()==='chromium'){
      const session=await context.newCDPSession(page)
      const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
      const anchor={...point(0),id:1}
      const fingers=t=>{
        if(!rotate)return [{...point(t),id:1}]
        // Keep the first finger planted and twist by 30° at constant distance.
        const angle=t*Math.PI/6,r=.3*box.width
        return [anchor,{id:2,x:anchor.x+r*Math.cos(angle),y:anchor.y+r*Math.sin(angle)}]
      }
      try{
        await touch('touchStart',[anchor])
        if(rotate)await touch('touchStart',fingers(0))
        for(let i=1;i<=5;i++)await touch('touchMove',fingers(i/5))
        await touch('touchEnd',[])
      }finally{await session.detach()}
    }else{
      const button=rotate?'middle':'left'
      await page.mouse.move(point(0).x,point(0).y)
      await page.mouse.down({button})
      await page.mouse.move(point(1).x,point(1).y,{steps:5})
      await page.mouse.up({button})
    }
  }
  async function checkCamera(){
    const draft=await code.inputValue()
    const checkDraft=async()=>assert.equal(await code.inputValue(),draft,'Camera controls changed the Python draft')
    const view=async()=>{
      const state=await scene.evaluate(async el=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        const {width,height}=el.getBoundingClientRect()
        const {yaw,zoom,tilt,x,z}=el.dataset
        return {yaw:Number(yaw),zoom:Number(zoom),tilt:Number(tilt),x:Number(x),z:Number(z),area:width*height}
      })
      assert.ok(Math.abs(state.tilt-Math.PI/4)<.0001,'Camera must stay at 45°')
      return state
    }
    const initial=await view()
    assert.ok(Number.isFinite(initial.yaw)&&initial.zoom>0,'Missing initial camera state')
    await dragCity()
    const panned=await view()
    assert.ok(Math.hypot(panned.x-initial.x,panned.z-initial.z)>.3,'Dragging did not pan the map')
    assert.ok(Math.abs(panned.yaw-initial.yaw)<.001,'Panning also rotated the map')
    await dragCity(true)
    const rotated=await view()
    assert.ok(Math.abs(rotated.yaw-panned.yaw)>.01,'Twist or middle button did not rotate the map')
    assert.ok(Math.abs(rotated.zoom/panned.zoom-1)<.025,'Rotation also changed the scale')
    await checkDraft()
    if(!mobile){
      await page.mouse.wheel(0,-100)
      const wheeled=await view()
      assert.ok(wheeled.zoom>rotated.zoom&&wheeled.zoom<=rotated.zoom*1.1,'Expected a small wheel zoom')
      await page.mouse.wheel(0,100)
      assert.ok((await view()).zoom<wheeled.zoom,'Reverse scrolling did not zoom out')
    }
    const before=await view()
    await press(by('city-zoom-in'))
    const closer=await view()
    assert.ok(closer.zoom>before.zoom&&closer.zoom<=before.zoom*1.26+.001,'Expected a small zoom step')
    await press(by('city-zoom-out'))
    assert.ok((await view()).zoom<closer.zoom,'Zoom out did not reduce the scale')
    // Reset must restore position, rotation and zoom together.
    await press(by('city-zoom-in'))
    const changed=await view()
    assert.ok(Math.abs(changed.yaw-initial.yaw)>.01&&changed.zoom>initial.zoom)
    await checkDraft()
    await press(by('city-reset-view'))
    const home=await view()
    for(const key of ['yaw','zoom','x','z'])assert.ok(Math.abs(home[key]-initial[key])<.001,'Reset failed for '+key)
    await checkDraft()
    // The highway arch should be selectable independently of camera drags.
    const box=await scene.boundingBox()
    const position={x:box.width*.5,y:box.height*.5}
    if(mobile)await scene.tap({position})
    else await scene.click({position})
    assert.ok((await view()).zoom>initial.zoom,'The arch did not come into focus')
    assert.equal(await by('city-district').inputValue(),'detail')
    await checkDraft()
    await press(by('city-reset-view'))
    for(const expanded of [true,false]){
      await press(by('city-expand'))
      await page.waitForFunction(({selector,area,expanded})=>{
        const box=document.querySelector(selector)?.getBoundingClientRect()
        if(!box)return false
        const ratio=box.width*box.height/area
        return expanded?ratio>1.05:Math.abs(ratio-1)<.02
      },{selector:sceneSelector,area:initial.area,expanded})
    }
    await code.waitFor()
    await checkDraft()
  }
  try{
    await page.goto(url.href)
    await by('stage-student').waitFor()
    const seed=await page.evaluate(key=>localStorage.getItem(key),guestKey)
    assert.match(seed,/^[a-f0-9]{32}$/)
    await page.evaluate(journey=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
      step:'results',restored:true,person:{minor:false,year:'1'},answers:[],journey
    })),{plan,selected:python.id,started:[python.id],done:{},played:{}})
    await page.reload()
    await open('legacy-open',0)
    const firstSite=await site()
    assert.match(await scene.getAttribute('aria-label'),/\S/)
    assert.equal(await scene.evaluate(el=>el.tabIndex),0)
    const docs=by('legacy-docs')
    const initiallyOpen=await docs.evaluate(el=>el.open)
    await press(docs.locator('summary'))
    assert.equal(await docs.evaluate(el=>el.open),!initiallyOpen)
    await press(docs.locator('summary'))

    // An incorrect program must not advance the story. Reset restores the starter code.
    const starter=await code.inputValue()
    await code.fill('print("Другой город")')
    assert.ok(Number(await scene.getAttribute('data-buildings'))>=700,'Expected at least 700 buildings in Aurora')
    if(!mobile){
      for(const district of ['city','oldTown','center','west','east','school','education','skyline','village','housing','market','port','arrival']){
        await by('city-district').selectOption(district)
        assert.equal(await scene.getAttribute('data-district'),district)
      }
      await press(by('city-drive'))
      assert.equal(await code.inputValue(),'print("Другой город")','Moving the camera changed the program')
    }
    await checkCamera()
    await press(by('legacy-run'))
    await by('legacy-output').waitFor()
    assert.equal(await scene.getAttribute('data-sign'),'Другой город')
    assert.ok((await by('legacy-output').innerText()).trim())
    assert.equal(await next.isVisible(),false)
    await level(0)
    assert.equal(await saved(seed),0)
    await press(by('legacy-reset'))
    assert.equal(await code.inputValue(),starter)

    for(const [n,program] of programs.entries()){
      await level(n)
      assert.equal(await site(),firstSite)
      if(n>=3){
        // A broken sensor or bus program must keep prior repairs and block advancement.
        await press(by('legacy-run'))
        await by('legacy-output').waitFor()
        assert.equal(await next.isVisible(),false)
        assert.equal(await by('legacy-complete').isVisible(),false)
        await level(n)
        assert.equal(await saved(seed),n)
      }
      await code.fill(program)
      await press(by('legacy-run'))
      if(n===programs.length-1)break
      await next.waitFor()
      await night(n+1)
      assert.equal(await saved(seed),n+1)
      if(n===0)assert.equal(await scene.getAttribute('data-sign'),'Аврора')
      if(n===1)assert.equal(await scene.getAttribute('data-power'),'100')
      assert.ok((await by('legacy-output').innerText()).trim())
      await press(next)
      if(n===0||n===3){
        // In the old four-mission save format, level 4 was the end. It now
        // has to open the first bus task, including through the planet marker.
        await level(n+1)
        await close()
        assert.equal(await saved(seed),n+1)
        await page.reload()
        await open('city-marker',n+1)
        if(n===3)assert.match(await code.inputValue(),/capacity/)
      }
    }
    await level(programs.length)
    assert.equal(await saved(seed),programs.length)
    const ride=by('legacy-replay-bus')
    assert.ok(await ride.isEnabled())
    await press(ride)
    await by('city-bus-status').waitFor()
    await press(by('city-expand'))
    await level(programs.length)
    const replay=by('legacy-replay-lights').and(game.getByRole('button',{name:/\S/}))
    assert.equal(await replay.evaluate(el=>el.tabIndex),0)
    assert.ok(await replay.isEnabled())
    await press(replay)
    // makeSession uses reduced motion. Replay should retain the fully lit scene.
    await level(programs.length)
    assert.equal(await saved(seed),programs.length)
    // Reviewing a mission previews its own state without lowering saved progress.
    await press(by('legacy-step-3'))
    await code.waitFor()
    await night(3)
    assert.equal(await game.getAttribute('data-level'),String(programs.length))
    await press(by('legacy-step-0'))
    await code.fill('print("Проверка")')
    await press(by('legacy-run'))
    await by('legacy-output').waitFor()
    await night(0)
    assert.equal(await game.getAttribute('data-level'),String(programs.length))
    assert.equal(await saved(seed),programs.length)
    await close()
    assert.equal(await saved(seed),programs.length)
    const journey=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey)
    assert.equal(journey.selected,python.id)
    assert.equal(journey.plan.signature,plan.signature)
    assert.deepEqual(journey.done[python.id]??[],[],'City practice must stay separate from the study plan')

    // Two anonymous owners can share a browser and the very same signed Python plan.
    // Changing only the planet seed must isolate their city progress.
    const otherSeed=seed[0]==='0'?'1'.repeat(32):'0'.repeat(32)
    for(const [owner,n] of [[otherSeed,0],[seed,programs.length]]){
      await page.evaluate(([key,value])=>localStorage.setItem(key,value),[guestKey,owner])
      await page.reload()
      await open('legacy-open',n)
      await close()
    }
    assert.deepEqual(graphicsErrors,[],'Graphics errors while lighting the city')
    await checkResults()
  }finally{await context.close()}
}
