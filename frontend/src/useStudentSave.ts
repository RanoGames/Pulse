import {useEffect,useState} from 'react'
import {enter,flushMap,forget,isUnauthorized,queueMap,remoteMap,student} from './studentSession'
import type {Journey,Session} from './api'

export function useRemoteMap(local:Session,enabled:boolean,apply:(next:Session)=>void){
  useEffect(()=>{
    if(!enabled)return
    let active=true
    const sync=(event:Event)=>{
      const {version}=(event as CustomEvent<{version:number}>).detail
      void remoteMap(version,local,()=>active).then(next=>{
        if(!active||!next)return
        apply(next)
        window.dispatchEvent(new Event('pulse:progress-changed'))
        window.dispatchEvent(new Event('pulse:career-refresh'))
      }).catch(e=>{
        if(active&&isUnauthorized(e)){forget();enter('#login')}
        // A newer revision or a restored connection will retry on the next poll.
      })
    }
    window.addEventListener('pulse:game-version',sync)
    return ()=>{active=false;window.removeEventListener('pulse:game-version',sync)}
  },[local,enabled,apply])
}

export function useStudentSave(journey?:Journey){
  const [message,setMessage]=useState('')
  useEffect(()=>{
    if(!student||!journey?.selected||student.share)return
    if(journey.plan.portrait?.minor&&!(student.minor&&student.guardian)){
      setMessage('Карта остаётся в этой вкладке. Для сохранения нужно согласие законного представителя.')
      return
    }
    queueMap(journey)
    let live=true
    const saved=()=>{if(live)setMessage('')}
    const sync=()=>void flushMap().then(saved).catch(e=>{
      if(!live)return
      if(isUnauthorized(e)){forget();enter('#login');return}
      setMessage(e instanceof Error&&e.name==='Error'?e.message:'Не удалось сохранить карту. Проверь подключение.')
    })
    const timer=window.setTimeout(sync,350)
    const hide=()=>{if(document.hidden)sync()}
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('online',sync)
    window.addEventListener('pulse:map-saved',saved)
    return ()=>{
      live=false
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('online',sync)
      window.removeEventListener('pulse:map-saved',saved)
    }
  },[journey])
  return message
}
