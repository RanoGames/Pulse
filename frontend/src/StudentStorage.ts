import {demoStudent,partnerSuffix} from './demoStudent'

// This tab's local drafts belong to one cabinet at a time. The public profile
// ID only selects a namespace. A server-validated token still grants access.
const search=new URLSearchParams(location.search)
export const embeddedStudent=location.pathname==='/embed'||search.get('assistant')==='1'||search.get('study')==='1'
const otherPage=/^\/(hr|admin|method|tg)\/?$/.exec(location.pathname)?.[1]
const enabled=!embeddedStudent&&!otherPage&&!demoStudent
const ownerKey='pulse.owner.v1'+partnerSuffix
const validId=(id:string)=>/^[a-f0-9]{16}$/.test(id)
function restoredId(){
  if(!enabled)return
  try{
    const id=sessionStorage.getItem(ownerKey)
    if(id&&validId(id)&&sessionStorage.getItem('pulse.cabinet.session'+partnerSuffix))return id
  }catch{/* Private browser sessions can still work in memory. */}
}
let active=restoredId()
export function getStudentId(){return active}

function guestKey(base:string){
  if(embeddedStudent)return 'pulse.embed.'+base
  if(otherPage)return 'pulse.'+otherPage+'.'+base
  if(demoStudent)return base.startsWith('pulse.demo.')?base:'pulse.demo.'+base
  // Keep the existing guest gallery and dialogue keys, including partner suffixes.
  return partnerSuffix&&!base.endsWith(partnerSuffix)?'pulse'+partnerSuffix+'.'+base:base
}
const prefix=(id:string)=>'pulse.owner.'+id+'.'
const scoped=(base:string,id?:string)=>(id?prefix(id):'')+guestKey(base)
export function studentKey(base:string){return scoped(base,active)}

function draftKeys(id?:string){
  const practice=['pulse.lab.','pulse.rehearsal.','pulse.admission.'].map(k=>scoped(k,id))
  const exercises=Object.keys(sessionStorage).filter(k=>practice.some(prefix=>k.startsWith(prefix)))
  const gallery=['pulse.gallery.v1'+partnerSuffix,'pulse.dialogue.v1'+partnerSuffix,'pulse.design.jobs.v1']
  if(id)gallery.push('pulse.map.pending')
  return {exercises,gallery:gallery.map(k=>scoped(k,id))}
}
export function clearStudentPractice(){
  try{for(const key of draftKeys(active).exercises)sessionStorage.removeItem(key)}catch{/* Optional drafts. */}
}

// Only explicit signup may adopt guest answers and chats. Opening an existing
// account must leave the guest's data alone. City, streak and exercise logs
// follow the unique planet seed through switchPlanet(), independent of drafts.
function adopt(id:string){
  const {exercises,gallery}=draftKeys()
  for(const key of [...gallery,...exercises]){
    const value=sessionStorage.getItem(key)
    if(value===null)continue
    sessionStorage.setItem(prefix(id)+key,value)
    sessionStorage.removeItem(key)
  }
  for(const base of ['pulse.appearance.v1','pulse.access.v1','pulse.review.at']){
    const value=localStorage.getItem(scoped(base))
    if(value!==null)localStorage.setItem(scoped(base,id),value)
  }
}

export function selectStudent(id?:string,adoptGuest=false){
  if(!enabled||(id&&active===id))return
  if(id!==undefined&&!validId(id))throw Error('Не удалось определить кабинет.')
  const previous=active
  active=id
  try{
    if(previous){
      const {exercises,gallery}=draftKeys(previous)
      for(const key of [...gallery,...exercises])sessionStorage.removeItem(key)
    }
    if(id){
      sessionStorage.setItem(ownerKey,id)
      if(adoptGuest&&!previous)adopt(id)
    }else sessionStorage.removeItem(ownerKey)
  }catch{/* Browser storage can be unavailable or full. */}
}
