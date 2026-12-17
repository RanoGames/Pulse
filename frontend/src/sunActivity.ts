import {demoStudent} from './demoStudent'
import {gameDirty} from './gameStorage'

// Points are derived from the learner's current work. Only the short exercises
// without a lasting result in the study plan need a separate completion marker.
type Practice='lab'|'interview'|'quiz'
export type SunActivity={track:string,kind:Practice|'city'|'scene'|'step',id:string|number}
type Log=Record<string,string[]>
export const sunChange='pulse:sun-activity'
const pending=new Map<string,Map<string,SunActivity>>()
const memory=new Map<string,Log>()
const storage=()=>demoStudent?sessionStorage:localStorage
export const practiceKey=(seed:string)=>'pulse.sun.exercises.v1.'+seed
export function practiceLog(seed:string):Log{
  const fallback=memory.get(seed)
  if(fallback)return fallback
  try{
    const log=JSON.parse(storage().getItem(practiceKey(seed))??'{}')
    if(log&&typeof log==='object'&&!Array.isArray(log))return log
  }catch{/* Local progress is optional. */}
  return {}
}
export function savePractice(seed:string,log:Log){
  try{storage().setItem(practiceKey(seed),JSON.stringify(log));memory.delete(seed)}
  catch{memory.set(seed,log)}
}
export function exercises(log:Log,track:string){
  const values=log[track]
  return new Set<string>(Array.isArray(values)?values.filter(v=>typeof v==='string'&&/^(?:(?:lab|interview)-[0-5]|quiz-[0-2])$/.test(v)):[])
}

export function energize(seed:string,activity:SunActivity){
  if(!seed)return
  const {track,kind,id}=activity
  const key=kind+'-'+id
  if(kind==='lab'||kind==='interview'||kind==='quiz'){
    const log=practiceLog(seed)
    const done=exercises(log,track)
    if(done.has(key))return
    done.add(key)
    log[track]=Array.from(done)
    savePractice(seed,log)
    if(!demoStudent)window.dispatchEvent(new Event(gameDirty))
  }
  // The planet overview is usually unmounted while a lesson is open. Keep
  // only visual events here, never a second balance or any submitted answers.
  const queue=pending.get(seed)??new Map<string,SunActivity>()
  queue.set(track+'/'+key,activity)
  pending.set(seed,queue)
  window.dispatchEvent(new Event(sunChange))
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
