import {lazy, Suspense, useEffect, useId, useLayoutEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref} from 'react'
import {createPortal} from 'react-dom'
import {ArrowRight, Bell, BriefcaseBusiness, CalendarDays, Camera, ChevronDown, ChevronLeft, CircleUserRound, Copy, Eye, EyeOff, FolderClock, KeyRound, LogOut, PenLine, QrCode, RefreshCw, Save, Type, X} from 'lucide-react'
import type {Axis, Journey, Profile, ScheduleEvent, Step} from './api'
import {roleTitle} from './Insight'
import {Planet, planetScore, planetTone} from './Planet'
import {GlassSwitch} from './LiquidGlass'
import {guestPlanet,switchPlanet,usePlanetSeed,validSeed} from './PlanetIdentity'
import {previewStudy} from './previewStudy'
import {startedIds} from './Pathways'
import StudyProfile from './StudyProfile'
import type {PlanetFlight,PlanetReturn} from './PlanetArrival'
import './Cabinet.css'
import './CabinetVisibility.css'
import {demoStudent,partnerId,studentPath,type Partner} from './demoStudent'
import {clearEvent,payload,remember,request,session} from './cabinetClient'
import StudentAuth from './StudentAuth'
import {guestStorage,isGuest,watchGuestStorage} from './guestProfile'
import {authenticate,enter,flushMap,forget,isUnauthorized,logout,registered,student,updateStudentState} from './studentSession'
import {flushGame,type useGameSync} from './gameSync'
import {RankingWithdrawal} from './Leaderboard'
export {request,payload,session,clearCabinetSession} from './cabinetClient'
import {RoomEntry} from './RoomCheckin'
import {Portfolio,SavedChats,type Evidence} from './Portfolio'
import {isHttpsLink,isMaterialLink} from './safeLink'
import './StudentCabinet.css'

type EventInfo = Pick<ScheduleEvent,'id'|'label'|'title'|'url'|'document_required'|'document_label'>
type Booking = EventInfo & {status:'joined'|'visited'|'cancelled'}
type Card = {id:string, title:string, url:string, deadline:string, kind:'course'|'internship'|'vacancy'}
type Application = Card & {letter?:string,status:'pending'|'accepted'|'declined'|'cancelled', submission:string, when:string}
type Invite = {id:string,topic:string,title?:string,url?:string,offer?:string,demo_contact?:string,status:'pending'|'accepted'|'declined'}
type Version = {version:number, when:string, role:string, done:number, total:number}
type Account = {
 login?:string,
 partner?:Partner,
 planet_seed?:string|null,
 selected?:string|null,demo?:boolean,
 pilot?:boolean,pilot_available?:boolean,
 has_watches?:boolean,
 work_format:string,
 minor:boolean,guardian:boolean, id:string, version:number, versions:Version[], share:boolean, notify:boolean,
 event:EventInfo|null, events:Booking[], invites:Invite[], gaps:string[], follow:string[],
 offers:(Card&{description:string,reason?:string})[], applications:Application[],
 notes:{id:string, text:string, url:string|null, when:string}[],news?:{id:string,text:string,url:string,when:string,unread:boolean}[]
}
type Ticket = {code:string, matrix:string[]}
export type Candidate = Omit<Version,"when"|"version"> & {
 roles?:{id:string,title:string,done:number,total:number}[],completed_skills?:string[],example_skills?:string[],
 job_status?:Journey['job_status'],job_since?:string,experience_months?:number,id:string,shared_at?:string,work_format:string,skills:string[],studying:string[],shortlisted:boolean,artSeed?:string,axes:{id:string,value:number}[], visits:number, progress:Version[], invites:Invite[], applications:Application[],portfolio?:Evidence[]}
type OverviewProps = {stage?:Profile['stage'], year?:string, step?:Step, sampleMode?:boolean, journey?:Journey}
type PhoneProfile={map:()=>void,target:HTMLDivElement|null,active:boolean,open:()=>void,back:()=>void,direction?:string,openDirection:(id:string)=>void,ranking?:()=>void}
type Props = OverviewProps & {onPlanet:(seed:string)=>void,saveJourney:(j:Journey)=>void,openJobs:()=>void,still:boolean,phoneProfile?:PhoneProfile,minor?:boolean,guardian?:boolean,sber?:boolean,onGuardian?:(v:boolean)=>void,onSber?:(v:boolean)=>void, onRestore:(j:Journey)=>void,onAccess:()=>void}
const pageSize=3
const waiting=(a?:Account)=>(a?.invites.filter(i=>i.status==='pending').length??0)+(a?.news?.filter(n=>n.unread).length??0)
const SubscriptionList=lazy(()=>import('./CareerLife').then(m=>({default:m.SubscriptionList})))
const consent='Согласен на хранение до 12 версий карты, прогресса и записей в кабинете до удаления аккаунта.'
const status={pending:'Ожидает ответа',accepted:'Принято',declined:'Отклонено',joined:'Заявка в Пульсе',cancelled:'Отменено',visited:'Посещение подтверждено'}
const tabs=['Карта','Портфолио','События','Заявки','Входящие','Доступ'] as const
const kind={course:'Курс',internship:'Стажировка',vacancy:'Вакансия'}
const deadline=(s:string)=>s.split('-').reverse().join('.')
export {HRPanel} from './HRPanel'
const date=(s:string)=>new Date(s).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})

export function useAction(){
 const [busy,working]=useState(false)
 const [error,warn]=useState('')
 const [notice,info]=useState('')
 async function run(fn:()=>Promise<void>){
   if(busy)return
   working(true);warn('');info('')
   try{await fn()}catch(e){warn(e instanceof Error&&e.name==='Error'?e.message:'Нет связи с кабинетом. Попробуй ещё раз.')}
   finally{working(false)}
 }
 return {busy,run,info,warn,feedback:error?<p className="cbError" role="alert">{error}</p>:notice?<p role="status" className="cbNotice">{notice}</p>:null}
}
function displayQR(t:Ticket){
 const size=t.matrix.length+8
 return <svg className="cbQR" role="img" aria-label="Пропуск на событие" viewBox={'0 0 '+size+' '+size} shapeRendering="crispEdges">
   <rect width={size} height={size} fill="white"/>
   <path d={t.matrix.flatMap((row,y)=>row.split('').map((bit,x)=>bit==='1'?'M'+(x+4)+' '+(y+4)+'h1v1h-1z':'')).join('')} fill="black" stroke="none"/>
 </svg>
}
type Draft={goal:string,metric:string,notes:string[],step:number,revision?:string,when?:string}
const projectSteps=['1. Сформулируй гипотезу','2. Проверь данные','3. Объясни вывод']
const projectPrompts=['Что хочешь проверить и почему?','Какие данные понадобятся? Как их проверишь?','Что показал расчёт? Какое решение предложишь?']
const emptyDraft=():Draft=>({goal:'',metric:'',notes:['','',''],step:0})
function Practice(){
 const [fields,setFields]=useState(['150','30',''])
 const {busy,run,warn,info,feedback}=useAction()
 const [visits,actions,answer]=fields
 function change(values:string[]){setFields(values);warn('');info('')}
 function task(){
   const next=visits==='150'?['70','21','']:['150','30','']
   change(next)
 }
 return <section className="cbBlock">
  <h3>Практика · доля заявок</h3>
  <p>Посетитель оставляет не более одной заявки. Какой процент посетителей подал заявку? Округли до сотых. Числа можно изменить.</p>
  <form className="cbGroup" onSubmit={e=>{e.preventDefault();run(async()=>{
    const r=await request<{correct:boolean,explanation:string}>('/project/conversion','',{visits:Number(visits),actions:Number(actions),answer})
    if(r.correct)info('Верно. '+r.explanation)
    else warn('Проверь, что делишь число заявок на число посетителей. '+r.explanation)
  })}}>
   <div className="cbNumbers">{['Посетители','Заявки'].map((label,i)=><label key={label}>{label}
    <input required inputMode="numeric" pattern="[0-9]{1,7}" disabled={busy} value={fields[i]} onChange={e=>change(fields.map((n,j)=>i===j?e.target.value:n))}/></label>)}</div>
   <label>Твой ответ, %<input required disabled={busy} inputMode="decimal" value={answer} maxLength={12}
     onChange={e=>change([visits,actions,e.target.value])} placeholder="Например, 12,5"/></label>
   <div className="cbLine"><button className="cbAction" type="submit" disabled={busy}>Проверить</button>
    <button className="cbLink" disabled={busy} type="button" onClick={task}>Другой пример</button></div>
   {feedback}
   <small>Ответ не сохраняется и не влияет на карьерные рекомендации.</small>
  </form>
 </section>
}
function Project({token}:{token:string}){
 const [draft,setDraft]=useState<Draft>()
 const [remove,askRemove]=useState(false)
 const {busy,run,warn,info,feedback}=useAction()
 const load=()=>run(async()=>{
   const data=await request<{project:Draft|null}>('/project',token)
   setDraft(data.project??emptyDraft());askRemove(false)
 })
 useEffect(()=>{load()},[token])
 function edit(changes:Partial<Draft>){setDraft(d=>d?{...d,...changes}:d);askRemove(false);info('');warn('')}
 return <div className="cbGroup cbProject">
   <h3>Личный учебный проект</h3>
   <small>Необязательный черновик. В кабинет попадут только сохранённые изменения. Не указывай личные данные. Работодатель и нейросеть не видят эти записи.</small>
   {draft&&<form className="cbGroup" onSubmit={e=>{e.preventDefault();run(async()=>{
     const {goal,metric,step,notes,revision}=draft
     const saved=await request<{project:Draft}>('/project',token,{goal,metric,step,notes,revision})
     setDraft(saved.project);info('Проект сохранён. При следующем входе откроется этот шаг.')
   })}}>
    <label>Цель<input value={draft.goal} disabled={busy} required maxLength={240} placeholder="Упростить запись на мероприятие" onChange={e=>edit({goal:e.target.value})}/></label>
    <label>Метрика<input value={draft.metric} disabled={busy} required maxLength={120} placeholder="Доля отправленных заявок, %" onChange={e=>edit({metric:e.target.value})}/></label>
    <label>Текущий шаг<select value={draft.step} disabled={busy} onChange={e=>edit({step:Number(e.target.value)})}>{projectSteps.map((s,i)=><option value={i} key={s}>{s}</option>)}</select></label>
    <label>{projectPrompts[draft.step]}<textarea value={draft.notes[draft.step]} disabled={busy} maxLength={1600} placeholder="Черновик этого шага" onChange={e=>edit({notes:draft.notes.map((s,i)=>i===draft.step?e.target.value:s)})}/></label>
    {draft.when&&<small>Последнее сохранение · {date(draft.when)}</small>}
    <div className="cbLine"><button className="cbAction" disabled={busy||!draft.goal.trim()||!draft.metric.trim()}><Save size={16}/>Сохранить проект</button>
     {draft.revision&&<button type="button" disabled={busy} className="cbDanger" onClick={()=>askRemove(!remove)}>{remove?'Отмена':'Удалить проект'}</button>}</div>
    {remove&&<button type="button" className="cbDanger" disabled={busy} onClick={()=>run(async()=>{
      await request('/project',token,{revision:draft.revision},'DELETE')
      setDraft(emptyDraft());askRemove(false);info('Учебный проект удалён. Карта сохранилась.')
    })}>Удалить цель, метрику и все три черновика</button>}
   </form>}
   {feedback}
   {(!draft||draft.revision)&&<button className="cbLink" disabled={busy} onClick={load}>Открыть последнюю сохранённую версию</button>}
   <details className="cbFold"><summary>Упражнение по метрике<ChevronDown size={16}/></summary><Practice/></details>
 </div>
}

function EventJoin({event,busy,join}:{event:EventInfo,busy:boolean,join:(confirmed:boolean)=>void}){
 const [review,showReview]=useState(false)
 const [confirmed,confirm]=useState(false)
 const required=event.document_required===true
 return <section className="cbGroup" data-testid="event-signup">
  {isHttpsLink(event.url)?<a rel="noopener noreferrer" target="_blank" href={event.url}>{event.title} ↗</a>:<strong>{event.title}</strong>}
  <small>{event.label}</small>
  {required&&review?<div className="cbGroup cbEventDocument" data-testid="event-document">
   <strong>Что взять с собой</strong>
   <p>На входе организатор попросит показать {event.document_label?.trim()?<>документ «{event.document_label.trim()}»</>:'документ из условий участия'}. Номер и скан не нужны.</p>
   <label className="cbConsent">
    <input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}/>
    Возьму документ с собой и покажу на входе
   </label>
   <div className="cbLine">
    <button type="button" className="cbAction" disabled={busy||!confirmed} onClick={()=>join(confirmed)}>Подтвердить запись</button>
    <button type="button" className="cbLink" disabled={busy} onClick={()=>{confirm(false);showReview(false)}}>Назад</button>
   </div>
  </div>:<button type="button" className="cbAction" disabled={busy} onClick={()=>required?showReview(true):join(false)}>Записаться в Пульсе</button>}
 </section>
}

function ProfileAvatar(){
 return <svg className="cbAvatar" viewBox="0 0 80 80" aria-hidden="true">
   <circle cx="40" cy="40" r="40" fill="#c6efdc"/>
   <path fill="#392f3d" d="M12 63c11-10-2-29 10-45C29 8 44 6 55 15c15 12 3 35 14 48z"/>
   <path fill="#f3a978" d="M34 41v13l-9 4 14 14 16-14-9-4V41z"/>
   <path fill="#df8362" d="m34 47 12-1v6c-4 4-9 4-12 1z"/>
   <path fill="#ffc297" d="M26 27q1-10 14-10t14 10v10c-1 8-7 14-14 14s-13-6-14-14z"/>
   <path fill="#392f3d" d="M22 33c0-15 8-20 18-20 15 0 18 10 18 18-9 0-17-5-21-10-4 8-9 10-15 12"/>
   <path fill="none" stroke="#382f39" strokeLinecap="round" strokeWidth="1.7" d="M33 35v1m13-1v1m-16-5 5-.5m9 0 5 .5"/>
   <path d="M37 43q3 3 6 0" stroke="#a04541" fill="none" strokeLinecap="round"/>
   <g fill="#fff5b4"><circle cx="26" cy="40" r="1.9"/><circle cx="54" cy="40" r="1.9"/></g>
   <path fill="#087a51" d="M12 68c1-8 9-12 20-14 2 7 14 7 16 0 11 2 19 6 20 14a40 40 0 01-56 0z"/>
   <path fill="#f6fffb" d="m32 53 8 7-7 5-6-10zm16 0-8 7 7 5 6-10z"/>
 </svg>
}

// Display-only examples. No field in this section is sent to the cabinet or the interview.
const demoDetails=[
 ['ФИО','Смирнова Анна Игоревна'],
 ['Телефон','+7 (•••) •••-••-42'],
 ['Адрес проживания','Екатеринбург, ул. •••, д. ••'],
 ['Паспорт','•• ••  ••••••']
] as const
function GuestIdentity({sample}:{sample?:boolean}){
 const status=useSyncExternalStore(watchGuestStorage,guestStorage)
 return <section className="cbIdentity loginCard" data-testid="guest-profile">
   <CircleUserRound className="cbAvatar" color="var(--green)" strokeWidth={1.5} aria-hidden="true"/>
   <div><h3>Гостевой профиль</h3>
     <small role="status" data-testid="guest-storage" data-status={status}>
       {sample?'Это пример. Его результаты не сохраняются.':
        status==='unavailable'?'Браузер не смог сохранить карту. Прогресс может пропасть при закрытии вкладки.':
        status==='clear-failed'?'Не удалось сбросить сохранение. В браузере может остаться прежняя карта.':
        status==='saving'?'Сохраняем карту в браузере…':
        status==='saved'?'Карта и отметки сохранены в этом браузере.':'Готовая карта и отметки останутся в этом браузере.'}
     </small>
   </div>
 </section>
}
function DemoIdentity({expanded}:{expanded:boolean}){
 const [hint,showHint]=useState('')
 const inform=(field:string)=>showHint(previous=>previous===field?'':field)
 const feedback=<small className="cbDemoHint" role="status">Это пример. Редактирование отключено.</small>
 return <section className="cbIdentity" aria-label="Демонстрационные данные" data-testid="profile-demo">
   <div className="cbIdentityTop">
     <button type="button" className="cbAvatarEdit" aria-label="Изменить аватар" onClick={()=>inform('avatar')}>
       <ProfileAvatar/><span><Camera size={15}/></span>
     </button>
     <div><h3>Анна Смирнова</h3><small>Демо-профиль</small></div>
   </div>
   {hint==='avatar'&&feedback}
   <details className="cbFold" open={expanded} onToggle={e=>{if(!e.currentTarget.open)showHint('')}}>
     <summary>Личные данные<ChevronDown size={17}/></summary>
     <dl>{demoDetails.map(([field,value])=><div key={field}>
       <dt>{field}</dt><dd>{value}</dd>
       <dd className="cbDemoAction"><button type="button" aria-label={'Изменить '+field.toLowerCase()} onClick={()=>inform(field)}>
         <PenLine size={16}/><span>Изменить</span>
       </button></dd>
       {hint===field&&<dd className="cbDemoInfo">{feedback}</dd>}
     </div>)}</dl>
   </details>
 </section>
}

function StepProgress({done,total,saved=false}:{done:number,total:number,saved?:boolean}){
 if(!total)return null
 return <div className="cbSavedProgress">
   <progress aria-label={saved?'Выполнено шагов в сохранённой карте':'Выполнено шагов в текущем плане'} value={done} max={total}/>
   <small>{done} из {total} шагов</small>
 </div>
}

function ProfileOverview({stage,year,step,sampleMode,journey}:OverviewProps){
 const tracks=journey?.plan.tracks??[]
 const track=tracks.find(t=>t.id===journey?.selected)
 const study=track&&journey?previewStudy(journey,track):undefined
 const progress=study?planetScore(study.track,study.done):undefined
 const portrait: (NonNullable<Journey['plan']['portrait']> & {axisBase?:Axis[]})|undefined=journey?.plan.portrait
 // Practice can raise a score. Use the original answers for interests, never infer them from test scores.
 const topics=(portrait?.axisBase??portrait?.axes??[])
   .filter(a=>a.value>0&&a.label&&/(Твой ответ|Твой выбор|Твоя правка|Цель|Пример|Идея проекта|Ценности|Уточнение)/.test(a.source))
   .sort((a,b)=>b.value-a.value).slice(0,3).map(a=>a.label.toLowerCase())
 const grade=portrait?.grade||year||''
 const education=/^([5-9]|1[01]) класс$/.test(grade)?grade:
   stage==='graduate'||year==='Выпускник'?'Учёба завершена':
   /^[1-6]$/.test(grade)?grade+' курс':stage==='student'?'Вуз или колледж':stage==='school'?'Школа':''
 const label=[sampleMode?'Пример анкеты':'',education].filter(Boolean).join(' · ')
 const heading=track?roleTitle(track,tracks):step==='review'?'Проверка интересов':
   journey?'Направление ещё не выбрано':step==='chat'?'Беседа об интересах':'Знакомство'
 return <section className="cbGroup cbLatest cbProfileSummary" aria-label="Обзор профиля" data-testid="profile-overview">
   <div className="cbProfileHeading">
     {track&&<Planet tone={planetTone(track)}/>}
     <div>
       {label&&<small>{label}</small>}
       <h3>{heading}</h3>
       {track&&heading!==track.title&&<small>{track.title}</small>}
     </div>
   </div>
   {topics.length>0?<p>Интересы по ответам — {topics.join(', ')}.</p>:
     journey?<p>Пока мало данных об интересах.</p>:<p>После беседы здесь появятся твои интересы и план.</p>}
   {progress&&<StepProgress done={progress.completed} total={progress.total}/>}
 </section>
}

type CabinetNav={gameStatus:ReturnType<typeof useGameSync>,ref:Ref<{open:()=>void}>,inNav:boolean,onPending:(count:number)=>void,openPlan:(j:Journey)=>void}
export default function Cabinet({gameStatus,ref,inNav,onPending,openPlan,onPlanet,saveJourney,openJobs,still,journey,stage,year,step,sampleMode,onRestore,onAccess,minor=false,guardian=false,sber=false,onGuardian,onSber,phoneProfile}:Props&CabinetNav){
 const currentPlanet=usePlanetSeed()
 const [locked,lock]=useState(false)
 const [confirmGuardian,allowGuardian]=useState(false)
 const [removeGuardian,revoke]=useState(false)
 const [demo,connect]=useState(false)
 const child=minor||Boolean((journey?.plan.portrait as {minor?:boolean}|undefined)?.minor)
 const linked=onSber?sber:(demo||sber)
 const modal=useRef<HTMLDialogElement>(null)
 const avatar=useRef<HTMLButtonElement>(null)
 const page=useRef<HTMLElement>(null)
 const target=phoneProfile?.active?phoneProfile.target:null
 const [profileOpen,setProfileOpen]=useState(false)
 const [partners,setPartners]=useState<Partner[]>([])
 useEffect(()=>{
   if(!profileOpen||demoStudent)return
   let live=true
   request<{partners:Partner[]}>('/partners','').then(data=>{
     if(live)setPartners(data.partners)
   }).catch(()=>{if(live)setPartners([])})
   return ()=>{live=false}
 },[profileOpen])
 const [view,setView]=useState<{id:string,flight?:PlanetFlight}>()
 const returnTrip=useRef<PlanetReturn|undefined>(undefined)
 const content=useRef<HTMLDivElement>(null)
 const [account,setAccount]=useState<Account>()
 const employer=account?.partner??partners.find(p=>p.id===partnerId)
 const [key,store]=useState(session)
 const restoredKey=useRef(key)
 const [pending,setPending]=useState(0)
 useImperativeHandle(ref,()=>({open}))
 useEffect(()=>onPending(pending),[onPending,pending])
 const [checkInbox,watch]=useState(false)
 const [offset,setOffset]=useState(0)
 const [newsExpanded,expandNews]=useState(false)
 const noticeId=useId()
 const [entry,type]=useState('')
 const [tab,go]=useState<typeof tabs[number]>('Карта')
 const [attendance,joinRoom]=useState<string>()
 const {busy,run,warn,info,feedback}=useAction()
 type Hint={title:string,url:string,version:number,adaptive:boolean}
 const [nudge,remind]=useState<Hint>()
 useEffect(()=>{
   const route=()=>{
     const match=location.hash.match(/^#attend=([a-z2-7]{10})$/i)
     if(!match||busy)return
     history.replaceState(history.state,'',location.pathname+location.search)
     joinRoom(match[1].toUpperCase())
     if(!modal.current?.open&&!page.current)open()
     go('События')
   }
   route()
   window.addEventListener('hashchange',route)
   return ()=>window.removeEventListener('hashchange',route)
 },[key,busy,phoneProfile?.open])
 const [agree,approve]=useState(false)
 const [ticket,show]=useState<Ticket>()
 const [reveal,visible]=useState(false)
 const [created,firstSave]=useState(false)
 const [confirm,confirmDelete]=useState(false)
 const [unsaved,discard]=useState(false)
 const current=account?.versions[0]
 const archive=journey?account?.versions:account?.versions.slice(1)
 const studying=!!journey?.selected&&step==='results'
 const detailId=phoneProfile?phoneProfile.direction:view?.id
 const detail=profileOpen&&studying&&!locked&&!attendance?journey?.plan.tracks.find(t=>t.id===detailId):undefined
 function inspect(id:string,flight?:PlanetFlight){
   setView({id,flight})
   phoneProfile?.openDirection(id)
 }
 function backToProfile(){
   if(phoneProfile)phoneProfile.back()
   else setView(undefined)
 }
 useLayoutEffect(()=>{
   if(!detail&&view)setView(undefined)
   if(!profileOpen||detail)returnTrip.current=undefined
   if(detail||!profileOpen)return
   if(content.current)content.current.scrollTop=0
   if(phoneProfile)window.scrollTo({top:0,behavior:'instant'})
 },[detail?.id,profileOpen])
 const overview=studying&&journey?profileOpen&&<StudyProfile journey={journey} still={still} save={saveJourney} openJobs={openJobs} openRanking={phoneProfile?.ranking}
   direction={detail?.id} flight={view?.id===detail?.id?view?.flight:undefined} inspect={inspect} returnTrip={returnTrip}
   identity={registered(key)?identity():isGuest()?<GuestIdentity sample={sampleMode}/>:<DemoIdentity expanded={false}/>}
   openMap={id=>{
     openPlan({...journey,started:[...new Set([...startedIds(journey),id])],selected:id})
     if(phoneProfile)phoneProfile.map()
     else modal.current?.close()
   }}/>: (journey||step==='chat'||step==='education')&&
   <ProfileOverview journey={journey} stage={stage} year={year} step={step} sampleMode={sampleMode}/>
 const chosen=journey?.plan.tracks.find(track=>track.id===journey.selected)
 const shareRole=chosen?.title||(account?.selected?current?.role:undefined)
 const test=demoStudent||!!account?.demo
 const visibility=account?.share?(test?'Профиль виден тестовому HR':'Профиль виден работодателю'):(test?'Профиль скрыт от тестового HR':'Профиль скрыт от работодателя')
 function set(a?:Account){
   if(a?.login)updateStudentState(a)
   if(validSeed(a?.planet_seed))onPlanet(switchPlanet(a.planet_seed))
   // A closed cabinet needs only the pending count, never the invitation contents.
   setAccount((modal.current?.open||page.current)?a:undefined)
   setPending(waiting(a))
   watch(!!(a?.has_watches||a?.share))
 }
 function start(token:string,a:Account){
   lock(false);allowGuardian(false);set(a);store(token);remember(token);type('');approve(false)
 }
 function exit(){
   if(registered(session())){forget();enter('#login');return}
   onPlanet(switchPlanet())
   remind(undefined);joinRoom(undefined)
   lock(false);connect(false);allowGuardian(false);revoke(false);set(undefined);store('');remember('');visible(false);show(undefined);go('Карта')
   approve(false);confirmDelete(false);warn('');info('');type('');firstSave(false);setOffset(0)
 }
 function signOut(){
   if(!registered(key)){exit();return}
   run(async()=>{
     if(!locked&&!unsaved){
       try{await flushMap()}catch{
         discard(true)
         throw Error('Карта не сохранилась. При повторном выходе несохранённые изменения пропадут.')
       }
     }
     // Progress is already on this device and will be retried on next login.
     // A temporary sync failure must not prevent signing out on a shared device.
     if(!locked)await flushGame().catch(()=>{})
     await logout(key)
   })
 }
 function identity(){
   return <section className="cbIdentity loginCard" data-testid="account-card">
     <ProfileAvatar/>
     <div><h3>{account?.login??student?.login}</h3>
       <small>{account?.share?'Профиль открыт для HR. Сохраняй изменения карты вручную.':
         sampleMode?'Учебный пример. Изменения не сохраняются автоматически.':'Карта сохраняется автоматически после выбора направления.'}</small>
       {!sampleMode&&gameStatus!=='idle'&&<small data-testid="game-sync" data-status={gameStatus} role="status">
         {gameStatus==='saved'?'Игра и практика синхронизированы.':gameStatus==='saving'?'Синхронизируем игру и практику…':
           'Нет связи с сервером. Для зачёта задания нужна сеть. Повтори проверку после подключения.'}
       </small>}</div>
     <button type="button" className="cbLink" data-testid="account-logout" disabled={busy} onClick={signOut}><LogOut size={16}/>Выйти</button>
   </section>
 }
 // Older cabinets have no planet yet. The server accepts the first proposed
 // seed and returns that same value if two devices initialize concurrently.
 async function withPlanet(token:string,a:Account){
   if(a.planet_seed!==null)return a
   try{
     const {planet_seed}=await request<{planet_seed:string}>('/planet',token,{planet_seed:guestPlanet(currentPlanet)})
     return {...a,planet_seed}
   }catch{
     // Keep the cabinet usable offline. The next refresh retries initialization.
     return a
   }
 }
 async function readAccount(token:string){
   const state=await request<Account|{locked:true}>('/me',token)
   return 'locked' in state?state:withPlanet(token,state)
 }
 useEffect(()=>{
   window.addEventListener(clearEvent,exit)
   return ()=>window.removeEventListener(clearEvent,exit)
 },[])
 useEffect(()=>{
   if(!key||busy)return
   let live=true,loading=false
   async function refresh(){
     if(document.hidden||loading)return
     loading=true
     try{
       const state=await readAccount(key)
       if(!live)return
       if('locked' in state){
         lock(true);set();onPlanet(switchPlanet());show(undefined);visible(false);allowGuardian(false)
       }else{lock(false);set(state)}
     }catch(error){
       if(!live)return
       if(error instanceof Error&&'status' in error&&error.status===401)exit()
       else setPending(0)
     }finally{loading=false}
   }
   if(restoredKey.current===key){restoredKey.current='';if(!page.current)void refresh()}
   document.addEventListener('visibilitychange',refresh)
   window.addEventListener('focus',refresh)
   window.addEventListener('online',refresh)
   window.addEventListener('pulse:career-refresh',refresh)
   const timer=checkInbox?window.setInterval(refresh,30000):undefined
   return ()=>{
     live=false
     window.clearInterval(timer)
     window.removeEventListener('pulse:career-refresh',refresh)
     document.removeEventListener('visibilitychange',refresh)
     window.removeEventListener('focus',refresh)
     window.removeEventListener('online',refresh)
   }
 },[key,busy,checkInbox])
 function login(token:string){
   run(async()=>{
     try{
       if(registered(token)&&token!==key)throw Error('Для этого аккаунта используй логин и пароль.')
       if(registered(token))await flushMap().catch(()=>{})
       const state=await readAccount(token)
       if('locked' in state){set(undefined);onPlanet(switchPlanet());lock(true);store(token);remember(token);type('');return}
       start(token,state)
       remind(undefined)
       if(state.pilot){
         const r=await request<{hint:Hint|null}>('/pilot/visit',token,{}).catch(()=>null)
         if(r?.hint)remind(r.hint)
       }
     }
     catch(e){set(undefined);if(isUnauthorized(e)&&token===key)exit();throw e}
   })
 }
 function open(){
   if(phoneProfile){phoneProfile.open();return}
   modal.current?.showModal()
   prepare()
 }
 function prepare(){
   setProfileOpen(true)
   discard(false)
   expandNews(false)
   go(attendance?'События':pending?'Входящие':'Карта');setOffset(0);warn('');info('');show(undefined);visible(false);confirmDelete(false);firstSave(false);allowGuardian(false);revoke(false)
   modal.current?.scrollTo({top:0,behavior:'instant'})
   content.current?.scrollTo({top:0,behavior:'instant'})
   if(key){setAccount(undefined);login(key)}
   else lock(false)
 }
 function closeProfile(){
   if(phoneProfile){phoneProfile.back();return}
   modal.current?.close()
 }
 function closed(){
   if(modal.current?.open||page.current)return
   setProfileOpen(false);visible(false);joinRoom(undefined);show(undefined);type('');approve(false);setAccount(undefined)
   window.dispatchEvent(new Event('pulse:cabinet-closed'))
 }
 // History navigation can enter or leave the page without touching the avatar.
 useLayoutEffect(()=>{
   if(target){
     prepare()
     page.current?.querySelector('h1')?.focus({preventScroll:true})
   }else if(profileOpen&&!modal.current?.open){
     closed()
     if(document.activeElement===document.body)avatar.current?.focus({preventScroll:true})
   }
 },[target,!!phoneProfile])
 function saveData(token:string,version:number,j:Journey){
   return request<Account>('/versions',token,{version,journey:payload(j)}).then(a=>{discard(false);window.dispatchEvent(new Event('pulse:progress-changed'));return a})
 }
 function openVersion(version:number){
   if(!account)return
   run(async()=>{
     const j=await request<Journey>('/versions/'+version,key)
     modal.current?.close()
     onRestore(j.plan.portrait?.artSeed?j:{...j,legacyVisual:account.id})
   })
 }
 function saveMap(){
   if(!account||!journey)return
   run(async()=>{
     const a=await saveData(key,account.version,journey);set(a)
     info(account.share&&!a.share?'Карта сохранена без направления. Профиль скрыт.':
       a.version===account.version?'Эта версия уже сохранена.':'Сохранена версия '+a.version+'.')
   })
 }
 function shareProfile(){
   if(!account||account.share||!shareRole)return
   run(async()=>{
     // Never publish an earlier role if this tab contains a newer selection.
     const saved=journey&&chosen?await saveData(key,account.version,journey):account
     set(saved)
     if(!saved.selected)throw Error('Выбери направление и сохрани карту.')
     const shared=await request<Account>('/preferences',key,{share:true,version:saved.version})
     set(shared)
     info(test?'Ты в тестовом списке кандидатов.':'Ты в списке кандидатов.')
   })
 }
 function create(){
   run(async()=>{
     const r=await request<{token:string,state:Account}>('/create','',{consent:agree,minor:child,guardian:child&&(guardian||confirmGuardian),planet_seed:guestPlanet(currentPlanet)})
     start(r.token,r.state);firstSave(true);visible(false);if(child)onGuardian?.(true)
     if(journey)set(await saveData(r.token,0,journey))
     info(journey?'Карта сохранена. Скопируй ключ для входа.':'Сохрани ключ доступа для входа с другого устройства.')
   })
 }
 function update(route:string,data:unknown,text:string){
   run(async()=>{set(await request<Account>(route,key,data));info(text)})
 }
 function eventAction(id:string,action:'join'|'cancel'|'ticket',confirmed=false){
   run(async()=>{
     const r=await request<{state:Account,ticket?:Ticket}>('/events',key,{
       id,action,...(action==='join'&&confirmed?{document_confirmed:true}:{})
     })
     set(r.state);show(r.ticket)
     if(!r.ticket)info(action==='join'?'Заявка сохранена в Пульсе. Для участия открой страницу организатора.':'Заявка в Пульсе отменена.')
   })
 }
 function change(t:typeof tabs[number]){
   if(page.current)window.scrollTo({top:0,behavior:'instant'})
   modal.current?.scrollTo({top:0,behavior:'instant'})
   content.current?.scrollTo({top:0,behavior:'instant'})
   go(t);setOffset(0);show(undefined);visible(false);confirmDelete(false);warn('');info('')
 }
 function copy(text:string){
   run(async()=>{try{await navigator.clipboard.writeText(text);info('Скопировано.')}catch{throw Error('Выдели и скопируй код вручную.')}})
 }
 const access=<div className="cbKey">
   <small>Ключ открывает весь кабинет. Никому его не передавай.</small>
   <div className="cbLine"><input aria-label="Ключ кабинета" autoComplete="off" readOnly value={reveal?key:'••••••••••••'} type={reveal?'text':'password'} onFocus={e=>e.currentTarget.select()}/>
    <button className="cbAction" type="button" onClick={()=>copy(key)}><Copy size={16}/>Копировать</button></div>
   <button className="cbLink" onClick={()=>visible(!reveal)}>{reveal?'Скрыть':'Показать'} ключ</button>
 </div>
 const signIn=<form className="cbLine cbSignIn" onSubmit={e=>{e.preventDefault();login(entry.trim())}}>
   <input aria-label="Ключ доступа" type="password" autoComplete="off" placeholder="Ключ доступа" value={entry} onChange={e=>type(e.target.value)}/>
   <button className="cbAction" disabled={!entry.trim()||busy}>Войти <ArrowRight size={16}/></button>
 </form>
 const body=<div className="cbScope cbStudent" aria-busy={busy}>
    <div className="cbLine cbHeading">
     {detail?<button type="button" className="cbBackToProfile" data-testid="profile-direction-back"
        onClick={backToProfile}><ChevronLeft size={22}/>Профиль</button>:
       phoneProfile?<>{!inNav&&<button className="iconBtn" type="button" aria-label="Назад" onClick={closeProfile}><ChevronLeft size={24}/></button>}
       <h1 tabIndex={-1}>Профиль{account&&!account.login&&<span>{account.id.slice(0,6)}</span>}</h1></>:
       <h2>{account&&!account.login?<small className="cbAccountTitle">Профиль <span>{account.id.slice(0,6)}</span></small>:'Профиль'}</h2>}
     {!detail&&<GlassSwitch/>}
     <button className="cbAccessibility" type="button" data-testid="access" aria-haspopup="dialog" aria-label="Доступность" title="Доступность" onClick={onAccess}><Type size={19}/><span>Доступность</span></button>
     {account&&!detail&&<button className="iconBtn" type="button" aria-label="Обновить" title="Обновить" disabled={busy} onClick={()=>{show(undefined);login(key)}}><RefreshCw size={18}/></button>}
     {!phoneProfile&&<button className="iconBtn" type="button" aria-label="Закрыть профиль" onClick={closeProfile}><X size={21}/></button>}
    </div>
    <div className="cbContent" ref={content}>
    {detail?overview:<>
    {!test&&(account?.partner||partners.length>1||partnerId)&&<details className="cbFold" data-testid="partner-selector">
     <summary>Работодатель · {employer?.name??'Проверь ссылку'}<ChevronDown size={16}/></summary>
     <div className="cbGroup">
      <small>У каждого работодателя отдельный кабинет и своё разрешение на просмотр. Другая площадка откроется в новой вкладке.</small>
      {partners.filter(p=>p.id!==partnerId).map(p=>
       <a key={p.id} className="cbLink" target="_blank" rel="noopener noreferrer" href={studentPath(p.id)}>{p.name}<ArrowRight size={16}/></a>)}
      {!partners.length&&partnerId&&<a className="cbLink" href="/">Открыть основную площадку</a>}
     </div>
    </details>}
    {account?.planet_seed===null&&<p role="status" className="cbNotice">Рельеф пока сохранён только на этом устройстве. Нажми «Обновить», чтобы повторить синхронизацию.</p>}
   {profileOpen&&!locked&&!attendance&&!studying&&tab==='Карта'&&(registered(key)?identity():isGuest()?<GuestIdentity sample={sampleMode}/>:test&&<DemoIdentity expanded={!overview&&!account}/>)}
   {profileOpen&&!locked&&!attendance&&!studying&&tab==='Карта'&&registered(key)&&<RankingWithdrawal/>}
    {locked?<div className="cbGroup">
      <h3>Кабинет приостановлен</h3>
      <p>Профиль скрыт. Чтобы снова открыть карту, нужно согласие законного представителя.</p>
      <label className="cbConsent"><input type="checkbox" checked={confirmGuardian} onChange={e=>allowGuardian(e.target.checked)}/>Я законный представитель и разрешаю хранение карты в этом кабинете.</label>
      <button className="cbAction" disabled={busy||!confirmGuardian} onClick={()=>run(async()=>{start(key,await withPlanet(key,await request<Account>('/guardian',key,{agree:true})));onGuardian?.(true);if(registered(key))enter()})}>Возобновить доступ</button>
      <button className="cbLink" disabled={busy} onClick={signOut}>Выйти</button>
      <button className="cbDanger" disabled={busy} onClick={()=>confirmDelete(!confirm)}>{confirm?'Отмена':'Удалить кабинет'}</button>
      {confirm&&<button className="cbDanger" disabled={busy} onClick={()=>run(async()=>{await request('/me',key,undefined,'DELETE');exit();info('Кабинет удалён.')})}>Удалить все сохранения навсегда</button>}
    </div>:!account&&key?<div className="cbGroup">{busy?<p role="status">Открываю кабинет…</p>:<>
        <button className="cbAction" onClick={()=>login(key)}>Повторить вход</button>
        <button className="cbLink" onClick={signOut}>Выйти</button></>}</div>:!account?<div className="cbGroup cbWelcome">
      {!attendance&&overview}
      {!test?<div className="authLegacySlot">
        <StudentAuth compact initialMode={attendance?'login':'register'} minor={child||undefined}
          partner={partnerId?employer?.name:undefined} onSubmit={(mode,name,password,allow,isChild)=>authenticate(mode,name,password,allow,isChild)}/>
        <details className="cbFold">
          <summary><KeyRound size={17}/>Войти по старому ключу<ChevronDown size={16}/></summary>{signIn}</details>
      </div>:journey&&!attendance?<><section className="cbGroup cbFirstSave">
       <p>{test?'Используй вымышленные данные. Просмотр для тестового HR можно включить в разделе «Доступ».':'Сохрани карту и получи ключ для входа с другого устройства. Профиль будет скрыт от работодателя.'}</p>
       <label className="cbConsent"><input type="checkbox" checked={agree} onChange={e=>approve(e.target.checked)}/>{consent}</label>
       {child&&!guardian&&<label className="cbConsent"><input type="checkbox" checked={confirmGuardian} onChange={e=>allowGuardian(e.target.checked)}/>Я законный представитель и разрешаю хранение карты в этом кабинете. Профиль скрыт от работодателя.</label>}
       <button type="button" className="cbAction" onClick={create} disabled={!agree||busy||(child&&!guardian&&!confirmGuardian)}><Save size={17}/>Создать кабинет и сохранить</button>
      </section>
      <details className="cbFold"><summary><KeyRound size={17}/>Уже есть кабинет? Войти по ключу<ChevronDown size={16}/></summary>{signIn}</details></>:<>
        <p>{attendance?'Войди в кабинет с записью на мероприятие. Затем подтверди посещение.':'Есть ключ? Открой свою карту.'}</p>
        {signIn}
      </>}
    </div>:<>
     <div className="cbTabs" role="group" aria-label="Разделы кабинета">{tabs.map(t=><button type="button" key={t} aria-pressed={tab===t} aria-describedby={t==='Входящие'?noticeId:undefined} disabled={busy} onClick={()=>change(t)}>
       {t}{t==='Входящие'&&pending>0&&<span className="cbUnread" aria-hidden="true"/>}
     </button>)}</div>
     {tab==='Карта'&&<div className="cbGroup cbHome">
       {created&&access}
       {!test&&!account.login&&<details className="cbFold" data-testid="link-account">
         <summary><KeyRound size={17}/>Добавить логин и пароль<ChevronDown size={16}/></summary>
         <StudentAuth compact linking minor={account.minor} guardian={account.guardian}
           onSubmit={(mode,name,password,allow)=>authenticate(mode,name,password,allow,account.minor,key)}/>
       </details>}
       {overview}
       {nudge&&account.pilot&&account.notify&&account.version===nudge.version&&<section className="cbBlock">
         <h3>Продолжить с этого шага?</h3>
         {isMaterialLink(nudge.url)?<a className="cbAction" target="_blank" rel="noopener noreferrer" href={nudge.url}>{nudge.title} ↗</a>:<strong>{nudge.title}</strong>}
         {nudge.adaptive&&<button type="button" className="cbLink" onClick={()=>{info('Открой версию карты и выбери «Настроить темп» в меню карты. На телефоне нажми «Ещё».');remind(undefined)}}>Хочу изменить темп</button>}
         <button type="button" className="cbLink" onClick={()=>remind(undefined)}>Пока пропустить</button>
       </section>}
       {!journey&&current&&<section className="cbGroup cbLatest">
         <div className="cbLine">
           <div><small>Сохранено · {date(current.when)}</small><h3>{current.role}</h3></div>
           <button className="cbAction" disabled={busy} onClick={()=>openVersion(current.version)}>Открыть <ArrowRight size={16}/></button>
         </div>
         <StepProgress done={current.done} total={current.total} saved/>
       </section>}
       {!current&&!journey&&<p>Пока нет сохранённых карт.</p>}
       {journey&&(!created||!current)&&<>
        {account.share&&<small>{chosen?'После сохранения работодатель увидит обновлённый профиль.':'Если сохранить сравнение без направления, профиль скроется.'}</small>}
        <button className="cbAction" disabled={busy} onClick={saveMap}><Save size={17}/>Сохранить текущую карту</button>
       </>}
       {archive&&archive.length>0&&<details className="cbFold">
        <summary><FolderClock size={17}/>{journey?'Сохранённые карты':'Предыдущие версии'} · {archive.length}<ChevronDown size={16}/></summary>
        {archive.map(v=><div key={v.version} className="cbLine cbRow">
           <div><strong>{v.role}</strong><small>№ {v.version} · {date(v.when)}{v.total?' · '+v.done+' из '+v.total+' шагов':''}</small></div>
           <button className="cbLink" disabled={busy} onClick={()=>openVersion(v.version)}>Открыть <ArrowRight size={15}/></button>
        </div>)}
       </details>}
       <SavedChats token={key} journey={journey} accountVersion={account.version} onOpen={j=>{modal.current?.close();onRestore(j)}}/>
       <button type="button" className="cbVisibility" data-testid="profile-visibility" title="Настроить доступ" disabled={busy} onClick={()=>change('Доступ')}>
        {account.share?<Eye size={17}/>:<EyeOff size={17}/>}<span>{visibility}</span><ArrowRight size={17} aria-hidden="true"/>
       </button>
     </div>}
     {tab==='Портфолио'&&<div className="portfolioPane">
       <Portfolio token={key} openRanking={phoneProfile?.ranking}/>
       <details className="cbFold workDraft"><summary>Личный учебный проект<ChevronDown size={16}/></summary><Project token={key}/></details>
     </div>}
     {tab==='События'&&<div className="cbGroup">
       {!ticket&&<RoomEntry token={key} initial={attendance} refresh={async()=>{
         const result=await readAccount(key)
         if('locked' in result){lock(true);set();onPlanet(switchPlanet());return}
         set(result)
       }}/>}
       {ticket?<section className="cbGroup">
         <button className="cbLink" onClick={()=>show(undefined)}><ChevronLeft size={16}/>Все события</button>
         <h3>Одноразовый пропуск</h3>{displayQR(ticket)}
         <p>Покажи организатору код для отметки в Пульсе. Действует 5 минут.</p>
         <div className="cbLine"><code>{ticket.code}</code><button className="cbLink" onClick={()=>copy(ticket.code)}>Скопировать</button></div>
       </section>:<>
         <h3><CalendarDays/>Участие</h3>
         <p>Здесь хранится запись в Пульсе. Регистрация у организатора — по ссылке события.</p>
         {account.event&&!account.events.some(e=>e.id===account.event?.id&&e.status!=='cancelled')&&
           <EventJoin event={account.event} busy={busy} key={JSON.stringify([account.id,account.version,account.event])}
            join={confirmed=>eventAction(account.event!.id,'join',confirmed)}/>}
         {account.events.map(e=><section className="cbBlock" key={e.id}>
           {isHttpsLink(e.url)?<a target="_blank" rel="noopener noreferrer" href={e.url}>{e.title} ↗</a>:<strong>{e.title}</strong>}<small>{e.label} · {status[e.status]}</small>
           {e.status==='joined'&&<div className="cbLine">
             <button className="cbAction" disabled={busy} onClick={()=>eventAction(e.id,'ticket')}><QrCode size={18}/>Пропуск</button>
             <button className="cbLink" disabled={busy} onClick={()=>eventAction(e.id,'cancel')}>Отменить запись</button></div>}
         </section>)}
         {!account.event&&<small>Сохрани направление с предстоящим событием, чтобы подать заявку.</small>}
       </>}
     </div>}
     {tab==='Заявки'&&<div className="cbGroup">
       <h3>Курсы и работа</h3>
       {chosen&&!child&&!chosen.school_area&&<button type="button" className="cbLink" onClick={openJobs}>Смотреть вакансии и стажировки <ArrowRight size={17}/></button>}
       <p>Заявку увидит организатор Пульса.</p>
       {account.applications.map(a=><section className="cbBlock" key={a.submission}>
         {isHttpsLink(a.url)?<a href={a.url} target="_blank" rel="noopener noreferrer">{a.title} ↗</a>:<strong>{a.title}</strong>}
         <small>{kind[a.kind]} · {status[a.status]} · {date(a.when)}</small>
         {a.letter&&<details className="cbFold"><summary>Сопроводительное письмо<ChevronDown size={16}/></summary><p style={{whiteSpace:'pre-wrap'}}>{a.letter}</p></details>}
         {['pending','accepted'].includes(a.status)&&<button disabled={busy} className="cbLink" onClick={()=>update('/applications',{id:a.id,action:'cancel'},'Заявка в Пульсе отменена.')}>Отозвать заявку</button>}
       </section>)}
       {!account.offers.length&&<small>Открытых предложений партнёра по твоему профилю пока нет.</small>}
       {!account.share&&account.offers.length>0&&<button className="cbLink" onClick={()=>change('Доступ')}>Для подачи заявки разреши просмотр профиля работодателем →</button>}
       {account.offers.filter(o=>o.kind==='course'&&!account.applications.some(a=>a.id===o.id&&a.status!=='cancelled')).map(o=>
        <section className="cbBlock" key={o.id}><small>{kind[o.kind]} · до {deadline(o.deadline)} включительно</small>
        {isHttpsLink(o.url)?<a href={o.url} target="_blank" rel="noopener noreferrer">{o.title} ↗</a>:<strong>{o.title}</strong>}
        {o.reason&&<small className="cbKey">{o.reason}</small>}
        {o.description.length<=120?<p>{o.description}</p>:<details className="cbFold"><summary>Описание<ChevronDown size={16}/></summary><p>{o.description}</p></details>}
        <button className="cbAction" disabled={busy||!account.share} onClick={()=>update('/applications',{id:o.id,action:'apply'},'Заявка доступна организатору в Пульсе.')}>Подать заявку в Пульсе</button>
        </section>)}
     </div>}
     {tab==='Входящие'&&<div className="cbGroup">
       <details className="cbFold" open={newsExpanded||account.news?.some(n=>n.unread)||undefined}
         onToggle={e=>expandNews(e.currentTarget.open)}>
         <summary><Bell size={17}/>Подписки{account.news?.some(n=>n.unread)?' · Есть новое':''}<ChevronDown size={16}/></summary>
         <Suspense fallback={<p role="status">Загружаем…</p>}><SubscriptionList token={key} restricted={account.minor}/></Suspense>
       </details>
       <h3><BriefcaseBusiness/>Приглашения</h3>
       {account.invites.length===0&&<small>{account.share?'Приглашений пока нет.':'Чтобы получать приглашения, открой профиль работодателю во вкладке «Доступ».'}</small>}
       {account.invites.slice(offset,offset+pageSize).map(i=><section key={i.id} className="cbBlock" data-testid="cabinet-invite">
         <strong>{i.topic}</strong>
         {i.title&&(isHttpsLink(i.url)?<a href={i.url} target="_blank" rel="noopener noreferrer">{i.title} ↗</a>:<strong>{i.title}</strong>)}
         {i.status==='pending'?<div className="cbLine">
          <button className="cbAction" disabled={busy} onClick={()=>update('/reply',{id:i.id,answer:'accepted'},'Приглашение принято.')}>Принять</button>
          <button className="cbLink" disabled={busy} onClick={()=>update('/reply',{id:i.id,answer:'declined'},'Приглашение отклонено.')}>Отклонить</button>
         </div>:<p>{status[i.status]}</p>}
         {i.status==='accepted'&&account.share&&!test&&<div className="cbGroup">
           {i.demo_contact?<><small>Работодателю виден только демо-адрес {i.demo_contact}</small>
            <button type="button" className="cbLink" disabled={busy} onClick={()=>update('/contact',{id:i.id,consent:false},'Демо-контакт скрыт.')}>Скрыть контакт</button></>:
           <><small>Демо Сбер ID. Работодатель получит вымышленный адрес только для этого приглашения.</small>
            {!linked?<button type="button" className="cbAction" onClick={()=>{connect(true);onSber?.(true)}}>Подключить Сбер ID · Демо</button>:
             <button type="button" className="cbAction" disabled={busy} onClick={()=>update('/contact',{id:i.id,consent:true,sber_demo:true},'Демо-контакт открыт.')}>Разрешить показ демо-контакта</button>}</>}
         </div>}
       </section>)}
       {account.invites.length>pageSize&&<div className="cbLine">
         {offset>0&&<button className="cbLink" disabled={busy} onClick={()=>setOffset(offset-pageSize)}>Назад</button>}
         <small aria-live="polite">{offset+1}–{Math.min(offset+pageSize,account.invites.length)} из {account.invites.length}</small>
         {offset+pageSize<account.invites.length&&<button className="cbLink" disabled={busy} onClick={()=>setOffset(offset+pageSize)}>Показать ещё</button>}
       </div>}
       <details className="cbFold"><summary><Bell size={17}/>Напоминания{account.notes.length?' · '+account.notes.length:''}<ChevronDown size={16}/></summary><div className="cbGroup">
        <p>При обновлении кабинета напомним о событиях и материалах. Отключение очистит подписки.</p>
        <button className="cbLink" disabled={busy} onClick={()=>update('/preferences',{notify:!account.notify},account.notify?'Уведомления отключены.':'Уведомления включены.')}>{account.notify?'Отключить':'Разрешить уведомления'}</button>
        {account.notify&&[...new Set([...account.gaps,...account.follow])].map(name=>{
          const enabled=account.follow.includes(name)
          return <div key={name} className="cbLine"><strong>{name}</strong><button className="cbLink" disabled={busy}
           onClick={()=>update('/follow',{name,enabled:!enabled},enabled?'Подписка отменена.':'Проверим наличие материала при следующем обновлении.')}>
           {enabled?'Отписаться':'Сообщить, когда появится'}</button></div>
        })}
        {account.notes.map(n=><div key={n.id} className="cbRow">
         {isMaterialLink(n.url)?<a href={n.url} target="_blank" rel="noopener noreferrer">{n.text} ↗</a>:<p>{n.text}</p>}<small>{date(n.when)}</small>
        </div>)}
       </div></details>
     </div>}
     {tab==='Доступ'&&<div className="cbGroup">
       <section className="cbGroup cbSharePanel" aria-label="Видимость для HR" data-testid="hr-access">
        <h3>{visibility}</h3>
        {account.partner&&<strong>Работодатель · {account.partner.name}</strong>}
        {account.share?<>
          {journey&&chosen&&<button className="cbLink" disabled={busy} onClick={saveMap}>{account.selected===chosen.id?'Обновить прогресс':`Сменить направление на «${chosen.title}»`}</button>}
          <button className="cbAction" disabled={busy} onClick={()=>update('/preferences',{share:false},'Профиль скрыт.')}>Скрыть профиль и закрыть приглашения</button>
        </>:shareRole?<><p>{chosen?'Сохраним карту':'Откроем сохранённую карту'} «{shareRole}». {test?'Тестовый HR':'Работодатель'} увидит начатые направления, навыки, интересы, опыт, статус поиска, формат работы, прогресс, посещения и отклики с письмами. Имя и ответы скрыты.</p>
          <button className="cbAction" data-testid="share-profile" disabled={busy} onClick={shareProfile}>Разрешить просмотр и приглашения</button>
        </>:<><p>Чтобы попасть в список кандидатов, сначала выбери направление.</p>
          <button className="cbAction" disabled={busy} onClick={()=>!journey&&current?openVersion(current.version):closeProfile()}>{journey||current?'К выбору направления':'Вернуться на платформу'}</button>
        </>}
        <label className="cbGroup">Желаемый формат работы<select disabled={busy} value={account.work_format} onChange={e=>update('/preferences',{work_format:e.target.value},'Формат работы сохранён.')}>
          <option value="">Не указывать</option><option>Удалённо</option><option>Гибрид</option><option>В офисе</option>
        </select></label>
       </section>
       {account.pilot_available&&<details className="cbFold"><summary>Исследование напоминаний <ChevronDown size={16}/></summary><div className="cbGroup">
         <p>30 дней сравниваем три случайные группы. В первой нет подсказок, во второй после недели без шагов предложим материал, в третьей ещё подскажем, как сменить темп.</p>
         <p>С твоего согласия учтём открытие кабинета и действия по карте. Организатор увидит только итоги групп. Выход удаляет твои отметки исследования.</p>
         {!account.notify&&<small>Подсказки появятся только при включённых напоминаниях во «Входящих».</small>}
         <button type="button" className="cbAction" disabled={busy} onClick={()=>update('/preferences',{pilot_consent:!account.pilot},account.pilot?'Участие отменено.':'Участие подтверждено.')}>{account.pilot?'Выйти из исследования':'Согласен участвовать'}</button>
       </div></details>}
       {account.minor&&<section className="cbBlock">
         <h3>Согласие представителя</h3>
         <small>При отзыве профиль скроется, кабинет приостановится, пропуска и подписки отключатся.</small>
         <button className="cbLink" disabled={busy} onClick={()=>revoke(!removeGuardian)}>{removeGuardian?'Отмена':'Отозвать согласие'}</button>
         {removeGuardian&&<button className="cbDanger" disabled={busy} onClick={()=>run(async()=>{
           await request('/guardian',key,{agree:false});set(undefined);onPlanet(switchPlanet());lock(true);revoke(false);allowGuardian(false);connect(false);onGuardian?.(false)
           if(registered(key))enter('#profile')
         })}>Подтверждаю отзыв согласия</button>}
       </section>}
       {!account.login&&<details className="cbFold" onToggle={e=>{if(!e.currentTarget.open)visible(false)}}><summary>Вход на другом устройстве<ChevronDown size={16}/></summary>{access}</details>}
       <section className="cbBlock"><div className="cbLine">
         <button className="cbLink" disabled={busy} onClick={signOut}><LogOut size={15}/>Выйти</button>
         <button className="cbDanger" disabled={busy} onClick={()=>confirmDelete(!confirm)}>{confirm?'Отмена':'Удалить кабинет'}</button>
       </div>
       {confirm&&<><p>Все серверные версии, записи и приглашения будут удалены без восстановления.{account.login?' Вход по этому логину перестанет работать.':' Открытая карта останется на устройстве.'}</p>
         <button className="cbDanger" disabled={busy} onClick={()=>run(async()=>{
           await request('/me',key,undefined,'DELETE');exit();info('Кабинет удалён.')
         })}>Подтверждаю удаление</button></>}</section>
     </div>}
    </>}
    </>}
    </div>
    {!detail&&feedback}
   </div>
 return <>
  {!inNav&&<button type="button" className="minor cbOpen" ref={avatar} onClick={phoneProfile?.active?closeProfile:open} data-testid="cabinet-open"
    aria-label="Профиль" aria-haspopup={phoneProfile?undefined:'dialog'} aria-current={phoneProfile?.active?'page':undefined}
    aria-describedby={noticeId} title={pending?'Профиль · Есть новые сообщения':'Профиль'}>
    <ProfileAvatar/>
    {pending>0&&<span className="cbInviteDot" data-testid="cabinet-pending" aria-hidden="true"/>}
  </button>}
  <span id={noticeId} className="cbInviteHint" aria-live="polite">{pending>0?'Новых сообщений — '+pending:''}</span>
  {phoneProfile?target&&createPortal(
    <section ref={page} className="cbPage" aria-label="Профиль" data-testid="profile-page">{body}</section>,target
  ):<dialog ref={modal} className="cbModal" aria-label="Профиль" onClose={closed}
    onCancel={e=>{if(detail&&e.target===e.currentTarget){e.preventDefault();backToProfile()}}}>{body}</dialog>}
 </>
}

