// node qa/surface-city.mjs — real hooks, orbit and pixels, no screenshots.
// Only the full 3D mission dialog and the server are replaced by test doubles.
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {createServer,normalizePath} from '../frontend/node_modules/vite/dist/node/index.js'
import {launchBrowser} from './browser.mjs'

const root=normalizePath(fileURLToPath(new URL('../frontend/',import.meta.url)))
const entry=root+'src/surface-city-fixture.tsx'
const seed='ab20086a60aa98c2db241cf881a48283'
const app=`
  import {createRoot} from 'react-dom/client'
  import {PlanetOwner,switchPlanet,guestPlanet} from './PlanetIdentity'
  import {LearningPlanet,Planet} from './Planet'
  import {useLegacyCity} from './LegacyCity'
  import {useGameSync} from './gameSync'
  import {remember} from './cabinetClient'
  import {initGuest} from './guestProfile'
  import './styles.css'
  import './gallery.css'
  import './Focus.css'
  import './Orbit.css'
  const args=new URLSearchParams(location.search),account=args.has('account'),profile=args.has('profile')
  const track={id:args.get('track')||'14',title:'Python',steps:Array.from({length:10},(_,i)=>({id:String(i),title:'Step '+i}))}
  const seed=account?switchPlanet('${seed}'):guestPlanet('${seed}')
  remember(account?'ps1.local-test':'')
  if(!account)await initGuest()
  function Map(){
    const status=useGameSync(seed,account)
    const city=useLegacyCity(track,profile)
    return <main className="gMap" data-sync={status}>
      {profile?<div style={{width:'min(94vw,440px)',margin:'auto'}}>
        <Planet tone={Number(track.id)} orbit city={city.marker}/>
      </div>:<LearningPlanet track={track} done={track.steps.slice(0,4).map(s=>s.id)}
        open={()=>{}} city={city.marker}/>}
      {city.entry()}{city.game}
    </main>
  }
  createRoot(document.querySelector('#root')).render(<PlanetOwner.Provider value={seed}><Map/></PlanetOwner.Provider>)
`
const dialog=`
  export default function Mission({level,finish,close}){
    return <button id="mission" data-level={level} onClick={close}
      ref={button=>{if(button)button.solve=()=>finish(level+1,['fixture'])}}>Return</button>
  }
`
const vite=await createServer({
  root,cacheDir:fileURLToPath(new URL('../tmp/surface-city-vite/',import.meta.url)),
  configFile:false,envDir:false,publicDir:false,appType:'custom',esbuild:{jsx:'automatic'},
  optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','lucide-react']},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
  plugins:[{name:'surface-city-fixture',enforce:'pre',
    resolveId(id){if(id==='/surface-city.tsx')return entry},
    load(id){
      if(id===entry)return app
      if(id===root+'src/CityGame.tsx')return dialog
    }
  }]
})

function frame(){
  const marker=document.querySelector('.cityMarker'),canvas=marker.querySelector('canvas')
  const box=marker.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2
  const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
  let solid=0,dark=0,gold=0,mint=0,hash=2166136261
  for(let i=0;i<pixels.length;i+=4){
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2],a=pixels[i+3]
    if(a>180){
      solid++
      if(r<105&&g<135&&b<170)dark++
      if(r>195&&g>135&&b<175&&r>b+45)gold++
      if(r<185&&g>175&&b>165)mint++
    }
    for(let j=0;j<4;j++)hash=Math.imul(hash^pixels[i+j],16777619)>>>0
  }
  return {hash,solid,dark,gold,mint,total:pixels.length/4,stage:Number(canvas.dataset.stage),
    buildings:Number(canvas.dataset.buildings),lights:Number(canvas.dataset.lights),
    accessible:marker.matches('button:enabled')&&marker.tabIndex>=0&&marker.getAttribute('aria-label')?.includes(marker.dataset.level+' из 10'),
    reachable:marker.contains(document.elementFromPoint(x,y))&&box.width>=43.9&&box.height>=43.9&&
      getComputedStyle(marker).opacity>0&&canvas.getBoundingClientRect().width>10}
}
async function check(page,level){
  await page.waitForSelector('.globeCanvas[data-ready=true]')
  await page.waitForSelector('.cityMarker[data-level="'+level+'"] canvas[data-stage="'+level+'"]')
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  const f=await page.evaluate(frame)
  assert.ok(f.accessible&&f.reachable,'Inaccessible city at level '+level+': '+JSON.stringify(f))
  assert.ok(f.dark>5&&f.solid>25&&f.solid<f.total*.95,'Expected façades on a transparent surface')
  return f
}
async function visit(page,level,solve=false){
  await page.locator('.cityMarker').evaluate(button=>button.click())
  const mission=page.locator('#mission[data-level="'+level+'"]')
  await mission.waitFor()
  if(solve)await mission.evaluate(button=>button.solve())
  await page.locator('#mission[data-level="'+(solve?level+1:level)+'"]').evaluate(button=>button.click())
  await page.locator('#mission').waitFor({state:'detached'})
}
async function rotate(page,front){
  const behind=await page.evaluate(()=>{
    const earth=document.querySelector('.planetSurface'),button=document.querySelector('.cityMarker')
    const key=key=>earth.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
    const initial=button.style.left
    for(let i=0;i<37;i++)key('ArrowRight')
    const hidden=button.style.pointerEvents==='none'&&Number(button.style.opacity)===0&&button.style.left!==initial
    key('Home')
    return hidden
  })
  assert.ok(behind,'City must move with the planet and stop intercepting taps on the far side')
  assert.equal((await check(page,front.stage)).hash,front.hash,'Home must restore the same view')
}

let browser
try{
  await vite.listen()
  const origin='http://127.0.0.1:'+vite.httpServer.address().port
  browser=await launchBrowser()
  const errors=[]
  for(const mobile of [false,true]){
    const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',hasTouch:mobile,
      viewport:mobile?{width:390,height:844}:{width:1280,height:720}})
    context.setDefaultTimeout(10000)
    context.on('page',p=>p.on('pageerror',error=>errors.push(error.message)))
    // Keep repeated pixel reads on one raster backend. Chromium may otherwise
    // switch Canvas2D from GPU to software and change the antialiased edges.
    await context.addInitScript(()=>{
      const get=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(type,options){
        if(type==='2d'&&this.closest('.cityMarker'))options={...options,willReadFrequently:true}
        return get.call(this,type,options)
      }
    })
    const page=await context.newPage()
    let remote=3,writes=0,guestId='0123456789abcdef'
    await context.route('**/*',route=>{
      const request=route.request(),url=new URL(request.url())
      if(url.origin===origin&&url.pathname==='/')return route.fulfill({contentType:'text/html',
        body:'<!doctype html><html data-still><meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/surface-city.tsx"></script></html>'})
      if(url.origin===origin&&url.pathname==='/api/v1/guest'&&!request.headers().authorization)
        return route.fulfill({json:{id:guestId}})
      if(url.origin===origin&&url.pathname==='/api/v1/cabinet/game'&&request.headers().authorization==='Bearer ps1.local-test'){
        if(request.method()==='POST'){
          const data=request.postDataJSON()
          if(data.track!=='14'||data.id!==remote+1||data.planet_seed!==seed)return route.fulfill({status:422,json:{}})
          writes++
          remote++
        }
        return route.fulfill({json:{planet_seed:seed,map_version:1,cities:{14:remote,16:2},practice:{},journals:{},verified:{},scenes:{}}})
      }
      if(url.origin!==origin||url.pathname.startsWith('/api/')){
        errors.push('Unexpected request: '+url.pathname)
        return route.abort()
      }
      return route.continue()
    })
    await page.goto(origin)
    const front=await check(page,0)
    assert.equal(await page.locator('.satellite[data-filled]').count(),3)
    assert.equal(await page.locator('.studyPin').count(),1)
    await rotate(page,front)
    await visit(page,0) // All comparisons use the same return-to-city camera.
    const frames=[await check(page,0)]
    const peer=await context.newPage()
    await peer.goto(origin+'/?profile=1')
    await check(peer,0)
    for(let n=1;n<=10;n++){
      await visit(page,n-1,true)
      const f=await check(page,n)
      assert.ok(f.buildings>frames[n-1].buildings&&f.lights>frames[n-1].lights,'No construction at level '+n)
      frames.push(f)
    }
    assert.equal(new Set(frames.map(f=>f.hash)).size,11,'Consecutive stages must visibly differ')
    assert.ok(frames[10].gold>0&&frames[10].mint>0,'Missing warm or cold windows')
    await check(peer,10)
    await peer.close()
    await page.reload()
    await check(page,10)
    guestId='ffffffffffffffff'
    await page.reload()
    await check(page,0) // Same browser and terrain, a different guest cookie.
    guestId='0123456789abcdef'
    await page.reload()
    await check(page,10)
    await page.goto(origin+'/?track=16')
    await check(page,0)
    // Same planet seed as the guest. Only server-confirmed levels may appear.
    await page.goto(origin+'/?account=1&profile=1')
    await check(page,3)
    await visit(page,3,true)
    await check(page,4)
    assert.equal(writes,1)
    remote=10
    await page.evaluate(()=>window.dispatchEvent(new Event('online')))
    await check(page,10)
    await page.goto(origin+'/?account=1&track=16')
    await check(page,2)
    assert.deepEqual(errors,[])
    console.log(mobile?'phone':'desktop','11 unique stages, rotation, return, guest reload and account sync OK')
    await context.close()
  }
}finally{
  try{await browser?.close()}finally{await vite.close()}
}
