import {useLayoutEffect,useRef,useState,type PointerEvent} from 'react'
import {Pause,Play} from 'lucide-react'
import {roleTitle} from './Insight'
import type {Track} from './api'
import {planetTone,planetColor,chatTexture} from './PlanetPalette'
import {usePlanetSeed} from './PlanetIdentity'
import {StarEffects} from './StarEffects'

const tau=Math.PI*2
const glowPeriod=5 // seconds per full breath
const roll=-.145
const flecks=[[-94,-50,3],[82,51,2.4],[67,-57,1.3],[-62,56,1.6],[124,-28,1.4],[-121,40,1.35]]
type Texture=Uint8ClampedArray
type Direction={id:string,tone:number,targetNode?:HTMLButtonElement}

// Periodic noise avoids a hard edge when the solar surface turns through 360°.
let sunMap:Texture|undefined
function solarMap(){
  if(sunMap)return sunMap
  const pixels=new Uint8ClampedArray(256*128*4)
  const noise=new Float32Array(256*128)
  let seed=6874
  for(let i=0;i<noise.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    noise[i]=seed/4294967296
  }
  function field(x:number,y:number,scale:number){
    x/=scale;y/=scale
    const ix=Math.floor(x),iy=Math.floor(y),mask=256/scale-1
    const dx=x-ix,dy=y-iy,a=dx*dx*(3-2*dx),b=dy*dy*(3-2*dy)
    const row=(v:number)=>noise[(v&127)*256+(ix&mask)]*(1-a)+noise[(v&127)*256+((ix+1)&mask)]*a
    return row(iy)*(1-b)+row(iy+1)*b
  }
  for(let y=0;y<128;y++)for(let x=0;x<256;x++){
    const u=x+9*field(x,y,16),v=y+6*field(x+32,y,8)
    const hot=field(u,v,16)*.32+field(u,v,8)*.26+field(u,v,4)*.22+field(u,v,2)*.12+field(x,y,1)*.08
    const i=4*(y*256+x)
    pixels[i]=255;pixels[i+1]=74+hot*230;pixels[i+2]=hot*160-44;pixels[i+3]=255
  }
  sunMap=pixels
  return pixels
}

// Cache the ray/sphere intersections. A frame only needs a longitude shift
// plus lighting in view space, shared by every globe.
function sphere(n:number,axis:number){
  const mask=new Uint8ClampedArray(n*n*4)
  const normals=new Float32Array(n*n*4)
  const row=new Int32Array(n*n)
  const c=Math.cos(axis),s=Math.sin(axis)
  for(let i=0;i<n*n;i++){
    const x=(i%n+.5)*2/n-1,y=(Math.floor(i/n)+.5)*2/n-1
    const h=1-x*x-y*y
    if(h<=0){row[i]=-1;continue}
    const z=Math.sqrt(h),k=i*4
    normals[k]=x;normals[k+1]=y;normals[k+2]=z
    // Sample texel centres, as the full-sized WebGL globe does.
    normals[k+3]=(Math.atan2(x*c+y*s,z)/tau+.5)*256-.5
    row[i]=Math.min(127,Math.floor((Math.asin(y*c-x*s)/Math.PI+.5)*128))*256
    mask[k+3]=h*n*95
  }
  return ()=>discPainter(n,normals,row,mask)
}

// WebKit can defer compositing drawImage until after the next putImageData.
// Each orbiting body needs a stable source canvas, including while it moves.
function discPainter(n:number,normals:Float32Array,row:Int32Array,mask:Uint8ClampedArray){
  const disc=document.createElement('canvas')
  disc.width=disc.height=n
  const ctx=disc.getContext('2d')!
  const image=ctx.createImageData(n,n),out=image.data
  out.set(mask)
  return (texture:Texture,spin:number,lx:number,ly:number,lz:number,star:boolean|StarEffects=false)=>{
    const spectrum=typeof star==='object'?star.spectrum:undefined
    const gold=typeof star==='object'?star.gold:0
    for(let i=0;i<row.length;i++){
      if(row[i]<0)continue
      const k=i*4,x=normals[k],y=normals[k+1],z=normals[k+2]
      const u=normals[k+3]-spin,from=Math.floor(u),f=u-from
      const p=(row[i]+(from&255))*4,q=(row[i]+((from+1)&255))*4
      const r=texture[p]*(1-f)+texture[q]*f
      const g=texture[p+1]*(1-f)+texture[q+1]*f
      const b=texture[p+2]*(1-f)+texture[q+2]*f
      const rim=(1-z)**3
      if(star){
        const flare=38*(z-.64*x-.66*y)
        if(!spectrum){
          out[k]=255;out[k+1]=g+flare-42*(1-z)+116*rim
          out[k+2]=b+1.12*flare+112*rim
        }else{
          // Map temperature after projection so the bright cells rotate with the surface.
          const heat=120+(g-189)*1.48+(b-36)*.65+flare*.85-53*(1-z)+120*rim
          const color=Math.max(0,Math.min(255,heat|0))*3
          out[k]=spectrum[color]+gold*255
          out[k+1]=spectrum[color+1]+(gold?gold*Math.min(255,g+flare-42*(1-z)+116*rim):0)
          out[k+2]=spectrum[color+2]+(gold?gold*Math.min(255,Math.max(0,b+1.12*flare+112*rim)):0)
        }
      }else{
        const sun=x*lx+y*ly+z*lz
        const direct=Math.min(1,Math.max(0,sun+.08))
        const light=.56+.13*z+.39*direct
        out[k]=r*light+direct*24+55*rim
        out[k+1]=g*light+direct*17+106*rim
        out[k+2]=b*light+32*(1-direct)+115*rim
      }
    }
    ctx.putImageData(image,0,0)
    return disc
  }
}

// Only the read-only projection geometry is shared across scenes.
const projectors=new Map<number,ReturnType<typeof sphere>>()
function projector(size:number,desktop:boolean){
  const cached=desktop&&projectors.get(size)
  if(cached)return cached
  const draw=sphere(size,size===144?-.26:0)
  if(desktop)projectors.set(size,draw)
  return draw
}

type Layer={start:number,end:number,r:number,speed:number}
type Body=Direction&{offset:number,target:number,scale:number,layer:Layer,distance:number,texture:Texture,draw:ReturnType<typeof discPainter>}

// The spacing is measured on the short axis of the projected ellipse.
function orbits(n:number,wide:boolean):Layer[]{
  if(!n)return []
  if(n<=8)return [{start:0,end:8,r:wide?106:112,speed:.24}]
  if(n<=20)return [{start:0,end:8,r:76,speed:.26},{start:8,end:20,r:132,speed:.174}]
  return [{start:0,end:8,r:63,speed:.295},{start:8,end:20,r:99,speed:.207},{start:20,end:n,r:137,speed:.15}]
}

export type SkyPose={angle:number,scatter:number[],time:number,paused:boolean}
export function solarScene(canvas:HTMLCanvasElement,wide:boolean,navigation=false,pose?:SkyPose){
  const width=wide?320:304,height=wide?240:176,tilt=wide ? .70 : .50
  const depth=wide ? .105 : .18
  const startAngle=pose?.angle??Math.random()*tau
  const scatter=pose?.scatter.slice()??[]
  let returning=''
  const hits:{id:string,x:number,y:number,r:number}[]=[]
  let focus='',manualPause=false,covered=false,pointing=false
  let tooltip:HTMLSpanElement|null=null
  let layers:Layer[]=[],count=0
  const ctx=canvas.getContext('2d')!
  const desktop=!!canvas.closest('.gallery.hasDeskNav')
  const surface=solarMap(),sun=projector(144,desktop)(),globe=projector(wide&&!navigation?56:88,desktop)
  const still=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)')
  const reduced=()=>still.matches||document.documentElement.hasAttribute('data-still')||document.documentElement.hasAttribute('data-contrast')
  const paused=()=>manualPause||covered||reduced()
  const ratio=Math.min(2,Math.max(1.5,devicePixelRatio))
  canvas.width=width*ratio;canvas.height=height*ratio
  ctx.scale(ratio,ratio)
  ctx.translate(width/2,height/2)
  ctx.imageSmoothingQuality='high'
  const halo=ctx.createRadialGradient(0,0,wide?22:28,0,0,83)
  halo.addColorStop(0,'#ffb12994');halo.addColorStop(.24,'#ffc34745');halo.addColorStop(.63,'#ffd56b17');halo.addColorStop(1,'#ffdc8000')
  const star=navigation?new StarEffects(ctx):undefined
  const members=new Map<string,Body>()
  let list:Body[]=[],frame=0,last=0,time=pose?.time??0,visible:boolean|undefined,disposed=false
  let owner:string|undefined

  // Measure only when the text or the layout changes. A pinned label follows
  // the projected centre of its globe without a React update on each frame.
  let w=0,h=0,tw=0,th=0
  function place(hit:typeof hits[number]){
    if(!tooltip)return
    const x=(.5+hit.x/width)*w,y=(.5+hit.y/height)*h,gap=hit.r*w/width+12
    const left=Math.max(0,Math.min(w-tw,x-tw/2))
    const below=y<gap+th+4
    tooltip.toggleAttribute('data-below',below)
    tooltip.style.transform=`translate(${left}px,${below?y+gap:y-gap-th}px)`
    tooltip.style.setProperty('--tip-x',Math.min(tw-12,Math.max(12,x-left))+'px')
  }
  function measure(){
    if(!tooltip)return
    w=canvas.clientWidth;h=canvas.clientHeight
    tw=tooltip.offsetWidth;th=tooltip.offsetHeight
    const hit=hits.find(item=>item.id===focus)
    if(hit)place(hit)
  }
  const resize=new ResizeObserver(measure)
  resize.observe(canvas)

  function planetRadius(){
    if(navigation&&count<=4)return 23
    return !wide?18.5:layers.length===1?17:layers.length===2?14:10
  }

  function positions(layer:Layer,index:number,directions:Direction[]){
    const {start,end,r,speed}=layer
    const count=Math.min(directions.length,end)-start
    // Keep an existing anchor. New rings start at different angles, even on a paused first frame.
    let angle=members.get(directions[start].id)?.offset??(startAngle+index*.16+time*speed)
    if(count===1)return [angle]
    // Reserve room for the largest globes on the short axis, including the wraparound gap.
    // Shuffle the remaining space once per scene so each gap differs without frame-to-frame jitter.
    const step=tau/count
    const clearance=2*Math.asin((planetRadius()*(1+depth)+2)/(r*tilt))
    const spread=Math.max(0,Math.min(step*.30,step-clearance))
    const order=Array.from({length:count},(_,i)=>i)
    order.sort((a,b)=>scatter[start+a]-scatter[start+b])
    const gaps:number[]=[]
    order.forEach((slot,rank)=>{gaps[slot]=step+spread*(2*rank/(count-1)-1)})
    return gaps.map(gap=>{
      const current=angle
      angle+=gap
      return current
    })
  }

  function render(dt:number,immediate:boolean){
    ctx.clearRect(-width/2,-height/2,width,height)
    // The scene clock already respects pause and reduced motion. Fade only the halo.
    ctx.save()
    ctx.globalAlpha=.94+.06*Math.cos(tau*time/glowPeriod)
    if(star)star.backdrop(layers.length,dt)
    else{
      ctx.fillStyle=halo
      ctx.fillRect(-84,-84,168,168)
    }
    ctx.restore()
    // A tilted circular orbit projected onto the viewing plane.
    hits.length=0
    for(const {r:orbit} of layers){
      ctx.beginPath()
      ctx.ellipse(0,0,orbit,orbit*tilt,roll,0,tau)
      ctx.strokeStyle='#4d9d8b55';ctx.lineWidth=1.2;ctx.stroke()
    }
    for(const [x,y,r] of (star?[]:flecks)){
      const size=r*(1+.14*Math.sin(x+time*1.6))
      ctx.fillStyle=r>2?'#5ea599':'#dfa750'
      ctx.beginPath()
      if(r<=2)ctx.arc(x,y,size,0,tau)
      else{
        ctx.moveTo(x-size,y);ctx.quadraticCurveTo(x,y,x,y-size*1.3);ctx.quadraticCurveTo(x,y,x+size,y)
        ctx.quadraticCurveTo(x,y,x,y+size*1.3);ctx.quadraticCurveTo(x,y,x-size,y)
      }
      ctx.fill()
    }
    // Keep the planet under the pointer while inspecting it. The surfaces
    // still rotate, and the user's explicit pause setting stays independent.
    const travel=pointing?0:dt
    const ease=immediate?1:1-Math.exp(-travel*8)
    const bodies=list.map(body=>{
      body.distance+=(body.layer.r-body.distance)*ease
      body.offset+=travel*body.layer.speed
      body.target+=travel*body.layer.speed
      const gap=body.target-body.offset
      body.offset+=Math.atan2(Math.sin(gap),Math.cos(gap))*ease
      body.scale=immediate?1:Math.min(1,body.scale+dt*3.6)
      const phase=body.offset-.18
      const a=Math.cos(phase),b=Math.sin(phase)
      const x=a*Math.cos(roll)-b*tilt*Math.sin(roll)
      const y=a*Math.sin(roll)+b*tilt*Math.cos(roll)
      const z=b*Math.sqrt(1-tilt*tilt)
      return {x,y,z,body,orbit:body.distance}
    }).sort((a,b)=>a.z-b.z)
    const paintPlanet=({x,y,z,body,orbit}:typeof bodies[number])=>{
      if(!body.scale)return
      const r=planetRadius()*(1+z*depth)*(1-(1-body.scale)**3)
      const spin=time*(12+body.tone%6)%256
      hits.push({id:body.id,x:x*orbit,y:y*orbit,r})
      // Real focusable targets follow the exact projection used by the canvas.
      if(body.targetNode){
        const style=body.targetNode.style
        style.left=(50+x*orbit*100/width)+'%'
        style.top=(50+y*orbit*100/height)+'%'
        style.width=((r*2+5)*100/width)+'%'
        style.setProperty('--disc-size',r*200/width+'%')
        // The large view uses radians, and zero always faces its home meridian.
        body.targetNode.dataset.longitude=String((spin>128?spin-256:spin)*tau/256)
      }
      if(body.id===returning)return
      const disc=body.draw(body.texture,spin,-x,-y,-z)
      ctx.shadowBlur=(wide?3:6)*ratio;ctx.shadowOffsetY=(wide?1.5:3)*ratio;ctx.shadowColor='#104b6530'
      ctx.drawImage(disc,x*orbit-r,y*orbit-r,r*2,r*2)
      ctx.shadowColor='transparent'
    }
    // Keep the learning map's inner orbit above the glow.
    if(!star)for(const entry of bodies)if(entry.z<0)paintPlanet(entry)
    const disc=sun(surface,time*11+(star?.longitude??0),0,0,0,star??true)
    if(star)star.disc(disc)
    else{
      const radius=!list.length?38:layers.length===3?25:32
      ctx.drawImage(disc,-radius,-radius,2*radius,2*radius)
    }
    for(const entry of bodies)if(star||entry.z>=0)paintPlanet(entry)
    star?.particles(time,hits)
    const hovered=hits.find(hit=>hit.id===focus&&hit.id!==returning)
    if(hovered){
      place(hovered)
      ctx.beginPath()
      ctx.arc(hovered.x,hovered.y,hovered.r+2.6,0,tau)
      ctx.lineWidth=4;ctx.strokeStyle='#fff';ctx.stroke()
      ctx.lineWidth=2;ctx.strokeStyle='#007653';ctx.stroke()
    }
    if(canvas.dataset.ready!=='true')canvas.dataset.ready='true'
  }
  function animate(now:number){
    frame=0
    if(disposed||document.hidden||!visible||paused()||returning)return
    if(!last||now-last>=32){
      const dt=last?Math.min(.075,(now-last)/1000):0
      time+=dt;last=now
      render(dt,false)
    }
    frame=requestAnimationFrame(animate)
  }
  function sync(paint:boolean){
    if(disposed)return
    if(star&&reduced()){star.clear();star.settle()}
    cancelAnimationFrame(frame);frame=0;last=0
    if(desktop&&(document.hidden||visible===false))return
    const freeze=paused()
    if(paint)render(0,freeze||desktop&&navigation)
    if(!freeze&&visible&&!document.hidden&&!returning){
      if(desktop)last=performance.now()
      frame=requestAnimationFrame(animate)
    }
  }
  function refresh(){sync(true)}
  const visibility=new IntersectionObserver(entries=>{
    // select() has already painted the starting pose for the flight targets.
    // The first observation only needs to start the clock, not redraw it.
    const initial=visible===undefined
    visible=entries[entries.length-1].isIntersecting
    sync(!desktop||!initial||!canvas.dataset.ready)
  })
  visibility.observe(canvas)
  const prefs=new MutationObserver(refresh)
  prefs.observe(document.documentElement,{attributes:true,attributeFilter:['data-still','data-contrast']})
  document.addEventListener('visibilitychange',refresh)
  still.addEventListener('change',refresh)
  return {
    snapshot():SkyPose{return {angle:startAngle,scatter:scatter.slice(),time,paused:manualPause}},
    returning(id:string){returning=id;refresh()},
    setLevel(level:number,previous?:number){
      if(!disposed&&star?.setLevel(level,!manualPause&&!reduced(),previous))refresh()
    },
    energy(ids:string[]){
      if(disposed||!star||reduced())return
      for(const id of ids){
        const body=members.get(id)
        if(body)star.emit(id,body.tone,time)
      }
    },
    pause(value:boolean,hidden:boolean){
      if(desktop&&manualPause===value&&covered===hidden)return
      manualPause=value;covered=hidden;refresh()
    },
    pick(clientX:number,clientY:number,touch:boolean){
      const box=canvas.getBoundingClientRect()
      const x=(clientX-box.left)*width/box.width-width/2,y=(clientY-box.top)*height/box.height-height/2
      let nearest='',distance=Infinity
      for(const hit of hits){
        const d=Math.hypot(x-hit.x,y-hit.y)
        const area=touch?Math.max(hit.r+4,18*width/box.width):hit.r+4
        if(d<=area&&d<=distance){nearest=hit.id;distance=d}
      }
      return nearest
    },
    highlight(id:string,label:HTMLSpanElement|null,holding:boolean){
      pointing=holding
      if(tooltip)resize.unobserve(tooltip)
      focus=id
      tooltip=label
      if(tooltip){resize.observe(tooltip);measure()}
      if(paused()&&(!desktop||visible!==false&&!document.hidden))render(0,true)
    },
    select(directions:Direction[],seed:string){
      // Re-rendering the composer can produce a new array with the same scope.
      if(desktop&&!navigation&&owner===seed&&directions.length===list.length&&
        directions.every((d,i)=>d.id===list[i].id&&d.tone===list[i].tone))return
      if(owner!==seed)star?.clear()
      owner=seed
      count=directions.length
      layers=orbits(directions.length,wide)
      for(const id of members.keys())if(!directions.some(d=>d.id===id))members.delete(id)
      delete canvas.dataset.ready
      while(scatter.length<directions.length)scatter.push(Math.random())
      const targets=layers.flatMap((layer,index)=>positions(layer,index,directions))
      list=directions.map((d,i)=>{
        const layer=layers.find(l=>i<l.end)!
        const target=targets[i]
        const old=members.get(d.id)
        const texture=chatTexture(d.tone,seed)
        if(old&&old.tone===d.tone){old.texture=texture;old.targetNode=d.targetNode;old.target=target;old.layer=layer;return old}
        const body:Body={...d,layer,distance:layer.r,offset:target,target,scale:time===0?1:0,texture,draw:globe()}
        members.set(d.id,body)
        return body
      })
      if(navigation&&!desktop)render(0,true)
      refresh()
    },
    dispose(){
      star?.clear()
      disposed=true;cancelAnimationFrame(frame);visibility.disconnect();prefs.disconnect();resize.disconnect()
      document.removeEventListener('visibilitychange',refresh);still.removeEventListener('change',refresh)
    }
  }
}

type SolarProps={selected:string[],tracks:Track[],wide:boolean,covered:boolean}
export function ChatSolar({selected,tracks,wide,covered}:SolarProps){
  const seed=usePlanetSeed()
  const canvas=useRef<HTMLCanvasElement>(null)
  const tooltip=useRef<HTMLSpanElement>(null)
  const system=useRef<ReturnType<typeof solarScene>|null>(null)
  const gesture=useRef<{pointer:number,x:number,y:number,id:string,held:boolean}|null>(null)
  const timer=useRef(0)
  const [paused,setPaused]=useState(false)
  const [pinned,pin]=useState('')
  const [hovered,hover]=useState('')
  const [pressing,press]=useState(false)
  const focus=hovered||pinned
  const active=selected.includes(focus)?tracks.find(t=>t.id===focus):undefined
  function clear(){
    window.clearTimeout(timer.current)
    gesture.current=null
    press(false);hover('');pin('')
  }
  useLayoutEffect(()=>{
    const view=solarScene(canvas.current!,wide)
    system.current=view
    return ()=>{view.dispose();system.current=null}
  },[wide])
  useLayoutEffect(()=>{
    system.current?.pause(paused,covered)
  },[wide,paused,covered])
  useLayoutEffect(()=>{
    system.current?.select(selected.map(id=>({id,tone:planetTone({id})})),seed)
  },[wide,selected,seed])
  useLayoutEffect(()=>{
    clear()
    const outside=(e:Event)=>{if(e.target!==canvas.current)clear()}
    document.addEventListener('pointerdown',outside,true)
    window.addEventListener('blur',clear)
    return ()=>{
      window.clearTimeout(timer.current)
      document.removeEventListener('pointerdown',outside,true)
      window.removeEventListener('blur',clear)
    }
  },[wide,selected,covered])
  useLayoutEffect(()=>{
    system.current?.highlight(active?.id??'',tooltip.current,pressing||!!hovered)
  },[wide,active,pressing,hovered])
  const pick=(e:PointerEvent)=>system.current?.pick(e.clientX,e.clientY,e.pointerType!=='mouse')??''
  function start(e:PointerEvent){
    const id=pick(e)
    if(!e.isPrimary||e.button!==0||!id){clear();return}
    window.clearTimeout(timer.current)
    const current={pointer:e.pointerId,x:e.clientX,y:e.clientY,id,held:false}
    gesture.current=current
    if(e.pointerType==='mouse')return
    hover('');press(true)
    timer.current=window.setTimeout(()=>{
      current.held=true
      pin('');hover(id)
    },430)
  }
  function move(e:PointerEvent){
    const current=gesture.current
    if(current&&Math.hypot(current.x-e.clientX,current.y-e.clientY)>10)clear()
    if(e.pointerType==='mouse'&&!e.buttons)hover(pick(e))
  }
  function finish(e:PointerEvent){
    const current=gesture.current
    if(!current||current.pointer!==e.pointerId)return
    window.clearTimeout(timer.current)
    gesture.current=null
    press(false)
    if(current.held){
      timer.current=window.setTimeout(clear,1600)
    }else{
      hover('');pin(previous=>previous===current.id?'':current.id)
    }
  }
  const action=paused?'Продолжить вращение':'Приостановить вращение'
  return <>
  <div className={'aiSolar'+(wide?' wide':'')} data-testid="chat-solar" data-count={selected.length}
    data-terrains={selected.map(id=>planetTone({id})).join(',')}
    data-colors={selected.map(id=>planetColor(planetTone({id}))).join(',')} data-orbits={orbits(selected.length,wide).length}>
    <canvas ref={canvas} style={{cursor:hovered?'pointer':undefined}}
      role="group" tabIndex={selected.length?0:-1} aria-label="Планеты направлений. Листай стрелками влево и вправо"
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={clear}
      onContextMenu={e=>e.preventDefault()}
      onPointerLeave={e=>{if(e.pointerType==='mouse'){gesture.current=null;hover('')}}}
      onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))pin(selected[0]??'')}}
      onBlur={clear}
      onKeyDown={e=>{
        if(e.key==='Escape'&&active){e.preventDefault();clear();return}
        if(!selected.length||!['ArrowLeft','ArrowRight'].includes(e.key))return
        e.preventDefault()
        const index=selected.indexOf(focus)
        const next=index<0?0:(index+(e.key==='ArrowRight'?1:-1)+selected.length)%selected.length
        hover('');pin(selected[next])
      }}/>
    <div aria-live="polite">
      {active&&<span ref={tooltip} className="aiPlanetName" data-testid="chat-planet-name" data-direction={active.id}>
        {roleTitle(active,tracks)}
      </span>}
    </div>
    <button className="aiSolarPause" type="button" aria-label={action} title={action} data-testid="chat-solar-pause" onClick={()=>setPaused(value=>!value)}>
      {paused?<Play size={16}/>:<Pause size={16}/>}
    </button>
  </div>
  </>
}
