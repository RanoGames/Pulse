import {initial,restore,stash,type Journey,type Session} from './api'
import {payload,remember,request,session} from './cabinetClient'
import {guestPlanet,newPlanetSeed,switchPlanet,validSeed} from './PlanetIdentity'
import {getStudentId,selectStudent,studentKey} from './StudentStorage'
import {endConversation} from './sessionMetrics'
import {clearGuest,isGuest} from './guestProfile'

type Student={id:string,login:string,version:number,planet_seed:string|null,minor:boolean,guardian:boolean,share:boolean,locked?:false}
type Locked={locked:true,login:string,minor:true,guardian:false}
type State=Student|Locked
type Result={state:State,token:string}
export type Mode='login'|'register'
export const registered=(token=session())=>token.startsWith('ps1.')
const pendingKey=()=>studentKey('pulse.map.pending')
export function isUnauthorized(error:unknown){
  return error instanceof Error&&'status' in error&&error.status===401
}
export function enter(hash=''){
  history.replaceState(null,'',location.pathname+location.search+hash)
  location.reload()
}
export function forget(){
  endConversation()
  selectStudent()
  switchPlanet()
  remember('')
}
function canPersist(){
  try{
    sessionStorage.setItem('pulse.session-check','1')
    sessionStorage.removeItem('pulse.session-check')
  }catch{throw Error('Разреши хранение данных сайта в браузере для входа в аккаунт.')}
}
export async function authenticate(mode:Mode,login:string,password:string,guardian:boolean,minor:boolean,link=''){
  canPersist()
  const draft=restore()
  const adopt=mode==='register'&&!link&&isGuest()&&!draft.sampleMode&&draft.step!=='contact'
  const result=await request<Result>('/'+mode,mode==='register'?link:'',
    mode==='login'?{login,password}:{login,password,consent:true,minor,guardian:minor&&guardian,
      planet_seed:adopt?guestPlanet():newPlanetSeed()})
  const {token,state}=result
  if(!registered(token)||!state.login)throw Error('Не удалось открыть кабинет.')
  if(!adopt)endConversation()
  remember(token)
  if(state.locked){selectStudent();switchPlanet();enter('#profile');return}
  selectStudent(state.id,adopt)
  switchPlanet(state.planet_seed??undefined)
  // Signing in never overwrites a saved map with the previous guest's work.
  // An explicitly attached legacy cabinet retains its own saved versions.
  if(adopt){
    const moved=stash({...draft,person:{...draft.person,minor:state.minor,guardian:state.guardian}})
    if(moved){
      if(!state.version&&draft.step==='results'&&draft.journey?.selected)markPending(0)
      await clearGuest()
    }
  }
  enter(location.hash.startsWith('#attend=')?location.hash:'')
}
export async function logout(token:string){
  if(token!==session())return
  try{await request('/logout',token,{})}catch(e){if(!isUnauthorized(e))throw e}
  if(token===session()){forget();enter('#login')}
}

// Only a signed map is synchronized. Questionnaire drafts and private messages
// stay in this tab. The server independently checks the version on each save.
function markPending(base?:number){
  try{
    if(base===undefined)sessionStorage.removeItem(pendingKey())
    else sessionStorage.setItem(pendingKey(),String(base))
  }catch{/* storage can be disabled mid-session */}
}
function pendingBase(){
  try{return sessionStorage.getItem(pendingKey())}catch{return null}
}
export let student:Student|undefined
let saved=''
let baseVersion=0
function snapshot(j:Journey){return JSON.stringify(payload(j))}
function restoredMap(j:Journey,state:Student):Session{
  return {...initial,step:'results',restored:true,person:{...initial.person,minor:state.minor,guardian:state.guardian},
    journey:j.plan.portrait?.artSeed?j:{...j,legacyVisual:state.id}}
}
export async function resumeStudent(token:string){
  const me=await request<State>('/me',token)
  if(token!==session())return
  if(me.locked){
    selectStudent()
    switchPlanet()
    history.replaceState(null,'',location.pathname+location.search+'#profile')
    return
  }
  if(!me.login)throw Error('Не удалось подтвердить вход.')
  selectStudent(me.id)
  student=me
  if(!validSeed(me.planet_seed)){
    const r=await request<{planet_seed:string}>('/planet',token,{planet_seed:newPlanetSeed()})
    me.planet_seed=r.planet_seed
  }
  switchPlanet(me.planet_seed)
  const local=restore()
  baseVersion=me.version
  const pending=pendingBase()
  if(pending!==null&&local.step==='results'&&local.journey?.selected&&!local.sampleMode){
    baseVersion=Number(pending)
    return
  }
  markPending()
  if(!me.version||local.sampleMode||!['contact','results'].includes(local.step))return
  const map=await request<Journey>('/versions/'+me.version,token)
  if(token!==session()||getStudentId()!==me.id)return
  saved=snapshot(map)
  if(!local.journey||!local.journey.selected||snapshot(local.journey)!==saved){
    stash(restoredMap(map,me))
  }
}

export function updateStudentState(a:{id:string,share:boolean,guardian:boolean,minor:boolean}){
  if(student&&a.id===student.id)Object.assign(student,{share:a.share,minor:a.minor,guardian:a.guardian})
}
window.addEventListener('pulse:map-saved',event=>{
  if(!student)return
  const {version,journey}=(event as CustomEvent<{version:number,journey:Journey}>).detail
  if(version<baseVersion)return
  baseVersion=student.version=version
  saved=snapshot(journey)
  if(!queued||saved===snapshot(queued))markPending()
})

let queued:Journey|undefined
let saving:Promise<void>|undefined
// The game poll also carries the latest signed map revision. Do not disturb
// an active questionnaire, unsent map, or private conversations on this device.
export async function remoteMap(version:number,local:Session,live:()=>boolean){
  const me=student,token=session(),old=local.journey
  if(!me||local.sampleMode||!registered(token)||!Number.isInteger(version))return
  if(local.step!=='contact'&&(local.step!=='results'||!old?.selected||snapshot(old)!==saved))return
  const clean=()=>live()&&me===student&&token===session()&&me.id===getStudentId()
    &&version>me.version&&!saving&&!queued&&pendingBase()===null
  if(!clean())return
  const map=await request<Journey>('/versions/'+version,token)
  if(!clean())return
  const restored=restoredMap(map,me)
  if(old&&local.step==='results'){
    const updated=restored.journey!
    // Keep an open direction in view, even if the other device chose another one.
    if(old.selected&&payload(updated).started.includes(old.selected))updated.selected=old.selected
    restored.journey={...updated,history:old.history,chats:old.chats,openChat:old.openChat}
  }
  baseVersion=me.version=version
  saved=snapshot(restored.journey!)
  return old?.plan.signature===map.plan.signature?{...local,journey:restored.journey}:restored
}

// Collapse consecutive progress updates, keeping at most one write in flight.
export function queueMap(j:Journey){
  if(!student||!registered()||!j.selected||student.share||student.id!==getStudentId())return
  if(!saving&&snapshot(j)===saved){queued=undefined;markPending();return}
  queued=j
  markPending(baseVersion)
}
export function flushMap():Promise<void>{
  if(saving)return saving
  const token=session()
  if(!queued||!student||!registered(token)||student.share)return Promise.resolve()
  const work=async()=>{
    while(queued&&student&&!student.share&&token===session()){
      const current=queued
      if(snapshot(current)!==saved){
        if(baseVersion!==student.version)throw Error('На другом устройстве есть более свежая карта. Открой её в профиле.')
        const next=await request<Student>('/versions',token,{version:baseVersion,journey:payload(current),automatic:true})
        if(token!==session())return
        updateStudentState(next)
        window.dispatchEvent(new Event('pulse:progress-changed'))
        window.dispatchEvent(new Event('pulse:career-refresh'))
      }
      if(queued===current)queued=undefined
      markPending(queued?baseVersion:undefined)
    }
  }
  saving=work().finally(()=>{saving=undefined})
  return saving
}
