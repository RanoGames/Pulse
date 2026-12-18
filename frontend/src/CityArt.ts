import type {cityPatch} from './CitySite'
import {camera,renderer,type View} from './CityRender'
import {buildTown,type Landmark,type TownState} from './CityTown'
import {stride,type Vec} from './CityMesh'
import {plains} from './CityPlains'
import {trafficScene} from './CityTransit'
import {rideAt,busCamera,type RideInfo} from './CityRide'
import type {MissionResult} from './LegacyPython'

import {addresses,addressView,lineView} from './quests/Streets'
import {channelZ} from './quests/Waterway'
import {CityLife,type LifeInfo} from './quests/CityLife'
import {homes} from './quests/Footways'
import {rideLine} from './quests/Commute'
import {stopFor} from './quests/Routes'
import {venues,cityTilt,cityViews,driveIn,steps,type District} from './CityViews'
const home=cityViews.city[1]
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(v,hi))
type Point={x:number,y:number}

export function mountCity(canvas:HTMLCanvasElement,patch:ReturnType<typeof cityPatch>,seed:string,announce:(id:District,label?:string)=>void,describe:(info:RideInfo|null)=>void,inform?:(info:LifeInfo)=>void){
  let gpu=renderer(canvas)
  const land=plains(patch),plan=addresses(land,patch.tone),traffic=trafficScene(land,plan)
  let life:CityLife,observing=false,tracking=false,rate=1,lifeTick=0,reportAt=-1,reportPhase=''
  let restoredView:View|undefined,restoreBus=false,restoreRide=false,selected=-1
  const network=plan??addresses(land,3)!
  function report(now:number,force=false){
    if(!observing||life.focus<0)return
    const p=life.people[life.focus]
    if(!force&&reportPhase===p.phase&&now-reportAt<220)return
    reportPhase=p.phase;reportAt=now
    const info=life.info(rate,tracking)
    canvas.dataset.lifePhase=p.phase
    canvas.dataset.resident=String(p.id)
    canvas.dataset.onboard=String(info.aboard)
    canvas.dataset.waiting=String(info.waiting)
    canvas.dataset.lifeTime=life.time.toFixed(2)
    inform?.(info)
  }
  function framePerson(seconds:number,reset=false){
    const p=life.people[life.focus]
    if(!p)return
    const block=network.blocks[p.dest],near=network.blocks[p.home.stop]
    const homeDistance=Math.hypot(p.x-p.home.door.x,p.z-p.home.door.z)
    const closer=Math.hypot(p.x-block.x,p.z-block.z)<Math.hypot(p.x-near.x,p.z-near.z)?block:near
    const besideHome=p.phase==='home'||(p.phase==='out'||p.phase==='back')&&homeDistance<5
    const angle=(besideHome?p.home.yaw:closer.yaw)+.22
    const turn=Math.atan2(Math.sin(angle-view.yaw),Math.cos(angle-view.yaw))
    if(reset){
      baseZoom=view.zoom=canvas.clientWidth<540?3.12:2.58
      view.yaw=angle
    }else if(!still()){
      view.yaw+=clamp(turn,-seconds*1.35,seconds*1.35)
    }
    view.x=p.x;view.z=p.z;view.y=p.y+.48
  }
  function recenter(){
    if(!observing)return
    tracking=true
    arrival=undefined;flight=undefined
    framePerson(0,true)
    report(performance.now(),true)
    schedule()
  }
  function nextResident(){
    if(!observing)return
    life.nextResident()
    recenter()
  }
  function observe(on:boolean){
    if(on===observing||!life)return
    observing=on
    lifeTick=0
    if(on){
      restoredView={...(flight?.to??view)}
      restoreBus=following;restoreRide=riding
      following=riding=false
      if(selected>=0&&life.people[selected]?.phase!=='home'){
        life.focus=selected;recenter()
      }else nextResident()
    }else{
      selected=life.focus;life.focus=-1
      tracking=false
      for(const key of ['lifePhase','resident','onboard','waiting','lifeTime'])delete canvas.dataset[key]
      if(restoredView)fly(restoredView,true)
      if(restoreBus)followBus()
      riding=restoreRide
    }
    schedule()
  }
  function invite(i:number){
    if(!observing)return
    life.invite(i)
    report(performance.now(),true)
    schedule()
  }
  function followGuest(){
    if(!observing)return
    life.followGuest();recenter()
  }
  function setRate(n:number){
    if(![0,1,2,4].includes(n))return
    rate=n;lifeTick=0
    report(performance.now(),true)
    schedule()
  }
  function lookAtStop(i:number){
    if(!observing||!network.blocks[i])return
    tracking=false
    const goal=addressView(network,i)
    goal.x+=Math.sin(network.blocks[i].yaw)*2.65
    goal.z+=Math.cos(network.blocks[i].yaw)*2.65
    goal.zoom=canvas.clientWidth<540?2.16:1.9
    fly(goal)
    report(performance.now(),true)
  }
  function pickResident(point:Point){
    const box=canvas.getBoundingClientRect()
    const {scale,right,up}=camera(view,box.width,box.height)
    let best=-1,dist=Math.max(14,scale*.37)
    for(const p of life.people){
      if(p.phase==='home'||p.phase==='inside'&&!(patch.tone===14&&p.dest===0))continue
      const x=p.x-view.x,z=p.z-view.z
      const u=box.left+box.width/2+(x*right[0]+z*right[2])*scale
      const v=box.top+box.height/2-(x*up[0]+z*up[2]+(p.y+.39-view.y)*up[1])*scale
      const d=Math.hypot(u-point.x,v-point.y)
      if(d<dist){best=p.id;dist=d}
    }
    if(best>=0){life.focus=best;recenter()}
  }
  const map=canvas.parentElement?.querySelector<HTMLElement>('.qMap')
  const pins=map?.querySelectorAll('button')
  const track=map?.querySelector('polyline')
  let location=-1,riding=false
  function pinRoute(){
    if(!plan||!map||!pins||!track)return
    const show=!observing&&district==='line'&&!arrival&&!flight
    map.hidden=!show
    if(!show||!dirty)return
    const w=canvas.clientWidth,h=canvas.clientHeight
    const {right,up,scale}=camera(view,w,h)
    const projectPoint=(x:number,y:number,z:number)=>{
      const dx=x-view.x,dz=z-view.z
      return [w/2+(dx*right[0]+dz*right[2])*scale,h/2-(dx*up[0]+dz*up[2]+(y-view.y)*up[1])*scale]
    }
    const coords=plan.path.map(p=>projectPoint(p.x,land.elevation(p.x,p.z)+.15,p.z).map(Math.round).join(',')).join(' ')
    if(track.getAttribute('points')!==coords)track.setAttribute('points',coords)
    plan.blocks.forEach((b,i)=>{
      const [x,y]=projectPoint(b.x,b.y+1,b.z)
      pins[i].style.left=x+'px'
      pins[i].style.top=y+'px'
    })
  }
  let reading:MissionResult|undefined,following=false,requested=false,elapsed=0,rideTick=0
  let summary=''
  function followBus(){
    if(!reading)return
    following=true;arrival=undefined;flight=undefined
    schedule()
  }
  function restartBus(){
    elapsed=0;rideTick=0;requested=true
    followBus()
  }
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  const still=()=>media.matches||document.documentElement.hasAttribute('data-still')
  const view={...home}
  let tick=0,last=-100,dirty=true,visible=true,lost=false
  let arrival:number|undefined
  let district:District='city'
  let project:number|undefined,touring=false,sketch:string|undefined
  let stage=-1,mesh:Float32Array,state:TownState,marks:Landmark[]=[]
  let flight:{from:View,to:View,start:number}|undefined
  let phase=0
  let lighting:{from:number,to:number,start:number,duration:number}|undefined
  const touches=new Map<number,Point>()
  let tap:Point|undefined
  let pivot:{at:Point,world:Vec}|undefined
  let baseZoom=view.zoom
  const awake=()=>!document.hidden&&visible&&!lost&&!!mesh
  function schedule(){
    dirty=true
    if(!tick&&awake())tick=requestAnimationFrame(draw)
  }
  function draw(now:number){
    tick=0
    if(!awake())return
    const rideRuns=!observing&&!!reading&&(!still()||requested)
    const animate=gpu.hardware&&!still()&&(!observing||rate>0)
    const running=observing&&rate>0
    if((animate||rideRuns||running)&&!dirty&&now-last<(gpu.hardware?(following||tracking?29:45):100)){
      tick=requestAnimationFrame(draw)
      return
    }
    if(lighting){
      const {start,duration,from,to}=lighting
      const f=animate?clamp((now-start)/duration,0,1):1
      phase=from+(to-from)*f
      if(f===1)lighting=undefined
      dirty=true
    }
    if(arrival!==undefined){
      const f=clamp((now-arrival)/3950,0,1)
      Object.assign(view,driveIn(f))
      if(f===1||still()){arrival=undefined;Object.assign(view,cityViews.arrival[1])}
      dirty=true
    }
    if(flight){
      const {from,to}=flight
      const distance=Math.hypot(from.x-to.x,from.z-to.z)
      const duration=clamp(480+distance*12+Math.abs(Math.log(to.zoom/from.zoom))*105,540,1840)
      const f=still()?1:clamp((now-flight.start)/duration,0,1)
      const ease=f*f*(3-2*f)
      // Move most of the distance when the camera is farther out. Keep
      // scale changes proportional without changing the map's inclination.
      const travel=ease/(ease+(1-ease)*Math.sqrt(from.zoom/to.zoom))
      for(const k of ['x','y','z'] as const)view[k]=from[k]+(to[k]-from[k])*travel
      view.yaw=from.yaw+(to.yaw-from.yaw)*ease
      const lift=clamp((distance-7)/56,0,1)*Math.sin(ease*Math.PI)**2
      view.zoom=Math.max(home.zoom,from.zoom*(to.zoom/from.zoom)**ease/(1+(plan?1.38:.24)*lift))
      if(f===1){Object.assign(view,to);flight=undefined}
      dirty=true
    }
    if(dirty||rideRuns||running||now-last>=60){
      const seconds=lifeTick?clamp((now-lifeTick)/1000,0,.33):0
      lifeTick=now
      if(running||animate&&!observing)life.advance(seconds*(observing?rate:1))
      if(observing){
        if(tracking)framePerson(rate?seconds:0)
        report(now)
      }
      if(rideRuns&&rideTick)elapsed+=Math.min(.22,(now-rideTick)/1000)
      rideTick=rideRuns?now:0
      const ride=reading&&!observing?rideAt(elapsed,stage,reading,following):undefined
      if(ride){
        if(following){
          Object.assign(view,busCamera(ride,land.elevation(ride.x,ride.z)))
          baseZoom=view.zoom
        }
        canvas.dataset.busX=ride.x.toFixed(3)
        canvas.dataset.busZ=ride.z.toFixed(3)
        canvas.dataset.busDoor=ride.door.toFixed(2)
        canvas.dataset.busTime=elapsed.toFixed(2)
        const label=JSON.stringify(ride.info)
        if(label!==summary){summary=label;describe(ride.info)}
      }
      // Follow the same geometry and clock the moving actors use.
      const t=observing?life.time:animate||rideRuns?now/1000:1.4
      const elapsedTrip=life.time
      if(plan&&project){
        const car=life.freight?rideLine(plan,elapsedTrip,0):life.cars[0].pose
        canvas.dataset.carX=car.x.toFixed(2)
        canvas.dataset.carZ=car.z.toFixed(2)
        if(riding){
          const goal={x:car.x,y:land.elevation(car.x,car.z)+.78,z:car.z}
          if(flight)Object.assign(flight.to,goal)
          else Object.assign(view,goal)
        }
      }else if(plan){delete canvas.dataset.carX;delete canvas.dataset.carZ}
      if(dirty||flight||district==='line'||!map?.hidden)pinRoute()
      gpu.draw(view,t,phase,traffic(view,t,phase,ride,patch.tone,project,sketch,elapsedTrip,0,life),ride,project)
      canvas.dataset.yaw=String(view.yaw)
      canvas.dataset.tilt=String(view.tilt)
      canvas.dataset.x=String(view.x)
      canvas.dataset.z=String(view.z)
      canvas.dataset.zoom=String(view.zoom)
      canvas.dataset.phase=phase.toFixed(2)
      last=now;dirty=false
    }
    if(animate||rideRuns||running||flight||arrival!==undefined)tick=requestAnimationFrame(draw)
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const ratio=Math.min(gpu.hardware?2:1,Math.max(1.35,devicePixelRatio),Math.sqrt(2350000/(w*h)))
    const width=Math.round(w*ratio),height=Math.round(h*ratio)
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    schedule()
  }
  function fly(to:View,instant=false){
    following=false
    arrival=undefined
    baseZoom=to.zoom
    if(instant||still()){
      flight=undefined;Object.assign(view,to)
    }else{
      const angle=view.yaw-to.yaw
      flight={from:{...view,yaw:to.yaw+Math.atan2(Math.sin(angle),Math.cos(angle))},to,start:performance.now()}
    }
    schedule()
  }
  function visit(id:District,drive=false,instant=false){
    following=false
    if(!plan&&!(id in cityViews))return
    if(id==='follow'&&!project)return
    riding=id==='follow'
    district=id
    announce(id)
    canvas.dataset.district=id
    if(id==='arrival'&&drive&&!still()){
      flight=undefined;arrival=performance.now()
      baseZoom=cityViews.arrival[1].zoom
      Object.assign(view,driveIn(0))
      schedule()
    }else if(id in cityViews)fly(cityViews[id as keyof typeof cityViews][1],instant)
    else if(plan){
      if(id==='waterway')fly({x:land.river(channelZ),z:channelZ,y:.03,yaw:-.21,tilt:cityTilt,zoom:1.55},instant)
      else if(id==='line')fly(lineView(plan),instant)
      else if(id==='follow'){
        const car=life.freight?rideLine(plan,life.time,0):life.cars[0].pose
        fly({x:car.x,y:land.elevation(car.x,car.z)+.78,z:car.z,yaw:.32,tilt:cityTilt,zoom:1.34},instant)
      }else fly(addressView(plan,venues.findIndex(k=>k===id)),instant)
    }
  }
  function reset(){if(observing)recenter();else if(following)followBus();else visit(district)}
  function brighten(to:number,duration:number){
    if(to<=phase||still()||!gpu.hardware){
      phase=to;lighting=undefined
    }else lighting={from:phase,to,start:performance.now(),duration}
    schedule()
  }
  function takeOver(){
    if(observing&&tracking){tracking=false;report(performance.now(),true);schedule()}
    if(riding){riding=false;announce(district,'На улице')}
    if(following){following=false;schedule()}
    if(flight||arrival!==undefined)baseZoom=view.zoom
    flight=undefined
    arrival=undefined
  }
  // At city scale stay near the centre, at street scale follow the coast.
  function bounded(x:number,z:number,zoom:number){
    const room=clamp((zoom-home.zoom)/.185+.09,.09,1)
    x=clamp(x,-119*room,119*room)
    const shore=20+clamp(Math.max((-10-x)*4,(x-40)*.35),0,28)
    z=clamp(z,home.z+(-116-home.z)*room,home.z+(shore-home.z)*room)
    return {x,z}
  }
  function constrain(){
    Object.assign(view,bounded(view.x,view.z,view.zoom))
    schedule()
  }
  function magnify(factor:number){
    view.zoom=clamp(view.zoom*factor,Math.max(home.zoom,.72*baseZoom),Math.min(3.35,1.54*baseZoom))
  }
  function zoom(factor:number){
    if(!tracking)takeOver()
    magnify(factor)
    if(tracking)schedule()
    else constrain()
  }
  // Inverse orthographic projection onto a horizontal plane through the
  // touched surface. Use the displayed rectangle, including preview scaling.
  function offset(point:Point,height:number){
    const box=canvas.getBoundingClientRect()
    const {scale}=camera(view,box.width,box.height)
    const u=(point.x-box.left-box.width/2)/scale
    const v=(point.y-box.top-box.height/2)/scale/Math.sin(cityTilt)+height-view.y
    const c=Math.cos(view.yaw),s=Math.sin(view.yaw)
    return {x:c*u+s*v,z:c*v-s*u}
  }
  function pan(from:Point,to:Point){
    const a=offset(from,view.y),b=offset(to,view.y)
    view.x+=a.x-b.x
    view.z+=a.z-b.z
  }
  // Resolve the frontmost triangle under the pointer. Occluded façades
  // and a drag ending over a roof must never steal a click.
  function pick({x,y}:Point){
    const box=canvas.getBoundingClientRect()
    const {scale,right,front,up,center}=camera(view,box.width,box.height)
    const u=(x-box.left-box.width/2)/scale,v=(box.top+box.height/2-y)/scale
    // At 45° the projection is orthographic. Reject triangles in other
    // screen columns without projecting heights for the entire city.
    const column=u+center[0]*right[0]+center[2]*right[2]
    const horizontal=(i:number)=>mesh[i]*right[0]+mesh[i+2]*right[2]-column
    const dot=(i:number,axis:Vec)=>(mesh[i]-center[0])*axis[0]+(mesh[i+1]-center[1])*axis[1]+(mesh[i+2]-center[2])*axis[2]
    let best=-Infinity,hit=-1
    for(let i=0;i<mesh.length;i+=3*stride){
      if(mesh[i+9]<0&&mesh[i+10]>0&&(mesh[i+10]<10||mesh[i+10]>=30))continue
      const j=i+stride,k=j+stride
      const a=horizontal(i),b=horizontal(j),c=horizontal(k)
      if(Math.min(a,b,c)>0||Math.max(a,b,c)<0)continue
      const d=dot(i,up)-v,e=dot(j,up)-v,f=dot(k,up)-v
      const p=b*f-c*e,q=c*d-a*f,r=a*e-b*d
      if(Math.min(p,q,r)<0&&Math.max(p,q,r)>0||Math.abs(p+q+r)<1e-10)continue
      const depth=(p*dot(i,front)+q*dot(j,front)+r*dot(k,front))/(p+q+r)
      if(depth>best){best=depth;hit=i}
    }
    const height=hit<0?view.y:view.y+v*up[1]+best*front[1]
    return {height,mark:marks.find(m=>m.start<=hit&&hit<m.end)}
  }
  function inspect(point:Point){
    if(observing){pickResident(point);return}
    if(plan&&view.zoom<.7){
      const offsetAt=offset(point,1)
      const idx=plan.blocks.findIndex(b=>Math.hypot(view.x+offsetAt.x-b.x,view.z+offsetAt.z-b.z)<6)
      if(idx>=0){visit(venues[idx]);return}
    }
    const {mark,height}=pick(point)
    // At this scale a phone tap may cover an entire block. A tap on a
    // road or garden should still let the player enter that neighbourhood.
    if(!mark&&view.zoom<.235){
      const d=offset(point,height),zoom=.57
      const target=bounded(view.x+d.x,view.z+d.z,zoom)
      announce(district,'Улицы Авроры')
      fly({...view,...target,y:Math.max(1.3,height+.85),zoom})
      return
    }
    if(!mark)return
    const {center:[cx,cy,cz],yaw,zoom}=mark
    if(Math.hypot(view.x-cx,view.z-cz)<.21&&Math.abs(view.zoom-zoom)<.1)reset()
    else {
      announce(district,mark.name)
      fly({x:cx,y:cy,z:cz,yaw,zoom,tilt:cityTilt})
    }
  }
  function pointerDown(e:PointerEvent){
    const middle=e.button===1
    if((e.button!==0&&!middle)||touches.size>=2||touches.has(e.pointerId))return
    if(middle)e.preventDefault()
    takeOver()
    const point={x:e.clientX,y:e.clientY}
    tap=touches.size||middle?undefined:point
    canvas.setPointerCapture(e.pointerId)
    touches.set(e.pointerId,point)
    if(middle||touches.size===2){
      // The first finger or middle-button press pins the touched building.
      // Remember its actual height, otherwise tall roofs slip under the finger.
      const [at]=touches.values()
      const {height}=pick(at)
      const anchor=offset(at,height)
      pivot={at,world:[view.x+anchor.x,height,view.z+anchor.z]}
    }
    canvas.dataset.turning='true'
  }
  function release(e:PointerEvent){
    if(!touches.delete(e.pointerId))return
    if(tap&&e.type==='pointerup'&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<5)inspect(tap)
    tap=undefined
    pivot=undefined
    if(!touches.size)canvas.removeAttribute('data-turning')
  }
  function move(e:PointerEvent){
    const p=touches.get(e.pointerId)
    if(!p)return
    const next={x:e.clientX,y:e.clientY}
    if(tap&&Math.hypot(next.x-tap.x,next.y-tap.y)<5)return
    tap=undefined
    takeOver()
    touches.set(e.pointerId,next)
    if(!pivot){
      pan(p,next)
    }else{
      const [first,second]=touches.values()
      const other=first===next?second:first
      if(other){
        const ax=p.x-other.x,ay=p.y-other.y,bx=next.x-other.x,by=next.y-other.y
        const before=Math.hypot(ax,ay),after=Math.hypot(bx,by)
        if(Math.min(before,after)>12){
          view.yaw+=Math.atan2(ax*by-ay*bx,ax*bx+ay*by)
          magnify((after/before)**.68)
        }
      }else{
        view.yaw-=(next.x-p.x)*4/canvas.getBoundingClientRect().width
      }
      const [x,y,z]=pivot.world
      const delta=offset(second?first:pivot.at,y)
      view.x=x-delta.x
      view.z=z-delta.z
    }
    constrain()
  }
  function wheel(e:WheelEvent){
    if(e.ctrlKey||!e.deltaY)return
    e.preventDefault()
    takeOver()
    const point={x:e.clientX,y:e.clientY}
    const anchor=offset(point,view.y)
    const pixels=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?120:1)
    magnify(Math.exp(clamp(-pixels*.00068,-.09,.09)))
    const after=offset(point,view.y)
    view.x+=anchor.x-after.x
    view.z+=anchor.z-after.z
    constrain()
  }
  function key(e:KeyboardEvent){
    if(e.key==='Home')reset()
    else if(e.key==='+'||e.key==='=')zoom(1.23)
    else if(e.key==='-')zoom(1/1.23)
    else if(e.key.startsWith('Arrow')){
      takeOver()
      pan({x:e.key==='ArrowRight'?36:e.key==='ArrowLeft'?-36:0,y:e.key==='ArrowUp'?-36:e.key==='ArrowDown'?36:0},{x:0,y:0})
      constrain()
    }else if(e.code==='KeyQ'||e.code==='KeyE'){
      takeOver()
      view.yaw+=e.code==='KeyQ'?-.14:.14
      schedule()
    }else return
    e.preventDefault()
  }
  const events=new AbortController()
  const opts={signal:events.signal}
  const ro=new ResizeObserver(resize)
  const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;rideTick=lifeTick=0;schedule()})
  ro.observe(canvas);io.observe(canvas)
  // Where supported, autoscroll starts on mousedown rather than auxclick.
  canvas.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault()},opts)
  canvas.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()},opts)
  canvas.addEventListener('pointerdown',pointerDown,opts)
  canvas.addEventListener('pointermove',move,opts)
  // Keep the tap immediately after a quick rotation from being treated
  // as a stop-fling gesture on Chromium touchscreens.
  canvas.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault()},{...opts,passive:false})
  canvas.addEventListener('lostpointercapture',release,opts)
  canvas.addEventListener('pointerup',release,opts)
  canvas.addEventListener('pointercancel',release,opts)
  canvas.addEventListener('wheel',wheel,{...opts,passive:false})
  canvas.addEventListener('keydown',key,opts)
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true},opts)
  canvas.addEventListener('webglcontextrestored',()=>{
    gpu=renderer(canvas);gpu.load(mesh,state,patch.tone);lost=false;schedule()
  },opts)
  document.addEventListener('visibilitychange',()=>{rideTick=lifeTick=0;schedule()},opts)
  media.addEventListener('change',schedule,opts)
  resize()
  return {zoom,reset,visit,followBus,restartBus,observe,nextResident,setRate,recenter,lookAtStop,invite,followGuest,
    replay(){
      visit('city')
      phase=0
      brighten(4,6200)
    },
    update(next:TownState,level:number,lesson?:MissionResult,work?:number,tour=false,pattern?:string,step=0){
      const initial=stage<0
      const achieved=work??Math.min(10,level+Number(lesson?.ok??false))
      if(life)life.apply(achieved)
      const fixed=!initial&&next.restored>state.restored
      const target=next.restored===2&&next.lamps?2.75:next.restored
      const changed=initial||next.restored!==state.restored||next.power!==state.power||next.sign!==state.sign||next.lamps!==state.lamps
      if(changed){
        state=next
        const town=buildTown(patch,seed,state,plan)
        mesh=town.mesh;marks=town.marks
        life??=new CityLife(patch.tone,network,land,homes(town.doors,network,land),seed,achieved)
        canvas.dataset.buildings=String(marks.filter(m=>m.building).length)
        canvas.dataset.sites=String(marks.length)
        if(!lost)gpu.load(mesh,state,patch.tone)
        if(initial)phase=target
        brighten(target,fixed&&next.restored===2?2850:fixed&&next.restored===4?1800:940)
      }
      if(work!==undefined){
        const index=stopFor(patch.tone,step)
        const move=initial||touring!==tour||location!==step||work!==project&&district!==venues[index]&&district!=='waterway'
        location=step
        project=work
        canvas.dataset.workStop=String(index)
        if(move)visit(tour?'city':venues[index],false,initial)
        touring=tour
        sketch=pattern
        stage=level
        schedule()
        return
      }
      if(level>=4&&lesson){
        if(stage!==level||reading!==lesson){
          elapsed=still()&&lesson.ok&&level<10?9:0
          rideTick=0;requested=false;reading=lesson
          district='city'
          canvas.dataset.district=district
          announce(district)
          followBus()
        }
        stage=level
        return
      }
      if(reading){
        reading=undefined;summary='';requested=following=false
        describe(null)
        for(const key of ['busX','busZ','busTime','busDoor'])delete canvas.dataset[key]
      }
      if(fixed&&level===0)visit('oldTown')
      else if(fixed&&(level===1||level===4))visit('city')
      else if(stage!==level||fixed)visit(steps[level]??'city',initial&&level===0,initial)
      stage=level
    },
    stop(){
      cancelAnimationFrame(tick)
      ro.disconnect();io.disconnect();events.abort()
      gpu.dispose()
    }}
}
