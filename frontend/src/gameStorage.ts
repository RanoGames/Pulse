import {demoStudent} from './demoStudent'

// Keep the original keys so an existing guest world survives signup. Demos
// and preview rides never take part in account synchronization.
export const cityChange='pulse:aurora'
export const gameDirty='pulse:game-dirty'
export const chapterCount=10
const query=new URLSearchParams(location.search)
export const ride=location.hostname==='127.0.0.1'&&window.parent!==window&&query.get('design')==='plan'?query.get('ride'):null
export const previewLevel=ride==='show'?chapterCount:ride==='next'?4:ride==='start'?0:undefined
const storage=()=>demoStudent||previewLevel!==undefined?sessionStorage:localStorage
const fallback=new Map<string,number>()
const logCache=new Map<string,string[]>()

export function cityKey(tone:number,seed:string){
  const prefix=demoStudent?'pulse.demo.':'pulse.'
  return tone!==14?prefix+'aurora.career.v1.'+seed+'.'+tone:
    previewLevel!==undefined?'pulse.preview.aurora.v1.'+ride:prefix+'aurora.v1.'+seed
}
export function cityLevel(tone:number,seed:string){
  if(!tone)return 0
  const key=cityKey(tone,seed)
  let n=0
  try{n=Number(storage().getItem(key))}catch{/* Storage may be disabled. */}
  return Math.max(key.startsWith('pulse.preview.')?previewLevel??0:0,fallback.get(key)??0,Number.isInteger(n)&&n>=0&&n<=chapterCount?n:0)
}
export function advanceCity(tone:number,seed:string,next:number){
  if(!Number.isInteger(next)||next<=0||next>chapterCount||next<=cityLevel(tone,seed))return false
  const key=cityKey(tone,seed)
  fallback.set(key,next)
  try{storage().setItem(key,String(next))}catch{/* Keep progress in this tab. */}
  return true
}

export function journal(key:string,temporary=false):string[]{
  let rows:string[]=[]
  try{
    const saved=JSON.parse((temporary?sessionStorage:localStorage).getItem(key)??'null')
    if(Array.isArray(saved))saved.slice(0,chapterCount).forEach((value,i)=>{
      if(typeof value==='string')rows[i]=value
    })
  }catch{/* The tab can keep its own journal. */}
  logCache.get(key)?.forEach((value,i)=>{rows[i]=value})
  return rows
}
export function saveJournal(key:string,rows:string[],temporary=false){
  try{
    const store=temporary?sessionStorage:localStorage
    store.setItem(key,JSON.stringify(rows))
    logCache.delete(key)
  }catch{logCache.set(key,rows)}
}
