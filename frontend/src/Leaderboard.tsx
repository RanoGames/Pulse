import {useState} from 'react'
import {ArrowLeft,ChevronDown,ChevronLeft,ChevronRight,Crown,Trophy} from 'lucide-react'
import {Sheet} from './GalleryUI'
import {Planet} from './Planet'
import {PlanetOwner,usePlanetSeed} from './PlanetIdentity'
import type {Journey} from './api'
import {startedTracks,summaryFor} from './Pathways'
import {useProjectPoints} from './projectPoints'
import './Leaderboard.css'

// Synthetic participants only. Keep the same people (and their planet seeds)
// between visits while varying which of them leads each profession.
const participants=[
  ['Анна Крылова','b26a13e12366975c4d5adffc81e0d53f'],
  ['Марк Титов','5f6ce7b23799a628138f7da5d9ed3711'],
  ['Вера Лебедева','778cfa22930492bd955ea9cff5807482'],
  ['Артём Орлов','7c355018b1ac19484f708ba5f2bb336a'],
  ['Карина Волкова','21b5b0365ad96836fe24e1058aef54ac'],
  ['Лев Морозов','706c68b627ac86ae62f2c088ab23a8a6'],
  ['София Соколова','597a0225db75d9a5c9d83943738e037c'],
  ['Илья Смирнов','930589837b9186ba73b62b251a187971'],
  ['Даша Попова','8c57c553874b3d14643b86b93bfb5d0e'],
  ['Егор Зайцев','e1b7013047ca93b73dae71a53b8c691a'],
  ['Алиса Павлова','f604588779cd2ae963d42b212c72abaf']
]
// Completed steps, plan length, and project points of each demo participant.
const progress=[[11,12,9],[9,11,8],[7,9,7],[3,4,5],[7,11,4],[5,9,3],[5,11,2],[4,11,2],[2,7,2],[2,9,1],[1,8,1]]
const format=new Intl.NumberFormat('ru-RU')
const plural=new Intl.PluralRules('ru')
function points(value:number){
  const suffix=plural.select(value)
  return format.format(value)+' '+(suffix==='one'?'балл':suffix==='few'?'балла':'баллов')
}
function participant(name:string,seed:string,completed:number,total:number,projects?:number){
  const score=projects!==undefined?completed+projects:total?Math.round(completed*1000/total):0
  return {name,seed,completed,total,projects,self:!seed,score}
}
export function standings(tone:number,completed:number,total:number,projects?:number){
  const samples=progress.map(([done,steps,bonus],index)=>{
    const [name,seed]=participants[(index+tone*3+7)%participants.length]
    return participant(name,seed,done,steps,projects===undefined?undefined:bonus)
  })
  const me=participant('Ты','',completed,total,projects)
  const sorted=[...samples,me].sort((a,b)=>b.score-a.score)
  const entries=sorted.map(person=>({...person,place:1+sorted.findIndex(row=>row.score===person.score)}))
  return {tone,entries,mine:entries.find(row=>row.self)!}
}
type Board=ReturnType<typeof standings>
export function overall(journey:Journey,projects:number){
  const rows=startedTracks(journey).map(track=>summaryFor(journey,track))
  return standings(0,rows.reduce((n,r)=>n+r.completed,0),rows.reduce((n,r)=>n+r.total,0),projects)
}

export function RankingButton({board,open}:{board:Board,open:()=>void}){
  return <button type="button" className="rankingOpen" data-testid="ranking-open" onClick={open}>
    <span className="rankingCup"><Trophy size={19} aria-hidden/></span>
    <strong>Рейтинг</strong>
    <span className="rankingPlace">{board.mine.place}-е место</span>
    <ChevronRight size={18} aria-hidden/>
  </button>
}

function Orbits(){
  return <svg className="rankSky" viewBox="0 0 460 260" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <g fill="none" stroke="currentColor">
      <ellipse cx="227" cy="139" rx="268" ry="78" transform="rotate(-13 227 139)"/>
      <ellipse cx="227" cy="139" rx="296" ry="112" transform="rotate(-13 227 139)" strokeDasharray="3 7"/>
    </g>
    {[[51,76,5],[141,58,4],[302,40,5],[407,68,6],[162,153,4],[331,81,3],[311,179,3]].map(([x,y,r])=>
      <path key={x} transform={'translate('+x+' '+y+') scale('+r+')'} fill="#51a38b" d="M0 -1Q.1 -.13 1 0Q.1 .1 0 1Q-.12 .1 -1 0Q-.08 -.1 0 -1"/>)}
    <circle cx="92" cy="98" r="2.6" fill="#dbad4e"/><circle cx="331" cy="55" r="2.5" fill="#dcaa43"/>
  </svg>
}

type Props={title:string,board:Board,close:()=>void,still:boolean,journey:Journey,general:boolean,scope:(all:boolean)=>void}
export function Leaderboard({title,board,close,still,journey,general,scope}:Props){
  const projects=useProjectPoints(general)
  const heading=general?'Все направления и Git-проекты':title
  return <section className="ranking" aria-labelledby="rankTitle" data-testid="ranking" data-direction={general?'all':board.tone}>
    <button className="rankBack" type="button" onClick={close} data-testid="ranking-close"><ArrowLeft size={17}/>{history.state?.pulseFrom==='profile'?'В профиль':history.state?.pulseFrom==='paths'?'К направлениям':'К плану'}</button>
    <div className="rankHeading">
      <h1 id="rankTitle" tabIndex={-1}>Рейтинг</h1><span>Демо · Соперники вымышлены</span>
    </div>
    <div className="rankScope" role="group" aria-label="Вид рейтинга">
      <button type="button" data-testid="ranking-overall" aria-pressed={general} onClick={()=>scope(true)}>Общий рейтинг</button>
      <button type="button" data-testid="ranking-direction" aria-pressed={!general} onClick={()=>scope(false)}>Направление</button>
    </div>
    <p className="rankProfession">{heading}</p>
    {projects===undefined?<p role="status">Загружаю баллы за проекты…</p>:
      projects===null?<div role="alert">Не удалось загрузить баллы за проекты. <button type="button" className="gText" data-testid="ranking-retry" onClick={()=>window.dispatchEvent(new Event('pulse:portfolio-changed'))}>Повторить</button></div>:
      <RankingTable title={heading} board={general?overall(journey,projects):board} still={still}/>}
  </section>
}

function RankingTable({title,board,still}:Pick<Props,'title'|'board'|'still'>){
  const {entries,tone,mine}=board
  const seed=usePlanetSeed()
  const [selected,inspect]=useState<string>()
  const detail=entries.findIndex(row=>row.seed===selected)
  const person=entries[detail]
  function entry(index:number){
    const row=entries[index],podium=index<3
    return <button type="button" key={row.seed||'self'} className={podium?'rankLeader':'rankRow'}
      data-testid="ranking-entry" data-place={row.place} data-score={row.score} data-self={row.self}
      aria-haspopup="dialog" aria-label={row.place+'-е место, '+row.name+', '+points(row.score)+'. Открыть планету'}
      onClick={()=>inspect(row.seed)}>
      {!podium&&<span className="rankNumber">{row.place}</span>}
      <span className="rankWorld">
        {index===0&&<Crown className="rankCrown" size={29} strokeWidth={1.6} aria-hidden/>}
        <PlanetOwner.Provider value={row.seed||seed}><Planet tone={tone} turning={podium&&!still&&!person}/></PlanetOwner.Provider>
        {podium&&<b className="rankMedal">{row.place}</b>}
      </span>
      <strong>{podium?row.name.split(' ')[0]:row.name}</strong>
      <span className="rankPoints">{podium?points(row.score):format.format(row.score)}</span>
      {!podium&&<ChevronRight size={16} aria-hidden/>}
    </button>
  }
  return <>
    <div className="rankLayout">
      <div className="rankOverview">
        <section className="rankHero" aria-label="Тройка лидеров">
          <div className="rankPodium">
            <Orbits/>
            {[0,1,2].map(entry)}
          </div>
          <button type="button" className="rankSummary" data-testid="ranking-mine"
            aria-haspopup="dialog" onClick={()=>inspect(mine.seed)}>
            <Trophy aria-hidden size={21}/><span>Твоё место <strong>{mine.place} из {entries.length}</strong></span>
            <b>{points(mine.score)}</b><ChevronRight size={17} aria-hidden/>
          </button>
          {mine.projects!==undefined&&<div className="rankBreakdown" aria-live="polite">
            <span>Шаги обучения <b data-testid="ranking-training">{mine.completed}</b></span>
            <span>Git-проекты <b data-testid="ranking-projects">+{mine.projects}</b></span>
          </div>}
        </section>
        <details className="rankRules">
          <summary>Как считаются баллы?<ChevronDown size={16} aria-hidden/></summary>
          {mine.projects!==undefined?<p>Каждый пройденный шаг в любом направлении даёт 1 балл. За Git-проект можно получить до 5 баллов. Подтверди доступ на запись и сохрани разбор в портфолио. Повторы и форки баллов не дают. При ручной правке или удалении работы её баллы снимаются. При равном счёте участники делят место.</p>:
            <p>За весь план можно получить 1 000 баллов. Каждый шаг стоит одинаково в пределах твоего плана. При равном счёте участники делят место.</p>}
          <p>Это демо. Остальные участники вымышлены, твой результат виден только тебе.</p>
        </details>
      </div>
      <section className="rankTable" aria-label="Остальные участники">
        <div className="rankLabels"><span>Место</span><span>Участник</span><span>Баллы</span></div>
        {entries.slice(3).map((_,i)=>entry(i+3))}
      </section>
    </div>
    {person&&<Sheet title={person.self?'Твоя планета':person.name} close={()=>inspect(undefined)}>
      <div className="rankViewer" data-testid="ranking-viewer" data-place={person.place}>
        <p>{title}</p>
        <div className="rankViewerArt">
          <PlanetOwner.Provider value={person.seed||seed}><Planet key={person.seed} orbit tone={tone}/></PlanetOwner.Provider>
        </div>
        <small>Потяни планету, чтобы повернуть</small>
        <div className="rankViewerNav">
          <button type="button" aria-label="Предыдущий участник" onClick={()=>inspect(entries[(detail+entries.length-1)%entries.length].seed)}><ChevronLeft size={20}/></button>
          <div aria-live="polite">
            <strong>{person.place}-е место · {points(person.score)}</strong>
            <span>Пройдено шагов — {person.completed} из {person.total}</span>
            {person.projects!==undefined&&<span>Git-проекты · +{person.projects}</span>}
          </div>
          <button type="button" aria-label="Следующий участник" onClick={()=>inspect(entries[(detail+1)%entries.length].seed)}><ChevronRight size={20}/></button>
        </div>
      </div>
    </Sheet>}
  </>
}
