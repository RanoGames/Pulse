import {useEffect,useSyncExternalStore,type ReactNode} from 'react'
import {request,session} from './Cabinet'
import {isAccountPlanet,usePlanetSeed} from './PlanetIdentity'
import {earnedEvent,loadStreak,previewKey,saveStreak,StreakOwner} from './StudyStreak'
import {mergeStreaks,type StreakLog} from './streak'

const design=new URLSearchParams(location.search).get('design')
function subscribe(notify:()=>void){
  window.addEventListener('pulse:progress-changed',notify)
  return ()=>window.removeEventListener('pulse:progress-changed',notify)
}

export default function StreakProvider({enabled,children}:{enabled:boolean,children:ReactNode}){
  const seed=usePlanetSeed()
  const preview=design==='plan'&&location.hostname==='127.0.0.1'
  const key=preview?previewKey:enabled&&!design&&seed?'pulse.streak.v1.'+seed:''
  const token=useSyncExternalStore(subscribe,()=>key&&key!==previewKey&&isAccountPlanet(seed)?session():'')
  useEffect(()=>{
    if(!token)return
    let active=true
    async function sync(){
      if(token!==session()||!isAccountPlanet(seed))return
      try{
        const remote=await request<StreakLog>('/streak',token,{planet_seed:seed,...loadStreak(key)})
        if(!active||token!==session()||!isAccountPlanet(seed))return
        // A second exercise may have finished while the request was in flight.
        const local=loadStreak(key)
        const merged=mergeStreaks(local,remote)
        if(merged.days.length!==local.days.length||merged.steps.length!==local.steps.length)saveStreak(key,merged)
      }catch{/* Retry from the local calendar after reconnecting. */}
    }
    function resume(){if(!document.hidden)void sync()}
    void sync()
    window.addEventListener(earnedEvent,sync)
    window.addEventListener('online',sync)
    document.addEventListener('visibilitychange',resume)
    return ()=>{
      active=false
      window.removeEventListener(earnedEvent,sync)
      window.removeEventListener('online',sync)
      document.removeEventListener('visibilitychange',resume)
    }
  },[token,key,seed])
  return <StreakOwner.Provider value={key}>{children}</StreakOwner.Provider>
}
