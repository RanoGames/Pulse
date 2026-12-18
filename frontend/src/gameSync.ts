import {useEffect,useState} from 'react'
import {request,session} from './cabinetClient'
import {demoStudent} from './demoStudent'
import {isAccountPlanet,validSeed} from './PlanetIdentity'
import {enter,forget,isUnauthorized,registered} from './studentSession'
import {advanceCity,chapterCount,cityChange,cityKey,cityLevel,gameDirty,journal,previewLevel,saveJournal} from './gameStorage'
import {exercises,practiceKey,practiceLog,savePractice,sunChange} from './sunActivity'

type Mission={track:string,kind:'city',id:number}
type Progress={
  active?:Mission
  planet_seed:string
  cities:Record<string,number>
  practice:Record<string,string[]>
  journals:Record<string,Record<string,string>>
}
type Snapshot=Progress&{map_version:number}
type Status='idle'|'saving'|'saved'|'offline'
const professions=Array.from({length:36},(_,index)=>index+1)

// A city unlocks its tasks in order. Both devices may also have completed
// different short exercises offline. Neither source can lower a total.
function restoreProgress(remote:Snapshot){
  const seed=remote.planet_seed
  const log=practiceLog(seed)
  let cityChanged=false,practiceChanged=false
  for(const id of professions){
    const level=remote.cities[id]??0
    if(advanceCity(id,seed,level))cityChanged=true
    const entries=remote.journals[id]
    if(entries&&id!==14){
      const key=cityKey(id,seed)+'.log'
      const rows=journal(key)
      let changed=false
      for(let i=0;i<Math.min(level,chapterCount);i++){
        const entry=entries[i]
        if(!rows[i]&&typeof entry==='string'&&entry){
          rows[i]=entry
          changed=true
        }
      }
      if(changed)saveJournal(key,rows)
    }
    const done=exercises(log,String(id))
    const previous=done.size
    for(const exercise of exercises(remote.practice,String(id)))done.add(exercise)
    if(done.size>previous){
      log[id]=[...done]
      practiceChanged=true
    }
  }
  if(practiceChanged)savePractice(seed,log)
  if(cityChanged)window.dispatchEvent(new Event(cityChange))
  if(cityChanged||practiceChanged)window.dispatchEvent(new Event(sunChange))
  window.dispatchEvent(new CustomEvent('pulse:game-version',{detail:{version:remote.map_version}}))
}

const loadTasks=()=>Promise.all([import('./quests/Decks'),import('./quests/Core')])
// Compare against the last acknowledged snapshot, including saves made by
// older clients. Never upload local journal text, Python code or editor drafts.
async function changes(remote:Snapshot){
  const seed=remote.planet_seed
  const diff:Progress={planet_seed:seed,cities:{},practice:{},journals:{}}
  const log=practiceLog(seed)
  let content:Awaited<ReturnType<typeof loadTasks>>|undefined
  for(const id of professions){
    const done=exercises(remote.practice,String(id))
    const extra=[...exercises(log,String(id))].filter(key=>!done.has(key))
    if(extra.length)diff.practice[id]=extra
    const level=cityLevel(id,seed)
    if(level>(remote.cities[id]??0))diff.cities[id]=level
    if(!level||id===14)continue
    const rows=journal(cityKey(id,seed)+'.log')
    for(let i=0;i<level;i++){
      if(!rows[i]||remote.journals[id]?.[i])continue
      // Only load the game content when a local entry needs migration.
      content??=await loadTasks()
      const [{decks},{transcript}]=content
      const task=decks[id]?.[i]
      if(!task||task.kind==='write')continue
      // Successful fixed-answer tasks have one solution, modulo choice
      // ordering and number formatting. Rebuild it from trusted game data.
      const entries=diff.journals[id]??={}
      entries[i]=transcript(task,task.answers)
      diff.cities[id]=level
    }
  }
  if(Object.keys(diff.cities).length||Object.keys(diff.practice).length)return diff
}

let flush:(()=>Promise<void>)|undefined
export function flushGame(){return flush?.()??Promise.resolve()}

export function useGameSync(seed:string,enabled:boolean){
  const [status,setStatus]=useState<Status>('idle')
  const token=enabled?session():''
  useEffect(()=>{
    if(!registered(token)||demoStudent||previewLevel!==undefined||!validSeed(seed)||!isAccountPlanet(seed)){
      setStatus('idle')
      return
    }
    let stopped=false,dirty=false
    let acknowledged:Snapshot|undefined
    // This lives only during a live session. Restoring a saved city must not
    // grant a new day in the study calendar.
    let mission:Mission|undefined
    let running:Promise<void>|undefined
    const current=()=>!stopped&&token===session()&&isAccountPlanet(seed)
    async function exchange(data?:Progress){
      const remote=await request<Snapshot>('/game',token,data)
      if(!current())return
      if(remote.planet_seed!==seed)throw Error('Не удалось подтвердить планету.')
      restoreProgress(remote)
      acknowledged=remote
    }
    async function sync(read:boolean){
      if(read||!acknowledged)await exchange()
      while(current()&&acknowledged){
        dirty=false
        const data=await changes(acknowledged)
        if(!current())return
        if(data){
          const currentMission=mission
          if(currentMission&&data.cities[currentMission.track]===currentMission.id)data.active=currentMission
          setStatus('saving')
          await exchange(data)
          if(mission===currentMission)mission=undefined
        }
        // A mission might finish while a previous upload is in flight.
        if(!dirty)break
      }
      if(current())setStatus('saved')
    }
    function start(read=false){
      if(!current())return Promise.resolve()
      if(!running){
        running=sync(read).catch(error=>{
          if(!current())return
          if(isUnauthorized(error)){forget();enter('#login');return}
          setStatus('offline')
          throw Error('Не удалось синхронизировать игру. Проверь подключение и попробуй ещё раз.')
        }).finally(()=>{running=undefined})
      }
      return running
    }
    const save=(event:Event)=>{
      if(event instanceof CustomEvent&&event.detail?.kind==='city')mission=event.detail
      dirty=true
      void start().catch(()=>{/* Retry from the original local saves. */})
    }
    const pull=()=>{
      if(!document.hidden)void start(true).catch(()=>{/* Keep playing offline. */})
    }
    const otherTab=(event:StorageEvent)=>{
      const key=event.key
      if(key===practiceKey(seed)||(key?.startsWith('pulse.aurora.')&&key.includes(seed))){
        dirty=true
        pull()
      }
    }
    flush=start
    setStatus('saving')
    pull()
    const timer=window.setInterval(pull,30000)
    window.addEventListener(gameDirty,save)
    window.addEventListener('focus',pull)
    window.addEventListener('online',pull)
    window.addEventListener('storage',otherTab)
    document.addEventListener('visibilitychange',pull)
    return ()=>{
      stopped=true
      if(flush===start)flush=undefined
      window.clearInterval(timer)
      window.removeEventListener(gameDirty,save)
      window.removeEventListener('focus',pull)
      window.removeEventListener('online',pull)
      window.removeEventListener('storage',otherTab)
      document.removeEventListener('visibilitychange',pull)
    }
  },[token,seed])
  return status
}
