import {useContext,useEffect,useState,useSyncExternalStore} from 'react'
import {request,session} from './cabinetClient'
import {demoStudent} from './demoStudent'
import {isAccountPlanet,validSeed} from './PlanetIdentity'
import {enter,forget,isUnauthorized,registered} from './studentSession'
import {chapterCount,cityChange} from './gameStorage'
import {DemoPractice,clearEnergy,exercises,practiceChecked,queueEnergy,sunChange,type SunActivity} from './sunActivity'

export type Snapshot={
  planet_seed:string
  map_version:number
  cities:Record<string,number>
  practice:Record<string,string[]>
  journals:Record<string,Record<string,string>>
  verified:Record<string,string[]>
  scenes:Record<string,number[]>
}
type Submission={planet_seed:string,track:string,id:number,answers:string[]}
const careerId=/^(?:[1-9]|[12]\d|3[0-6])$/
type Status='idle'|'saving'|'saved'|'offline'
type Game={
  current:(seed:string)=>boolean
  snapshot?:Snapshot
  texts:Record<string,Record<number,string>>
  submit:(data:Submission,ownText?:string)=>Promise<void>
  refresh:()=>void
  writing?:Promise<void>
}

// One in-memory view per live login. Never use a saved seed as proof of
// identity, merge a browser snapshot or replay answers after a network error.
let game:Game|undefined
export function useAccountGame(){return !useContext(DemoPractice)&&!demoStudent&&registered()}
export function confirmedGame(seed:string){return game?.current(seed)?game.snapshot:undefined}
export function flushGame(){return game?.writing??Promise.resolve()}
export function retryGame(seed:string){if(game?.current(seed))game.refresh()}
export function solutionLog(seed:string,track:string){
  const rows:string[]=[]
  if(!game?.current(seed)||!game.snapshot)return rows
  const snapshot=game.snapshot
  for(let i=0;i<snapshot.cities[track];i++){
    const line=game.texts[track]?.[i]??snapshot.journals[track]?.[i]
    if(typeof line==='string')rows[i]=line
  }
  return rows
}
const unavailable='Не удалось подтвердить задание. Проверь подключение и повтори проверку.'
export async function submitMission(seed:string,track:string,id:number,answers:string[],ownText?:string){
  if(!game?.current(seed))throw Error(unavailable)
  await game.submit({planet_seed:seed,track,id,answers},ownText)
}

function validSnapshot(data:Snapshot,seed:string){
  if(data.planet_seed!==seed||!Number.isSafeInteger(data.map_version)||data.map_version<0)return false
  for(const field of [data.cities,data.practice,data.journals,data.verified,data.scenes]){
    if(!field||typeof field!=='object'||Array.isArray(field)||Object.keys(field).some(id=>!careerId.test(id)))return false
  }
  return Object.values(data.cities).every(n=>Number.isInteger(n)&&n>=0&&n<=chapterCount)&&
    Object.values(data.practice).every(log=>Array.isArray(log)&&log.length<=15)&&
    Object.values(data.verified).every(steps=>Array.isArray(steps)&&steps.length<=100&&steps.every(id=>typeof id==='string'))&&
    Object.values(data.scenes).every(indices=>Array.isArray(indices)&&indices.length<=100&&indices.every(Number.isInteger))
}

function animateChanges(previous:Snapshot,next:Snapshot){
  const seed=next.planet_seed
  for(let i=1;i<=36;i++){
    const track=String(i)
    for(let id=(previous.cities[track]??0)+1;id<=next.cities[track];id++)
      queueEnergy(seed,{track,kind:'city',id})
    for(const id of next.verified[track]??[])if(!previous.verified[track]?.includes(id))
      queueEnergy(seed,{track,kind:'step',id})
    for(const id of next.scenes[track]??[])if(!previous.scenes[track]?.includes(id))
      queueEnergy(seed,{track,kind:'scene',id})
    const done=exercises(previous.practice,track)
    for(const key of exercises(next.practice,track))if(!done.has(key)){
      const [kind,id]=key.split('-')
      queueEnergy(seed,{track,kind:kind as SunActivity['kind'],id})
    }
  }
}

function subscribe(notify:()=>void){
  window.addEventListener('pulse:progress-changed',notify)
  return ()=>window.removeEventListener('pulse:progress-changed',notify)
}
export function useGameSync(seed:string,enabled:boolean){
  const [status,setStatus]=useState<Status>('idle')
  const login=useSyncExternalStore(subscribe,session)
  const token=enabled?login:''
  useEffect(()=>{
    if(!registered(token)||demoStudent||!validSeed(seed)||!isAccountPlanet(seed)){
      setStatus('idle')
      return
    }
    const current=(world=seed)=>game===owner&&world===seed&&session()===token&&isAccountPlanet(seed)
    let reading:Promise<void>|undefined
    let queued=false,delay:number
    const owner:Game={current,submit,refresh,texts:{}}
    game=owner
    async function exchange(data?:Submission,ownText?:string){
      const remote=await request<Snapshot>('/game',token,data)
      if(!current())throw Error(unavailable)
      if(!validSnapshot(remote,seed)||(data&&!(remote.cities[data.track]>=data.id)))throw Error(unavailable)
      if(owner.snapshot)animateChanges(owner.snapshot,remote)
      owner.snapshot=remote
      if(data&&ownText)(owner.texts[data.track]??={})[data.id-1]=ownText
      setStatus('saved')
      window.dispatchEvent(new Event(cityChange))
      window.dispatchEvent(new Event(sunChange))
      window.dispatchEvent(new CustomEvent('pulse:game-version',{detail:{version:remote.map_version}}))
    }
    function failed(error:unknown,submission=false){
      if(!current())return
      if(isUnauthorized(error)){forget();enter('#login');return}
      const status=error instanceof Error&&'status' in error?Number(error.status):0
      if(status===403){
        owner.snapshot=undefined
        owner.texts={}
        clearEnergy(seed)
        window.dispatchEvent(new Event(cityChange))
        window.dispatchEvent(new Event(sunChange))
      }
      if(submission&&status===409)queued=true
      setStatus(submission&&owner.snapshot&&[409,422].includes(status)?'saved':'offline')
    }
    function refresh(){
      if(!current())return
      if(reading||owner.writing){queued=true;return}
      queued=false
      reading=exchange().catch(failed).finally(()=>{
        reading=undefined
        if(queued&&current())afterSave()
      })
    }
    function pull(){if(!document.hidden)refresh()}
    function afterSave(){
      window.clearTimeout(delay)
      delay=window.setTimeout(refresh,100)
    }
    async function submit(data:Submission,ownText?:string){
      if(owner.writing)throw Error('Дождись результата предыдущей проверки.')
      if(!careerId.test(data.track)||!Number.isInteger(data.id)||data.id<1||data.id>chapterCount||
        data.answers.length<1||data.answers.length>36||data.answers.some(a=>!a.trim())||
        data.answers.join('').length>1500)throw Error('Проверь формат и длину ответа.')
      owner.writing=(async()=>{
        // Serialize reads and writes. A slow poll must never roll back a save.
        if(reading)await reading
        if(!current()||!owner.snapshot)throw Error(unavailable)
        const level=owner.snapshot.cities[data.track]??0
        if(data.id<=level)return // A replay of an already confirmed task earns nothing.
        if(data.id!==level+1)throw Error('Сначала выполни предыдущее задание.')
        setStatus('saving')
        try{await exchange(data,ownText)}
        catch(error){
          failed(error,true)
          if(error instanceof Error&&'status' in error&&[409,422,429].includes(Number(error.status)))throw error
          throw Error(unavailable)
        }
      })().finally(()=>{
        owner.writing=undefined
        if(queued&&current())afterSave()
      })
      return owner.writing
    }
    setStatus('saving')
    refresh()
    const timer=window.setInterval(pull,30000)
    const updates=[practiceChecked,'pulse:step-verified','pulse:map-saved']
    for(const event of updates)window.addEventListener(event,afterSave)
    window.addEventListener('focus',pull)
    window.addEventListener('online',pull)
    document.addEventListener('visibilitychange',pull)
    return ()=>{
      if(game===owner)game=undefined
      clearEnergy(seed)
      window.clearTimeout(delay)
      window.clearInterval(timer)
      for(const event of updates)window.removeEventListener(event,afterSave)
      window.removeEventListener('focus',pull)
      window.removeEventListener('online',pull)
      document.removeEventListener('visibilitychange',pull)
    }
  },[token,seed])
  return status
}
