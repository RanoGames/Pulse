import {demoStudent} from './demoStudent'

// Only the guest game and the standalone demo use browser storage. A planet
// seed is cosmetic and must never grant access to an account's progress.
export const cityChange='pulse:aurora'
export const chapterCount=10
const query=new URLSearchParams(location.search)
export const ride=location.hostname==='127.0.0.1'&&window.parent!==window&&query.get('design')==='plan'?query.get('ride'):null
export const previewLevel=ride==='show'?chapterCount:ride==='next'?4:ride==='start'?0:undefined
const fallback=new Map<string,number>()
const logCache=new Map<string,string[]>()

// Only an initialized browser guest can use the durable levels. Demo, sample
// and embedded planets retain their tab-only storage and never seed a cabinet.
type GuestCities={seed:string,owner:string,levels:Uint8Array,current:()=>boolean,save:(tone:number,next:number)=>void}
let cities:GuestCities|undefined
export function connectGuestCities(store:GuestCities){cities=store}
function guestCities(seed:string){
  return previewLevel===undefined&&cities?.seed===seed&&cities.current()?cities:undefined
}

export function cityKey(tone:number,seed:string){
  const guest=guestCities(seed)
  if(guest)return guest.owner+'.aurora.'+seed+'.'+tone
  const prefix=demoStudent?'pulse.demo.':'pulse.'
  return tone!==14?prefix+'aurora.career.v1.'+seed+'.'+tone:
    previewLevel!==undefined?'pulse.preview.aurora.v1.'+ride:prefix+'aurora.v1.'+seed
}
export function guestLevel(tone:number,seed:string){
  if(!tone)return 0
  const guest=guestCities(seed)
  if(guest)return guest.levels[tone]??0
  const key=cityKey(tone,seed)
  let n=0
  try{n=Number(sessionStorage.getItem(key))}catch{/* Storage may be disabled. */}
  return Math.max(key.startsWith('pulse.preview.')?previewLevel??0:0,fallback.get(key)??0,Number.isInteger(n)&&n>=0&&n<=chapterCount?n:0)
}
export function advanceGuestCity(tone:number,seed:string,next:number){
  if(!Number.isInteger(tone)||tone<1||tone>36||!Number.isInteger(next)||next>chapterCount||next!==guestLevel(tone,seed)+1)return false
  const guest=guestCities(seed)
  if(guest){
    guest.levels[tone]=next
    guest.save(tone,next)
    return true
  }
  const key=cityKey(tone,seed)
  fallback.set(key,next)
  try{sessionStorage.setItem(key,String(next))}catch{/* Keep progress in this tab. */}
  return true
}

export function journal(key:string):string[]{
  let rows:string[]=[]
  try{
    const raw=sessionStorage.getItem(key)
    const saved=raw&&raw.length<=24000?JSON.parse(raw):null
    if(Array.isArray(saved))saved.slice(0,chapterCount).forEach((value,i)=>{
      if(typeof value==='string'&&value.length<=1500)rows[i]=value
    })
  }catch{/* The tab can keep its own journal. */}
  logCache.get(key)?.forEach((value,i)=>{rows[i]=value})
  return rows
}
export function saveJournal(key:string,rows:string[]){
  try{
    sessionStorage.setItem(key,JSON.stringify(rows.slice(0,chapterCount)))
    logCache.delete(key)
  }catch{logCache.set(key,rows)}
}
