import {useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react'
import {studentKey} from './StudentStorage'
import {ArrowRight,BriefcaseBusiness,Check,ChevronDown,ChevronRight,Heart,PenLine,Trophy} from 'lucide-react'
import DirectionSky,{findDirections} from './DirectionSky'
import {departure,flyToGlobe,type PlanetFlight,type PlanetReturn} from './PlanetArrival'
import {orbitState} from './Orbit'
import {FitBadge,SuggestedTracks} from './DirectionFit'
import type {Axis,Journey,SearchProfile} from './api'
import {startedTracks,summaryFor} from './Pathways'
import {AxisList,Sheet} from './GalleryUI'
import {Planet,planetTone} from './Planet'
import {Tuning} from './Career'
import {useLegacyCity} from './LegacyCity'
import StudyStreak from './StudyStreak'
import {LegacyCache} from './LegacyCache'

type Props={journey:Journey,save:(next:Journey)=>void,openJobs:()=>void,openRanking?:()=>void,openMap:(id:string)=>void,still:boolean,identity:ReactNode,
  direction?:string,flight?:PlanetFlight,inspect:(id:string,flight?:PlanetFlight)=>void,returnTrip:RefObject<PlanetReturn|undefined>}
export const searchLabels={looking:'Ищу работу',open:'Рассмотрю предложения',inactive:'Не ищу работу'}
export function duration(months:number){
  if(months===0)return 'Без опыта'
  const years=Math.floor(months/12)
  const suffix=years%100>=11&&years%100<=14?'лет':years%10===1?'год':years%10>=2&&years%10<=4?'года':'лет'
  return [years?years+' '+suffix:'',months%12?months%12+' мес.':''].filter(Boolean).join(' ')
}
function localDate(){
  const d=new Date()
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}

function SearchSettings({journey:j,save,close}:{journey:Journey,save:Props['save'],close:()=>void}){
  const [status,change]=useState(j.job_status??'open')
  const [since,setSince]=useState(j.job_since??localDate())
  const [years,setYears]=useState(j.experience_months===undefined?'':String(Math.floor(j.experience_months/12)))
  const [months,setMonths]=useState(j.experience_months===undefined?'':String(j.experience_months%12))
  return <Sheet title="Поиск работы" close={close}>
    <form className="searchSettings" onSubmit={event=>{
      event.preventDefault()
      save({...j,job_status:status,job_since:status==='looking'?since:undefined,
        experience_months:years||months?Number(years)*12+Number(months):undefined})
      close()
    }}>
      <label>Статус<select value={status} data-testid="job-status" onChange={e=>change(e.target.value as NonNullable<SearchProfile['job_status']>)}>
        {Object.entries(searchLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}
      </select></label>
      {status==='looking'&&<label>С какой даты ищешь работу<input type="date" required min="1900-01-01" max={localDate()} value={since} onChange={e=>setSince(e.target.value)}/></label>}
      <fieldset><legend>Опыт работы</legend>
       <label>Лет<input data-testid="experience-years" value={years} type="number" placeholder="0" min={0} max={80} onChange={e=>setYears(e.target.value)}/></label>
       <label>Месяцев<input value={months} type="number" placeholder="0" min={0} max={Number(years)===80?0:11} onChange={e=>setMonths(e.target.value)}/></label>
      </fieldset>
      <p>Изменения останутся в этой вкладке. Для обновления кабинета сохрани карту в профиле. Доступ работодателя настраивается отдельно.</p>
      <button type="submit" className="gPrimary" data-testid="save-job-status">Применить</button>
    </form>
  </Sheet>
}

export default function StudyProfile({journey:j,save,openJobs,openRanking,openMap,still,identity,direction,flight,inspect,returnTrip}:Props){
  const [edit,show]=useState<'search'|'interests'>()
  const [axis,pick]=useState<Axis>()
  const [query,search]=useState('')
  const art=useRef<HTMLDivElement>(null)
  const [pose]=useState(orbitState)
  const started=startedTracks(j)
  const rows=started.map(t=>summaryFor(j,t))
  const selected=j.plan.tracks.find(t=>t.id===direction)
  const focus=selected?summaryFor(j,selected):undefined
  const city=useLegacyCity(focus&&started.includes(focus.track)?focus.track:undefined,true)
  const scores=j.plan.portrait?.directionFit
  const suggestions=query.trim()&&findDirections(started,query).length?[]:
    findDirections(j.plan.tracks.filter(t=>!started.includes(t)),query)
  useLayoutEffect(()=>{
    const system=art.current
    if(!system||!direction)return
    const pane=system.closest('.cbContent')
    if(pane)pane.scrollTop=0
    if(system.closest('.cbPage'))window.scrollTo({top:0,behavior:'instant'})
    system.parentElement?.querySelector('h2')?.focus({preventScroll:true})
    const stop=flyToGlobe(system,flight,still)
    return ()=>{
      if(!still)returnTrip.current=departure(system,direction,planetTone({id:direction}),pose,flight?.sky)
      stop?.()
    }
  },[direction,flight,still,returnTrip,pose])
  const track=j.plan.tracks.find(t=>t.id===j.selected)
  if(!track)return null
  const topics=j.plan.portrait?.axes??[]
  const solved=new Set<string>()
  const learned=new Set<string>()
  const scope=focus?[focus]:rows
  for(const row of scope){
    for(const s of row.steps)if(s.skill)learned.add(s.skill)
    row.track.scene.forEach((s,i)=>{
      const answer=j.played[row.track.id]?.[i]
      if(s.skill&&answer!==undefined&&s.choices[answer]?.correct)solved.add(s.skill)
    })
  }
  const skills=scope.flatMap(r=>r.track.skills)
  const completed=scope.reduce((n,r)=>n+r.completed,0)
  const finished=scope.filter(r=>r.total&&r.total===r.completed).length
  const topicsDone=new Set([...learned,...solved])
  const examples=new Set(skills.filter(s=>s.status==='Есть пример').map(s=>s.name))
  const groups:[string,string[]][]=[
    ['Есть решение',[...solved]],
    ['Пройдены материалы',[...learned].filter(s=>!solved.has(s))],
    ['Есть пример из опыта',[...examples].filter(s=>!solved.has(s)&&!learned.has(s))],
    ['В плане',[...new Set(skills.map(s=>s.name))].filter(s=>!learned.has(s)&&!solved.has(s)&&!examples.has(s))]
  ]
  const child=!!(j.plan.portrait?.minor||track.school_area)
  const since=j.job_status==='looking'&&j.job_since?Math.max(1,Math.floor((Date.parse(localDate())-Date.parse(j.job_since))/86400000)+1):0
  function tune(a?:Axis){pick(a);show('interests')}
  return <section className="studyProfile" data-testid="profile-overview" aria-label="Обзор профиля">
    {focus?<section className="profileFocus" data-testid="profile-direction" data-direction={focus.track.id}>
      <h2 tabIndex={-1}>{focus.title}</h2>
      <div className="profileFocusArt" ref={art}><Planet tone={planetTone(focus.track)} orbit pose={pose} arrival={flight?.longitude} city={city?.marker}/></div>
      {scores?.[focus.track.id]!==undefined&&<div className="focusFit"><FitBadge score={scores[focus.track.id]} label/></div>}
      <div className="profileProgress">
        <strong>Отмечено {focus.completed} из {focus.total} шагов</strong><b>{focus.percent}%</b>
        <progress value={focus.completed} max={focus.total||1} aria-label="Прогресс направления"/>
      </div>
      <p>{focus.track.why.replace(/^(Для сравнения попробуй другую задачу — |Пока мало данных\. Для пробы можно )/,'В этой роли предстоит ')}</p>
      <button className="gPrimary" type="button" data-testid="profile-map"
        onClick={()=>openMap(focus.track.id)}>{started.includes(focus.track)?'Открыть план':'Начать обучение'}<ArrowRight size={17}/></button>
      {city?.explore&&city.entry('profile-city')}
    </section>:<DirectionSky mode="profile" journey={j} rows={rows} query={query} search={search} scores={scores} returnTrip={returnTrip}
      resume={t=>openMap(t.id)} openRanking={openRanking}
      open={(t,arrival)=>inspect(t.id,arrival)}/>}
    <StudyStreak profile/>
    <section className="profileReport profileSection" data-testid="profile-achievements">
      <h3><Trophy size={18}/>{focus?'Прогресс в направлении':'Личный прогресс'}</h3>
      {city&&!city.explore&&city.entry('profile-city')}
      {city?.game}
      {!focus&&<div className="profileTotals">
        <div><b>{rows.length}</b>Направления</div>
        <div><b>{completed}</b>Мои отметки</div>
        <div><b>{topicsDone.size}</b>Темы</div>
      </div>}
      {!focus&&openRanking&&<button type="button" className="profileLink profileOffers" data-testid="profile-ranking" onClick={openRanking}>Общий рейтинг<ChevronRight size={17}/></button>}
      {finished>0&&<p className="profileFinish"><Check size={17}/>{focus?'План выполнен':'Завершено планов — '+finished}</p>}
      {topicsDone.size>0?<div className="profileTopics" aria-label="Изученные темы">
        {Array.from(topicsDone).slice(0,5).map(topic=><span key={topic}>{topic}</span>)}
        {topicsDone.size>5&&<span>Ещё {topicsDone.size-5}</span>}
      </div>:
        !city?.level&&<p>Пройди первый материал или реши задачу на практике. Здесь появятся твои результаты.</p>}
      {focus&&focus.steps.length>0&&<ul className="profileCompleted">{focus.steps.map(s=>
        <li key={s.id}><Check size={16}/>{s.title}</li>)}</ul>}
      <details className="skillOverview" data-testid="skill-overview" key={focus?.track.id??'all'}>
        <summary>{focus?'Навыки направления':'Навыки по всем направлениям'}<ChevronDown size={16}/></summary>
        {groups.map(([heading,values])=>values.length>0&&<div className={'profileSkills'+(heading==='В плане'?' future':'')} key={heading}>
          <small>{heading}</small><div>{values.map(s=><span key={s}>{s}</span>)}</div>
        </div>)}
      </details>
    </section>
    {!focus&&<>
    <SuggestedTracks tracks={suggestions} all={j.plan.tracks} profile scores={scores} select={t=>inspect(t.id)}/>
    {identity}
    {!child&&<div className="profileSection">
      <button className="profileLink" type="button" onClick={()=>show('search')} data-testid="edit-search">
        <BriefcaseBusiness size={19}/><span><strong>{j.job_status?searchLabels[j.job_status]:'Поиск работы'}</strong>
        <small>{[j.experience_months!==undefined?'Опыт · '+duration(j.experience_months):'Указать опыт',since?'Дней в поиске · '+since:''].filter(Boolean).join(' · ')}</small></span><PenLine size={17}/>
      </button>
      <button className="profileLink profileOffers" type="button" data-testid="profile-jobs" onClick={openJobs}>Вакансии и отклики<ChevronRight size={17}/></button>
    </div>}
    <details className="profileSection profileInterests" data-testid="profile-interests" onToggle={e=>{if(e.currentTarget.open)try{localStorage.setItem(studentKey('pulse.review.at'),String(Date.now()))}catch{/* optional */}}}>
      <summary><Heart size={18}/>Мои интересы<ChevronDown size={17}/></summary>
      <AxisList axes={topics} onCorrect={tune}/>
      <button type="button" className="profileLink profileOffers" data-testid="tune" onClick={()=>tune()}>Уточнить интересы<PenLine size={16}/></button>
    </details>
    <LegacyCache/>
    {edit==='search'&&<SearchSettings journey={j} save={save} close={()=>show(undefined)}/>}
    {edit==='interests'&&<Tuning journey={j} save={save} track={track} still={still} initialAxis={axis} close={()=>show(undefined)}/>}
    </>}
  </section>
}
