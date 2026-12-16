import {useLayoutEffect,useRef,useState,type RefObject} from 'react'
import {Pause,Play,Search,X} from 'lucide-react'
import {solarScene} from './ChatSolar'
import type {Track} from './api'
import {roleTitle} from './Insight'
import {planetTone} from './PlanetPalette'
import {usePlanetSeed} from './PlanetIdentity'
import {planetFlight,returnToOrbit,type PlanetFlight,type PlanetReturn} from './PlanetArrival'
import {FitBadge,type FitScores} from './DirectionFit'
import './DirectionSky.css'

export const normalize=(value:string)=>value.toLowerCase().replaceAll('ё','е').trim().replace(/\s+/g,' ')
  .replace(/п[аи]тон/g,'python').replace(/пайтон/g,'python')
export function findDirections(tracks:Track[],query:string){
  const text=normalize(query)
  if(!text)return tracks
  const contains=(s:string)=>normalize(s).includes(text)
  const exact=tracks.filter(t=>normalize(t.title)===text)
  if(exact.length)return exact
  const named=tracks.filter(t=>contains(t.title)||contains(t.school_area??''))
  return named.length?named:tracks.filter(t=>t.skills.some(skill=>contains(skill.name)))
}

type Props={
  mode:'paths'|'profile',tracks:Track[],current?:string,query:string,search:(text:string)=>void,
  open:(t:Track,flight:PlanetFlight)=>void,disabled?:boolean,scores:FitScores,returnTrip?:RefObject<PlanetReturn|undefined>
}
export default function DirectionSky({tracks,current,mode,query,search,open,disabled,scores,returnTrip}:Props){
  const seed=usePlanetSeed()
  const canvas=useRef<HTMLCanvasElement>(null)
  const buttons=useRef(new Map<string,HTMLButtonElement>())
  const system=useRef<ReturnType<typeof solarScene>|null>(null)
  const tooltip=useRef<HTMLSpanElement>(null)
  const timer=useRef(0)
  const press=useRef<{x:number,y:number,held:boolean}|undefined>(undefined)
  const [paused,pause]=useState(false)
  const [pointed,point]=useState('')
  const [holding,hold]=useState(false)
  const matches=findDirections(tracks,query)
  const active=matches.find(t=>t.id===pointed)
  const ids=matches.map(t=>t.id).join(',')
  const input=useRef<HTMLInputElement>(null)
  const study=mode==='paths'
  function clear(){
    window.clearTimeout(timer.current)
    press.current=undefined
    hold(false)
    point('')
  }
  useLayoutEffect(()=>{
    const view=solarScene(canvas.current!,true,true,returnTrip?.current?.sky)
    system.current=view
    return ()=>{window.clearTimeout(timer.current);view.dispose();system.current=null}
  },[])
  useLayoutEffect(()=>{
    clear()
    const scene=system.current!
    scene.select(matches.map(t=>({id:t.id,tone:planetTone(t),targetNode:buttons.current.get(t.id)})),seed)
    if(!returnTrip?.current)return
    const trip=returnTrip.current
    returnTrip.current=undefined
    const button=buttons.current.get(trip.id)
    if(trip.sky?.paused)pause(true)
    if(!button)return
    const pane=button.closest('.cbContent')
    if(pane)pane.scrollTop=0
    if(button.closest('.cbPage'))window.scrollTo({top:0,behavior:'instant'})
    return returnToOrbit(trip,button,seed,scene.returning)
  },[ids,seed])
  useLayoutEffect(()=>{system.current?.pause(paused,!ids||!!disabled)},[paused,ids,disabled])
  useLayoutEffect(()=>{
    system.current?.highlight(active?.id??'',tooltip.current,holding||!!active)
  },[active,holding])
  const pauseLabel=paused?'Продолжить вращение':'Приостановить вращение'
  return <section className="directionSky" data-testid={mode+'-system'} aria-label="Планеты направлений">
    <div className="skySearch">
      <Search size={18} aria-hidden/>
      <input ref={input} type="search" autoComplete="off" placeholder="Найти направление" aria-label="Поиск по моим направлениям"
        value={query} data-testid={mode+'-search'} onChange={e=>search(e.target.value)}
        onKeyDown={event=>{
          if(event.key==='Escape'&&query){event.preventDefault();search('')}
          if(event.key==='Enter'&&matches.length===1){event.preventDefault();buttons.current.get(matches[0].id)?.click()}
        }}/>
      {query&&<button type="button" aria-label="Очистить поиск" onClick={()=>{search('');input.current?.focus()}}><X size={18}/></button>}
    </div>
    <div className="skyPanel">
      <div className="aiSolar wide directionOrbits" data-testid={mode+'-solar'} data-count={matches.length}
        data-orbits={matches.length>20?3:matches.length>8?2:1} hidden={!matches.length}>
        <canvas aria-hidden ref={canvas}/>
        {matches.map(t=><button type="button" key={t.id} className="skyTarget" disabled={disabled}
          ref={node=>{if(node)buttons.current.set(t.id,node);else buttons.current.delete(t.id)}}
          aria-label={roleTitle(t,tracks)} data-direction={t.id} data-testid={study?'switch-track':'profile-track'}
          aria-current={current===t.id?'true':undefined}
          onPointerEnter={e=>{if(e.pointerType==='mouse')point(t.id)}}
          onPointerLeave={e=>{if(e.pointerType==='mouse')clear()}}
          onPointerDown={e=>{
            if(!e.isPrimary||e.button!==0)return
            window.clearTimeout(timer.current)
            press.current={x:e.clientX,y:e.clientY,held:false}
            hold(true)
            if(e.pointerType!=='mouse'){
              point('')
              timer.current=window.setTimeout(()=>{if(press.current){press.current.held=true;point(t.id)}},430)
            }
          }}
          onPointerMove={e=>{
            const start=press.current
            if(start&&Math.hypot(start.x-e.clientX,start.y-e.clientY)>10){window.clearTimeout(timer.current);start.held=true;point('')}
          }}
          onPointerUp={e=>{
            window.clearTimeout(timer.current)
            hold(false)
            if(e.pointerType!=='mouse'&&press.current?.held)timer.current=window.setTimeout(clear,1600)
          }}
          onPointerCancel={clear} onContextMenu={e=>e.preventDefault()}
          onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))point(t.id)}} onBlur={clear}
          onClick={e=>{
            if(e.detail&&press.current?.held)return
            const flight=planetFlight(e.currentTarget)
            if(!study)flight.sky=system.current?.snapshot()
            clear()
            open(t,flight)
          }}/>)}
        {active&&<span className="aiPlanetName" ref={tooltip} data-testid={mode+'-hint'}>{roleTitle(active,tracks)}<FitBadge score={scores?.[active.id]}/></span>}
        <button className="aiSolarPause" type="button" aria-label={pauseLabel} title={pauseLabel}
          onClick={()=>pause(v=>!v)}>{paused?<Play size={16}/>:<Pause size={16}/>}</button>
      </div>
      <div className="skyCaption" role="status">
        {!matches.length?<><strong>Среди твоих направлений совпадений нет</strong><button type="button" onClick={()=>search('')}>Показать все планеты</button></>:
          matches.length===1?<strong>{roleTitle(matches[0],tracks)}<FitBadge score={scores?.[matches[0].id]}/></strong>:
          study?'Нажми на планету, чтобы открыть план':'Выбери планету, чтобы увидеть достижения'}
      </div>
    </div>
  </section>
}
