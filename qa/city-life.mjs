// Run from the repository root with node qa/city-life.mjs. No GPU or browser.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'

const {outputFiles}=await esbuild.build({
  stdin:{contents:`
    export {Builder} from './CityMesh'
    export {buildTown} from './CityTown'
    export {cityPatch} from './CitySite'
    export {plains} from './CityPlains'
    export {addresses} from './quests/Streets'
    export {homes,betweenStops} from './quests/Footways'
    export {CityLife} from './quests/CityLife'
  `,resolveDir:resolve('frontend/src'),loader:'ts'},
  platform:'node',bundle:true,format:'esm',write:false
})
const source=outputFiles[0].text+'\n//# sourceURL=aurora-life-qa.mjs'
const {Builder,buildTown,cityPatch,plains,addresses,homes,betweenStops,CityLife}=
  await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))

// Preserve layout decisions, seeded placement and world transforms while
// skipping vertex generation. The patch only affects this in-memory module.
for(const method of ['box','quad','tri','ball','cyl','beam'])Builder.prototype[method]=()=>{}
const seed='0123456789abcdef'.repeat(2)
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const located=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)
const platform=b=>({x:b.x+3.05*Math.sin(b.yaw),z:b.z+3.05*Math.cos(b.yaw),y:b.y})
const totals={worlds:0,homes:0,footways:0,levels:0,boardings:0,visits:0,returns:0}

function checkPath(walk,plain){
  let length=0
  for(const [i,p] of walk.entries()){
    assert.ok(located(p),'Invalid position')
    if(!i)continue
    const a=walk[i-1],d=distance(a,p)
    assert.ok(d>0&&d<6,'Discontinuous or duplicate path points')
    length+=d
    for(const f of [0,.5,1]){
      const x=a.x+f*(p.x-a.x),z=a.z+f*(p.z-a.z)
      const clearance=a.y+f*(p.y-a.y)-plain.elevation(x,z)
      assert.ok(clearance>=-.02&&clearance<1.2,'Path outside terrain at '+x+','+z)
    }
  }
  return length
}

function world(id){
  const patch=cityPatch(id,seed),plain=plains(patch)
  const plan=addresses(plain,id===14?3:id)
  const town=restored=>buildTown(patch,seed,{power:1,sign:'',restored,lamps:'12345678'},id===14?undefined:plan)
  const {doors,marks}=town(0)
  assert.equal(marks.filter(m=>m.building).length,700)
  assert.equal(town(4).doors,doors,'Rebuilding the centre invalidated entrances')
  const houses=homes(doors,plan,plain)
  assert.deepEqual(houses,homes(doors,plan,plain),'Unstable home assignment')
  assert.equal(new Set(houses.map(h=>h.door)).size,houses.length)
  for(const [site,b] of plan.blocks.entries()){
    const nearby=houses.filter(h=>h.stop===site)
    assert.ok(nearby.length>=8&&nearby.length<=15,'Catchment size '+nearby.length)
    for(const h of nearby){
      assert.ok(doors.some(d=>d.door===h.door&&d.yaw===h.yaw),'Unknown entrance')
      assert.equal(h.walk[0],h.door)
      assert.deepEqual(h.walk.at(-1),platform(b))
      assert.equal(checkPath(h.walk,plain),h.length)
      totals.homes++
    }
    for(const [target,other] of plan.blocks.entries()){
      const path=betweenStops(plan,site,target,plain)
      assert.deepEqual(path[0],platform(b))
      assert.deepEqual(path.at(-1),platform(other))
      if(site===target){assert.equal(path.length,1);continue}
      assert.deepEqual(path,betweenStops(plan,target,site,plain).reverse())
      const d=checkPath(path,plain)
      assert.ok(d>=distance(path[0],path.at(-1))-.001)
      totals.footways++
    }
  }
  return {plain,plan,houses}
}

// Advancing a career may invite idle residents or add vehicles. It must not
// restart the clock, move travellers or empty an occupied vehicle.
function levelChange(city,level){
  const stable=()=>({
    time:city.time,focus:city.focus,visits:city.visits.slice(),
    people:city.people.map(p=>[p.id,p.x,p.y,p.z,p.journeys,p.car]),
    moving:city.people.filter(p=>p.phase!=='home').map(p=>[p.id,p.phase,p.dest,p.returning]),
    seats:city.cars.flatMap(c=>c.riders.map(p=>p.id))
  })
  const before=stable()
  city.apply(level)
  const after=stable()
  after.moving=after.moving.filter(row=>before.moving.some(old=>old[0]===row[0]))
  assert.deepEqual(after,before,'Level change interrupted trips')
  assert.equal(city.level,level)
  const changes=city.effects.flatMap(site=>Object.values(site))
  assert.equal(changes.reduce((a,b)=>a+b,0),level)
  const service=city.effects.reduce((a,b)=>a+b.transit,0)
  assert.equal(city.cars.filter(c=>c.accepting).length,3+Math.min(2,service))
  const applied=stable()
  city.apply(level)
  assert.deepEqual(stable(),applied,'Repeated level changed the simulation')
  if(level>0)totals.levels++
}

function inspect(city){
  const riders=new Set(),people=city.people
  for(const [i,c] of city.cars.entries()){
    const {x,z,dx,dz,parked,stop}=c.pose
    assert.ok([x,z,dx,dz].every(Number.isFinite))
    assert.equal(parked,stop>=0)
    const reserved=people.filter(p=>p.car===i&&p.phase==='boarding').length
    assert.ok(c.riders.length+reserved<=c.capacity,'Overbooked '+c.mode)
    assert.ok(c.capacity>0&&c.capacity<=(c.mode==='taxi'?2:8))
    for(const p of c.riders){
      assert.ok(!riders.has(p)&&people[p.id]===p,'Duplicate or unknown passenger')
      riders.add(p)
      assert.equal(p.phase,'aboard')
      assert.equal(p.car,i)
      assert.ok(distance(p,c.pose)<1,'Passenger not riding in vehicle')
    }
  }
  for(const p of people){
    assert.ok(located(p),'Nonfinite resident position')
    const from=p.returning?p.dest:p.home.stop,to=p.returning?p.home.stop:p.dest
    assert.equal(riders.has(p),p.phase==='aboard')
    if(p.phase==='boarding'){
      const pose=city.cars[p.car].pose
      assert.ok(pose.parked&&pose.stop===from,'Boarding away from origin')
      assert.ok(from!==0||pose.nextStop===to,'Wrong direction from central stop')
      assert.ok(from!==to,'Boarding for a local visit')
    }else if(p.phase!=='aboard')assert.equal(p.car,-1)
    if(p.phase==='home')assert.ok(distance(p,p.home.door)<.001)
    if(p.phase==='waiting')assert.ok(city.queues[from].includes(p))
    if(p.phase==='queue')assert.ok(city.lines[p.dest].includes(p))
    if(p.phase==='walk'||p.phase==='out'||p.phase==='back'){
      const t=city.plan.blocks[to]
      assert.ok(t&&p.path.length>0)
    }
  }
}

function checkInfo(city){
  const info=city.info(1,true),p=city.people[city.focus]
  const count=(...phases)=>city.people.filter(q=>phases.includes(q.phase)).length
  assert.equal(info.phase,p.phase)
  assert.equal(info.name,p.name)
  assert.equal(info.total,city.people.length)
  assert.equal(info.level,city.level)
  assert.equal(info.aboard,count('aboard'))
  assert.equal(info.waiting,count('waiting'))
  assert.equal(info.walking,count('out','walk','back','boarding','leaving'))
  assert.equal(info.arrivals,city.visits.reduce((a,b)=>a+b,0))
  assert.equal(info.stops.reduce((a,b)=>a+b.queue,0),count('queue'))
  assert.deepEqual(info.stops.map(s=>s.visits),city.visits)
  assert.equal(info.occupancy,city.cars[p.car]?.riders.length??0)
}

function simulate(id){
  const {plan,plain,houses}=world(id)
  const city=new CityLife(id,plan,plain,houses,seed,0)
  assert.equal(city.focus,-1)
  assert.equal(new Set(city.people.map(p=>p.id)).size,city.people.length)
  const idle=city.people.filter(p=>p.phase==='home')
  city.nextResident()
  const focus=city.people[city.focus]
  assert.ok(idle.includes(focus)&&focus.phase==='out','Did not start at home')
  assert.ok(distance(focus,focus.home.door)<.001)
  const history=city.people.map(p=>[p.phase])
  const visits=city.visits.slice(),journeys=city.people.map(p=>p.journeys)
  const phases=new Set(),boarded=new Set(),finished=new Set()
  let complete=0
  for(let tick=1;tick<=1200;tick++){
    if(tick%50===0&&tick<=500)levelChange(city,tick/50)
    if(tick===660)levelChange(city,0)
    city.advance(.2)
    inspect(city)
    if(tick%10===0)checkInfo(city)
    for(const p of city.people){
      phases.add(p.phase)
      const track=history[p.id]
      if(track.at(-1)===p.phase)continue
      track.push(p.phase)
      if(p.phase==='inside')visits[p.dest]++
      if(p.phase==='boarding'){boarded.add(p.id);totals.boardings++}
      if(p.phase==='home'){
        journeys[p.id]++
        const sequence=track.join(' ')
        if(/out waiting boarding aboard leaving queue inside .*back home/.test(sequence))complete++
        if(boarded.has(p.id))finished.add(p.id)
        track.length=0;track.push('home')
      }
    }
    assert.deepEqual(city.visits,visits,'Visit counter differs from entries')
  }
  assert.deepEqual(city.people.map(p=>p.journeys),journeys,'Incorrect homecoming count')
  assert.ok(city.visits.every(n=>n>0),'Empty venue')
  assert.ok(complete>0&&finished.size>0,'Missing complete transit trip')
  assert.ok(focus.journeys>0,'Tracked resident failed to return')
  for(const phase of ['home','out','waiting','boarding','aboard','leaving','queue','inside','back','walk']){
    assert.ok(phases.has(phase),'No '+phase+' phase observed')
  }
  assert.equal(city.cars.length,3,'Retired service did not finish its route')
  city.nextResident()
  assert.notEqual(city.focus,focus.id)
  const place=id%3
  const before=city.visits[place]
  city.invite(place)
  const meeting=()=>city.info(1,false).meeting
  assert.ok(meeting()?.count>0&&meeting().arrived===0)
  city.invite((place+1)%3)
  assert.equal(meeting().site,place)
  city.followGuest()
  assert.equal(city.people[city.focus].dest,place)
  for(let i=0;i<120&&meeting().arrived<meeting().count;i++)city.advance(1)
  assert.ok(city.visits[place]-before>=meeting().count&&meeting().arrived===meeting().count,'Guests did not reach venue')
  totals.worlds++
  totals.visits+=visits.reduce((a,b)=>a+b,0)
  totals.returns+=journeys.reduce((a,b)=>a+b,0)
}

const failures=[]
for(let id=1;id<=36;id++){
  try{simulate(id)}
  catch(e){failures.push(id+' — '+e.message.slice(0,200)+' '+e.stack.split('\n').find(s=>s.includes('city-life.mjs')))}
}
console.log(totals)
if(failures.length)throw Error(failures.join('\n'))
