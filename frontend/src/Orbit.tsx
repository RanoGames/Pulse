import {useLayoutEffect,useRef} from 'react'
import {makeRenderer,type GlobeRenderer} from './GlobeRenderer'
import {markerHints} from './MarkerHints'
import type {Item} from './api'
import {identity,project,turnView} from './SphericalView'
import {planetMap,planetColor,PlanetStill} from './PlanetPalette'
import {usePlanetSeed} from './PlanetIdentity'
import {flightMs} from './PlanetArrival'
import {cityPatch,lessonSites as sites,type OrbitCity} from './CitySite'
import {surfaceCity} from './SurfaceCity'
import {chapterCount} from './LegacyCity'

const tau=2*Math.PI
const clamp=(v:number,limit:number)=>Math.max(-limit,Math.min(limit,v))
const phase0=[3.9,.05,2.25]
export function orbitState(){
  return {yaw:0,pitch:0,spin:0,view:identity,moons:[...phase0],phase:NaN,paused:false,box:undefined as DOMRect|undefined}
}
type Pose=ReturnType<typeof orbitState>
type Mark={item:Item,number:number}
type Options={tone:number,formation?:number,pose?:Pose,marks?:Mark[],open?:(item:Item)=>void,percent?:number,arrival?:number,city?:OrbitCity}
const autoSpeed=.0215
const dragScale=.79
const keyTurn=.085
function ease(value:number){
  const t=Math.max(0,Math.min(1,value))
  // Start turning immediately, then settle with zero velocity at the front.
  return 1-(1-t)**2*(1+1.15*t)
}
function orbitPlane(state:Pose){
  // Keep the orbit open enough to reach the satellites at every angle.
  const tilt=.49+.24*Math.sin(state.pitch)
  const roll=-.28+.28*Math.sin(state.yaw*.45)+.31*Math.sin(state.pitch*.78)
  return {roll,ratio:Math.cos(tilt),sin:Math.sin(roll),cos:Math.cos(roll),depth:Math.sin(tilt)}
}
type Drag={index:number,pointer:number,x:number,y:number,angle:number,time:number,distance:number}
export function Orbit({tone,formation=1,pose,marks=[],open,percent,arrival:sourceLongitude,city}:Options){
  const seed=usePlanetSeed()
  const hasCity=!!city
  const steps=marks.map(mark=>mark.number).join(',')
  const suppressClick=useRef(false)
  const root=useRef<HTMLDivElement>(null)
  const local=useRef<Pose>(pose??orbitState())
  const target=useRef(formation)
  const redraw=useRef<()=>void>(()=>{})
  const flyIn=useRef<((angle:number)=>void)|null>(null)
  const updateCity=useRef<((focus:boolean)=>void)|null>(null)
  useLayoutEffect(()=>{target.current=formation;redraw.current()},[formation])
  useLayoutEffect(()=>{redraw.current()},[steps])

  useLayoutEffect(()=>{
    const system=root.current!,earth=system.querySelector<HTMLButtonElement>('.planetSurface')!
    const grip=system.querySelector<HTMLElement>('.orbitGrip')!
    const holder=earth.querySelector<HTMLElement>('.globeCanvas')!
    const moons=Array.from(system.querySelectorAll<HTMLButtonElement>('.satellite'))
    const controls=[earth,...moons]
    const plane=system.querySelector<HTMLElement>('.orbitalA')!
    const ring=system.querySelector<SVGElement>('.orbitProgress')
    const marker=system.querySelector<HTMLButtonElement>('.cityMarker')
    const town=marker&&cityPatch(tone,seed)
    const drawCity=marker&&town&&surfaceCity(marker.querySelector('canvas')!,town,seed,chapterCount)
    let earthRadius=0
    let pins=Array.from(system.querySelectorAll<HTMLButtonElement>('.studyPin'))
    const state=local.current,media=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)')
    const still=()=>media.matches||document.documentElement.hasAttribute('data-still')||document.documentElement.hasAttribute('data-contrast')
    const plan=system.closest<HTMLElement>('.gallery.hasDeskNav .planView')
    if(!Number.isFinite(state.phase))state.phase=target.current
    let mounted=true,inView=false,blocked=false,quiet=still(),frame=0,last=0,delay=0,size=0
    let vx=0,vy=0,drag:Drag|undefined,renderer:GlobeRenderer|undefined
    let motion:Animation|undefined
    let arrival:{start:number,dx:number,dy:number,base:number[],yaw:number,pitch:number}|undefined
    let flight:{start:number,angle:number,t:number}|undefined
    function endFlight(){
      if(!flight)return
      flight=undefined
      system.removeAttribute('data-arriving')
    }
    const hints=markerHints(system,()=>{suppressClick.current=true},()=>{
      if(hints.visible){vx=vy=0;arrival=undefined}
      schedule()
    })
    function updateControl(){
      earth.setAttribute('aria-pressed',String(state.paused||quiet))
      earth.title=quiet?'Поверни планету мышью, пальцем или стрелками':state.paused?'Возобновить вращение':'Потяни, чтобы повернуть. Нажми для паузы'
    }
    function render(){
      const {yaw,phase}=state
      if(plan&&size>0&&!renderer)build()
      if(renderer&&size>0){
        renderer.render(state.view,state.spin,yaw,phase,size)
        if(holder.dataset.ready!=='true')holder.dataset.ready='true'
      }
      projectMarkers()
    }
    function projectMarkers(){
      const {pitch,yaw,phase}=state
      const {roll,ratio,sin,cos,depth}=orbitPlane(state)
      const transform='rotate('+roll+'rad) scaleY('+ratio+')'
      plane.style.transform=transform
      if(ring)ring.style.transform=transform+' rotate('+(yaw*.77-.5*Math.PI+pitch*.45)+'rad)'
      if(flight){
        system.style.setProperty('--orbit-fade',String(ease(flight.t/.42)))
        system.style.setProperty('--pin-fade',String(ease((flight.t-.39)/.44)))
      }
      moons.forEach((moon,i)=>{
        // Each moon sweeps out to its own place on the projected orbital plane.
        // Leave the stored angles intact so dragging never inherits this offset.
        const progress=flight?ease((flight.t-.04-i*.075)/.59):1
        if(flight)moon.style.setProperty('--moon-fade',String(progress))
        const angle=state.moons[i]+yaw*.77+pitch*.45-.58*(1-progress)
        const localX=Math.cos(angle),localY=ratio*Math.sin(angle)
        const z=depth*Math.sin(angle)
        const radius=43-14*(1-progress)
        const x=radius*(cos*localX-sin*localY),y=radius*(sin*localX+cos*localY)
        moon.style.left=(50+x)+'%'
        moon.style.top=(50+y)+'%'
        moon.style.zIndex=moon.hasAttribute('data-filled')?'5':z<0?'1':'3'
        moon.style.setProperty('--depth',String(1+z*.26))
      })
      // The forward projection matches the texture and hides the far side.
      const location=town&&project(state.view,state.spin,town.lon,town.lat)
      let nearest=Infinity
      for(const pin of pins){
        const {x,y,depth:z}=pointFor(pin)
        if(location&&z>.12)nearest=Math.min(nearest,Math.hypot(location.x-x,location.y-y)*earthRadius)
        pin.style.left=(50+x*34.5)+'%';pin.style.top=(50+y*34.5)+'%'
        pin.style.visibility=z>0?'visible':'hidden'
        pin.style.pointerEvents=z>.12?'auto':'none'
        pin.style.opacity=String(Math.min(1,Math.max(0,z*4)))
        pin.style.setProperty('--shrink',String(.64+.36*Math.max(0,z)))
      }
      if(marker&&drawCity&&location){
        const {x,y,depth:z}=location
        // The city is anchored to the terrain. Fade it behind lesson markers
        // near the limb instead of nudging it to a different patch of land.
        const fade=ease((z-.06)/.3)*ease((nearest-17)/10)
        marker.style.left=(50+x*34.5)+'%'
        marker.style.top=(50+y*34.5)+'%'
        marker.style.opacity=String(fade)
        marker.style.pointerEvents=fade>.28?'auto':'none'
        if(fade>0&&!blocked){
          const animate=!quiet&&!state.paused&&!drag&&!hints.visible&&!flight
          drawCity(Number(marker.dataset.level??chapterCount),state.view,state.spin,location,animate)
        }
      }
      system.dataset.pitch=(pitch%tau).toFixed(3)
      system.dataset.yaw=(yaw%tau).toFixed(3)
      system.dataset.longitude=String(state.spin%tau)
      system.dataset.stage=phase.toFixed(2)
    }
    function pointFor(pin:HTMLButtonElement){
      const [lon,lat]=sites[(Number(pin.dataset.step)-4)%sites.length]
      return project(state.view,state.spin,lon,lat)
    }
    function reveal(pin:HTMLButtonElement){
      if(quiet||state.paused||drag||hints.visible||!inView)return
      const {x,y,depth}=pointFor(pin)
      if(depth>.3)return
      // Only a newly completed, obscured step needs a turn. A gesture cancels it.
      vx=vy=0
      arrival={start:performance.now(),dx:-Math.atan2(x,depth),dy:-Math.asin(clamp(y,1)),
        base:state.view,yaw:state.yaw,pitch:state.pitch}
    }
    function rotate(dx:number,dy:number){
      state.view=turnView(state.view,dx,dy)
      state.yaw+=dx
      state.pitch+=dy
    }
    function tick(now:number){
      frame=0
      if(!mounted||document.hidden||!inView||blocked)return
      const step=last?Math.min(.075,(now-last)/1000):1/30
      const moving=!quiet&&!state.paused&&!drag&&!hints.visible
      const speed=Math.hypot(vx,vy)
      const changing=state.phase!==target.current
      if(step<.030&&!flight&&!changing&&!drag&&speed<.01&&moving){schedule();return}
      last=now
      if(changing){
        const d=target.current-state.phase
        state.phase=quiet||Math.abs(d)<.001?target.current:state.phase+d*(1-Math.exp(-5.4*step))
      }
      if(flight){
        // The small globe and this one use the same zero-angle meridian. Spin
        // the surface, including its pins, independently of the arriving moons.
        flight.t=Math.max(0,(now-flight.start)/flightMs)
        state.spin=flight.angle*(1-ease(flight.t))
        if(flight.t>=1){endFlight();delay=now+180}
      }else if(arrival){
        const t=Math.max(0,Math.min(1,(now-arrival.start)/1550))
        const f=t*t*(3-2*t)
        const dx=arrival.dx*f,dy=arrival.dy*f
        state.view=turnView(arrival.base,dx,dy)
        state.yaw=arrival.yaw+dx
        state.pitch=arrival.pitch+dy
        if(t===1){arrival=undefined;delay=now+1200}
      }else if(!drag&&!quiet){
        if(moving&&now>delay){
          state.yaw+=step*autoSpeed
          state.spin+=step*autoSpeed
        }
        if(speed>.005){
          rotate(step*vx,step*vy)
          const friction=Math.exp(-6.5*step)
          vx*=friction;vy*=friction
        }
      }
      render()
      if(moving||state.phase!==target.current||flight||arrival||(!quiet&&speed>.005))schedule()
    }
    function schedule(){
      if(mounted&&inView&&!blocked&&!document.hidden&&!frame)frame=requestAnimationFrame(tick)
    }
    function resume(){
      quiet=still()
      if(quiet&&flight){endFlight();state.spin=0}
      if(quiet){vx=vy=0;arrival=undefined;motion?.cancel()}
      blocked=!!plan?.hidden||!!document.querySelector('dialog[open]')&&!system.closest('dialog[open]')
      last=0
      updateControl()
      schedule()
    }
    function build(fallback=false){
      if(!mounted)return
      renderer?.dispose()
      renderer=makeRenderer(holder,planetMap(tone,seed),fallback,tone)
      holder.firstElementChild?.addEventListener('webglcontextlost',()=>build(true),{once:true})
      last=0
      schedule()
    }
    function layout(){
      if(!system.offsetWidth)return
      earthRadius=earth.offsetWidth/2
      hints.position()
      size=Math.min(720,Math.round(earth.offsetWidth*Math.min(devicePixelRatio*1.35,2)))
      schedule()
    }
    const measure=()=>system.getBoundingClientRect()
    function longitude(x:number,y:number){
      const b=measure(),{sin,cos,ratio}=orbitPlane(state)
      const dx=x-b.left-b.width/2,dy=y-b.top-b.height/2
      return Math.atan2((cos*dy-sin*dx)/ratio,cos*dx+sin*dy)
    }
    // A real interaction can arrive before the first intersection callback
    // or just after a dialog has unmounted. Refresh visibility for that frame.
    function activate(){
      if(inView&&!blocked)return
      const box=measure()
      inView=box.top<innerHeight&&box.bottom>0&&box.left<innerWidth&&box.right>0
      resume()
    }
    function start(e:PointerEvent){
      if(drag||!e.isPrimary||e.button!==0)return
      // The transparent disk lies behind every moon and pin. Capture on the
      // real globe button so crossing another control never switches the drag.
      const target=e.target===grip?earth:(e.target as Element).closest('button')
      if(!target||!system.contains(target))return
      activate()
      if(flight){endFlight();projectMarkers()}
      arrival=undefined
      suppressClick.current=false
      hints.start(target,e.pointerType)
      const index=controls.indexOf(target)-1
      target.setPointerCapture(e.pointerId)
      vx=vy=0
      drag={index,pointer:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,distance:0,angle:longitude(e.clientX,e.clientY)}
      system.dataset.dragging='true'
    }
    function move(e:PointerEvent){
      if(!drag||e.pointerId!==drag.pointer)return
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y
      const distance=Math.hypot(dx,dy)
      if(!drag.distance&&distance<6)return
      if(!drag.distance)hints.clear()
      drag.distance+=distance
      suppressClick.current=true
      if(drag.index<0){
        const scale=dragScale/Math.max(125,earth.getBoundingClientRect().width)
        const speed=1000*scale/Math.max(16,e.timeStamp-drag.time)
        rotate(dx*scale,dy*scale)
        vx=clamp(dx*speed,.54);vy=clamp(dy*speed,.54)
      }else{
        const angle=longitude(e.clientX,e.clientY)
        state.moons[drag.index]+=angle-drag.angle
        drag.angle=angle
      }
      drag.x=e.clientX;drag.y=e.clientY;drag.time=e.timeStamp
      schedule()
    }
    // Keep individual moons reachable after dropping one over another.
    function separate(index:number){
      const gap=.53
      const close=(angle:number)=>state.moons.some((value,i)=>index!==i&&
        Math.abs(Math.atan2(Math.sin(value-angle),Math.cos(value-angle)))<gap)
      const angle=state.moons[index]
      if(!close(angle))return
      for(let n=1;n<40;n++){
        for(const sign of [1,-1]){
          const next=angle+sign*n*.04
          if(!close(next)){state.moons[index]=next;return}
        }
      }
    }
    function stop(e:PointerEvent){
      if(!drag||e.pointerId!==drag.pointer)return
      hints.finish(e.type!=='pointerup')
      if(e.type==='pointerup'&&!drag.distance&&drag.index===-1&&!quiet)state.paused=!state.paused
      if(e.timeStamp-drag.time>80||!drag.distance||state.paused||quiet||e.type!=='pointerup')vx=vy=0
      if(drag.index>=0&&drag.distance)separate(drag.index)
      drag=undefined
      delete system.dataset.dragging
      delay=performance.now()+900
      updateControl()
      schedule()
    }
    function keys(e:KeyboardEvent){
      const index=controls.indexOf(e.target as HTMLButtonElement)-1
      const dir=e.key==='ArrowRight'||e.key==='ArrowDown'?1:e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:0
      if(e.key==='Escape'&&hints.visible){e.preventDefault();hints.clear();return}
      if(!dir&&e.key!==' '&&e.key!=='Enter'&&e.key!=='Home')return
      if(index!==-1&&!dir&&e.key!=='Home'){suppressClick.current=false;return}
      endFlight()
      arrival=undefined
      hints.clear()
      e.preventDefault()
      activate()
      if(e.key==='Home'){
        state.view=identity;state.yaw=state.pitch=state.spin=0;state.moons=[...phase0]
      }else if(index>=0){state.moons[index]+=(dir||1)*.32;separate(index)}
      else if(dir){
        if(e.key==='ArrowLeft'||e.key==='ArrowRight')rotate(dir*keyTurn,0)
        else rotate(0,dir*keyTurn)
      }else if(quiet)rotate(keyTurn,0)
      else state.paused=!state.paused
      vx=vy=0;delay=performance.now()+1200
      updateControl()
      if(quiet||state.paused)render()
      else schedule()
    }
    system.addEventListener('pointerdown',start)
    system.addEventListener('pointermove',move)
    system.addEventListener('pointerup',stop)
    system.addEventListener('pointercancel',stop)
    system.addEventListener('lostpointercapture',stop)
    system.addEventListener('keydown',keys)
    const resize=new ResizeObserver(layout)
    resize.observe(system)
    const visibility=new IntersectionObserver(entries=>{inView=entries[entries.length-1].isIntersecting;resume()})
    visibility.observe(system)
    const observer=new MutationObserver(records=>{
      if(plan?.hidden&&blocked)return
      if(blocked||records.some(r=>r.type==='attributes'))resume()
    })
    observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-still','data-contrast','open']})
    if(plan)observer.observe(plan,{attributeFilter:['hidden']})
    media.addEventListener('change',resume)
    document.addEventListener('visibilitychange',resume)
    layout()
    let box=state.box
    function reposition(){
      const from=box
      motion?.cancel()
      box=measure()
      if(!pose||!from||!box.width||!from.width||quiet)return
      const x=from.left+from.width/2-box.left-box.width/2
      const y=from.top+from.height/2-box.top-box.height/2
      if(Math.abs(x)+Math.abs(y)+Math.abs(box.width-from.width)<2)return
      motion=system.animate([{transform:'translate('+x+'px,'+y+'px) scale('+from.width/box.width+')'},{transform:'none'}],
        {duration:620,easing:'cubic-bezier(.22,.75,.19,1)'})
    }
    reposition()
    projectMarkers()
    redraw.current=()=>{
      const previous=pins
      pins=Array.from(system.querySelectorAll<HTMLButtonElement>('.studyPin'))
      const added=pins.find(pin=>!previous.includes(pin))
      endFlight()
      hints.clear()
      arrival=undefined
      if(added)reveal(added)
      reposition()
      // Committing a new step may coincide with a scroll or a paused renderer.
      // Set hit targets in the same layout pass as their React buttons.
      projectMarkers()
      schedule()
    }
    // Both desktop themes keep the plan behind other pages and can remount
    // it when a flight ends. Don't compile shaders or paint a 1024px atlas
    // for a hidden plan. A visible flight still paints synchronously in flyIn.
    if(!plan||size>0&&!document.hidden)build()
    updateCity.current=focus=>{
      if(!town)return
      if(focus){
        endFlight()
        arrival=undefined
        vx=vy=0
        state.view=identity
        state.pitch=state.yaw=state.spin=0
        rotate(-town.lon,-town.lat)
        delay=performance.now()+1400
        render()
      }else projectMarkers()
    }
    // Keep the keyboard route available even while the city is on the far
    // hemisphere. Bring it into view before the shared hint takes its position.
    function findCity(){
      if(marker?.matches(':focus-visible')&&marker.style.pointerEvents==='none')updateCity.current?.(true)
    }
    marker?.addEventListener('focus',findCity)
    flyIn.current=angle=>{
      hints.clear()
      endFlight()
      arrival=undefined
      vx=vy=0
      state.view=identity
      state.pitch=state.yaw=state.spin=0
      if(!still()&&!state.paused){
        state.spin=angle
        flight={start:performance.now(),angle,t:0}
        system.setAttribute('data-arriving','')
      }
      // Paint the exact clicked face before the first composite. Otherwise the
      // static front thumbnail flashes until IntersectionObserver fires.
      layout()
      render()
      if(flight)flight.start=performance.now()
    }
    return ()=>{
      mounted=false
      flyIn.current=null
      updateCity.current=null
      marker?.removeEventListener('focus',findCity)
      endFlight()
      hints.dispose()
      if(system.isConnected)state.box=measure()
      motion?.cancel()
      redraw.current=()=>{}
      cancelAnimationFrame(frame)
      renderer?.dispose()
      resize.disconnect();observer.disconnect();visibility.disconnect()
      media.removeEventListener('change',resume)
      document.removeEventListener('visibilitychange',resume)
      system.removeEventListener('pointerdown',start)
      system.removeEventListener('pointermove',move)
      system.removeEventListener('pointerup',stop)
      system.removeEventListener('pointercancel',stop)
      system.removeEventListener('lostpointercapture',stop)
      system.removeEventListener('keydown',keys)
    }
  },[tone,seed,pose,hasCity])

  useLayoutEffect(()=>{
    if(sourceLongitude!==undefined&&Number.isFinite(sourceLongitude))flyIn.current?.(sourceLongitude)
  },[sourceLongitude,tone])
  useLayoutEffect(()=>{updateCity.current?.(false)},[city?.level])
  useLayoutEffect(()=>{if(city?.focus)updateCity.current?.(true)},[city?.focus])

  const repeat=(mark:Mark)=>'Повторить шаг '+mark.number+' · '+mark.item.title
  const badge=(mark:Mark)=><><span className="pinHead">{mark.number}</span>
    <span className="pinText" aria-hidden="true">
      {mark.item.skill&&mark.item.skill!==mark.item.title&&<b>{mark.item.skill}</b>}
      {mark.item.title}
    </span></>
  return <div ref={root} className={'planet system tone'+tone} data-testid="globe" data-planet-color={planetColor(tone)} data-planet-terrain={tone}>
    <span className="orbitGrip" aria-hidden="true"/>
    <i className="orbit orbitalA"/>
    {percent===undefined?<i className="orbit orbitalB"/>:
      <svg aria-hidden="true" className="orbitProgress" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="43" pathLength="100" strokeDasharray={percent+' 100'} opacity={percent?1:0}/>
        {!!percent&&<circle className="orbitTip" cx="93" cy="50" r="1.25" transform={'rotate('+percent*3.6+' 50 50)'}/>}
      </svg>}
    <svg aria-hidden="true" className="starlight" viewBox="0 0 500 500" fill="currentColor">
      <path d="M75 132q0 11 11 11-11 0-11 11 0-11-11-11 11 0 11-11M434 337q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8"/>
      <circle cx="333" cy="40" r="3"/><circle cx="183" cy="454" r="2.5"/><circle cx="16" cy="252" r="3"/>
    </svg>
    <button type="button" className="planetSurface" data-testid="earth" aria-label="Вращение планеты" aria-description="Перетащи или используй стрелки. Пробел ставит вращение на паузу, Home возвращает начальный вид.">
      <span className="globeCanvas"/><PlanetStill tone={tone}/>
    </button>
    {phase0.map((_,i)=>{
      const mark=marks.find(step=>step.number===i+1)
      return <button type="button" key={i} className="satellite" data-place="moon" data-step={mark?.number}
        data-testid={mark?'planet-pin':'moon'} data-filled={mark?'':undefined}
        aria-label={mark?repeat(mark):'Передвинуть спутник '+(i+1)} title={mark?undefined:'Перетащи по орбите'}
        onClick={e=>{if(mark&&(!e.detail||!suppressClick.current))open?.(mark.item)}}>
        <PlanetStill tone={tone}/>
        {mark&&badge(mark)}
      </button>
    })}
    {marks.filter(mark=>mark.number>phase0.length).map(mark=><button type="button" className="studyPin" key={mark.item.id}
      data-place="earth" data-step={mark.number} data-testid="planet-pin" aria-label={repeat(mark)}
      onClick={e=>{if(!e.detail||!suppressClick.current)open?.(mark.item)}}>{badge(mark)}</button>)}
    {hasCity&&city&&<button type="button" className="cityMarker" data-testid="city-marker" data-level={city.level}
      aria-label={city.level===undefined?'Исследовать город Аврора':'Открыть город Аврора. Уровень '+city.level+' из '+chapterCount}
      onClick={e=>{if(!e.detail||!suppressClick.current)city.open()}}>
      <canvas width={256} height={256} aria-hidden="true"/>
      <span className="pinText" aria-hidden="true"><b>Аврора{city.level!==undefined&&' · уровень '+city.level+' из '+chapterCount}</b>Перейти в город</span>
    </button>}
  </div>
}
