import type {MissionResult} from './LegacyPython'
import {parkRoad} from './CityGrowth'

export type RideInfo={
  stop:string,action:string,onboard:number,waiting:number,following:boolean,moving:boolean,second:boolean,free?:number
}
export type Heading={x:number,z:number,dx:number,dz:number}
export type Ride=Heading & {
  info:RideInfo,station:number,elapsed:number,door:number,travel:number,distance:number,
  queues:number[],enter:number,exit:number,offset:number,boarded:number,leaving:number,
  camera:{yaw:number,zoom:number}
}

type Point=[number,number]
const {sin,cos,hypot,PI,min,max}=Math
export const clamp01=(v:number)=>min(1,max(0,v))
const ease=(t:number)=>t*t*(3-2*t)
const between=(a:number,b:number,t:number)=>a+(b-a)*t
const names=['Вокзал','Мэрия','Парк','Университет']
// The route shares the north-western boulevard spline with the road generator.
// Offset both lanes and let the driver turn in the paved circle by the park.
const curve=parkRoad()
function lane(i:number,s:number):Point{
  const {x,z,dx,dz}=curve[i]
  const radius=.56+.57*ease(clamp01((-x-66)/5))
  return [x-s*dz*radius,z+s*dx*radius]
}
function arc(x:number,z:number,r:number,a:number,b:number){
  return Array.from({length:17},(_,i):Point=>{
    const f=between(a,b,i/16)
    return [x+r*cos(f),z+r*sin(f)]
  })
}
const bend=curve.at(-1)!
const turn=Math.atan2(bend.dx,-bend.dz)
const eastbound=curve.map((_,i)=>lane(i,-1)).reverse()
const park=eastbound.findIndex(([x])=>x>=-59.7)
const harbor:Point=[15.14,1.65],square:Point=[1.55,-11.33],college:Point=[-10.14,-9.96]
const lines:Point[][]=[
  [harbor,...arc(12.81,-9,2.33,0,-PI/2),square],
  [square,[-24,-11.33],...curve.map((_,i)=>lane(i,1)),...arc(bend.x,bend.z,1.13,turn,turn-PI).slice(1),...eastbound.slice(1,park+1)],
  [...eastbound.slice(park),[-24,-9.96],college],
  [college,...arc(11.6,-7.85,2.11,-PI/2,0),[13.71,.4],[13.1,1.32],...arc(14.12,2.04,1.02,PI,0),harbor]
]
// Resample by distance, keeping the heading continuous at junctions.
function road(points:Point[]){
  const nodes=[points[0]]
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i], [u,v]=points[i-1]
    const n=Math.ceil(hypot(x-u,z-v)/.18)
    for(let j=1;j<=n;j++)nodes.push([between(u,x,j/n),between(v,z,j/n)])
  }
  const smooth=nodes.map(([x,z],i):Point=>{
    if(i===0||i===nodes.length-1)return [x,z]
    const [a,b]=nodes[i-1],[c,d]=nodes[i+1]
    return [(a+2*x+c)/4,(b+2*z+d)/4]
  })
  const at=[0]
  for(let i=1;i<smooth.length;i++)at.push(at[i-1]+hypot(smooth[i][0]-smooth[i-1][0],smooth[i][1]-smooth[i-1][1]))
  const length=at.at(-1)!
  function point(dist:number):Point{
    if(dist<=0)return smooth[0]
    if(dist>=length)return smooth.at(-1)!
    let l=0,r=at.length-1
    while(r-l>1){
      const m=(l+r)>>1
      if(at[m]<=dist)l=m
      else r=m
    }
    const progress=(dist-at[l])/(at[r]-at[l])
    return [between(smooth[l][0],smooth[r][0],progress),between(smooth[l][1],smooth[r][1],progress)]
  }
  return {length,sample(dist:number):Heading{
    const [x,z]=point(dist)
    const [a,b]=point(dist-.39),[c,d]=point(dist+.39)
    const scale=1/hypot(c-a,d-b)
    return {x,z,dx:(c-a)*scale,dz:(d-b)*scale}
  }}
}
const roads=lines.map(road)
export const stops=roads.map(line=>line.sample(0))
const bearing=[2.09,PI-.56,.55,.27,2.09]
export const boardStart=1.15,interval=.61,walkIn=.78,walkOut=5.37
const pickup=(n:number)=>boardStart+max(0,n-1)*interval+walkIn+.74
const drop=(n:number)=>pickup(n)+walkOut-.3
const dwell=[pickup(3),pickup(4),pickup(1)+.46,drop(8)]
const driving=[5.7,13.8,8.35,6.85]
// Second service skips the two empty stops and collects the people left at the park.
const repeat=[1.3,1.05,pickup(2),drop(2)]
const duration=(times:number[])=>times.reduce((total,t,i)=>total+t+driving[i],0)
export const firstTrip=duration(dwell)
export const roundTrip=firstTrip+duration(repeat)

export function busCamera(r:Ride,elevation:number){
  const curb=.4*Math.cos(r.travel*PI)**2,lead=.4
  const campus=r.exit?ease(clamp01((r.elapsed-2.25)/5.5))*(1-ease(clamp01(r.travel/.5))):0
  return {
    x:r.x-r.dz*curb+r.dx*lead+.89*campus,z:r.z+r.dx*curb+r.dz*lead-3.57*campus,y:elevation+.79,
    yaw:r.camera.yaw,zoom:r.camera.zoom-.86*campus,tilt:PI/4
  }
}

function schedule(clock:number){
  let t=clock%roundTrip
  const second=t>=firstTrip
  if(second)t-=firstTrip
  const times=second?repeat:dwell
  let i=0
  while(i<3&&t>=times[i]+driving[i]){
    t-=times[i]+driving[i]
    i++
  }
  return {i,second,t,duration:times[i]}
}

export function rideAt(time:number,stage:number,reading:MissionResult,following:boolean):Ride{
  const result=reading.bus
  const full=stage>=10
  let {i,second,t,duration}=schedule(full?time:0)
  const loads=full&&reading.ok&&result?.loads?.length===3?result.loads:[3,7,8]
  const queues=second?[0,0,2]:[3,4,3]
  let before=second?0:(loads[i-1]??0)
  if(second&&i===3)before=2
  let enter=i===3?0:second?(i===2?2:0):loads[i]-before
  let exit=i===3?before:0
  let offset=second?8:[0,3,7,0][i]
  let free:number|undefined
  if(!full){
    t=0
    before=0
    enter=0
    if(stage===4){
      before=5
      free=result?.free
    }else if(stage===5&&reading.ok){
      // A test drive to the first stop on the corrected itinerary.
      duration=1
      t=min(time,duration+driving[0])
      if(t>=duration+driving[0]){i=1;t=0}
    }else if(stage===6){
      const counts=result?.queues
      if(counts)for(let k=0;k<3;k++)queues[k]=min(8,max(0,Math.floor(counts[k]??0)))
      i=1
    }else if(stage===7||stage===8){
      i=stage===7?1:2
      queues[i]=stage===7?5:3
      before=stage===7?6:7
      offset=before
      enter=reading.ok?(stage===7?result?.boarded??2:(result?.onboard??8)-before):0
      duration=pickup(enter)+.45
      t=reading.ok?min(time,duration-.01):0
    }
  }
  for(let k=0;k<i;k++)queues[k]=k===2&&!second?2:0
  const travel=clamp01((t-duration)/driving[i])
  const moving=travel>0
  const next=(i+1)%4
  // Ramp up from rest, brake before the stop and ease around the park loop.
  const ramp=.2
  const drive=i===1?travel+.13*travel-.13*ease(clamp01((travel-.65)/.25)):travel
  const progress=drive<ramp?drive*drive/(2*ramp*(1-ramp)):
    drive>1-ramp?1-(1-drive)**2/(2*ramp*(1-ramp)):(drive-ramp/2)/(1-ramp)
  const distance=roads[i].length*progress
  const at=roads[i].sample(distance)
  const count=enter+exit
  const door=count?min(ease(clamp01((t-.35)/.48)),ease(clamp01((pickup(count)-t)/.47))):0
  const transferred=(delay:number)=>max(0,Math.floor((t-boardStart-delay)/interval)+1)
  const boarded=min(enter,transferred(walkIn))
  const leaving=min(exit,transferred(0))
  if(i<3)queues[i]-=boarded
  const onboard=before+boarded-leaving
  const stop=names[moving?next:i]
  const action=moving?'В пути':exit?'Высадка':enter?'Посадка':stage===4?'Табло':'Остановка'
  const info:RideInfo={stop,action:action+' · '+stop,onboard,waiting:queues[moving?next:i]??0,following,moving,second,free}
  const angle=ease(clamp01((travel-.12)/.77))
  let yaw=between(bearing[i],bearing[i+1],angle)
  if(i===0)yaw+=.78*sin(PI*clamp01(travel/.67))**2
  if(i===1)yaw+=.91*sin(PI*clamp01((travel-.51)/.47))**2
  if(i===2)yaw+=.79*sin(PI*travel)**2
  const zoom=between(i===3?2.54:3.26,next===3?2.54:3.26,angle)-1.33*sin(travel*PI)**2
  return {...at,station:i,info,elapsed:t,travel,door,distance,enter,exit,offset,boarded,leaving,queues,camera:{yaw,zoom}}
}
