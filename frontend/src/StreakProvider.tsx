import {useEffect,useState,useSyncExternalStore,type ReactNode} from 'react'
import {request,session} from './cabinetClient'
import {registered} from './studentSession'
import {earnedEvent,previewKey,StreakOwner} from './StudyStreak'
import type {StreakSnapshot} from './streak'

const preview=location.hostname==='127.0.0.1'&&new URLSearchParams(location.search).get('design')==='plan'
function subscribe(notify:()=>void){
  window.addEventListener('pulse:progress-changed',notify)
  return ()=>window.removeEventListener('pulse:progress-changed',notify)
}

export default function StreakProvider({enabled,children}:{enabled:boolean,children:ReactNode}){
  const login=useSyncExternalStore(subscribe,session)
  const token=enabled&&!preview&&registered(login)?login:''
  const [confirmed,save]=useState<{token:string,data:StreakSnapshot}>()
  useEffect(()=>{
    if(!token){save(undefined);return}
    let active=true,running=false,queued=false
    let refresh:number,settle:number,midnight:number
    const here=()=>active&&session()===token
    async function sync(){
      if(!here())return
      if(running){queued=true;return}
      running=true
      try{
        const data=await request<StreakSnapshot>('/streak',token)
        if(!here())return
        if(data.earned)window.clearTimeout(settle)
        save({token,data})
      }catch(error){
        // Keep only this session's last confirmed result if offline.
        if(here()&&error instanceof Error&&'status' in error&&[401,403].includes(Number(error.status)))save(undefined)
      }finally{
        running=false
        if(queued&&here()){queued=false;afterSave()}
      }
    }
    function afterSave(){
      window.clearTimeout(refresh)
      refresh=window.setTimeout(sync,80)
    }
    function resume(){if(!document.hidden)afterSave()}
    function afterActivity(){
      // The exercise itself grants no credit here. A successful map or game
      // save triggers a read below. Recheck once if a save was already in flight.
      window.clearTimeout(settle)
      settle=window.setTimeout(sync,1500)
    }
    function schedule(){
      // The clock is only a wake-up hint. The server supplies the actual day.
      const delay=86400000-(Date.now()+5*3600000)%86400000
      midnight=window.setTimeout(()=>{resume();schedule()},delay+500)
    }
    void sync()
    schedule()
    window.addEventListener(earnedEvent,afterActivity)
    window.addEventListener('pulse:map-saved',afterSave)
    window.addEventListener('pulse:game-version',afterSave)
    window.addEventListener('focus',resume)
    window.addEventListener('online',resume)
    document.addEventListener('visibilitychange',resume)
    return ()=>{
      active=false
      window.clearTimeout(refresh)
      window.clearTimeout(settle)
      window.clearTimeout(midnight)
      window.removeEventListener(earnedEvent,afterActivity)
      window.removeEventListener('pulse:map-saved',afterSave)
      window.removeEventListener('pulse:game-version',afterSave)
      window.removeEventListener('focus',resume)
      window.removeEventListener('online',resume)
      document.removeEventListener('visibilitychange',resume)
    }
  },[token])
  const value=preview?previewKey:token&&confirmed?.token===token?confirmed.data:undefined
  return <StreakOwner.Provider value={value}>{children}</StreakOwner.Provider>
}
