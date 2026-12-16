import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'

// node qa/isolated.mjs planet-colors
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Use a disposable local site')
assert.equal(url.hostname,'127.0.0.1')
async function request(path,body){
  const res=await fetch(new URL('/api/v1/plan'+path,url),{
    redirect:'error',...(body&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  })
  assert.equal(res.status,200,path)
  return res.json()
}
const base=await request('',{minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]})
const {directions}=await request('/directions')
const titles=new Map(directions.map(d=>[d.title,d.id]))
assert.equal(titles.size,36)
async function extend(ids){
  let plan=base
  for(const id of ids){
    if(plan.tracks.some(t=>t.id===id))continue
    plan=(await request('/add-direction',{plan,direction_id:id,track_id:plan.tracks[0].id,done:[]})).plan
  }
  return plan
}

const browser=await launchBrowser()
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,locale:'ru-RU',
    serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
  await page.route('**/*',route=>{
    const target=new URL(route.request().url())
    if(target.origin===url.origin||['data:','blob:','about:'].includes(target.protocol))return route.continue()
    errors.push('External request to '+target.origin)
    return route.abort()
  })
  const by=id=>page.getByTestId(id)
  const solar=by('chat-solar')
  const terrain=new Map()
  let closest=0
  function checkTerrain(id,shape,name){
    const length=Math.hypot(...shape)
    assert.ok(length>0,'Missing surface detail for '+id+' in '+name)
    const signature=shape.map(v=>v/length)
    const similarity=other=>signature.reduce((sum,v,i)=>sum+v*other[i],0)
    if(terrain.has(id)){
      assert.ok(similarity(terrain.get(id))>.999,'Terrain changed for '+id+' in '+name)
      return
    }
    for(const [key,other] of terrain){
      const score=Math.abs(similarity(other))
      assert.ok(score<.85,'Repeated terrain for '+key+' and '+id+' (similarity '+score+')')
      closest=Math.max(closest,score)
    }
    terrain.set(id,signature)
  }
  const capture=name=>page.screenshot({path:fileURLToPath(new URL('../tmp/planet-colors-'+name+'.png',import.meta.url))})
  async function tapRow(row){
    await row.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await row.tap()
  }
  async function enter(plan){
    await page.evaluate(plan=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
      step:'results',restored:true,person:{minor:false,year:'1'},answers:[],
      journey:{plan,selected:plan.tracks[0].id,started:plan.tracks.map(t=>t.id),done:{},played:{}}
    })),plan)
    await page.reload()
    if(!await solar.isVisible())await by('ask').tap()
    await solar.waitFor()
  }
  async function colors(name){
    const rows=by(name)
    await rows.first().waitFor()
    const result=await rows.evaluateAll(nodes=>nodes.map(node=>{
      const planet=node.querySelector('.planet')
      return [node.dataset.direction,node.querySelector('strong')?.textContent,
        planet?.dataset.planetColor?.toLowerCase(),planet?.className,planet?.dataset.planetTerrain]
    }))
    const shapes=await rows.locator('canvas.planetSurface').evaluateAll(readTerrain)
    assert.equal(shapes.length,result.length,'Missing thumbnails in '+name)
    return new Map(result.map(([id,title,hex,classes,terrainId],i)=>{
      const key=id??titles.get(title)
      assert.match(hex,/^#[a-f0-9]{6}$/,name)
      assert.match(classes,/\btone\d+\b/,name)
      assert.equal(terrainId,key,'Wrong terrain ID in '+name)
      checkTerrain(key,shapes[i],name)
      return [key,hex]
    }))
  }
  async function checkSolar(ids){
    const canvas=solar.and(page.locator('[data-count="'+ids.length+'"]')).locator('canvas[data-ready=true]')
    await canvas.waitFor()
    const list=await solar.getAttribute('data-colors')
    assert.deepEqual(list.toLowerCase().split(','),ids.map(id=>palette.get(id)))
    assert.equal(await solar.getAttribute('data-terrains'),ids.join(','))
    return canvas
  }
  async function checkMap(id){
    const globe=by('planet-progress').getByTestId('globe')
    await globe.waitFor()
    assert.equal((await globe.getAttribute('data-planet-color')).toLowerCase(),palette.get(id))
    assert.equal(await globe.getAttribute('data-planet-terrain'),id)
    assert.equal(await page.locator('.gMapTop h1').innerText(),directions.find(d=>d.id===id).title)
    await globe.locator('.globeCanvas[data-ready=true]').waitFor()
    const moons=await globe.locator('[data-place=moon] canvas').evaluateAll(readTerrain)
    assert.equal(moons.length,3)
    for(const shape of moons)checkTerrain(id,shape,'moon')
    await capture('map-'+id)
  }
  async function checkSky(mode){
    const system=by(mode+'-solar')
    const canvas=system.locator('canvas[data-ready=true]')
    await canvas.waitFor()
    assert.equal(await system.getAttribute('data-count'),'36')
    const targets=await system.locator('button[data-direction]').evaluateAll(nodes=>nodes.map(el=>
      [el.dataset.direction,el.getAttribute('aria-label'),el.clientWidth,el.clientHeight]))
    assert.deepEqual(targets.map(([id])=>id),[...palette.keys()])
    for(const [id,title,w,h] of targets){
      assert.equal(title,directions.find(t=>t.id===id).title)
      assert.ok(w>=24&&h>=24,'Missing planet target '+id)
    }
    const painted=await canvas.evaluate(renderedColors)
    assert.equal(painted.count,36,mode)
    assert.ok(painted.sectors>=8,mode)
    await capture(mode)
  }
  await page.goto(url.href)
  await by('stage-student').waitFor()
  // Use two independently signed plans with different order and number of appended roles.
  const small=await extend(['14','35','36'])
  await enter(small)
  await by('chat-settings').tap()
  const chips=await colors('chat-scope')
  assert.equal(chips.size,small.tracks.length)
  const full=await extend([...titles.values()].reverse())
  await enter(full)
  await by('chat-settings').tap()
  const palette=await colors('chat-scope')
  assert.equal(palette.size,36)
  assert.equal(new Set(palette.values()).size,36,'Each profession needs a unique colour')
  assert.equal(terrain.size,36,'Each profession needs a unique terrain')
  for(const [id,color] of chips)assert.equal(palette.get(id),color,'Colour changed with plan order for '+id)
  await page.reload()
  if(!await solar.isVisible())await by('ask').tap()
  await by('chat-settings').tap()
  assert.deepEqual(await colors('chat-scope'),palette,'Planets changed on reload')
  await by('chat-select-all').tap()
  await by('chat-scope-done').tap()
  const canvas=await checkSolar(full.tracks.map(t=>t.id))
  const {count,sectors}=await canvas.evaluate(renderedColors)
  assert.equal(count,36,'Every planet should be painted')
  assert.ok(sectors>=8,'Rendered planets lack colour variation')
  await capture('solar')
  await by('chat-settings').tap()
  await capture('picker')
  await by('chat-select-all').tap()
  const subset=['14','16','3']
  for(const id of subset){
    await tapRow(by('chat-scope').and(page.locator('[data-direction="'+id+'"]')))
  }
  await by('chat-scope-done').tap()
  await checkSolar(subset)
  await capture('subset')
  await by('map-top').tap()
  await checkSky('paths')
  await by('paths-search').fill('Python')
  assert.equal(await by('paths-solar').getAttribute('data-count'),'1')
  await tapRow(by('switch-track').and(page.locator('[data-direction="14"]')))
  await checkMap('14')
  await by('cabinet-open').tap()
  await checkSky('profile')
  await by('profile-search').fill(directions.find(d=>d.id==='16').title)
  assert.equal(await by('profile-track').count(),1)
  await tapRow(by('profile-track').and(page.locator('[data-direction="16"]')))
  await by('profile-direction').waitFor()
  const moons=await by('profile-direction').locator('[data-place=moon] canvas').evaluateAll(readTerrain)
  assert.equal(moons.length,3)
  for(const shape of moons)checkTerrain('16',shape,'profile')
  await tapRow(by('profile-map'))
  await checkMap('16')
  assert.deepEqual(errors,[])
  console.log('PASS 36 colours and terrains, '+sectors+' hue sectors, max terrain similarity '+closest.toFixed(3)+', reordered plans, reload, chat, learning, profile, maps and moons')
}finally{await browser.close()}

// Measure local relief from rendered thumbnails. A centred second difference
// removes smooth lighting gradients. Normalising above removes overall contrast.
async function readTerrain(canvases){
  const n=32,sample=document.createElement('canvas')
  sample.width=sample.height=n
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  const until=performance.now()+8000
  return Promise.all(canvases.map(async canvas=>{
    // The source image can finish decoding after the row is mounted.
    while(!canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data[3]){
      if(performance.now()>until)throw Error('Empty planet thumbnail')
      await new Promise(resolve=>requestAnimationFrame(resolve))
    }
    ctx.clearRect(0,0,n,n)
    ctx.drawImage(canvas,0,0,n,n)
    const pixels=ctx.getImageData(0,0,n,n).data
    const light=i=>pixels[i*4]+pixels[i*4+1]+pixels[i*4+2]
    const shape=[]
    for(let i=0;i<n*n;i++){
      if(Math.hypot(i%n+.5-n/2,Math.floor(i/n)+.5-n/2)>.4*n)continue
      shape.push(4*light(i)-light(i-1)-light(i+1)-light(i-n)-light(i+n))
    }
    return shape
  }))
}

// Independently sample the painted pixels. Exclude the sun, small stars and translucent orbit lines.
function renderedColors(canvas){
  const {width:w,height:h}=canvas
  const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data
  const hues=new Set(),pending=[]
  let count=0
  function visit(i){
    if(pixels[i*4+3]>220){pixels[i*4+3]=0;pending.push(i)}
  }
  for(let i=0;i<w*h;i++){
    visit(i)
    let size=0,r=0,g=0,b=0,x=0,y=0
    while(pending.length){
      const p=pending.pop()
      size++;x+=p%w;y+=Math.floor(p/w)
      r+=pixels[p*4];g+=pixels[p*4+1];b+=pixels[p*4+2]
      visit(p-1);visit(p+1);visit(p-w);visit(p+w)
    }
    if(size<w*w*.0007||Math.hypot(x/size-w/2,y/size-h/2)<w*.05)continue
    count++
    if(Math.max(r,g,b)-Math.min(r,g,b)<size*10)continue
    const hue=Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b)
    hues.add(Math.floor((hue+Math.PI)*9/Math.PI)%18)
  }
  return {count,sectors:hues.size}
}
