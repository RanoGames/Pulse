import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {ArrowLeft,ChevronDown,ChevronLeft,ChevronRight,Crown,EyeOff,Trophy} from 'lucide-react'
import {Sheet} from './GalleryUI'
import {Planet,planetTone} from './Planet'
import {PlanetOwner} from './PlanetIdentity'
import type {Journey} from './api'
import {startedTracks,summaryFor} from './Pathways'
import {request,session} from './cabinetClient'
import {flushMap,registered,student} from './studentSession'
import {demoStudent} from './demoStudent'
import './Leaderboard.css'

type Row={
  name:string,seed:string,track:string,completed:number,total:number,projects?:number,
  score:number,place:number,self:boolean
}
type Board={enabled:boolean,total:number,entries:Row[],mine:Row|null}
type Snapshot={token:string,track:string,board?:Board,unsaved?:boolean,busy?:boolean,error?:string,needsProfile?:boolean}
const format=new Intl.NumberFormat('ru-RU')
const plural=new Intl.PluralRules('ru')
function points(value:number){
  const suffix=plural.select(value)
  return format.format(value)+' '+(suffix==='one'?'балл':suffix==='few'?'балла':'баллов')
}
function members(total:number){
  const suffix=plural.select(total)
  return format.format(total)+' '+(suffix==='one'?'участник':suffix==='few'?'участника':'участников')
}
function subscribe(notify:()=>void){
  window.addEventListener('pulse:progress-changed',notify)
  return ()=>window.removeEventListener('pulse:progress-changed',notify)
}

// A place always comes from a signed-in request, including the small labels on
// the course and Sun. Never show a previous account or scope while refreshing.
export function useRanking(track?:string,saveFirst=false){
  const token=useSyncExternalStore(subscribe,session)
  const [snapshot,set]=useState<Snapshot>()
  const load=useRef<(enabled?:boolean)=>void>(undefined)
  const signedIn=registered(token)&&!demoStudent
  useEffect(()=>{
    if(!track||!signedIn)return
    let revision=0,posting=false,flushing=false
    const base={token,track}
    // Invalidation only. No account data is exchanged between tabs.
    let bus:BroadcastChannel|undefined,projects:BroadcastChannel|undefined
    try{
      bus=new BroadcastChannel('pulse:leaderboard-changed')
      if(track==='all')projects=new BroadcastChannel('pulse:portfolio-changed')
    }catch{/* optional */}
    async function read(enabled?:boolean){
      if(posting||token!==session())return
      const version=++revision
      const current=()=>version===revision&&token===session()
      const changing=enabled!==undefined
      if(changing){
        posting=true
        flushing=false
        set(old=>old&&({...old,busy:true}))
      }
      let unsaved=false
      if(saveFirst&&!changing){
        flushing=true
        try{await flushMap()}catch{unsaved=true}
        if(!current())return
        flushing=false
      }
      try{
        const board=await (enabled===undefined?
          request<Board>('/leaderboard?track='+encodeURIComponent(base.track),token):
          request<Board>('/leaderboard',token,{track,enabled}))
        if(changing&&current())bus?.postMessage(null)
        else if(changing&&token===session())window.dispatchEvent(new Event('pulse:progress-changed'))
        if(current())set(old=>({...base,board,unsaved:changing?old?.unsaved:unsaved}))
      }catch(e){
        if(!current())return
        if(e instanceof Error&&'status' in e&&(e.status===401||e.status===403)){
          set({...base,error:e.message,needsProfile:true})
        }else set({...base,error:changing?'Не удалось подтвердить изменение участия. Проверь статус ещё раз.':'Не удалось загрузить рейтинг.'})
      }finally{if(changing)posting=false}
    }
    load.current=read
    let pending:number|undefined
    // Saving a map and returning to a tab can each produce several events.
    const refresh=()=>{
      if(document.hidden||flushing)return
      window.clearTimeout(pending)
      pending=window.setTimeout(()=>{if(!document.hidden)void read()},80)
    }
    const timer=saveFirst?window.setInterval(refresh,30_000):undefined
    bus?.addEventListener('message',refresh)
    projects?.addEventListener('message',refresh)
    if(track==='all')window.addEventListener('pulse:portfolio-changed',refresh)
    window.addEventListener('pulse:map-saved',refresh)
    window.addEventListener('pulse:step-verified',refresh)
    window.addEventListener('pulse:progress-changed',refresh)
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    void read()
    return ()=>{
      revision++
      window.clearInterval(timer)
      window.clearTimeout(pending)
      load.current=undefined
      bus?.close()
      projects?.close()
      window.removeEventListener('pulse:portfolio-changed',refresh)
      window.removeEventListener('pulse:map-saved',refresh)
      window.removeEventListener('pulse:step-verified',refresh)
      window.removeEventListener('pulse:progress-changed',refresh)
      window.removeEventListener('focus',refresh)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[track,token,signedIn,saveFirst])
  const data=signedIn&&snapshot?.token===token&&snapshot.track===track?snapshot:undefined
  return {signedIn,board:data?.board,error:data?.error,busy:data?.busy,unsaved:data?.unsaved,needsProfile:data?.needsProfile,
    reload:(enabled?:boolean)=>load.current?.(enabled)}
}

export function RankingButton({track,open}:{track:string,open:()=>void}){
  const {board}=useRanking(track)
  return <button type="button" className="rankingOpen" data-testid="ranking-open" onClick={open}>
    <span className="rankingCup"><Trophy size={19} aria-hidden/></span>
    <strong>Рейтинг</strong>
    <span className="rankingPlace">{board?.mine?board.mine.place+'-е место':board?members(board.total):'Смотреть'}</span>
    <ChevronRight size={18} aria-hidden/>
  </button>
}

// Changing or restarting a course must never hide the way to withdraw.
export function RankingWithdrawal(){
  const {board,busy,error,reload}=useRanking('all')
  const [leaving,leave]=useState(false)
  if(error)return <div className="cbBlock" role="alert">{error}
    <button className="cbLink" type="button" onClick={()=>reload()}>Повторить</button>
  </div>
  if(!board?.enabled)return leaving&&board?<p role="status">Участие отключено. Прогресс сохранён.</p>:null
  return <section className="cbBlock">
    <h3>Участие в рейтинге</h3>
    <p>Другие ученики видят твой псевдоним, планеты, число подтверждённых шагов и баллы. Выход скроет их во всех направлениях.</p>
    <button type="button" className="cbLink" data-testid="ranking-leave" disabled={busy}
      onClick={()=>{leave(true);reload(false)}}>{busy?'Сохраняю…':'Выйти из рейтинга'}</button>
  </section>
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

type Props={title:string,track:string,close:()=>void,still:boolean,journey:Journey,general:boolean,scope:(all:boolean)=>void,openProfile:()=>void}
export function Leaderboard({title,track,close,still,journey,general,scope,openProfile}:Props){
  const direction=general?'all':track
  const {signedIn,board,reload,error,busy,unsaved,needsProfile}=useRanking(direction,true)
  const heading=general?'Все направления и Git-проекты':title
  return <section className="ranking" aria-labelledby="rankTitle" data-testid="ranking" data-direction={direction}>
    <button className="rankBack" type="button" onClick={close} data-testid="ranking-close"><ArrowLeft size={17}/>{history.state?.pulseFrom==='profile'?'В профиль':history.state?.pulseFrom==='paths'?'К направлениям':'К плану'}</button>
    <div className="rankHeading">
      <h1 id="rankTitle" tabIndex={-1}>Рейтинг</h1>{board&&<span>{members(board.total)}</span>}
    </div>
    <div className="rankScope" role="group" aria-label="Вид рейтинга">
      <button type="button" disabled={busy} data-testid="ranking-overall" aria-pressed={general} onClick={()=>scope(true)}>Общий рейтинг</button>
      <button type="button" disabled={busy} data-testid="ranking-direction" aria-pressed={!general} onClick={()=>scope(false)}>Направление</button>
    </div>
    <p className="rankProfession">{heading}</p>
    {!signedIn?<GuestRanking journey={journey} track={track} general={general} still={still} openProfile={openProfile}/>:
      error?<div className="rankTable rankNotice" role="alert">{error}
        {needsProfile&&<button type="button" className="gText" onClick={openProfile}>Перейти в профиль</button>}
        <button type="button" className="gText" data-testid="ranking-retry" onClick={()=>reload()}>Повторить</button>
      </div>:!board?<p role="status">Загружаю рейтинг…</p>:
      <>
        {(unsaved||student?.share)&&<div className="rankTable rankNotice" role="status">
          {unsaved?<>Не удалось сохранить изменения. В рейтинге пока предыдущий результат.
            <button type="button" className="gText" onClick={()=>reload()}>Повторить</button></>:
            'В рейтинге учитывается последняя сохранённая карта. При открытом для HR профиле сохраняй карту вручную.'}
        </div>}
        <RankingTable key={direction} title={heading} board={board} still={still} general={general}
          busy={busy} toggle={()=>reload(!board.enabled)}/>
      </>}
  </section>
}

function Rules({general}:{general:boolean}){
  return <details className="rankRules">
    <summary>Как считаются баллы?<ChevronDown size={16} aria-hidden/></summary>
    <p>Галочки показывают личный прогресс. Для рейтинга пройди тест под шагом в плане или получи подтверждение учебной платформы. Снятие галочки сохранит результат.</p>
    {general?<><p>Каждый подтверждённый материал в сохранённой карте даёт 1 балл. Если он встречается в нескольких направлениях, считаем его один раз.</p>
      <p>За Git-проект можно получить до 5 баллов. Подтверди доступ на запись и сохрани разбор в портфолио. Повторы и форки баллов не дают. При ручной правке или удалении работы её баллы снимаются.</p></>:
      <p>Умножаем долю подтверждённых шагов в направлении на 1 000. За половину плана получишь 500 баллов. Git-проекты учитываются только в общем рейтинге.</p>}
    <p>При равном счёте участники делят место. Опыт Солнца и задания в игре учитываются отдельно.</p>
  </details>
}

function GuestRanking({journey,track,general,still,openProfile}:Pick<Props,'journey'|'track'|'general'|'still'|'openProfile'>){
  const rows=startedTracks(journey).filter(t=>general||t.id===track).map(t=>summaryFor(journey,t))
  const completed=rows.reduce((n,r)=>n+r.completed,0)
  const total=rows.reduce((n,r)=>n+r.total,0)
  return <div className="rankLayout" data-testid="ranking-guest">
    <div className="rankOverview">
      <div className="rankTable rankPreview">
        <div className="rankPodium"><Orbits/><Planet tone={planetTone({id:track})} turning={!still}/></div>
        <strong>Твой прогресс на устройстве</strong>
        <div className="rankBreakdown"><span>Отмечено для себя <b data-testid="ranking-personal">{completed}</b> из {total}</span></div>
      </div>
      <Rules general={general}/>
    </div>
    <section className="rankTable rankConsent">
      <Trophy aria-hidden size={24}/>
      <h2>{demoStudent?'Рейтинг в аккаунте ученика':'Сравни свой прогресс'}</h2>
      <p>{demoStudent?'В демонстрационном режиме рейтинг недоступен.':session()?
        'Добавь логин и пароль в профиле, чтобы открыть рейтинг.':
        'Войди или создай аккаунт в профиле. Можно смотреть рейтинг без участия.'}</p>
      {!demoStudent&&<button type="button" className="gPrimary" data-testid="ranking-profile" onClick={openProfile}>Перейти в профиль<ChevronRight size={17}/></button>}
    </section>
  </div>
}

type TableProps=Pick<Props,'title'|'still'|'general'>&{board:Board,busy?:boolean,toggle:()=>void}
const personKey=(row:Row)=>row.name+row.seed
function RankingTable({title,board,still,general,busy,toggle}:TableProps){
  const {entries,mine,enabled,total}=board
  const [selected,inspect]=useState<string>()
  const people=mine&&!entries.some(row=>row.self)?[...entries,mine]:entries
  const detail=people.findIndex(row=>personKey(row)===selected)
  const person=people[detail]
  function entry(row:Row,index:number){
    const podium=index<3
    return <button type="button" key={personKey(row)} className={podium?'rankLeader':'rankRow'}
      data-testid="ranking-entry" data-place={row.place} data-score={row.score} data-self={row.self}
      aria-haspopup="dialog" aria-label={row.place+'-е место, '+row.name+(row.self?', это ты':'')+', '+points(row.score)+'. Открыть планету'}
      onClick={()=>inspect(personKey(row))}>
      {!podium&&<span className="rankNumber">{row.place}</span>}
      <span className="rankWorld">
        {podium&&row.place===1&&<Crown className="rankCrown" size={29} strokeWidth={1.6} aria-hidden/>}
        <PlanetOwner.Provider value={row.seed}><Planet tone={planetTone({id:row.track})} turning={podium&&!still&&!person}/></PlanetOwner.Provider>
        {podium&&<b className="rankMedal">{row.place}</b>}
      </span>
      <strong>{row.name}</strong>
      <span className="rankPoints">{podium?points(row.score):format.format(row.score)}</span>
      {!podium&&<ChevronRight size={16} aria-hidden/>}
    </button>
  }
  return <>
    <div className="rankLayout">
      <div className="rankOverview">
        <section className="rankHero" aria-label="Лидеры">
          {entries.length?<div className="rankPodium" data-count={Math.min(3,entries.length)}>
            <Orbits/>
            {entries.slice(0,3).map(entry)}
          </div>:<div className="rankPodium rankEmpty" data-testid="ranking-empty">
            <Orbits/><span className="rankingCup"><Trophy size={36}/></span>
            <strong>Здесь пока нет участников</strong>
            <span>{enabled?'Здесь появятся сохранённые результаты.':'Присоединяйся, чтобы добавить свою планету.'}</span>
          </div>}
          {mine&&<>
            <button type="button" className="rankSummary" data-testid="ranking-mine" data-place={mine.place} data-score={mine.score}
              aria-haspopup="dialog" onClick={()=>inspect(personKey(mine))}>
              <Trophy aria-hidden size={21}/><span>Твоё место <strong>{mine.place} из {total}</strong></span>
              <b>{points(mine.score)}</b><ChevronRight size={17} aria-hidden/>
            </button>
            <div className="rankBreakdown" aria-live="polite">
              <span>Подтверждено <b data-testid="ranking-training">{mine.completed}</b> из {mine.total}</span>
              {general&&mine.projects!==undefined&&<span>Проверенные Git-проекты <b data-testid="ranking-projects">+{mine.projects}</b></span>}
            </div>
          </>}
        </section>
        <Rules general={general}/>
      </div>
      <div className="rankAside">
        <section className="rankTable rankConsent" aria-live="polite">
          {enabled?<Trophy size={21} aria-hidden/>:<EyeOff size={21} aria-hidden/>}
          <h2>{enabled?mine?'Ты в рейтинге · '+mine.name:'Участие включено':'Участвовать в рейтинге?'}</h2>
          {enabled&&!mine&&<p>В этом направлении пока нет сохранённого результата.</p>}
          <p>{enabled?'Участие действует для всех направлений. Можно выйти в любой момент без потери прогресса.':
            'Ученики увидят твой постоянный псевдоним, планеты, число подтверждённых шагов и баллы в общем рейтинге и по направлениям. Логин останется скрытым.'}</p>
          <button type="button" className={enabled?'gText':'gPrimary'} disabled={busy}
            data-testid={enabled?'ranking-leave':'ranking-join'} onClick={toggle}>
            {busy?'Сохраняю…':enabled?'Выйти из рейтинга':'Участвовать'}
          </button>
        </section>
        {entries.length>3&&<section className="rankTable" aria-label="Остальные участники">
          <div className="rankLabels"><span>Место</span><span>Участник</span><span>Баллы</span></div>
          {entries.slice(3).map((row,i)=>entry(row,i+3))}
          {total>entries.length&&<p className="rankLimit">Показано {entries.length} из {total}</p>}
        </section>}
      </div>
    </div>
    {person&&<Sheet title={person.self?'Твоя планета':person.name} close={()=>inspect(undefined)}>
      <div className="rankViewer" data-testid="ranking-viewer" data-place={person.place}>
        <p>{title}</p>
        <div className="rankViewerArt">
          <PlanetOwner.Provider value={person.seed}><Planet key={person.name+person.track} orbit tone={planetTone({id:person.track})}/></PlanetOwner.Provider>
        </div>
        <small>Потяни планету, чтобы повернуть</small>
        <div className="rankViewerNav">
          {people.length>1&&<button type="button" aria-label="Предыдущий участник" onClick={()=>inspect(personKey(people[(detail+people.length-1)%people.length]))}><ChevronLeft size={20}/></button>}
          <div aria-live="polite">
            <strong>{person.place}-е место · {points(person.score)}</strong>
            <span>Подтверждено {person.completed} из {person.total}</span>
            {general&&person.projects!==undefined&&<span>Проверенные Git-проекты · +{person.projects}</span>}
          </div>
          {people.length>1&&<button type="button" aria-label="Следующий участник" onClick={()=>inspect(personKey(people[(detail+1)%people.length]))}><ChevronRight size={20}/></button>}
        </div>
      </div>
    </Sheet>}
  </>
}
