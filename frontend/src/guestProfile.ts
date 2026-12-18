import type {Journey,Session} from './api'
import {session} from './cabinetClient'
import {demoHeaders,demoStudent,partnerSuffix} from './demoStudent'
import {embeddedStudent,getStudentId} from './StudentStorage'
import {guestPlanet} from './PlanetIdentity'
import {chapterCount,cityChange,connectGuestCities} from './gameStorage'
import {sunChange} from './sunActivity'

// A guest id partitions browser data. Only the server-issued HttpOnly cookie
// authorizes guest requests. Account tokens and HR demo passes never go here.
type Guest={id:string,draft?:Session,map?:Journey,last?:string,clearCities:()=>Promise<void>}
type RecordValue={key:CryptoKey,iv:Uint8Array<ArrayBuffer>,ciphertext:ArrayBuffer}
let profile:Guest|undefined
let opening:Promise<void>|undefined
let writes=Promise.resolve()
const scope='pulse.guest.v1'+partnerSuffix
const store='maps'
const encoder=new TextEncoder()
const canStart=()=>!session()&&!getStudentId()&&!embeddedStudent&&!demoStudent
type StorageState='empty'|'saving'|'saved'|'unavailable'|'clear-failed'
let storage:StorageState='empty'
export const guestStorage=()=>storage
export function watchGuestStorage(notify:()=>void){
  window.addEventListener('pulse:guest-storage',notify)
  return ()=>window.removeEventListener('pulse:guest-storage',notify)
}
function setStorage(value:StorageState){
  if(value===storage)return
  storage=value
  window.dispatchEvent(new Event('pulse:guest-storage'))
}

export function isGuest(){return !!profile&&canStart()}
export function guestId(){return isGuest()?profile?.id:undefined}
export function guestDraft(){return isGuest()?profile?.draft:undefined}
export function guestMap(){return isGuest()?profile?.map:undefined}

function database(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('pulse.guest.v1',1)
    req.onupgradeneeded=()=>req.result.createObjectStore(store)
    req.onsuccess=()=>resolve(req.result)
    req.onerror=req.onblocked=()=>reject(Error('Хранилище карт недоступно.'))
  })
}
async function record(id:string,value?:RecordValue|null){
  const db=await database()
  try{
    return await new Promise<RecordValue|undefined>((resolve,reject)=>{
      const tx=db.transaction(store,value===undefined?'readonly':'readwrite')
      const table=tx.objectStore(store)
      const key=scope+':'+id
      const req=value===undefined?table.get(key):value===null?table.delete(key):table.put(value,key)
      tx.oncomplete=()=>resolve(value===undefined?req.result:undefined)
      tx.onabort=()=>reject(tx.error)
    })
  }finally{db.close()}
}

// Keep only 36 small counters, never submissions or server credits. A separate
// key lets two tabs advance different cities without replacing each other's
// scores, and keeps game writes independent of encrypted map revisions.
async function openCities(id:string){
  const owner=scope+':'+id,seed=guestPlanet(),key=owner+':cities:'+seed
  const levels=new Uint8Array(37) // catalogue ids are 1-based
  const current=()=>guestId()===id
  async function exchange(tone=0,next=0){
    const db=await database()
    try{
      return await new Promise<Uint8Array>((resolve,reject)=>{
        const tx=db.transaction(store,tone?'readwrite':'readonly')
        const table=tx.objectStore(store)
        const req=table.get(key)
        let row:Uint8Array
        req.onsuccess=()=>{
          const value=req.result
          row=value instanceof Uint8Array&&value.length===levels.length&&!value.some(n=>n>chapterCount)
            ?value:new Uint8Array(levels.length)
          if(tone&&next>row[tone]){
            row[tone]=next
            table.put(row,key)
          }
        }
        tx.oncomplete=()=>resolve(row)
        tx.onabort=()=>reject(tx.error)
      })
    }finally{db.close()}
  }
  const notify=()=>{
    window.dispatchEvent(new Event(cityChange))
    window.dispatchEvent(new Event(sunChange))
  }
  const unavailable=()=>setStorage('unavailable')
  await exchange().then(row=>levels.set(row)).catch(unavailable)
  let channel:BroadcastChannel|undefined
  try{channel=new BroadcastChannel(key)}catch{/* Refresh on focus instead. */}
  function refresh(){
    if(!current())return
    writes=writes.then(async()=>{
      const row=await exchange()
      if(!current()||!levels.some((level,i)=>level!==row[i]))return
      levels.set(row)
      notify()
    }).catch(unavailable)
  }
  if(channel)channel.onmessage=refresh
  else window.addEventListener('focus',refresh)
  connectGuestCities({owner,seed,levels,current,save(tone,next){
    writes=writes.then(async()=>{
      await exchange(tone,next)
      channel?.postMessage('changed')
    }).catch(unavailable)
  }})
  return async()=>{
    levels.fill(0)
    if(current())notify()
    await record(id+':cities:'+seed,null)
    channel?.postMessage('changed')
  }
}
const additionalData=(id:string)=>encoder.encode(scope+':'+id)
async function load(id:string){
  const saved=await record(id)
  if(!saved)return
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv,additionalData:additionalData(id)},saved.key,saved.ciphertext)
  const raw=new TextDecoder().decode(clear)
  const map:Journey=JSON.parse(raw)
  if(!map.plan?.signature||!Array.isArray(map.plan.tracks)||!map.done||!map.played)return
  return {map,last:raw}
}
async function save(id:string,raw:string){
  // The signed plan cannot be edited to redact individual fields. Seal it
  // locally with a non-exportable key. This is not a defence against same-origin JS.
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:additionalData(id)},key,encoder.encode(raw))
  await record(id,{key,iv,ciphertext})
}

async function start(){
  const response=await fetch('/api/v1/guest',{
    method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
    headers:{...demoHeaders(),'X-Pulse-Guest':'1','Content-Type':'application/json'},body:'{}'
  })
  if(!response.ok)throw Error('Не удалось начать опрос.')
  const {id}=await response.json()
  if(typeof id!=='string'||!/^[a-f0-9]{16}$/.test(id))throw Error('Не удалось открыть гостевой профиль.')
  const snapshot=await load(id).catch(()=>{setStorage('unavailable');return undefined})
  const clearCities=await openCities(id)
  if(canStart()){
    profile={id,clearCities,...snapshot}
    if(snapshot)setStorage('saved')
  }
}

function exclusive(work:()=>Promise<void>){
  return navigator.locks?navigator.locks.request<void>(scope,work):work()
}
export function initGuest():Promise<void>{
  if(profile||!canStart())return Promise.resolve()
  // Serialize the first cookie exchange across new tabs, without sharing
  // credentials between them. Later calls in this document are free.
  opening??=exclusive(start).finally(()=>{opening=undefined})
  return opening
}

export function stashGuest(s:Session){
  const guest=profile
  if(!guest||!isGuest())return
  guest.draft=s
  if(s.sampleMode||s.step!=='results'||!s.journey?.plan.signature)return
  // Never persist answers, chat history, free-form drafts, or an account session.
  const {plan,selected,started,done,played,admission,legacyVisual}=s.journey
  const map={plan,selected,started,done,played,admission,legacyVisual}
  const raw=JSON.stringify(map)
  if(raw===guest.last)return
  guest.map=map
  guest.last=raw
  setStorage('saving')
  // Another tab opening the profile must see one complete revision, including
  // the latest selection and done ids, even if encryption is still in flight.
  writes=writes.then(()=>exclusive(async()=>{
    if(guest.last!==raw)return
    await save(guest.id,raw)
    if(guest.last===raw)setStorage('saved')
  })).catch(()=>{
    if(guest.last!==raw)return
    guest.last=undefined
    setStorage('unavailable')
  })
}

// Called on explicit reset or after an explicit signup transferred the draft.
// Signing into an existing account must never consume the guest's map.
export async function clearGuest(){
  const guest=profile
  if(!guest)return
  guest.draft=undefined
  guest.last=undefined
  guest.map=undefined
  writes=writes.then(()=>exclusive(async()=>{
    await Promise.all([record(guest.id,null),guest.clearCities()])
  })).then(()=>{
    if(!guest.map)setStorage('empty')
  }).catch(()=>{
    if(!guest.map)setStorage('clear-failed')
  })
  await writes
}
