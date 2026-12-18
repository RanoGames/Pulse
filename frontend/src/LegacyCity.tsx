import {lazy,Suspense,useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {ChevronRight} from 'lucide-react'
import {demoStudent} from './demoStudent'
import {usePlanetSeed} from './PlanetIdentity'
import {useRecordStudy} from './StudyStreak'
import {planetTone,planetColor} from './PlanetPalette'
import {advanceCity,chapterCount,cityChange,cityKey,cityLevel,gameDirty,previewLevel,ride} from './gameStorage'
import './LegacyCity.css'

const Rescue=lazy(()=>import('./CityGame'))
export {chapterCount,cityLevel}

// Only locally completed missions earn study credit. A remote advance
// refreshes the world and unlocks tasks without replaying that event.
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
    window.addEventListener(cityChange,sync)
    window.addEventListener('storage',sync)
    return ()=>{
      window.removeEventListener(cityChange,sync)
      window.removeEventListener('storage',sync)
    }
  },[python,key])
  useEffect(()=>{play('');center(0)},[key])
  if(!track||!tone)return
  const explore=python?undefined:track.title
  const level=ride==='show'?chapterCount:cityLevel(tone,seed)
  function finish(next:number){
    if(ride==='show')return
    const advanced=advanceCity(tone,seed,next)
    if(previewLevel===undefined)recordStudy(undefined,advanced?{track:track!.id,kind:'city',id:next}:undefined)
    window.dispatchEvent(new Event(cityChange))
    if(!demoStudent&&previewLevel===undefined)window.dispatchEvent(new CustomEvent(gameDirty,{
      detail:advanced?{track:String(tone),kind:'city',id:next}:undefined
    }))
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
