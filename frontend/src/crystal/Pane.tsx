import {useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode,type PointerEvent} from 'react'
import {Maximize2,Minimize2,Settings2,Info,X} from 'lucide-react'

// The same rounded rectangle drives the sampling direction and the visible rim.
// Render only the bevel, once per size. Dragging only translates the glass.
export function bevel(w:number,h:number,r:number,canvas:HTMLCanvasElement,withNormal=true) {
  const scale=Math.min(1.6,window.devicePixelRatio||1,2000/w)
  const width=canvas.width=Math.round(w*scale),height=canvas.height=Math.round(h*scale)
  const ctx=canvas.getContext('2d')
  if(!ctx)return ''
  const normal=withNormal?ctx.createImageData(width,height):null,rim=ctx.createImageData(width,height)
  if(normal)new Uint32Array(normal.data.buffer).fill(0xff808080)
  const edge=r*.11, lip=r*.55
  const toLight=(nx:number,ny:number)=>.5+.5*(nx-ny)*.7071
  const start=Math.ceil(r*scale)+2
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(x===start && width>2*start && y>start && y<height-start)x=width-start
    const px=(x+.5)/scale-w/2,py=(y+.5)/scale-h/2
    const dx=Math.abs(px)-w/2+r,dy=Math.abs(py)-h/2+r
    const a=Math.max(0,dx),b=Math.max(0,dy)
    const n=Math.sqrt(a*a+b*b)
    const d=r-n-Math.min(0,Math.max(dx,dy))
    if(d<0||d>lip)continue
    const nx=Math.sign(px)*(n?a/n:dx>dy?1:0)
    const ny=Math.sign(py)*(n?b/n:dy>=dx?1:0)
    const i=4*(y*width+x)
    if(normal){
      const offset=Math.pow(1-d/lip,2.7)*117
      normal.data[i]=128-nx*offset
      normal.data[i+1]=128-ny*offset
    }
    const u=d/edge,v=toLight(nx,ny)
    const wave=Math.cos(px*.024+py*.017+ny*1.3+nx*1.8)
    const reflection=Math.cos(nx*5+ny*2+px*.009-py*.013)
    const arc=Math.abs(nx*ny)*2
    const white=Math.pow(Math.abs(v-.5)*2,6)
    const stripe=Math.sin(px*.009+py*.016+ny*1.1+nx*1.4)
    const shade=(.07+.15*wave+.22*reflection+.26*white)*Math.exp(-u*u*.62)
              +(.05+.56*wave+.34*stripe+.36*arc)*Math.exp(-Math.pow((u-.6)/.33,2))
              +(.5+.18*stripe)*Math.exp(-Math.pow((u-.16)/.17,2))
              -(.10+.20*reflection)*Math.exp(-Math.pow((u-1.11)/.42,2))
              -.04*Math.exp(-Math.pow((u-2.6)/1.2,2))
    const rgb=shade>0?[250,253,255]:[14,27,42]
    rim.data[i]=rgb[0];rim.data[i+1]=rgb[1];rim.data[i+2]=rgb[2]
    rim.data[i+3]=255*Math.abs(shade)
  }
  let map=''
  if(normal){
    ctx.putImageData(normal,0,0)
    map=canvas.toDataURL()
  }
  ctx.putImageData(rim,0,0)
  return map
}

export function Optics({rimOnly=false}:{rimOnly?:boolean}){
  const edge=useRef<HTMLCanvasElement>(null)
  const refraction=useRef<SVGFEImageElement>(null)
  useLayoutEffect(()=>{
    const canvas=edge.current!,shell=canvas.parentElement!
    let timer=0
    const draw=()=>{
      const radius=parseFloat(getComputedStyle(shell).borderTopLeftRadius)
      const map=bevel(shell.offsetWidth,shell.offsetHeight,radius,canvas,!rimOnly)
      if(rimOnly)return
      refraction.current?.setAttribute('href',map)
      if(/Chrom(e|ium)|Edg\//.test(navigator.userAgent)&&CSS.supports('backdrop-filter','url(#crystal)')){
        shell.style.setProperty('--bend','url(#crystal)')
      }
    }
    const observer=new ResizeObserver(()=>{
      clearTimeout(timer)
      timer=window.setTimeout(draw,90)
    })
    observer.observe(shell)
    return ()=>{observer.disconnect();clearTimeout(timer)}
  },[rimOnly])
  return <>
    {!rimOnly&&<svg aria-hidden="true" className="crystalDefs" width="0" height="0"><defs>
      <filter id="crystal" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feImage ref={refraction} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="normal"/>
        <feDisplacementMap in="SourceGraphic" in2="normal" scale="92" xChannelSelector="R" yChannelSelector="G"/>
      </filter>
    </defs></svg>}
    <div aria-hidden="true" className="plate"/>
    <canvas aria-hidden="true" className="edge" ref={edge}/>
    <div aria-hidden="true" className="glare"/>
  </>
}

export function Pane({nav,header,children}:{nav:ReactNode,header:ReactNode,children:ReactNode}){
  const [big,expand]=useState(false)
  const [options,show]=useState<'prefs'|'help'>()
  const [frost,setFrost]=useState(12)
  const [clarity,setClarity]=useState(68)
  const [motion,move]=useState(true)
  const shell=useRef<HTMLDivElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const drag=useRef<{id:number,x:number,y:number,ox:number,oy:number}|null>(null)
  useLayoutEffect(()=>{
    if(options)dialog.current?.showModal()
  },[options])
  function centre(){
    if(shell.current)shell.current.style.translate='0px 0px'
    drag.current=null
  }
  useLayoutEffect(()=>{
    centre()
    window.addEventListener('resize',centre)
    return ()=>window.removeEventListener('resize',centre)
  },[big])
  function start(e:PointerEvent){
    if(big||e.button!==0||(e.target as Element).closest('button,input,textarea'))return
    const el=shell.current!,bounds=el.getBoundingClientRect()
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,ox:bounds.left,oy:bounds.top}
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function follow(e:PointerEvent){
    const el=shell.current!
    const d=drag.current
    if(d&&d.id===e.pointerId){
      const size=el.getBoundingClientRect()
      const cx=(el.parentElement!.clientWidth-size.width)/2,cy=(el.parentElement!.clientHeight-size.height)/2
      const x=Math.min(cx-4,Math.max(4-cx,d.ox+e.clientX-d.x-cx))
      const y=Math.min(cy-4,Math.max(4-cy,d.oy+e.clientY-d.y-cy))
      el.style.translate=x+'px '+y+'px'
    }
    if(!motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const r=el.getBoundingClientRect()
    el.style.setProperty('--mx',e.clientX-r.left+'px')
    el.style.setProperty('--my',e.clientY-r.top+'px')
  }
  const zoomLabel=big?'Свернуть окно':'Развернуть окно'
  return <div className="desk">
    <div ref={shell} data-testid="desktop-shell" style={{
        '--frost':frost+'px','--tint':Math.min(1,(100-clarity)/32),'--milk':Math.max(0,(68-clarity)/100)
      } as CSSProperties}
      className={'shell'+(big?' full':'')+(motion?'':' still')} onPointerMove={follow}
      onLostPointerCapture={e=>{if(drag.current?.id===e.pointerId)drag.current=null}}>
      <Optics/>
      <aside>{nav}
        <div className="tools">
          <button title="О прототипе" aria-label="О прототипе" onClick={()=>show('help')}><Info/></button>
          <button title="Настройки стекла" aria-label="Настройки стекла" onClick={()=>show('prefs')}><Settings2/></button>
          <button title={zoomLabel} aria-label={zoomLabel} aria-pressed={big} data-testid="zoom" onClick={()=>expand(!big)}>{big?<Minimize2/>:<Maximize2/>}</button>
        </div>
      </aside>
      <div className="surface">
        <header onPointerDown={start} onDoubleClick={e=>{if(!(e.target as Element).closest('button'))expand(!big)}}>{header}</header>
        {children}
      </div>
      {options&&<dialog ref={dialog} onClose={()=>show(undefined)} aria-labelledby="prefs-title" onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}>
        <div className="inside">
          <div className="row"><h2 id="prefs-title">{options==='prefs'?'Настройки стекла':'Пульс для студентов'}</h2>
            <button autoFocus className="round" aria-label="Закрыть" onClick={()=>dialog.current?.close()}><X/></button></div>
          {options==='prefs'?<>
            <label>Прозрачность <output>{clarity}%</output><input aria-label="Прозрачность" type="range" min="0" max="100" value={clarity} onChange={e=>setClarity(+e.target.value)}/></label>
            <label>Размытие фона <output>{frost} px</output><input aria-label="Размытие фона" type="range" min="0" max="35" value={frost} onChange={e=>setFrost(+e.target.value)}/></label>
            <label className="row">Анимации и блики<input type="checkbox" checked={motion} onChange={e=>move(e.target.checked)}/></label>
            <button className="pill" onClick={()=>{setFrost(12);setClarity(68);move(true);centre();expand(false);dialog.current?.close()}}>Вернуть исходный вид</button>
          </>:<>
            <p>Потяни окно за заголовок. Двойной щелчок разворачивает его или возвращает к обычному размеру.</p>
            <p>Это тест дизайна для ПК. Чат отвечает по готовым сценариям. Отклики никому не отправляются. Заметки, профиль и прогресс хранятся только в этом браузере.</p>
          </>}
        </div>
      </dialog>}
    </div>
  </div>
}
