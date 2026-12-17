import {createContext,useContext,useEffect,useMemo,useState} from 'react'
import {ChevronDown,Flame,Snowflake} from 'lucide-react'
import {creditDay,initialFreezes,localDay,readStreak,streakFor,type StreakLog} from './streak'
import {usePlanetSeed} from './PlanetIdentity'
import {energize,type SunActivity} from './sunActivity'
import './StudyStreak.css'

// The local design viewer has a tab-only calendar and no cabinet access.
export const StreakOwner=createContext('')
export const previewKey='pulse.preview.streak.v1'
export const earnedEvent='pulse:streak-earned'
const update='pulse:streak-changed'
const fallback=new Map<string,string>()
const storage=(key:string)=>key===previewKey?sessionStorage:localStorage
export function loadStreak(key:string){
  let raw=fallback.get(key)
  if(key&&raw===undefined){
    try{raw=storage(key).getItem(key)??undefined}catch{/* Private browsing. */}
  }
  return readStreak(raw??null)
}

export function saveStreak(key:string,log:StreakLog){
  const raw=JSON.stringify(log)
  try{storage(key).setItem(key,raw);fallback.delete(key)}catch{fallback.set(key,raw)}
  window.dispatchEvent(new Event(update))
}

export function useRecordStudy(){
  const key=useContext(StreakOwner)
  const seed=usePlanetSeed()
  return (step?:string,activity?:SunActivity)=>{
    if(activity)energize(seed,activity)
    if(!key)return
    const log=loadStreak(key)
    const next=creditDay(log,localDay(),step)
    if(next===log)return
    saveStreak(key,next)
    window.dispatchEvent(new Event(earnedEvent))
  }
}

const weekdays=['Вс','Пн','Вт','Ср','Чт','Пт','Сб']
const labels={earned:'задание выполнено',frozen:'заморозка',today:'сегодня',missed:'пропуск',empty:'до начала серии'}
export function dayCount(n:number){
  const word=n%100>=11&&n%100<=14?'дней':n%10===1?'день':n%10>=2&&n%10<=4?'дня':'дней'
  return n+' '+word
}

export function useStudyCalendar(){
  const key=useContext(StreakOwner)
  const [revision,refresh]=useState(0)
  const today=localDay()
  const current=useMemo(()=>{
    const log=loadStreak(key)
    const active=(n:number)=>log.days.filter(d=>d<=today&&Date.parse(today)-Date.parse(d)<n*86400000).length
    return {...streakFor(log,today),lastWeek:active(7),lastMonth:active(30)}
  },[key,today,revision])
  useEffect(()=>{
    if(!key)return
    let timer:number
    function sync(){
      refresh(n=>n+1)
      clearTimeout(timer)
      const now=new Date()
      const tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)
      timer=window.setTimeout(sync,tomorrow.getTime()-now.getTime()+50)
    }
    function changed(e:StorageEvent){if(e.key===key||e.key===null)sync()}
    sync()
    window.addEventListener(update,sync)
    window.addEventListener('storage',changed)
    document.addEventListener('visibilitychange',sync)
    return ()=>{
      clearTimeout(timer)
      window.removeEventListener(update,sync)
      window.removeEventListener('storage',changed)
      document.removeEventListener('visibilitychange',sync)
    }
  },[key])
  return {key,current}
}

export default function StudyStreak({profile=false}:{profile?:boolean}){
  const {key,current}=useStudyCalendar()
  const today=localDay()
  if(!key)return null
  const {length,earned,freezes,week}=current
  const reserve='Заморозки · '+freezes+' из '+initialFreezes
  return <details className="studyStreak" open={profile} data-testid={profile?'profile-streak':'study-streak'}
    data-days={length} data-freezes={freezes} data-today={earned}>
    <summary>
      <span className="streakTotal" aria-live="polite">
        <Flame size={21} aria-hidden="true"/>Серия · {dayCount(length)}
      </span>
      <span className="streakIce" role="img" title={reserve} aria-label={reserve}>
        <Snowflake size={16} aria-hidden="true"/>{freezes} / {initialFreezes}
      </span>
      <ChevronDown size={16} aria-hidden="true"/>
    </summary>
    <div className="streakWeek" role="group" aria-label="Последние семь дней">
      {week.map(({date,weekday,state})=>{
        const label=date.split('-').reverse().join('.')+' · '+labels[state]
        return <time key={date} dateTime={date} title={label} aria-label={label} aria-current={date===today?'date':undefined}
          data-testid="streak-day" data-date={date} data-state={state}>
          {weekdays[weekday]}<span>{state==='earned'?<Flame size={17}/>:state==='frozen'?<Snowflake size={17}/>:Number(date.slice(-2))}</span>
        </time>
      })}
    </div>
    <div className="streakNote">
      {key===previewKey&&<span>Демо · Отметки останутся в этой вкладке.</span>}
      <strong>{earned?'Сегодня огонёк уже твой.':!length&&!freezes?'Серия прервалась.':'Зажги огонёк сегодня.'}</strong>{' '}
      {earned?'Следующий можно получить завтра.':'Выполни задание в любом направлении или в игре.'}
      <span>{freezes?'За каждый пропуск уходит одна заморозка. В длину серии входят только дни с заданиями.':'Заморозки закончились. После пропуска серия начнётся заново.'}</span>
    </div>
  </details>
}
