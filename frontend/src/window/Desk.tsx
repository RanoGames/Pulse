import {useLayoutEffect,useRef,useState,type CSSProperties,type PointerEvent} from 'react'
import {createRoot} from 'react-dom/client'
import {Blend,Maximize2,Minimize2,PanelsTopLeft,X,RotateCcw,Layers,Layers2} from 'lucide-react'
import '@fontsource-variable/onest'
import App from '../App'
import '../styles.css'
import '../career.css'
import '../Mentor.css'
import '../gallery.css'
import '../road.css'
import '../monument.css'
import '../clarity.css'
import '../onboarding-fixes.css'
import '../Welcome.css'
import '../Insight.css'
import '../Focus.css'
import '../Orbit.css'
import '../PhoneNav.css'
import '../ChatPanel.css'
import '../LiquidGlass.css'
import {Optics} from '../crystal/Pane'
import './window.css'
import {attachFlow} from './flow'
import {attachLenses} from './lenses'
import './clear.css'

const app=<App embedded={false}/>
const root=document.documentElement
const quiet=()=>root.matches('[data-contrast],[data-still],[data-window-still]')||matchMedia('(prefers-reduced-motion: reduce)').matches
const clearPreview=location.pathname==='/clear.html'
const defaults={clarity:68,frost:12,animate:true,panels:80}
const key=clearPreview?'pulse.window.clear.v2':'pulse.window.style.v1'
const sharedUrl=new URL(location.href)
const preset=clearPreview?sharedUrl.searchParams.get('panels'):null
const hasPreset=preset!==null&&/^(?:100|[1-9]?\d)$/.test(preset)
function readStyle(){
  try{
    const saved=localStorage.getItem(key)
    // Keep window and motion preferences from the 80/90 comparison, but
    // start the accepted design at 80% even if the last test was at 90%.
    const v=JSON.parse(saved??(clearPreview?localStorage.getItem('pulse.window.clear.v1'):null)??'null')
    if(v&&Number.isInteger(v.clarity)&&v.clarity>=0&&v.clarity<=100&&Number.isInteger(v.frost)&&v.frost>=0&&v.frost<=35&&typeof v.animate==='boolean'){
      const panels=saved&&Number.isInteger(v.panels)&&v.panels>=0&&v.panels<=100?v.panels:defaults.panels
      return {...v,panels} as typeof defaults
    }
  }catch{/* Blocked storage. */}
  return defaults
}

function Desk(){
  const [big,expand]=useState(false)
  const [clear,chooseClear]=useState(clearPreview)
  const [style,adjust]=useState(()=>{
    const saved=readStyle()
    return hasPreset?{...saved,panels:Number(preset)}:saved
  })
  const shell=useRef<HTMLDivElement>(null)
  const surface=useRef<HTMLDivElement>(null)
  const settings=useRef<HTMLDivElement>(null)
  const old=useRef<DOMRect|null>(null)
  const flight=useRef<Animation|null>(null)
  const drag=useRef<{id:number,x:number,y:number,ox:number,oy:number}|null>(null)
  useLayoutEffect(()=>{
    // Apply a shared comparison link once. Subsequent reloads respect the slider.
    if(hasPreset){
      sharedUrl.searchParams.delete('panels')
      history.replaceState(history.state,'',sharedUrl)
    }
    if(clearPreview)return attachLenses(surface.current!)
  },[])
  function centre(){
    if(shell.current)shell.current.style.translate='none'
    drag.current=null
  }
  function zoom(){
    old.current=shell.current!.getBoundingClientRect()
    settings.current?.hidePopover?.()
    expand(!big)
  }
  useLayoutEffect(()=>{
    root.toggleAttribute('data-window-still',!style.animate)
    try{localStorage.setItem(key,JSON.stringify(style))}catch{/* Optional preference. */}
  },[style])
  useLayoutEffect(()=>{
    const el=shell.current!,before=old.current
    old.current=null
    flight.current?.cancel()
    centre()
    if(quiet())return
    const box=el.getBoundingClientRect()
    const transform=before
      ? 'translate('+(before.left-box.left)+'px,'+(before.top-box.top)+'px) scale('+(before.width/box.width)+','+(before.height/box.height)+')'
      : 'translateY(17px) scale(.972)'
    const origin=before?'0 0':'50% 50%'
    flight.current=el.animate([
      {transform,transformOrigin:origin,opacity:before?1:0},
      {transform:'none',transformOrigin:origin,opacity:1}
    ],{duration:before?200:230,easing:'cubic-bezier(.18,.86,.21,1)'})
  },[big])
  useLayoutEffect(()=>{
    const el=shell.current!
    const stop=attachFlow(surface.current!)
    window.addEventListener('resize',centre)
    // Only the small highlight moves. Inherited CSS variables on the frame
    // previously invalidated the style of every card on each pointer event.
    const shine=el.querySelector<HTMLElement>('.windowShine i')!
    let tick=0,x=0,y=0
    const reflect=()=>{
      tick=0
      const box=el.getBoundingClientRect()
      shine.style.transform='translate3d('+(x-box.left)+'px,'+(y-box.top)+'px,0)'
    }
    function clear(){
      cancelAnimationFrame(tick)
      tick=0
      shine.style.transform=''
    }
    const follow=(event:globalThis.PointerEvent)=>{
      if(quiet())return
      x=event.clientX
      y=event.clientY
      if(!tick)tick=requestAnimationFrame(reflect)
    }
    el.addEventListener('pointermove',follow,{passive:true})
    el.addEventListener('pointerleave',clear)
    return ()=>{
      stop()
      cancelAnimationFrame(tick)
      window.removeEventListener('resize',centre)
      el.removeEventListener('pointermove',follow)
      el.removeEventListener('pointerleave',clear)
      clear()
    }
  },[])
  const titleBar=(el:EventTarget)=>el instanceof Element&&el.closest('.gHeader')&&!el.closest('button,a,input,select,textarea,nav,dialog')
  function start(e:PointerEvent<HTMLDivElement>){
    if(big||e.button!==0||!titleBar(e.target))return
    const box=e.currentTarget.getBoundingClientRect()
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,ox:box.left,oy:box.top}
    // Keep the click target inside the title bar. Capturing on the outer frame
    // also retargets a double-click and would swallow the zoom gesture.
    ;(e.target as Element).closest('.gHeader')!.setPointerCapture(e.pointerId)
  }
  function move(e:PointerEvent<HTMLDivElement>){
    const d=drag.current
    if(!d||d.id!==e.pointerId)return
    const el=e.currentTarget
    const cx=(innerWidth-el.offsetWidth)/2,cy=(innerHeight-el.offsetHeight)/2
    const x=Math.min(cx-5,Math.max(5-cx,d.ox+e.clientX-d.x-cx))
    const y=Math.min(cy-5,Math.max(5-cy,d.oy+e.clientY-d.y-cy))
    el.style.translate=x+'px '+y+'px'
  }

  const zoomLabel=big?'Свернуть окно':'Развернуть окно'
  const compareLabel=clear?'Показать прежнее стекло':'Вернуть прозрачное стекло'
  return <div className="windowDesk">
    <div data-testid="window-frame" ref={shell} className={'windowFrame'+(big?' expanded':'')}
      data-clear={clear?'':undefined}
      style={{'--frost':style.frost+'px','--tint':Math.min(1,(100-style.clarity)/32),'--milk':Math.max(0,(68-style.clarity)/100),'--panel-ink':(100-style.panels)/100} as CSSProperties}
      onPointerDown={start} onPointerMove={move}
      onDoubleClick={e=>{if(titleBar(e.target))zoom()}}
      onLostPointerCapture={e=>{if(drag.current?.id===e.pointerId)drag.current=null}}>
      <Optics rimOnly/>
      <div aria-hidden="true" className="windowShine"><i/></div>
      <div className="windowSurface" ref={surface}>{app}</div>
      <div className="windowControls">
        {clearPreview?<button data-testid="compare-glass" title={compareLabel} aria-label={compareLabel} onClick={()=>chooseClear(!clear)}>
          {clear?<Layers size={19}/>:<Layers2 size={19}/>}
        </button>:<a href="/dashboard" target="_blank" rel="noopener" aria-label="Открыть первый вариант в новой вкладке" title="Первый вариант · Дашборд"><PanelsTopLeft size={18}/></a>}
        <button popoverTarget="glassPrefs" aria-label="Настроить стекло" title="Настроить стекло" data-testid="window-settings"><Blend size={20}/></button>
        <button aria-pressed={big} onClick={zoom} data-testid="window-zoom" aria-label={zoomLabel} title={zoomLabel}>
          {big?<Minimize2 size={18}/>:<Maximize2 size={18}/>}
        </button>
      </div>
      <div id="glassPrefs" popover="auto" ref={settings} aria-label="Настройки стекла">
        <div><h2>Стекло</h2><button aria-label="Закрыть" onClick={()=>settings.current?.hidePopover()}><X size={20}/></button></div>
        {clearPreview&&<label>Прозрачность карточек<output>{style.panels}%</output>
          <input type="range" min="0" max="100" aria-label="Прозрачность карточек" data-testid="panel-clarity" value={style.panels}
            onChange={e=>{chooseClear(true);adjust({...style,panels:+e.target.value})}}/></label>}
        <label>{clearPreview?'Прозрачность окна':'Прозрачность'}<output>{style.clarity}%</output>
          <input type="range" min="0" max="100" aria-label="Прозрачность" value={style.clarity} onChange={e=>adjust({...style,clarity:+e.target.value})}/></label>
        <label>Размытие<output>{style.frost} px</output>
          <input type="range" min="0" max="35" aria-label="Размытие" value={style.frost} onChange={e=>adjust({...style,frost:+e.target.value})}/></label>
        <label>Анимации и блики<input type="checkbox" checked={style.animate} onChange={e=>adjust({...style,animate:e.target.checked})}/></label>
        <button className="restorePane" onClick={()=>{chooseClear(clearPreview);adjust(defaults);if(big)zoom();else centre();settings.current?.hidePopover()}}><RotateCcw size={15}/>Вернуть исходный вид</button>
      </div>
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<Desk/>)
