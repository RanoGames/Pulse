import {createContext,useContext,useEffect,useMemo,useState} from 'react'
import {ChevronDown,Flame,Snowflake} from 'lucide-react'
import {creditDay,initialFreezes,localDay,readStreak,studyCalendar,type StreakLog,type StreakSnapshot} from './streak'
import {usePlanetSeed} from './PlanetIdentity'
import {DemoPractice,practiceChecked,recordGuestActivity,type SunActivity} from './sunActivity'
import {session} from './cabinetClient'
import {registered} from './studentSession'
import './StudyStreak.css'

// The local design viewer has a tab-only calendar and no cabinet access.
export const previewKey='pulse.preview.streak.v1'
export const StreakOwner=createContext<StreakSnapshot|typeof previewKey|undefined>(undefined)
export const earnedEvent='pulse:streak-earned'
let previewFallback:string|undefined
function loadPreview(){
  try{return readStreak(previewFallback??sessionStorage.getItem(previewKey))}
  catch{return readStreak(previewFallback??null)}
}
function savePreview(log:StreakLog){
  const raw=JSON.stringify(log)
  try{sessionStorage.setItem(previewKey,raw);previewFallback=undefined}catch{previewFallback=raw}
}

export function useRecordStudy(){
  const owner=useContext(StreakOwner)
  const demo=useContext(DemoPractice)
  const seed=usePlanetSeed()
  const login=session()
  return (step?:string,activity?:SunActivity)=>{
    if(login!==session())return
    if(!demo&&registered(login)){
      if(activity&&['lab','interview','quiz','scene'].includes(activity.kind))
        window.dispatchEvent(new Event(practiceChecked))
      return
    }
    if(activity)recordGuestActivity(seed,activity)
    if(owner===previewKey){
      const log=loadPreview()
      const next=creditDay(log,localDay(),step)
      if(next===log)return
      savePreview(next)
    }
    // This event only updates the demo calendar.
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
  const owner=useContext(StreakOwner)
  const preview=owner===previewKey
  const [revision,refresh]=useState(0)
  useEffect(()=>{
    if(!preview)return
    let timer:number
    function sync(){
      refresh(n=>n+1)
      clearTimeout(timer)
      const now=new Date()
      const tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)
      timer=window.setTimeout(sync,tomorrow.getTime()-now.getTime()+50)
    }
    sync()
    window.addEventListener(earnedEvent,sync)
    document.addEventListener('visibilitychange',sync)
    return ()=>{
      clearTimeout(timer)
      window.removeEventListener(earnedEvent,sync)
      document.removeEventListener('visibilitychange',sync)
    }
  },[preview])
  return useMemo(()=>{
    if(!owner)return {key:'',today:'',current:{length:0,freezes:0,earned:false,week:[],lastWeek:0,lastMonth:0}}
    if(owner===previewKey){
      const today=localDay()
      return {key:previewKey,today,current:studyCalendar(loadPreview(),today)}
    }
    return {key:'account',today:owner.today,current:studyCalendar(owner,owner.today,owner)}
  },[owner,revision])
}

export default function StudyStreak({profile=false}:{profile?:boolean}){
  const {key,current,today}=useStudyCalendar()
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
      {key===previewKey?<span>Демо · Отметки останутся в этой вкладке.</span>:<span>Дни считаются по времени Екатеринбурга (UTC+5).</span>}
      <strong>{earned?'Сегодня огонёк уже твой.':!length&&!freezes?'Серия прервалась.':'Зажги огонёк сегодня.'}</strong>{' '}
      {earned?'Следующий можно получить завтра.':key===previewKey?'Выполни задание в любом направлении или в игре.':
        'Подтверди шаг тестом или на учебной платформе, реши задание практики или пройди новую миссию в Авроре. Одна галочка серию не продлевает.'}
      <span>{freezes?'За каждый пропуск уходит одна заморозка. В длину серии входят только дни с заданиями.':'Заморозки закончились. После пропуска серия начнётся заново.'}</span>
    </div>
  </details>
}
