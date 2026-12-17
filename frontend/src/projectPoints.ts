import {useEffect,useState,useSyncExternalStore} from 'react'
import {request,session} from './Cabinet'
import type {PortfolioState} from './Portfolio'

// Count the signed reviews returned by the private portfolio, never previews,
// public profile items, or increments from a previous visit.
export function projectPoints({items}:PortfolioState){
  const seen=new Set<string>()
  let total=0
  for(const {url,review} of items){
    const value=review?.points
    if(!value||review?.control_verified!==true||review.fork||!Number.isInteger(value)||value<1||value>5)continue
    const repo=url.toLowerCase().replace(/\/$/,'').replace(/\.git$/,'')
    if(!/^https:\/\/(github\.com|gitlab\.com|gitverse\.ru)\/[^/?#]+\/[^/?#]+$/.test(repo)||seen.has(repo))continue
    seen.add(repo)
    total+=value
  }
  return total
}

const changed='pulse:portfolio-changed'
function channel(){
  try{return new BroadcastChannel(changed)}catch{return null}
}
export function portfolioChanged(){
  window.dispatchEvent(new Event(changed))
  // Only signal invalidation. Every tab reads its own authenticated portfolio.
  const bus=channel()
  bus?.postMessage(null)
  bus?.close()
}
function subscribe(notify:()=>void){
  window.addEventListener('pulse:progress-changed',notify)
  return ()=>window.removeEventListener('pulse:progress-changed',notify)
}

const noProjects={points:0,count:0}
type ProjectSummary={points:number,count:number}

export function useProjectSummary(enabled:boolean){
  const key=useSyncExternalStore(subscribe,session)
  const [result,set]=useState<{owner:string,summary:ProjectSummary|null}>()
  useEffect(()=>{
    if(!enabled||!key){set(undefined);return}
    let revision=0
    async function load(){
      const current=++revision
      const summary=await request<PortfolioState>('/portfolio',key).then(portfolio=>({
        points:projectPoints(portfolio),
        count:portfolio.items.filter(item=>item.kind==='Проект').length
      })).catch(()=>null)
      if(current===revision&&key===session())set({owner:key,summary})
    }
    const refresh=()=>{set(undefined);void load()}
    const onVisible=()=>{if(!document.hidden)void load()}
    const bus=channel()
    bus?.addEventListener('message',refresh)
    window.addEventListener(changed,refresh)
    document.addEventListener('visibilitychange',onVisible)
    void load()
    return ()=>{
      revision++
      bus?.close()
      window.removeEventListener(changed,refresh)
      document.removeEventListener('visibilitychange',onVisible)
    }
  },[enabled,key])
  return !enabled||!key?noProjects:result?.owner===key?result.summary:undefined
}

export function useProjectPoints(enabled:boolean){
  const summary=useProjectSummary(enabled)
  return summary==null?summary:summary.points
}
