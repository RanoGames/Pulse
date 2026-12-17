import {demoStudent,demoHeaders,partnerSuffix} from './demoStudent'
import {embeddedStudent} from './StudentStorage'
import {startedIds} from './Pathways'
import type {Journey} from './api'

const path='/api/v1/cabinet'
const keyName=demoStudent?'pulse.demo.cabinet.session':'pulse.cabinet.session'+partnerSuffix
export const clearEvent='pulse:cabinet-clear'
export async function request<T>(route:string,key:string,data?:unknown,method=data?'POST':'GET'):Promise<T>{
 const writing=['/repositories/review','/hr/review','/hr/catalog/draft'].includes(route)
 const res=await fetch(path+route,{method,signal:AbortSignal.timeout(writing?78000:15000),cache:'no-store',redirect:'error',
   headers:{...demoHeaders(),...(data?{'Content-Type':'application/json'}:{}),...(key?{Authorization:'Bearer '+key}:{})},
   body:data?JSON.stringify(data):undefined})
 if(res.headers.has('X-Pulse-AI-Remaining'))window.dispatchEvent(new CustomEvent('pulse:ai-left',{detail:Number(res.headers.get('X-Pulse-AI-Remaining'))}))
 const obj=await res.json().catch(()=>null)
 if(!res.ok||!obj)throw Object.assign(new Error(typeof obj?.detail==='string'?obj.detail:'Не удалось получить данные. Попробуй ещё раз.'),{status:res.status})
 if(route==='/versions'&&key===session()&&obj.login&&data)
   window.dispatchEvent(new CustomEvent('pulse:map-saved',{detail:{version:obj.version,journey:(data as {journey:Journey}).journey}}))
 return obj
}
let volatileKey=''
export function session(){
 if(embeddedStudent)return ''
 try{return sessionStorage.getItem(keyName)??volatileKey}catch{return volatileKey}
}
export function remember(key:string){
 if(embeddedStudent)return
 volatileKey=key
 try{if(key)sessionStorage.setItem(keyName,key);else sessionStorage.removeItem(keyName)}catch{/* Restricted embeds keep the key only in memory. */}
  window.dispatchEvent(new Event('pulse:progress-changed'))
}
export function clearCabinetSession(){
 remember('')
 window.dispatchEvent(new Event(clearEvent))
}
export function payload(j:Journey){
 const admission=j.admission&&Object.fromEntries(Object.entries(j.admission)
    .filter(([id])=>j.plan.tracks.some(t=>t.id===id&&t.school_area)))
 return {plan:j.plan,selected:j.selected,done:j.done,played:j.played,admission,started:startedIds(j),
   job_status:j.job_status,job_since:j.job_since,experience_months:j.experience_months}
}
