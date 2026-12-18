import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Check,ChevronDown,ChevronRight,Flame,FolderGit2,Gamepad2,GraduationCap,Pause,Play,Snowflake,Target,Trophy,X} from 'lucide-react'
import type {Journey,Track} from './api'
import type {summaryFor} from './Pathways'
import {usePlanetSeed} from './PlanetIdentity'
import {PlanetStill,planetTone} from './PlanetPalette'
import {previewStudy} from './previewStudy'
import {guestLevel} from './gameStorage'
import {confirmedGame,useAccountGame} from './gameSync'
import {solarScene} from './ChatSolar'
import {starStage,starStages} from './StarLight'
import {exercises,guestPractice,sunChange,type SunActivity} from './sunActivity'
import {dayCount,useStudyCalendar} from './StudyStreak'
import {useProjectSummary} from './projectPoints'
import {useRanking} from './Leaderboard'
import './SunOverview.css'

type Rows=ReturnType<typeof summaryFor>[]

function summarize(j:Journey,rows:Rows,seed:string,account:boolean){
  const topics=new Set<string>()
  const confirmed=account?confirmedGame(seed):undefined
  const log=account?confirmed?.practice??{}:guestPractice(seed)
  // Only the server can award credit in a cabinet. The local plan supplies
  // titles and ordering, never step, scene, lab or city scores.
  const unique=new Map(rows.filter(r=>!account||typeof r.track.id==='string'&&String(planetTone(r.track))===r.track.id)
    .map(row=>[row.track.id,row]))
  const directions=[...unique.values()].map(row=>{
    const {track}=row
    const study=previewStudy(j,track)
    const done=new Set(account?confirmed?.verified[track.id]:study.done)
    const next=study.track.steps.find(s=>!done.has(s.id))
    const steps=study.track.steps.filter(s=>done.delete(s.id))
    const solved=track.scene.flatMap((scene,index)=>{
      if(account){
        if(!confirmed?.scenes[track.id]?.includes(index))return []
      }else{
        const answer=j.played[track.id]?.[index]
        if(answer===undefined||!scene.choices[answer]?.correct)return []
      }
      if(scene.skill)topics.add(scene.skill)
      return [index]
    })
    for(const step of steps)if(step.skill)topics.add(step.skill)
    const practice=exercises(log,track.id)
    const lab=[...practice].filter(key=>key.startsWith('lab-')).length
    const correct=solved.length+practice.size+(account?0:Math.max(0,(track.lab?.score??0)-lab))
    const city=account?confirmed?.cities[track.id]??0:guestLevel(planetTone(track),seed)
    return {...row,next,steps,completed:steps.length,solved,practice,correct,city}
  })
  const total=directions.reduce((n,r)=>n+r.total,0)
  const steps=directions.reduce((n,r)=>n+r.completed,0)
  const practice=directions.reduce((n,r)=>n+r.correct,0)
  const city=directions.reduce((n,r)=>n+r.city,0)
  const finished=directions.filter(r=>r.total>0&&r.completed===r.total).length
  const earned=steps+practice+city
  function valid(event:SunActivity){
    const row=directions.find(r=>r.track.id===event.track)
    if(!row)return false
    if(event.kind==='step')return row.steps.some(s=>s.id===event.id)
    if(event.kind==='scene')return row.solved.includes(Number(event.id))
    if(event.kind==='city')return row.city>=Number(event.id)
    return row.practice.has(event.kind+'-'+event.id)
  }
  return {account,directions,topics:[...topics],finished,total,steps,practice,city,earned,level:Math.min(100,earned),xp:earned*10,valid}
}

export function useSunProgress(j:Journey,rows:Rows,seed:string){
  const account=useAccountGame()
  const [revision,refresh]=useState(0)
  useEffect(()=>{
    const sync=()=>refresh(n=>n+1)
    window.addEventListener(sunChange,sync)
    window.addEventListener('pulse:progress-changed',sync)
    return ()=>{
      window.removeEventListener(sunChange,sync)
      window.removeEventListener('pulse:progress-changed',sync)
    }
  },[])
  // The query only changes the orbit, never the totals or progression.
  return useMemo(()=>({...summarize(j,rows,seed,account),revision}),[j,rows,seed,revision,account])
}

type Props={
  journey:Journey,progress:ReturnType<typeof useSunProgress>,origin:HTMLButtonElement|null,
  paused:boolean,close:()=>void,resume:(t:Track)=>void,openRanking?:()=>void
}

export function SunOverview({progress:p,origin,paused,close,resume,openRanking}:Props){
  const seed=usePlanetSeed()
  const ref=useRef<HTMLDialogElement>(null)
  const star=useRef<HTMLCanvasElement>(null)
  const view=useRef<ReturnType<typeof solarScene>|null>(null)
  const [frozen,freeze]=useState(paused)
  const {key,current}=useStudyCalendar()
  const projects=useProjectSummary(true)
  const rank=useRanking(openRanking?'all':undefined).board?.mine
  const stage=starStage(p.level)
  const currentStar=starStages[stage],next=starStages[stage+1]
  const finished=p.directions.length>0&&p.finished===p.directions.length
  const toggle=frozen?'Продолжить вращение Солнца':'Приостановить вращение Солнца'
  useLayoutEffect(()=>{
    const dialog=ref.current!,canvas=star.current!
    const trigger=document.activeElement
    const start=origin?.getBoundingClientRect()
    dialog.showModal()
    const scene=solarScene(canvas,true,true)
    view.current=scene
    scene.select([],seed)
    const still=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches||
      document.documentElement.matches('[data-still],[data-contrast]')
    let flight:Animation|undefined
    if(!still&&start?.width){
      const target=canvas.getBoundingClientRect()
      const x=start.left+start.width/2-target.left-target.width/2
      const y=start.top+start.height/2-target.top-target.height/2
      const scale=start.width/(target.width*.2)
      flight=canvas.animate([{transform:'translate('+x+'px,'+y+'px) scale('+scale+')'},{transform:'none'}],
        {duration:350,easing:'cubic-bezier(.18,.75,.22,1)'})
    }
    return ()=>{
      flight?.cancel()
      scene.dispose()
      view.current=null
      dialog.close()
      if(trigger instanceof HTMLElement&&trigger.isConnected)trigger.focus({preventScroll:true})
    }
  },[seed,origin])
  useLayoutEffect(()=>{view.current?.setLevel(p.level);view.current?.pause(frozen,false)},[seed,p.level,frozen])
  return createPortal(<dialog className="sunOverview" ref={ref} data-testid="sun-overview" aria-labelledby="sun-heading"
    onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="sunBody">
      <div className="sunTitle">
        <h2 id="sun-heading">Общая статистика</h2>
        <button type="button" className="sunIcon" aria-label="Закрыть" onClick={close} data-testid="sun-close"><X size={21}/></button>
      </div>
      <div className="sunHero" data-stage={stage}
        style={{'--sun-accent':currentStar.accent,'--sun-glow':currentStar.glow+'42'} as React.CSSProperties}>
        <div className="sunPortrait"><canvas aria-hidden ref={star}/>
          <button type="button" className="sunMotion" aria-label={toggle} title={toggle} onClick={()=>freeze(v=>!v)}>
            {frozen?<Play size={14}/>:<Pause size={14}/>}
          </button>
        </div>
        <div className="sunGrowth">
          <div className="sunNumbers">Уровень {p.level}<i/>{p.xp} XP</div>
          <h3>{currentStar.title}</h3>
          <progress aria-label="Рост Солнца до следующей стадии" value={next?p.level-currentStar.level:1} max={next?next.level-currentStar.level:1}/>
          <small>{next?next.title+' · уровень '+next.level:'Солнце достигло высшей стадии'}</small>
        </div>
      </div>
      <div className="sunMetrics">
        <div><GraduationCap size={19}/><strong data-testid="sun-steps" data-completed={p.steps}>{p.steps} из {p.total}</strong><span>{p.account?'Проверенные шаги':'Шаги плана'}</span></div>
        <div><Target size={19}/><strong>{p.practice}</strong><span>Верные решения</span></div>
        <div><Gamepad2 size={19}/><strong>{p.city}</strong><span>Задания в игре</span></div>
      </div>
      <details className="sunDetails">
        <summary>Как растёт Солнце<ChevronDown size={16}/></summary>
        <p>{p.account?'Ты получаешь 10 XP за подтверждённый шаг, верное решение или новую миссию в Авроре. Подтверди шаг тестом или на учебной платформе. Галочка помогает вести план и не даёт опыта.':
          'Каждый пройденный шаг, верное решение или задание в Авроре даёт 10 XP. Если вернуть шаг в работу, его опыт вычитается.'} Повторы не суммируются. Каждые 10 XP дают один уровень до 100-го. Затем опыт продолжает расти.</p>
        <ol>{starStages.map(({title,level},i)=><li key={title} aria-current={i===stage?'step':undefined}>
          <span>{level}</span>{title}{i<=stage&&<Check size={15}/>}</li>)}</ol>
      </details>
      {key&&<div className="sunRhythm">
        <div><Flame size={18}/><strong>Серия · {dayCount(current.length)}</strong><Snowflake size={16}/><span>Заморозки · {current.freezes}</span></div>
        <p>Активность за последние 7 и 30 дней</p>
        <div className="sunWeeks">{[7,30].map((n,i)=>{
          const active=i?current.lastMonth:current.lastWeek
          return <div key={n}><strong>{active} из {n}</strong>
            <progress aria-label={'Активные дни за '+n+' дней'} max={n} value={active}/></div>
        })}</div>
      </div>}
      <div className="sunRecords">
        <div><FolderGit2 size={18}/><span>Проекты в портфолио</span><strong>{projects?.count??(projects===null?'—':'…')}</strong></div>
        {openRanking&&<button type="button" onClick={()=>{close();openRanking()}}>
          <Trophy aria-hidden size={18}/><span>Общий рейтинг<small>Проверенные шаги и Git-проекты</small></span>
          {rank&&<strong>{rank.place}-е место</strong>}<ChevronRight size={17}/>
        </button>}
        {projects===null&&<small>Не удалось загрузить проекты. <button type="button" onClick={()=>window.dispatchEvent(new Event('pulse:portfolio-changed'))}>Повторить</button></small>}
      </div>
      {p.topics.length>0&&<details className="sunDetails">
        <summary>Изученные темы · {p.topics.length}<ChevronDown size={16}/></summary>
        <div className="sunTopics">{p.topics.map(name=><span key={name}>{name}</span>)}</div>
      </details>}
      <div className="sunDirections">
        <h3>{p.directions.length===1?'Моё направление':'Мои направления'} <span>{p.directions.length}</span></h3>
        {finished&&<p>Все шаги пройдены. Можно вернуться к материалам.</p>}
        {p.directions.map(r=><button type="button" key={r.track.id} data-direction={r.track.id} data-testid="sun-direction"
          onClick={()=>{close();resume(r.track)}} aria-label={'Открыть план · '+r.title+' · '+r.completed+' из '+r.total}>
          <PlanetStill className="sunPlanet" tone={planetTone(r.track)}/>
          <span><strong>{r.title}</strong><small>{r.track.paused?'На паузе':r.next?'Дальше · '+r.next.title:r.total?'Все шаги пройдены':'Открыть направление'}</small></span>
          <b>{r.completed}/{r.total}</b><ChevronRight size={17}/>
        </button>)}
      </div>
    </div>
  </dialog>,document.body)
}
