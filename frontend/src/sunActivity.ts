import {createContext} from 'react'

// An example questionnaire uses its own random planet, including when a
// signed-in student opens the example from the welcome page.
export const DemoPractice=createContext(false)
type Practice='lab'|'interview'|'quiz'
export type SunActivity={track:string,kind:Practice|'city'|'scene'|'step',id:string|number}
type Log=Record<string,string[]>
export const sunChange='pulse:sun-activity'
export const practiceChecked='pulse:practice-checked'
const pending=new Map<string,Map<string,SunActivity>>()
const memory=new Map<string,Log>()
const practiceKey=(seed:string)=>'pulse.demo.exercises.v1.'+seed
export function guestPractice(seed:string):Log{
  const fallback=memory.get(seed)
  if(fallback)return fallback
  try{
    const raw=sessionStorage.getItem(practiceKey(seed))
    const log=raw&&raw.length<=12000?JSON.parse(raw):null
    if(log&&typeof log==='object'&&!Array.isArray(log))return log
  }catch{/* Demo progress is optional. */}
  return {}
}
export function exercises(log:Log,track:string){
  const values=log[track]
  return new Set<string>(Array.isArray(values)?values.slice(0,15).filter(v=>typeof v==='string'&&/^(?:(?:lab|interview)-[0-5]|quiz-[0-2])$/.test(v)):[])
}

export function recordGuestActivity(seed:string,activity:SunActivity){
  if(!seed)return
  const {track,kind,id}=activity
  if(kind==='lab'||kind==='interview'||kind==='quiz'){
    const log=guestPractice(seed)
    const done=exercises(log,track)
    const key=kind+'-'+id
    if(done.has(key))return
    done.add(key)
    log[track]=Array.from(done)
    try{sessionStorage.setItem(practiceKey(seed),JSON.stringify(log));memory.delete(seed)}
    catch{memory.set(seed,log)}
  }
  queueEnergy(seed,activity)
  window.dispatchEvent(new Event(sunChange))
}

export function clearEnergy(seed:string){pending.delete(seed)}
export function queueEnergy(seed:string,activity:SunActivity){
  // Temporary animation hints only. These never change the score.
  const queue=pending.get(seed)??new Map<string,SunActivity>()
  queue.set(activity.track+'/'+activity.kind+'-'+activity.id,activity)
  pending.set(seed,queue)
}

// A lesson can unmount the map. Reconstruct only its starting appearance
// from unplayed, still valid completions. Never write to the learner's score.
export function beforePending(seed:string,earned:number,valid:(activity:SunActivity)=>boolean){
  const queue=pending.get(seed)
  if(!queue)return
  let previous=earned
  for(const event of queue.values())if(valid(event))previous--
  return Math.max(0,Math.min(100,previous))
}

export function takeEnergy(seed:string,visible:string[],valid:(activity:SunActivity)=>boolean){
  const queue=pending.get(seed)
  const ids=new Set<string>()
  if(queue){
    for(const [key,event] of queue){
      if(!visible.includes(event.track))continue
      queue.delete(key)
      if(valid(event))ids.add(event.track)
    }
    if(!queue.size)pending.delete(seed)
  }
  return [...ids]
}
