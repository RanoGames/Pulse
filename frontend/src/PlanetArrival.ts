import {makeRenderer} from './GlobeRenderer'
import {planetIcon,planetMap} from './PlanetPalette'
import type {SkyPose} from './ChatSolar'
import type {orbitState} from './Orbit'

export const flightMs=420
export type PlanetFlight={origin:DOMRect,longitude:number,sky?:SkyPose}
export type PlanetReturn={id:string,tone:number,sky?:SkyPose,source:DOMRect,moons:DOMRect[],pose:ReturnType<typeof orbitState>}

export function planetFlight(node:HTMLButtonElement):PlanetFlight{
  const box=node.getBoundingClientRect()
  const fraction=parseFloat(node.style.getPropertyValue('--disc-size'))/100
  const diameter=fraction&&node.parentElement?node.parentElement.getBoundingClientRect().width*fraction:box.width
  const origin=new DOMRect(box.x+(box.width-diameter)/2,box.y+(box.height-diameter)/2,diameter,diameter)
  return {origin,longitude:Number(node.dataset.longitude)||0}
}

// Measure the settled globe in viewport coordinates, including the scale of a preview.
export function flyToGlobe(container:HTMLElement|null,flight:PlanetFlight|undefined,still:boolean){
  if(!container||!flight||still||matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches)return
  const globe=container.querySelector<HTMLElement>('.planetSurface')
  if(!globe)return
  const start=flight.origin
  const box=globe.getBoundingClientRect()
  if(!box.width||!start.width)return
  const zoom=container.offsetWidth/container.getBoundingClientRect().width
  const dx=(start.left+start.width/2-box.left-box.width/2)*zoom
  const dy=(start.top+start.height/2-box.top-box.height/2)*zoom
  const scale=start.width/box.width
  const movement=container.animate([
    {transform:'translate('+dx+'px,'+dy+'px) scale('+scale+')'},
    {transform:'translate(0,0) scale(1)'}
  ],{duration:flightMs,easing:'cubic-bezier(.22,.7,.25,1)'})
  return ()=>movement.cancel()
}

// Keep the real camera orientation and moon locations, even after dragging the globe.
export function departure(art:HTMLElement,id:string,tone:number,pose:PlanetReturn['pose'],sky?:SkyPose):PlanetReturn|undefined{
  const source=art.querySelector('.planetSurface')?.getBoundingClientRect()
  if(!source?.width||source.bottom<0||source.top>innerHeight)return
  const moons=Array.from(art.querySelectorAll('.satellite canvas'),node=>node.getBoundingClientRect())
  return {id,tone,source,pose,moons,sky}
}

export function returnToOrbit(exit:PlanetReturn,node:HTMLButtonElement,seed:string,hide:(id:string)=>void){
  const panel=node.parentElement
  if(!panel||document.documentElement.matches('[data-still],[data-contrast]')||
    matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches)return
  const {source,pose,tone}=exit
  const {origin:target,longitude}=planetFlight(node)
  const box=panel.getBoundingClientRect()
  if(!box.width||!target.width)return
  const scale=panel.offsetWidth/box.width
  const size=source.width*scale
  const cx=source.left+source.width/2,cy=source.top+source.height/2
  const dx=(target.left+target.width/2-cx)*scale
  const dy=(target.top+target.height/2-cy)*scale
  const wrap=document.createElement('div')
  wrap.className='planetReturn'
  wrap.setAttribute('aria-hidden','true')
  wrap.style.width=size+'px'
  wrap.style.left=(source.left-box.left)*scale+'px'
  wrap.style.top=(source.top-box.top)*scale+'px'
  // Reuse the software sphere lookup for the short flight. Starting another
  // WebGL context here can stall the first few frames on integrated graphics.
  const renderer=makeRenderer(wrap,planetMap(tone,seed),true,tone)
  const resolution=Math.round(Math.min(256,size*Math.min(1.3,devicePixelRatio)))
  const satellites=exit.moons.map(m=>{
    const moon=document.createElement('canvas'),icon=planetIcon(tone,seed)
    moon.width=moon.height=icon.width
    moon.getContext('2d')!.putImageData(icon,0,0)
    moon.style.width=m.width*scale+'px'
    wrap.appendChild(moon)
    return {moon,x:(m.left+m.width/2-cx)*scale,y:(m.top+m.height/2-cy)*scale}
  })
  const delta=Math.atan2(Math.sin(longitude-pose.spin),Math.cos(longitude-pose.spin))
  const duration=380
  const endScale=target.width/source.width
  // Keep the arc and the shrink on the compositor even when a frame of the
  // procedural surface takes longer than usual.
  const path=Array.from({length:13},(_,i)=>{
    const u=i/12
    const arc=Math.sin(u*Math.PI)*Math.min(25,Math.hypot(dx,dy)*.16)
    return {transform:'translate('+dx*u+'px,'+(dy*u-arc)+'px) scale('+(1-(1-endScale)*u)+')'}
  })
  let frame=0,finished=false,landed=false,lastPaint=-Infinity
  function finish(){
    if(finished)return
    finished=true
    cancelAnimationFrame(frame)
    window.clearTimeout(timeout)
    movement.cancel()
    renderer.dispose()
    wrap.remove()
    panel!.removeAttribute('data-returning')
    if(!landed)hide('')
  }
  function tick(now:number){
    const t=Math.min(1,Math.max(0,(performance.now()-start)/duration))
    const u=1-(1-t)**2.5
    if(now-lastPaint>=27){
      renderer.render(pose.view,pose.spin+delta*u,pose.yaw,1,resolution)
      lastPaint=now
    }
    satellites.forEach(({moon,x,y},i)=>{
      const v=Math.max(0,Math.min(1,(t-i*.06)/.43))
      const a=v*.42,r=1-v*.38
      moon.style.transform='translate(-50%,-50%) translate('+((x*Math.cos(a)-y*Math.sin(a))*r)+'px,'+
        ((x*Math.sin(a)+y*Math.cos(a))*r)+'px) scale('+(1-v)+')'
      moon.style.opacity=String(1-v)
    })
    if(t>.85){
      if(!landed){hide('');landed=true}
      wrap.style.opacity=String((1-t)/.15)
    }
    if(t<1)frame=requestAnimationFrame(tick)
  }
  panel.dataset.returning=exit.id
  hide(exit.id)
  panel.appendChild(wrap)
  const start=performance.now()
  const movement=wrap.animate(path,{duration,easing:'cubic-bezier(.23,.66,.28,1)',fill:'both'})
  movement.startTime=document.timeline.currentTime
  const timeout=window.setTimeout(finish,duration)
  tick(performance.now())
  return finish
}
