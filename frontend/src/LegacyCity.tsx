import {lazy,Suspense,useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {ChevronRight} from 'lucide-react'
import {session} from './cabinetClient'
import {confirmedGame,retryGame,solutionLog,submitMission,useAccountGame} from './gameSync'
import {usePlanetSeed} from './PlanetIdentity'
import {useRecordStudy} from './StudyStreak'
import {planetTone,planetColor} from './PlanetPalette'
import {advanceGuestCity,chapterCount,cityChange,cityKey,guestLevel,previewLevel,ride} from './gameStorage'
import './LegacyCity.css'

const Rescue=lazy(()=>import('./CityGame'))
export {chapterCount}

export function useLegacyCity(track?:{id:string,title:string},profile=false){
  const seed=usePlanetSeed()
  const login=session()
  const account=useAccountGame()
  const recordStudy=useRecordStudy()
  const tone=planetTone(track)
  const python=tone===14
  const key=cityKey(tone,seed)
  const [,refresh]=useState(0)
  const [playing,play]=useState<{key:string,login:string}>()
  const [focus,center]=useState(0)
  useEffect(()=>{
    const sync=()=>refresh(n=>n+1)
    window.addEventListener(cityChange,sync)
    return ()=>window.removeEventListener(cityChange,sync)
  },[])
  useEffect(()=>{play(undefined);center(0)},[key,login])
  if(!track||!tone)return
  const explore=python?undefined:track.title
  const snapshot=account?confirmedGame(seed):undefined
  const level=account?snapshot?.cities[tone]??0:ride==='show'?chapterCount:guestLevel(tone,seed)
  const ready=!account||!!snapshot
  const active=playing?.key===key&&playing.login===login
  function finish(next:number,answers:string[],ownText?:string){
    if(login!==session())throw Error('Кабинет изменился. Открой игру заново.')
    if(account)return submitMission(seed,String(tone),next,answers,ownText)
    if(ride==='show')return
    if(!advanceGuestCity(tone,seed,next))return
    if(previewLevel===undefined)recordStudy(undefined,{track:track!.id,kind:'city',id:next})
    window.dispatchEvent(new Event(cityChange))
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
      {!ready?<span><strong>Аврора</strong><small>{active?'Ждём ответ сервера. Нажми, чтобы повторить.':'Загрузить прогресс игры'}</small></span>:
        python?<span><strong>Спасение легаси</strong><small>{level===chapterCount?'Аврора восстановлена':'Аврора · '+level+' из '+chapterCount+' заданий'}</small></span>:
        <span><strong>{level===chapterCount?'Моя мастерская':level?'Продолжить игру':'Играть в Аврору'}</strong><small>Аврора · {level} из {chapterCount} заданий</small></span>}
      <ChevronRight size={18}/>
    </button>
  }
  function open(){
    play({key,login})
    if(!ready)retryGame(seed)
  }
  return {
    marker:{level,open,focus},
    entry,level,explore,
    game:active&&ready&&createPortal(<Suspense fallback={null}><Rescue key={key} seed={seed} profile={profile} level={level} tone={tone} explore={explore} journalKey={key+'.log'} demoRide={!account&&ride==='show'}
      confirmedLog={account?()=>login===session()?solutionLog(seed,String(tone)):[]:undefined}
      finish={finish} close={()=>{play(undefined);center(n=>n+1)}}/></Suspense>,document.body)
  }
}
