import {lazy,Suspense,useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {ChevronRight} from 'lucide-react'
import {demoStudent} from './demoStudent'
import {usePlanetSeed} from './PlanetIdentity'
import {useRecordStudy} from './StudyStreak'
import {planetTone,planetColor} from './PlanetPalette'
import './LegacyCity.css'

const Rescue=lazy(()=>import('./CityGame'))
const updates='pulse:aurora'
const fallback=new Map<string,number>()
export const chapterCount=10

// Each local showcase URL has its own save, separate from the learner's world.
const query=new URLSearchParams(location.search)
const ride=location.hostname==='127.0.0.1'&&window.parent!==window&&query.get('design')==='plan'?query.get('ride'):null
const previewLevel=ride==='show'?chapterCount:ride==='next'?4:ride==='start'?0:undefined
const storage=()=>demoStudent||previewLevel!==undefined?sessionStorage:localStorage

function progress(key:string){
  let n=0
  try{n=Number(storage().getItem(key))}catch{/* Storage may be disabled. */}
  return Math.max(key.startsWith('pulse.preview.')?previewLevel??0:0,fallback.get(key)??0,Number.isInteger(n)&&n>=0&&n<=chapterCount?n:0)
}

function cityKey(tone:number,seed:string){
  const prefix=demoStudent?'pulse.demo.':'pulse.'
  return tone!==14?prefix+'aurora.career.v1.'+seed+'.'+tone:
    previewLevel!==undefined?'pulse.preview.aurora.v1.'+ride:prefix+'aurora.v1.'+seed
}
export function cityLevel(tone:number,seed:string){
  return tone?progress(cityKey(tone,seed)):0
}

// Local practice belongs to the same planet across the course and profile.
// It never changes signed plan progress, course results or the leaderboard.
export function useLegacyCity(track?:{id:string,title:string},profile=false){
  const seed=usePlanetSeed()
  const recordStudy=useRecordStudy()
  const tone=planetTone(track)
  const python=tone===14
  const key=cityKey(tone,seed)
  const [,refresh]=useState(0)
  const [playing,play]=useState('')
  const [focus,center]=useState(0)
  useEffect(()=>{
    const sync=()=>refresh(n=>n+1)
    window.addEventListener(updates,sync)
    window.addEventListener('storage',sync)
    return ()=>{
      window.removeEventListener(updates,sync)
      window.removeEventListener('storage',sync)
    }
  },[python,key])
  useEffect(()=>{play('');center(0)},[key])
  if(!track||!tone)return
  const explore=python?undefined:track.title
  const level=ride==='show'?chapterCount:progress(key)
  function finish(next:number){
    if(ride==='show')return
    const previous=progress(key)
    const value=Math.max(next,previous)
    fallback.set(key,value)
    try{storage().setItem(key,String(value))}catch{/* Keep progress in this tab. */}
    if(previewLevel===undefined)recordStudy(undefined,next>previous?{track:track!.id,kind:'city',id:next}:undefined)
    window.dispatchEvent(new Event(updates))
  }
  function entry(id='legacy-open'){
    return <button type="button" className="legacyEntry" data-testid={id} onClick={open}>
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill={python?'#132a48':planetColor(tone)}/>
        {!python&&<rect width="40" height="40" rx="12" fill="#041328" opacity=".35"/>}
        <path d="M21 13V6M29 17v-6" stroke="#6affe0"/>
        <circle cx="21" cy="6" r="1.5" fill="#ffd58d"/>
        <path d="M5 32V21l8-3v14m2 0V13l8-3v22m2 0V17l9 3v12" fill="#7ce7cd"/>
        <path d="M8 24h3m-3 4h3m7-12h3m-3 4h3m-3 4h3m7-2h3m-3 4h3" stroke="#193357" strokeWidth="2"/>
      </svg>
      {python?<span><strong>Спасение легаси</strong><small>{level===chapterCount?'Аврора восстановлена':'Аврора · '+level+' из '+chapterCount+' заданий'}</small></span>:
        <span><strong>{level===chapterCount?'Моя мастерская':level?'Продолжить игру':'Играть в Аврору'}</strong><small>Аврора · {level} из {chapterCount} заданий</small></span>}
      <ChevronRight size={18}/>
    </button>
  }
  function open(){play(key)}
  return {
    marker:{level,open,focus},
    entry,level,explore,
    game:playing===key&&createPortal(<Suspense fallback={null}><Rescue key={key} seed={seed} profile={profile} level={level} tone={tone} explore={explore} journalKey={key+'.log'} temporary={demoStudent||previewLevel!==undefined} demoRide={ride==='show'}
      finish={finish} close={()=>{play('');center(n=>n+1)}}/></Suspense>,document.body)
  }
}
