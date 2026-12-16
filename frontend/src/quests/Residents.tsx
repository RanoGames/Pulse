import {useState} from 'react'
import {ArrowRight,ChevronRight,MapPin,Pause,Sparkles,UserRound,Users} from 'lucide-react'
import type {LifeInfo} from './CityLife'
import {consequence} from './Consequences'

type Props={
  info?:LifeInfo,tone:number,compact:boolean,next:()=>void,speed:(rate:number)=>void,stop:(index:number)=>void,invite:(index:number)=>void,guest:()=>void
}

export function Residents({info,tone,compact,next,speed,stop,invite,guest}:Props){
  const [picked,pick]=useState<number>()
  if(!info)return <section className="lcResidents" role="status">Ищем прохожих…</section>
  const {name,action,from,to,tracking,mode,occupancy,capacity,eta,rate,level}=info
  const {meeting}=info
  const gathering=meeting&&meeting.arrived<meeting.count
  const change=level>0&&level<=10?consequence(tone,level-1):undefined
  const place=picked??change?.site??0
  const transport=capacity>0?mode+' · '+occupancy+' из '+capacity:
    eta>=0?mode+' · '+(eta>0?'через '+Math.ceil(eta)+' с':'прибывает'):''
  return <section className="lcResidents" aria-label="Жители Авроры" data-testid="life-panel" data-compact={compact}
    data-phase={info.phase} data-rate={rate} data-tracking={tracking} data-returning={info.returning} data-arrivals={info.arrivals}>
    <div className="lrTop">
      {!compact&&<h2><Users size={18}/>Жители <span>{info.total}</span></h2>}
      <div className="lrSpeed" role="group" aria-label="Скорость жизни города">
        {[0,1,2,4].map(n=><button type="button" key={n} data-testid={'life-speed-'+n} onClick={()=>speed(n)}
          aria-pressed={rate===n} aria-label={n?'Скорость ×'+n:'Пауза'} title={n?'Скорость ×'+n:'Пауза'}>
          {n?n+'×':<Pause size={15} fill="currentColor"/>}
        </button>)}
      </div>
    </div>
    <div className="lrProfile">
      <div className="lrPerson">
        <span className="lrAvatar"><UserRound size={20}/></span>
        <strong data-testid="life-name">{name}</strong>
        <button type="button" onClick={next} data-testid="life-next">Другой житель<ChevronRight size={16}/></button>
      </div>
      <div className="lrAction" data-testid="life-action">{action}{transport&&<span>{transport}</span>}</div>
      {!compact&&<div className="lrRoute"><span>{from}</span><ArrowRight size={15} aria-label="в"/><span>{to}</span></div>}
    </div>
    {!compact&&<>
      <div className="lrEffect" data-testid="life-effect">
        {change?<><Sparkles size={16}/><div><b>После задания {level}</b>{change.text}</div></>:
          <><MapPin size={16}/>Нажми на прохожего на карте, чтобы узнать, куда он идёт.</>}
      </div>
      <div className="lrStats">
        <span><b>{info.walking}</b>Пешком</span>
        <span><b>{info.waiting}</b>Ждут рейс</span>
        <span><b>{info.aboard}</b>В салоне</span>
        <span><b>{info.arrivals}</b>Визитов</span>
      </div>
      <div className="lrStops" role="group" aria-label="Посмотреть остановку на карте">
        <div><b>Остановки</b><span>Ждут</span><span>На входе</span><span>Визиты</span></div>
        {info.stops.map((s,i)=><button type="button" key={i} data-testid={'life-stop-'+i} aria-pressed={i===place&&!tracking}
          aria-label={s.name+'. Ждут рейс '+s.waiting+', на входе '+s.queue+', визитов '+s.visits+'. Показать на карте'}
          onClick={()=>{pick(i);stop(i)}} data-effect={place===i}>
          <span><MapPin size={14}/>{s.name}</span><span>{s.waiting}</span><span>{s.queue}</span><span>{s.visits}</span>
        </button>)}
      </div>
      <div className="lrMeeting" data-testid="life-meeting" data-count={meeting?.count} data-arrived={meeting?.arrived}>
        <span>{gathering?info.stops[meeting.site].name:info.stops[place].name}
          <small>{meeting?'Пришли '+meeting.arrived+' из '+meeting.count+(gathering?'':' · Все на месте'):'Выбери остановку для встречи'}</small>
        </span>
        {gathering?<button type="button" onClick={guest} data-testid="life-guest">Показать гостя</button>:
          <button type="button" disabled={!info.available} onClick={()=>{stop(place);invite(place)}} data-testid="life-invite">Позвать жителей</button>}
      </div>
    </>}
  </section>
}
