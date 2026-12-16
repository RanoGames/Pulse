// From the repo root: node qa/quest-piers.mjs. Everything stays in memory.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'

const {outputFiles}=await esbuild.build({
  stdin:{contents:`
    export * from './CityMesh'
    export {cityPatch} from './CitySite'
    export {plains} from './CityPlains'
    export {streetCurves} from './CityGrowth'
    export * from './quests/Decks'
    export * from './quests/Stories'
    export * from './quests/Pier'
    export * from './quests/Streets'
    export * from './quests/Routes'
    export {rideLine,vehicle} from './quests/Commute'
  `,resolveDir:resolve('frontend/src'),loader:'ts'},
  platform:'node',bundle:true,format:'esm',write:false
})
const source=outputFiles[0].text+'\n//# sourceURL=aurora-city-qa.mjs'
const {Builder,VertexData,stride,cityPatch,plains,streetCurves,decks,stories,cityLot,cityLife,
  addresses,addressView,lineView,routes,stopFor,rideLine,vehicle}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))

const ids=Array.from({length:36},(_,i)=>i+1).filter(id=>id!==14)
const keys=rows=>Object.keys(rows).map(Number).sort((a,b)=>a-b)
assert.deepEqual(keys(decks),ids)
assert.deepEqual(keys(routes),ids)
assert.deepEqual(stories.map(s=>s.id).filter(id=>id!==14).sort((a,b)=>a-b),ids)
const completedWorlds=new Set(),finished=new Map(),failures=[],unchanged=[]
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const key=p=>p.x.toFixed(3)+' '+p.z.toFixed(3)
const edge=(a,b)=>key(a)+'>'+key(b)
const streets=new Set()
for(const road of streetCurves)for(let i=1;i<road.length;i++){
  streets.add(edge(road[i-1],road[i]))
  streets.add(edge(road[i],road[i-1]))
}
function check(pass,message){if(!pass)failures.push(message)}
const finite=o=>Object.values(o).every(Number.isFinite)
let models=0,steps=0,grids=0,plans=0
let minGap=Infinity,maxGap=0
const sites=[0,1,2],owners=['0123456789abcdef'.repeat(2),'fe19b72034a8dc56'.repeat(2)]
function checkCommute(plan,label){
  const {path,blocks}=plan
  const stops=new Set()
  let prev
  // 120 seconds covers a round trip, including pauses and turnarounds,
  // even when both branches reach the 86-unit street search limit.
  for(let tick=0;tick<=480;tick++){
    const pose=rideLine(plan,tick/4,0)
    if(![pose.x,pose.z,pose.dx,pose.dz].every(Number.isFinite)||Math.abs(Math.hypot(pose.dx,pose.dz)-1)>1e-5){
      failures.push(label+' invalid pose at '+tick/4)
      break
    }
    if(prev&&distance(pose,prev)>1.3){
      failures.push(label+' abrupt vehicle jump at '+tick/4)
      break
    }
    if(!path.some(p=>distance(p,pose)<1.9)){
      failures.push(label+' left route at '+tick/4)
      break
    }
    if(pose.parked){
      const site=blocks.findIndex(b=>distance(pose,path[b.at])<.7)
      if(site<0){failures.push(label+' parked away from stops');break}
      stops.add(site)
    }
    prev=pose
  }
  check(stops.size===3,label+' transport missed one or more stops')
}
function checkLocations(id,owner){
  const patch=cityPatch(id,owner)
  const plain=plains(patch)
  assert.ok(patch.elevation>0,'Expected planet land for '+id)
  const plan=addresses(plain,id)
  const label=id+' / '+owner.slice(0,4)
  assert.ok(plan,label+' missing plan')
  const {blocks,path}=plan
  assert.equal(blocks.length,3,label)
  assert.equal(new Set(blocks.map(b=>b.at)).size,3,label+' shared road stop')
  assert.equal(blocks[1].at,0,label+' route start')
  assert.equal(blocks[2].at,path.length-1,label+' route end')
  check(finite(lineView(plan)),label+' invalid map camera')
  let d=0
  for(const [i,p] of path.entries()){
    if(i){
      const leg=distance(path[i-1],p)
      check(leg>0&&streets.has(edge(path[i-1],p)),label+' missing road segment '+i)
      d+=leg
    }
    check(finite(p)&&Math.abs(p.d-d)<1e-5,label+' inconsistent path distance '+i)
  }
  for(const [i,b] of blocks.entries()){
    const place=label+' / site '+i
    assert.ok(finite(b)&&path[b.at]&&streetCurves[b.road],place+' invalid street address')
    const camera=addressView(plan,i)
    check(finite(camera)&&camera.zoom>0&&Math.abs(camera.tilt-Math.PI/4)<1e-6&&distance(b,camera)<2,place+' camera')
    for(const c of blocks.slice(i+1)){
      const gap=distance(b,c)
      minGap=Math.min(minGap,gap)
      maxGap=Math.max(maxGap,gap)
      check(gap>21,place+' overlapping lots, distance '+gap)
    }
    const p=path[b.at],road=streetCurves[b.road].find(q=>key(q)===key(p))
    assert.ok(road,place+' not on planned street')
    const s=Math.sin(b.yaw),c=Math.cos(b.yaw)
    const forward=3.99+road.r
    check(distance({x:b.x+s*forward,z:b.z+c*forward},p)<.003,place+' entrance misses street')
    for(const u of [-5.45,0,5.45])for(const v of [-3.44,0,3.54]){
      const x=b.x+c*u+s*v,z=b.z-s*u+c*v
      const clearance=b.y-plain.elevation(x,z)
      check(plain.land(x,z)>=.6199&&clearance>=.1499&&clearance<1.081,place+' terrain '+u+','+v)
    }
  }
  checkCommute(plan,label)
  plans++
}

function model(draw,where){
  const g=new Builder(new VertexData(undefined,2048))
  draw(g)
  const data=g.data.finish()
  assert.equal(data.length%(3*stride),0,where+' incomplete triangle')
  check(data.length,where+' empty mesh')
  for(let i=0;i<data.length;i++)if(!Number.isFinite(data[i]))assert.fail(where+' nonfinite vertex '+i)
  return createHash('sha256').update(data).digest('hex')
}

for(const mode of new Set(Object.values(routes).map(r=>r.traffic))){
  for(let j=0;j<3;j++){
    const render=parked=>model(g=>vehicle(g,mode,j,parked),mode+' vehicle '+j)
    check(render(true)!==render(false),mode+' vehicle not responding to stops')
  }
}
for(const id of ids){
  const story=stories.find(s=>s.id===id)
  const tasks=decks[id],route=routes[id]
  const {names,stops,changes,traffic}=route
  assert.equal(tasks.length,10,'task count '+id)
  assert.equal(story.steps.length,10,'story count '+id)
  assert.match(stops,/^[012]{10}$/)
  assert.equal(new Set(stops).size,3,'unused site '+id)
  assert.equal(names.length,3)
  assert.equal(new Set(names).size,3,'duplicated location '+id)
  assert.ok(names.every(s=>s.trim()&&s.length<=23),'site names '+id)
  assert.equal(changes.length,10)
  assert.ok(changes.every(s=>s.trim()&&s.length<=60),'changes '+id)
  assert.ok(['van','bike','tram','bus','robot','taxi'].includes(traffic),'transport '+id)
  for(const owner of owners)checkLocations(id,owner)
  const snapshots=[]
  for(let n=0;n<=10;n++){
    snapshots[n]=[]
    for(const site of sites){
      const label=id+' / site '+site+' / progress '+n
      const lot=model(g=>cityLot(g,id,site,n),label)
      const motion=t=>model(g=>cityLife(g,id,site,n,t),label+' t='+t)
      const early=motion(.12),later=motion(1.7)
      if(early===later)check([3.62,5.25,7.68,11.31].some(t=>motion(t)!==early),label+' frozen actors')
      // Compare equal times. Time advancing alone must never pass the progression test.
      snapshots[n][site]=lot+early+later
      if(n===10){
        check(!finished.has(lot),label+' duplicates '+finished.get(lot))
        finished.set(lot,label)
      }
      models++
    }
  }
  // Only extend the sampling window if the ordinary pair of frames does not
  // distinguish two full-city states. Unloading the book trolley takes 6s.
  const combined=new Set(snapshots.map(row=>row.join('/')))
  if(combined.size!==11){
    const extended=snapshots.map((row,n)=>row.join('/')+sites.map(site=>
      model(g=>cityLife(g,id,site,n,7.68),id+' / delayed response '+n)).join('/'))
    check(new Set(extended).size===11,id+' missing a distinct progress state')
  }
  for(const [i,task] of tasks.entries()){
    const site=stopFor(id,i),label=id+' / step '+(i+1)+' / site '+site+' / '+story.steps[i].title
    assert.equal(site,Number(stops[i]),label)
    if(snapshots[i][site]===snapshots[i+1][site]){
      // Some effects start after a pause in a scripted animation.
      const late=(n,t)=>model(g=>cityLife(g,id,site,n,t),label)
      if(![3.62,5.25,7.68,11.31].some(t=>late(i,t)!==late(i+1,t)))unchanged.push(label)
    }
    if(task.kind==='grid'){
      check(site===0,label+' grid outside main location')
      const input=task.pattern.join('/'),blank=input.replaceAll('1','0')
      const draw=sketch=>model(g=>cityLot(g,id,site,i,sketch),label)
      check(input!==blank&&draw(input)!==draw(blank),label+' unresponsive grid')
      grids++
    }
    steps++
  }
  completedWorlds.add(snapshots[10].join('/'))
}
console.log({plans,models,steps,grids,finalLots:finished.size,professions:completedWorlds.size,
  spacing:[minGap.toFixed(2),maxGap.toFixed(2)],unchanged})
if(failures.length)console.error('Geometry or route failures',failures)
assert.deepEqual(unchanged,[],'Actions without a visible change at the active site')
assert.deepEqual(failures,[])
assert.equal(plans,35*owners.length)
assert.equal(models,35*3*11)
assert.equal(steps,350)
assert.equal(grids,16)
assert.equal(completedWorlds.size,35)
assert.equal(finished.size,105)
