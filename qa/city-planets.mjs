// Run from the repository root with node qa/city-planets.mjs.
// Add --all to export all 36 catalogue roles separately, in ID order.
// Use the real scene and an isolated canvas. No accounts or APIs needed.
import {launchBrowser} from './browser.mjs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const all=process.argv.includes('--all')
const roles=all?Array.from({length:36},(_,i)=>i+1):[5,16,3,27,10,17,9,13,28,31,14]
const folder=all?'tmp/Pulse-36':'tmp/Pulse-Worlds'
await mkdir(folder,{recursive:true})
const catalogue=await readFile('backend/catalogue.py','utf8')
const names=new Map([...catalogue.matchAll(/Role\((\d+), "([^"]+)"/g)].map(m=>[Number(m[1]),m[2]]))
const bundle=await esbuild.build({write:false,bundle:true,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},stdin:{contents:`
import {cityPatch} from './CitySite'
import {buildTown} from './CityTown'
import {cityViews} from './CityViews'
import {renderer} from './CityRender'
import {planetRelief,planetIcon} from './PlanetPalette'
const canvas=document.createElement('canvas'),thumb=document.createElement('canvas')
canvas.width=1760;canvas.height=1188
thumb.width=thumb.height=160
const gpu=renderer(canvas),seed='ab20086a60aa98c2db241cf881a48283'
const state={restored:4,power:100,sign:'Аврора',lamps:'1234'}
const swatch=rgb=>'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('')
window.shot=(id)=>{
  if(!gpu.hardware)throw Error('WebGL unavailable')
  const patch=cityPatch(id,seed)
  const {mesh,marks}=buildTown(patch,seed,state)
  gpu.load(mesh,state,patch.tone)
  gpu.draw(cityViews.city[1],1.3,4)
  const src=canvas.toDataURL('image/jpeg',.974)
  const icon=planetIcon(id,seed)
  thumb.getContext('2d').putImageData(icon,0,0)
  const [ocean,land]=planetRelief(id).map(swatch)
  return {id,ocean,land,src,planet:thumb.toDataURL(),buildings:marks.filter(m=>m.building).length,triangles:mesh.length/33}
}
`,resolveDir:process.cwd()+'/frontend/src'}})
const browser=await launchBrowser()
try{
 const page=await browser.newPage({viewport:{width:1080,height:730},serviceWorkers:'block'})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID/.test(m.text()))errors.push(m.text().slice(-180))})
 await page.route('**/*',r=>r.abort())
 const font=await readFile('frontend/node_modules/@fontsource-variable/onest/files/onest-cyrillic-wght-normal.woff2')
 await page.evaluate(async data=>{
   const face=new FontFace('Onest Variable','url(data:font/woff2;base64,'+data+')',{weight:'100 900'})
   document.fonts.add(await face.load())
 },font.toString('base64'))
 await page.addScriptTag({content:bundle.outputFiles[0].text})
 const hashes=new Set(),details=[]
 for(const [index,id] of roles.entries()){
   const {src,planet,buildings,triangles,...colors}=await page.evaluate(id=>window.shot(id),id)
   assert.equal(buildings,700)
   const photo=Buffer.from(src.split(',')[1],'base64'),name=names.get(id)
   assert.ok(name && photo.length>120000)
   hashes.add(createHash('sha256').update(photo).digest('hex'))
   const file=!all&&id===14?'Python':String(index+1).padStart(2,'0')+' - '+name
   console.log(id,name,buildings,triangles,photo.length)
   await writeFile(folder+'/'+file+'.jpg',photo)
   details.push({...colors,name,planet,file})
 }
 assert.equal(hashes.size,roles.length)
 assert.deepEqual(errors,[])
 await writeFile(folder+'/planets.json',JSON.stringify(details,null,2))
}finally{await browser.close()}
