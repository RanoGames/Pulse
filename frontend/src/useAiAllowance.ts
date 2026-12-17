import {useEffect,useState} from 'react'
import {studentHeaders} from './api'

export function useAiAllowance(active=true){
  const [left,setLeft]=useState<number>()
  useEffect(()=>{
    if(!active)return
    let revision=0
    const get=()=>{
      const read=++revision
      void fetch('/api/v1/ai/allowance',{headers:studentHeaders(),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})
        .then(async r=>r.ok?await r.json():undefined)
        .then(info=>{if(read===revision&&Number.isInteger(info?.remaining))setLeft(info.remaining)})
        .catch(()=>{})
    }
    const change=(e:Event)=>{revision++;setLeft((e as CustomEvent<number>).detail)}
    get()
    window.addEventListener('focus',get)
    window.addEventListener('pulse:ai-left',change)
    return ()=>{revision++;window.removeEventListener('focus',get);window.removeEventListener('pulse:ai-left',change)}
  },[active])
  return active?left:undefined
}
