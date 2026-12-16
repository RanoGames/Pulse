// Follow both services without waiting for wall time or requiring a GPU.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'
const built=await esbuild.build({entryPoints:['frontend/src/CityRide.ts'],platform:'node',bundle:true,format:'esm',write:false})
const {rideAt,stops,roundTrip,firstTrip,busCamera}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'))
const sample=(t,stage=10,bus={},ok=true)=>rideAt(t,stage,{ok,bus},true)

test('Оба рейса проходят все остановки без скачков, посадка и высадка только с открытой дверью',()=>{
 let previous=sample(0),total=0
 const departures=[]
 for(let frame=1;frame<roundTrip*60;frame++){
   const t=frame/60, r=sample(t)
   const {onboard,moving,second}=r.info
   assert.equal(second,t>=firstTrip)
   assert.ok(Number.isInteger(onboard)&&onboard>=0&&onboard<=8)
   assert.ok(r.queues.every(n=>n>=0))
   assert.ok(Math.hypot(previous.x-r.x,previous.z-r.z)<.25,'Скачок на секунде '+t)
   assert.ok(Math.abs(Math.hypot(r.dx,r.dz)-1)<1e-6)
   const camera=busCamera(r,0)
   assert.ok(camera.zoom>0&&camera.tilt===Math.PI/4)
   if(!moving)assert.ok(Math.hypot(stops[r.station].x-r.x,stops[r.station].z-r.z)<.001)
   if(moving)assert.equal(r.door,0)
   if(!previous.info.moving&&moving)departures.push(onboard)
   const delta=onboard-previous.info.onboard
   if(delta){
     assert.equal(Math.abs(delta),1)
     assert.equal(r.door,1)
     assert.equal(moving,false)
     if(delta<0){assert.equal(r.station,3);total++}
     else assert.ok(r.station<3)
   }
   assert.equal(r.queues.reduce((a,b)=>a+b,0)+onboard+total,10)
   previous=r
 }
 assert.equal(total,10)
 assert.deepEqual(departures,[3,7,8,0,0,0,2,0])
 assert.deepEqual(sample(roundTrip),sample(0))
})
test('Учебные показания меняются вместе с решением',()=>{
 assert.equal(sample(0,4,{free:13},false).info.free,13)
 assert.equal(sample(1,4,{free:3}).info.free,3)
 assert.equal(sample(8,5).info.stop,'Мэрия')
 assert.equal(sample(1,6,{queues:[3,4,3]}).info.waiting,4)
 assert.equal(sample(5,7,{boarded:2}).info.waiting,3)
 assert.equal(sample(5,7,{boarded:2}).info.onboard,8)
 assert.equal(sample(5,8,{onboard:8}).info.onboard,8)
 assert.equal(sample(5,9,{},false).info.onboard,0)
})
