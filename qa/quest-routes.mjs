// Run from Pulse after node scripts/export-aurora.mjs. No network or real user profile.
import {launchBrowser} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'

const {outputFiles}=await esbuild.build({entryPoints:['frontend/src/quests/Decks.ts'],bundle:true,format:'esm',write:false})
const {decks}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const url=pathToFileURL('tmp/Aurora/Pulse-Aurora.html').href
const venues=['project','second','third']
const browser=await launchBrowser()
try{
  for(const [width,height] of [[1280,840],[390,844]])await check(width,height)
}finally{await browser.close()}

async function check(width,height){
  // Freeze decorative animation, so the position of the tracking camera can be
  // checked exactly even with a software WebGL implementation.
  const mobile=width<600
  const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(18000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(/GL_INVALID|too many errors|GL_OUT_OF_MEMORY|Maximum update/.test(m.text()))errors.push(m.text())})
  await page.route(/https?:.*/,route=>{errors.push(route.request().url());return route.abort()})
  const by=id=>page.getByTestId(id)
  const game=by('legacy-game'),canvas=by('legacy-scene'),map=by('quest-map'),compare=by('quest-compare')
  const press=el=>mobile?el.tap():el.click()
  const back=async()=>{await press(by('legacy-back'));await game.waitFor({state:'hidden'})}
  async function fit(where){
    const overflow=await game.evaluate(el=>Math.max(el.scrollWidth-el.clientWidth,document.documentElement.scrollWidth-innerWidth))
    assert.ok(overflow<=1,`${where} extends past ${width}px by ${overflow}px`)
  }
  async function view(district){
    await page.locator('[data-testid="legacy-scene"][data-district="'+district+'"][data-zoom]').waitFor()
    return canvas.evaluate(async el=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const {x,z,carX,carZ}=el.dataset
      return {x:Number(x),z:Number(z),carX:Number(carX),carZ:Number(carZ)}
    })
  }
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
  const progress=async n=>assert.equal(await game.getAttribute('data-level'),String(n))
  async function enter(id,n){
    if(await page.locator('.picker').isVisible())await press(page.locator('.picker'))
    await press(page.locator('.professions button').nth(id-1))
    await press(page.locator('.actions button.solid'))
    await page.locator('[data-testid="legacy-scene"][data-work-stop][data-zoom]').waitFor()
    assert.equal(await canvas.getAttribute('data-tone'),String(id))
    assert.equal(await canvas.getAttribute('data-lesson'),String(n))
    assert.equal(await canvas.getAttribute('data-work'),String(n))
    await progress(n)
    await fit('Entry '+id)
  }
  async function solve(id,i){
    const task=decks[id][i],q=page.locator('.qControl')
    assert.equal(await page.locator('.lcPanel').getAttribute('data-kind'),task.kind)
    for(const [j,value] of task.answers.entries()){
      if(task.kind==='number')await q.locator('input').nth(j).fill(value)
      else if(task.kind==='match')await q.locator('select').nth(j).selectOption(value)
      else if(task.kind==='grid')await press(q.locator('[data-cell="'+value+'"]'))
      else if(task.kind==='order')await press(q.locator('.qPool').getByRole('button',{name:value,exact:true}))
      else assert.fail('Unexpected step type '+task.kind)
    }
    await press(by('quest-run'))
    await by('quest-next').waitFor()
    await progress(i+1)
    await fit('Solved '+id+' / '+i)
    for(const before of [false,true,false]){
      if(before!==(await compare.getAttribute('aria-pressed')==='true'))await press(compare)
      assert.equal(await compare.getAttribute('aria-pressed'),String(before))
      assert.equal((await compare.innerText()).trim(),before?'До':'После')
      assert.equal(await canvas.getAttribute('data-work'),String(i+Number(!before)))
      await progress(i+1)
    }
  }
  async function route(id){
    const origin=Number(await canvas.getAttribute('data-work-stop'))
    const start=await view(venues[origin])
    assert.match(await map.innerText(),/Маршрут/)
    await press(map)
    await view('line')
    const pins=page.locator('.qMap button')
    await pins.first().waitFor()
    assert.equal(await pins.count(),3)
    const labels=new Set()
    for(let i=0;i<3;i++){
      const pin=by('place-'+i)
      assert.ok(await pin.isVisible())
      assert.equal(await pin.getAttribute('data-active'),String(i===origin))
      const name=await pin.getAttribute('aria-label')
      assert.ok(name?.trim())
      labels.add(name)
    }
    assert.equal(labels.size,3)
    const points=await page.locator('.qMap svg polyline').evaluate(el=>Array.from(el.points,p=>[p.x,p.y]))
    assert.ok(points.length>=3&&points.flat().every(Number.isFinite),'Missing or invalid route line')
    assert.ok(new Set(points.map(p=>p.join(','))).size>=3)
    await fit('Map '+id)
    await page.screenshot({path:'tmp/route-'+id+'-'+width+'.jpg',quality:88})
    const dest=(origin+1)%3
    await press(by('place-'+dest))
    const other=await view(venues[dest])
    await pins.first().waitFor({state:'hidden'})
    assert.ok(distance(start,other)>10,'The pin did not move the camera to another venue')
    await press(by('quest-ride'))
    const car=await view('follow')
    assert.ok(Math.hypot(car.x-car.carX,car.z-car.carZ)<.02,'Camera is not following the vehicle')
    await fit('Tracking '+id)
    await press(map)
    assert.ok(distance(start,await view(venues[origin]))<.01,'Return to active assignment failed')
    await press(by('quest-tour'))
    await view('city')
    assert.equal(await game.getAttribute('data-mode'),'explore')
    assert.equal(await by('quest-next').isVisible(),false)
    await fit('Tour '+id)
    await press(by('quest-tour'))
    assert.equal(await game.getAttribute('data-mode'),'quest')
    assert.ok(distance(start,await view(venues[origin]))<.01)
    await by('quest-next').waitFor()
  }
  try{
    await page.goto(url+'#16')
    for(const id of [16,18,33]){
      await enter(id,0)
      for(let i=0;i<2;i++){
        await solve(id,i)
        if(!i)await route(id)
        await press(by('quest-next'))
        await by('quest-run').waitFor()
        assert.equal(await canvas.getAttribute('data-lesson'),String(i+1))
      }
      await back()
      await page.reload()
      await enter(id,2)
      await back()
      assert.deepEqual(errors,[])
      console.log('PASS offline route',id,width+'x'+height)
    }
  }finally{await page.close()}
}
