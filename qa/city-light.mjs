// Run from the repository root with node qa/city-light.mjs.
// Only the local Vite modules are loaded. No account, API or running site needed.
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {createServer} from '../frontend/node_modules/vite/dist/node/index.js'
import {launchBrowser} from './browser.mjs'

const vite=await createServer({
  root:fileURLToPath(new URL('../frontend/',import.meta.url)),
  cacheDir:fileURLToPath(new URL('../tmp/city-light-vite/',import.meta.url)),
  configFile:false,envDir:false,publicDir:false,appType:'custom',
  optimizeDeps:{noDiscovery:true,include:['react','react/jsx-runtime','react/jsx-dev-runtime']},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
let browser
try {
  await vite.listen()
  const origin='http://127.0.0.1:'+vite.httpServer.address().port
  browser=await launchBrowser()
  const page=await browser.newPage({serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{
    if(message.type()==='error'||/GL_INVALID/.test(message.text()))errors.push(message.text())
  })
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin){
      errors.push('Unexpected request outside the test server: '+url.origin)
      return route.abort()
    }
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>City QA</title>'})
    return route.continue()
  })
  await page.goto(origin)
  const runs=await page.evaluate(async()=>{
    const {cityPatch}=await import('/src/CitySite.ts')
    const {plains}=await import('/src/CityPlains.ts')
    const {addresses,addressView}=await import('/src/quests/Streets.ts')
    const {buildTown}=await import('/src/CityTown.ts')
    const {trafficScene}=await import('/src/CityTransit.ts')
    const {renderer}=await import('/src/CityRender.ts')
    // System analyst, first task, railway station lobby (site 1).
    const seed='ab20086a60aa98c2db241cf881a48283'
    const state={power:100,sign:'Аврора',lamps:'1234',restored:4}
    const patch=cityPatch(35,seed),land=plains(patch),plan=addresses(land,35)
    const view=addressView(plan,1),traffic=trafficScene(land,plan)
    const {mesh}=buildTown(patch,seed,state,plan)
    const canvas=document.createElement('canvas')
    const w=canvas.width=640,h=canvas.height=432
    const pixels=new Uint8Array(w*h*4)

    function run(missing){
      let gpu,gl
      function open(){
        gpu=renderer(canvas)
        if(!gpu.hardware)throw Error('WebGL is required to exercise the city shaders')
        gl=canvas.getContext('webgl')
        gpu.load(mesh,state,35)
        if(missing){
          // Simulate the opaque black sample returned by an unavailable atlas.
          // A complete 1x1 replacement avoids an intentional WebGL error.
          gl.activeTexture(gl.TEXTURE0)
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]))
        }
      }
      function draw(stage){
        const t=1.4
        gpu.draw(view,t,4,traffic(view,t,4,undefined,35,stage),undefined,stage)
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        const err=gl.getError()
        if(err!==gl.NO_ERROR)throw Error('WebGL error '+err)
        let white=0,red=0,blue=0,hash=2166136261
        for(let i=0;i<pixels.length;i+=4){
          if(pixels[i]>247&&pixels[i+1]>247&&pixels[i+2]>247)white++
          red+=pixels[i];blue+=pixels[i+2]
          for(let j=0;j<3;j++)hash=Math.imul(hash^pixels[i+j],16777619)>>>0
        }
        return {white:white/(w*h),red:red/(w*h),blue:blue/(w*h),hash}
      }
      try {
        open()
        const initial=draw(0)
        // Leave the previous pass in a deliberately invalid state.
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D,null)
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.ONE,gl.ONE)
        const repeat=draw(0),completed=draw(10),reset=draw(0)
        gpu.dispose()
        open()
        const freshCompleted=draw(10),freshReset=draw(0)
        return {initial,repeat,completed,reset,freshCompleted,freshReset}
      } finally {gpu?.dispose()}
    }
    return {normal:run(false),missing:run(true)}
  })
  assert.deepEqual(errors,[])
  for(const [name,frames] of Object.entries(runs)){
    for(const [phase,frame] of Object.entries(frames)){
      assert.ok(frame.white<.05,name+' '+phase+': station is overexposed')
      assert.ok(frame.blue>frame.red+40,name+' '+phase+': lost the blue night palette')
    }
    const {initial,repeat,completed,reset,freshCompleted,freshReset}=frames
    assert.deepEqual(repeat,initial,'GL state leaked into the next frame')
    assert.ok(completed.red>initial.red+1,'Completed terminals should light up')
    assert.deepEqual(reset,initial,'Old bloom remained after resetting the task')
    assert.deepEqual(freshCompleted,completed,'Stale bloom after changing progress in place')
    assert.deepEqual(freshReset,initial,'Reopening the scene changed the initial frame')
    const white=[initial,completed,reset].map(f=>(100*f.white).toFixed(2))
    console.log(name,'white pixels %',...white)
  }
} finally {
  try {await browser?.close()} finally {await vite.close()}
}
