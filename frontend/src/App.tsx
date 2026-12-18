import {demoStudent} from './demoStudent'
import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,ArrowUp,BookOpen,BriefcaseBusiness,Check,ChevronRight,CircleHelp,Download,Ellipsis,GraduationCap,History,Menu,MonitorPlay,PenLine,RotateCcw,ShieldCheck,Sparkles,Type} from 'lucide-react'
import Voice from './Voice'
import {useInstallApp} from './InstallApp'
import {endConversation} from './sessionMetrics'
import Career,{Tuning,type CoursePanel} from './Career'
import Cabinet,{clearCabinetSession,session} from './Cabinet'
import {isGuest} from './guestProfile'
import {FitBadge} from './DirectionFit'
import {InterviewAction,InterviewPending,InterviewSwitch,transferNotice} from './InterviewAI'
import './GuestEntry.css'
import {clearStudentPractice} from './StudentStorage'
import {registered,student,flushMap} from './studentSession'
import {useRemoteMap,useStudentSave} from './useStudentSave'
import {useGameSync} from './gameSync'
import {PlanetOwner,initialPlanet,newPlanetSeed} from './PlanetIdentity'
import StreakProvider from './StreakProvider'
import JobsPage from './JobsPage'
import {startedIds} from './Pathways'
import {Resume} from './Mentor'
import './ProfileMenu.css'
import ScoresImport from './ScoresImport'
import InterestDeck from './InterestDeck'
import Course from './Course'
import {Planet,planetTone} from './Planet'
import {orbitState} from './Orbit'
import {PhoneNav,usePhoneLayout,usePhonePages} from './PhoneNav'
import {StudentAppearance} from './LiquidGlass'
import PracticePreview from './PracticePreview'
import {Sheet,Audit,AxisList,Logo,useAccess,Access,Progress,StageArt} from './GalleryUI'
import {makePlan,initial,interview,restore,sample,sensitive,stash,withProject} from './api'
import type {Session,Step,Profile,Answer,Survey,Journey,Track,Axis,InterviewAnalysis,Plan} from './api'

type Modal='help'|'history'|'reset'|'access'|'menu'|'audit'|'imports'|'sber'|'stage'|'jobs'|'interviewAI'|null
type Options={embedded?:boolean,onChoice?:(role:string)=>void,notify?:(r:Track)=>void,seed?:Partial<Profile>}
const titles:Record<string,string>={goal:'Цель',interest:'Интересы',experience:'Опыт',behavior:'В команде',values:'Приоритеты',clarify:'Уточнение',trial:'Пробная задача'}
const stages=[
 {id:'school',title:'Учусь в школе',Icon:BookOpen},
 {id:'student',title:'Учусь в вузе или колледже',Icon:GraduationCap},
 {id:'graduate',title:'Учёба уже позади',Icon:BriefcaseBusiness}
] as const
const names={contact:'Начало',education:'Знакомство',chat:'Беседа',review:'Твой профиль',results:'Направления'}
const warning=(e:unknown)=>e instanceof Error&&e.name==='Error'&&/[а-я]/i.test(e.message)?e.message:'Связь прервалась. Попробуй ещё раз.'
export default function App({embedded=false,onChoice,notify,seed}:Options){
 const [world]=useState(orbitState)
 const [planetSeed,setPlanetSeed]=useState(()=>initialPlanet(embedded,!embedded&&!!session()))
 const [sampleSeed]=useState(newPlanetSeed)
 const blank:Session={...initial,person:{...initial.person,...seed},step:'chat'}
 const [s,setS]=useState<Session>(()=>embedded?blank:restore())
 const [nav,setNav]=useState<HTMLDivElement|null>(null)
 const [mapMenu,setMapMenu]=useState<HTMLDivElement|null>(null)
 const [reason,setReason]=useState('restart')
 const [modal,open]=useState<Modal>(null)
 const [busy,working]=useState(false)
 // One final analysis only. Consent is never part of a saved session.
 const [allowAI,setAllowAI]=useState(false)
 const [analyzing,setAnalyzing]=useState(false)
 const [aiFallback,setAIFallback]=useState<InterviewAnalysis['status']>()
 const [dictating,mic]=useState(false)
 const [err,error]=useState('')
 const [edit,editing]=useState<string>()
 const [correction,correct]=useState('')
 const [full,showAll]=useState(false)
 const [rating,rate]=useState(s.step==='review'?(s.rating??0):0)
 const [tuning,setTuning]=useState<Axis>()
 const [undo,setUndo]=useState<Session>()
 const [branch,setBranch]=useState<{year:string,stage:'school'|'student',answer:Answer}>()
 const [isPlaying,play]=useState(false)
 const {access,toggle}=useAccess()
 const install=useInstallApp()
 const title=useRef<HTMLHeadingElement>(null)
 const answerBox=useRef<HTMLTextAreaElement>(null)
 const {person:p,step,answers,survey,draft,journey}=s
 const signedIn=!embedded&&!demoStudent&&registered()
 const guest=!embedded&&isGuest()
 function canAnalyze(profile:Profile){
   return (signedIn||guest)&&!embedded&&!demoStudent&&!s.sampleMode&&!profile.sber&&
     !student?.minor&&!profile.minor&&!journey?.plan.portrait?.minor&&
     profile.stage!=='school'&&!profile.year.endsWith('класс')
 }
 const offerAI=canAnalyze(p)
 useEffect(()=>{if(!offerAI)setAllowAI(false)},[offerAI])
 const saveError=useStudentSave(signedIn&&!s.sampleMode&&step==='results'?journey:undefined)
 useRemoteMap(s,signedIn&&!isPlaying&&!busy&&!modal&&!dictating,setS)
 const gameStatus=useGameSync(planetSeed,signedIn&&!s.sampleMode)
 const school=p.stage==='school'||p.year.endsWith('класс')
 const graduate=p.stage==='graduate'
 const collected=withProject(p,answers)
 const question=survey?.question
 const ready=!!survey&&!question
 const update=(patch:Partial<Session>)=>setS(prev=>({...prev,...patch}))
 function change(fields:Partial<Profile>){error('');setS(prev=>({...prev,person:{...prev.person,...fields}}))}
 const close=()=>open(null)
 const history=()=>{editing(undefined);correct('');error('');open('history')}
 useEffect(()=>{if(!embedded)stash(s===initial?s:{...s,rating})},[s,rating,embedded])
 useEffect(()=>{if(embedded){endConversation();void request([])}else if(s.step==='contact')endConversation()},[])
 useEffect(()=>{
   window.scrollTo({top:0,behavior:'instant'})
   title.current?.focus({preventScroll:true})
   if(page!=='ranking'&&!mapTrack&&!inProfile)document.title='Пульс · '+names[step]
 },[step,question?.id])
 useEffect(()=>{document.documentElement.toggleAttribute('data-simulation',isPlaying)
  document.documentElement.dataset.theme=access.contrast?'a11y-high-contrast':isPlaying?'simulation-dark':'gallery-light'
  return ()=>document.documentElement.removeAttribute('data-simulation')
 },[isPlaying,access.contrast])
 function go(next:Step){
   if(busy||dictating)return
   if(next==='review')rate(0)
   close();editing(undefined);error('');update({step:next})
 }
 function reset(){
   setAllowAI(false);setAIFallback(undefined)
   if(page!=='map')visit('map')
   endConversation(reason);setReason('restart')
   close();error('');editing(undefined);correct('');mic(false);play(false);rate(0);setTuning(undefined);showAll(false);setUndo(undefined)
   clearStudentPractice()
   if(embedded){setS(blank);void request([],false,undefined,blank.person)}
   else{if(!signedIn)clearCabinetSession();setS(initial)}
 }
 function loadCabinet(next:Journey){
   setAllowAI(false);setAIFallback(undefined)
   if(page!=='map')visit('map')
   endConversation()
   close();error('');editing(undefined);setUndo(undefined);play(false);mic(false)
   setS({...initial,person:{...initial.person,sber:p.sber,minor:next.plan.portrait?.minor},step:'results',journey:next,restored:true})
 }
 function begin(stage:Profile['stage'],demo=false){
   setAllowAI(false);setAIFallback(undefined)
   close();error('');mic(false);setUndo(undefined);showAll(false);rate(0)
   const prev=p.stage===stage&&!s.sampleMode
   const base=demo?{...sample,firstName:'',lastName:'',email:''}:prev?p:{...initial.person,year:stage==='graduate'?'Выпускник':''}
   setS({...initial,person:{...base,stage,sber:p.sber,minor:student?.minor,guardian:student?.guardian},step:'education',sampleMode:demo})
 }
 function buildJourney(plan:Plan):Journey{
   const done:Journey['done']={}
   for(const t of plan.tracks)done[t.id]=(journey?.done[t.id]??[]).filter(id=>t.steps.some(x=>x.id===id))
   return {plan,done,played:{},admission:journey?.admission}
 }
 const artSeed=journey?.plan.portrait?.artSeed??journey?.legacyVisual
 async function analyzeReview(){
   if(busy||dictating||!offerAI||!journey||step!=='review'||modal!=='interviewAI')return
   close();working(true);setAnalyzing(true);setAllowAI(false);error('')
   try{
     const plan=await makePlan(p,answers,artSeed,true)
     const status=plan.portrait?.interviewAI?.status
     if(status!=='used'){
       setAIFallback(!status||status==='local'?'unavailable':status)
       return
     }
     update({journey:buildJourney(plan)})
     setAIFallback(undefined);rate(0);showAll(false);setTuning(undefined);setUndo(undefined)
   }catch{setAIFallback('unavailable')}
   finally{working(false);setAnalyzing(false)}
 }
 async function request(list:Answer[],finish=false,after?:(r:Survey)=>Partial<Session>,profile=p){
   if(busy)return
   working(true);error('')
   try{
     const r=await interview(profile,list,finish)
     let next:Journey|undefined
     if(!r.question){
       const sendAI=allowAI&&canAnalyze(profile)&&(step==='chat'||step==='education')
       setAllowAI(false);setAnalyzing(sendAI);setAIFallback(undefined)
       const plan=await makePlan(profile,list,artSeed,sendAI).catch(e=>{
         if(!sendAI)throw e
         setAnalyzing(false)
         return makePlan(profile,list,artSeed)
       })
       const status=plan.portrait?.interviewAI?.status
       if(sendAI&&(!status||status==='local'))setAIFallback('unavailable')
       next=buildJourney(plan)
       rate(0)
       if(step==='review'&&journey)setUndo(s)
     }
     update({answers:list,journey:next,survey:r,draft:'',forward:[],step:r.question?'chat':'review',person:profile,...after?.(r)})
     editing(undefined);correct('');close()
   }catch(e){error(warning(e))}
   finally{working(false);setAnalyzing(false)}
 }
 async function previous(index:number){
    const original=answers[index]
    const saved=question?[{id:question.id,question:question.text,text:draft}]:[]
    const forward=[original,...saved,...(s.forward?.slice(1)??[])]
    await request(answers.slice(0,index),false,()=>({draft:original?.text||'',forward}))
 }
 const alert=err&&<div className="error" role="alert">{err}</div>
 const back=(onBack:()=>void)=><button type="button" className="gBack" disabled={busy||dictating} onClick={onBack}><ArrowLeft size={17}/>Назад</button>
 function choose(){
  return <section className="gPanel gWelcome" key="start">
    <h1 ref={title} tabIndex={-1}>Найди своё <span>направление</span></h1>
    <p className="gIntro">{guest?'Пройди опрос без регистрации и получи личный план развития.':'Сравни две профессии и получи личный план развития.'}</p>
    <h2 id="stage-prompt">На каком ты этапе?</h2>
    <div className="gStages" role="group" aria-labelledby="stage-prompt">{stages.map(({id,title:label,Icon})=><button type="button" className="gStage" key={id} data-testid={'stage-'+id} onClick={()=>begin(id)}>
      <span className={'gIcon '+id}><Icon size={24}/></span>{label}<ArrowRight size={21}/></button>)}</div>
    <button className="gText gDemo" data-testid="demo" onClick={()=>begin('student',true)}><Sparkles size={16}/>Попробовать на примере</button>
  </section>
 }
 function education(){
  return <section className="gPanel" key="education">
   <div className="educationTop">
     {back(()=>go('contact'))}
     {s.sampleMode&&<button type="button" data-testid="own-profile" className="gText" disabled={busy||dictating} onClick={()=>begin('student')}>Заполнить свою анкету</button>}
   </div>
   {s.sampleMode&&<div className="gOver sampleNotice"><Sparkles size={16}/>Пример анкеты</div>}
   <h1 ref={title} tabIndex={-1}>{school?'Расскажи о школе':graduate?'Что ты изучаешь или уже знаешь?':'Расскажи об учёбе'}</h1>
   <form onSubmit={e=>{e.preventDefault()
      if(!p.year)return error(school?'Выбери класс.':'Выбери курс.')
      if(sensitive(p.area))return error('Оставь только предметы и направление учёбы, без личных сведений.')
      void request(answers,ready)
   }}>
    <div className="gFields">
     {!graduate&&<Course school={school} value={p.year} onChange={year=>change({year})}/>}
     <label className="field">{school?'Предметы, кружки или олимпиады':'Направление учёбы'}
       <input value={p.area} name="area" autoComplete="off" maxLength={90} onChange={e=>change({area:e.target.value})} placeholder={school?'Математика, веду блог':'Можно пропустить'}/>
     </label>
    </div>
    {!school&&<button className="gText gAttach" type="button" onClick={()=>open('imports')}><PenLine size={16}/>{p.tests||p.project?'Проверить опыт и баллы':'Добавить резюме или баллы тестов'}</button>}
    {offerAI&&<InterviewSwitch checked={allowAI} onChange={setAllowAI} disabled={busy}/>}
    {alert}
    <button className="gPrimary" data-testid="next" disabled={busy}>{analyzing?<InterviewPending/>:busy?'Готовим вопрос…':'Начать беседу'}<ArrowRight size={19}/></button>
   </form>
  </section>
 }
 function chat(){
    if(!question)return <section className="gPanel"><h2>{busy?'Начинаем беседу…':'Не удалось начать беседу'}</h2>{alert}{!busy&&<button className="link" onClick={()=>request([])}>Повторить</button>}</section>
    const n=answers.length
    const paired=question.examples.length>=4&&question.examples.every(v=>v.length<=42)
    const compact=question.id==='interest'&&question.examples.length>=4&&question.examples.every(v=>v.length<=24)
    const insight=survey?.insights?.at(-1)
    const send=(value:string)=>{
      if(!value.trim()||busy||dictating)return
      if(sensitive(value)){error('Убери личные сведения из ответа. Для подбора хватит описания интересов и задач.');return}
      const grade=value.match(/(?:^|[\s,.])(?:я\s+(?:учусь\s+)?|учусь\s+)в\s+([5-9]|10|11)(?:-?м)?\s+класс[еа]?(?:$|[\s.,!?])/i)
      const course=value.match(/(?:^|[\s,.])(?:я\s+(?:учусь\s+)?|учусь\s+)на\s+([1-6])(?:-?м)?\s+курсе(?:$|[\s.,!?])/i)
      const year=grade?grade[1]+' класс':course?.[1]
      if(!embedded&&year&&p.year!==year){
        setBranch({year,stage:grade?'school':'student',answer:{id:question.id,question:question.text,text:value.trim()}})
        open('stage');return
      }
      const saved=s.forward??[]
      request([...answers,{id:question.id,question:question.text,text:value.trim()}],false,r=>{
        const same=saved[0]?.id===question.id&&saved[0]?.text.trim()===value.trim()
        return same&&saved[1]&&saved[1].id===r.question?.id?{draft:saved[1].text,forward:saved.slice(1)}:{}
      })
    }
    return <section className="gPanel gChat" key={question.id+String(n)} data-testid="interview">
      <div className="questionHead">
        <div className="gOver"><span/>{question.basis||(school&&question.id==='experience'?'Идея проекта':school&&question.id==='behavior'?'Что уже получается':titles[question.id]||'Уточнение')}</div>
        {insight&&<button type="button" className="lastFact" data-testid="last-fact" onClick={history} disabled={busy||dictating}
            title="Проверить и поправить вывод" aria-label={'Мои ответы. '+insight.label+' — '+insight.value}>
          <Check size={15}/><span aria-live="polite">{insight.label} · {insight.value.split(', ')[0]}</span><PenLine size={14}/>
        </button>}
      </div>
      <h1 ref={title} tabIndex={-1}>{question.text}</h1>
      <div className={'gChoices'+(paired?' paired':'')+(compact?' compact':'')}>{question.examples.map(ex=><button key={ex} data-testid="example" onClick={()=>send(ex)} disabled={busy||dictating}>{ex}<ChevronRight size={18}/></button>)}</div>
      <form className="gComposer" onSubmit={e=>{e.preventDefault();send(draft)}}>
       <textarea name="answer" aria-label="Твой ответ" maxLength={700} rows={1} placeholder="Или напиши ответ" value={draft} ref={answerBox}
         onChange={e=>{error('');update({draft:e.target.value})}} disabled={busy}
         onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/>
       <Voice disabled={busy||draft.length>=700} onActive={mic} onText={value=>{
         setS(prev=>prev.step==='chat'&&prev.survey?.question?.id===question.id?{...prev,draft:[prev.draft,value].filter(Boolean).join(' ').slice(0,700)}:prev)
         error('');answerBox.current?.focus()
       }}/>
       <button data-testid="send" className="gSend" disabled={!draft.trim()||busy||dictating} aria-label="Отправить ответ"><ArrowUp size={21}/></button>
      </form>
      {alert}
      <div className="gFoot">
       {(!embedded||n>0)?back(()=>n?previous(n-1):go('education')):<span/>}
       {question.id==='interest'&&!busy&&!dictating&&<InterestDeck onApply={value=>{update({draft:value.slice(0,700)});error('');answerBox.current?.focus()}}/>}
       {analyzing?<InterviewPending/>:busy?<span role="status">Сверяю с каталогом…</span>:!!n&&<button className="gText" disabled={dictating} onClick={history}><History size={16}/>Мои ответы</button>}
      </div>
      {offerAI&&<InterviewSwitch compact checked={allowAI} onChange={setAllowAI} disabled={busy}/>}
    </section>
 }
 function review(){
  if(!survey||!journey)return null
  const editingAnswer=collected.find(a=>a.id===edit)
  const axes=journey.plan.portrait?.axes||[]
  const scores=journey.plan.portrait?.directionFit
  const analysis=journey.plan.portrait?.interviewAI
  const aiStatus=aiFallback??analysis?.status??'local'
  const matches=journey.plan.tracks.filter(t=>(scores?.[t.id]??0)>0)
    .sort((a,b)=>(scores?.[b.id]??0)-(scores?.[a.id]??0)).slice(0,2)
  const facts=survey.profile
  return <section className="gPanel gReview" data-testid="review" key="review">
    <div className="heroArt">
      <Planet tone={planetTone(journey.plan.tracks[0])} pose={world} orbit/>
    </div>
    <div className="heroIntro">
    <div className="gOver"><span/>Профиль интересов</div>
    <h1 ref={title} tabIndex={-1}>Похоже на тебя?</h1>
    <div className="interviewSummary">
      {!full&&matches.length>0?<div className="reviewMatches" data-testid="review-matches">
        {matches.map(t=>{
          const reason=offerAI&&aiStatus==='used'&&analysis?.reasons?.[t.id]
          return <div key={t.id}><span>{t.title}</span><FitBadge score={scores?.[t.id]}/>
            {reason&&<small data-testid="interview-ai-reason" data-direction={t.id}>{reason}</small>}
          </div>
        })}
        <small>Совпадение интересов с задачами профессии по твоим ответам. Нажми на интерес, чтобы уточнить оценку.</small>
      </div>:<p className="gIntro">{matches.length?'Нажми на интерес, чтобы узнать, как он связан с твоими ответами.':'Для оценки пока мало деталей. Уточни, чем любишь заниматься, или выбери задачу для пробы.'}</p>}
      {offerAI&&<InterviewAction status={aiStatus} pending={analyzing} onAnalyze={()=>open('interviewAI')}
        disabled={busy||!!edit||dictating||!!tuning||(!full&&rating>0&&rating<5)}/>}
    </div>
    <div className="reviewDecisions">
    <div className="gRating" role="group" aria-label="Оцени совпадение">
      {([5,3,1] as const).map((v,i)=><button type="button" key={v} data-testid={'match-'+v}
       disabled={busy||!!edit||dictating} aria-pressed={v===3?rating>1&&rating<5:v===rating} onClick={()=>{rate(v);showAll(false)}}>
       {['Да, это я','Частично','Не похоже'][i]}</button>)}
    </div>
    {!!rating&&rating!==5&&!full&&<div className="gFine">
       <label>Совпадение <span>{rating} из 5</span>
         <input type="range" min="1" max="5" step="1" value={rating} data-testid="match-slider" disabled={busy||dictating} onChange={e=>{const n=Number(e.target.value);rate(n);if(n===5)requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('[data-testid=confirm]')?.focus())}}/>
       </label>
    </div>}
    {tuning&&<Tuning key={tuning.id} journey={journey} track={journey.plan.tracks[0]} still={access.still||access.contrast} initialAxis={tuning} save={next=>{setUndo(s);update({journey:next});rate(0)}} close={()=>setTuning(undefined)}/>}
    {undo&&<div className="gFoot" role="status">Проверь обновлённый профиль<button className="gText" disabled={busy} onClick={()=>{setS(undo);setUndo(undefined);setAIFallback(undefined);editing(undefined);error('')}}>Отменить правку</button></div>}
    <div className="gReviewActions">
      {rating===5&&<button className="gPrimary" data-testid="confirm" disabled={busy||!!edit} onClick={()=>{update({step:'results',journey:{...journey,selected:undefined}});showAll(false);setUndo(undefined)}}>Показать направления<ArrowRight size={19}/></button>}
      <button className="gText" data-testid="review-edit" aria-expanded={full} disabled={busy||dictating} onClick={()=>{showAll(!full);editing(undefined);rate(0)}}><PenLine size={16}/>{full?'Скрыть ответы':'Уточнить ответы'}</button>
    </div>
    </div>
    </div>
    <div className="heroTraits">
    {rating>0&&rating<5&&!full?<Tuning inline journey={journey} track={journey.plan.tracks[0]} still={access.still||access.contrast} close={()=>rate(0)}
        save={next=>{setUndo(s);update({journey:next});rate(0)}}/>:full||!axes.length?<div className="gReviewList">{facts.map(f=>{
      const a=collected.find(v=>v.id===f.id)
      return a&&<div key={f.id}>
        <small>{f.label}{f.id==='experience'&&p.project?' · Из профиля':''}</small>
        {editingAnswer&&edit===f.id?<form className="gEdit" onSubmit={e=>{e.preventDefault()
            if(!correction.trim()||dictating)return
            if(sensitive(correction)){error('Убери личные сведения из ответа.');return}
            if(edit==='experience'&&p.project)void request(answers,true,undefined,{...p,project:correction.trim()})
            else void request(answers.map(x=>x.id===edit?{...x,text:correction.trim()}:x),true)
         }}>
           <textarea aria-label={a.question} autoFocus value={correction} name="correction" rows={3} maxLength={700} required onChange={e=>correct(e.target.value)}/>
           <div className="gEditActions"><button type="submit" disabled={busy||dictating||!correction.trim()} className="send" data-testid="save-answer">Сохранить</button>
           <button type="button" className="link" disabled={busy||dictating} onClick={()=>{editing(undefined);error('')}}>Отмена</button>
           <Voice onText={x=>correct(v=>(v+' '+x).trim().slice(0,700))} onActive={mic} disabled={busy}/></div>
         </form>:<button data-testid="edit-answer" disabled={busy||dictating} onClick={()=>{editing(a.id);correct(a.text);error('')}}>{f.value}<PenLine size={16}/></button>}
      </div>
    })}</div>:<><h2>Твои интересы</h2><AxisList axes={axes} onCorrect={edit||busy?undefined:setTuning}/></>}
    {alert}
    </div>
  </section>
 }
 const progress=step==='contact'?0:step==='education'?.12:step==='chat'?Math.min(.93,.22+answers.length*.14):1
 const minor=journey?.plan.portrait?.minor??p.minor
 const stage=step==='contact'
 const client=/[?&](?:desktop=(?:windows|linux)|mobile=(?:android|ios))(?:&|$)/.test(location.search)
 const result=step==='results'&&journey
 const phone=usePhoneLayout()
 const mapTrack=result&&result.plan.tracks.find(track=>track.id===result.selected)
 const {page,go:visit,back:phoneBack,direction,openDirection,general,openRanking}=usePhonePages(!embedded&&!isPlaying,!!mapTrack)
 const [profileTarget,setProfileTarget]=useState<HTMLDivElement|null>(null)
 const profileRef=useRef<{open:()=>void}>(null)
 const [profilePending,setProfilePending]=useState(0)
 const [panel,panelShow]=useState<CoursePanel>(()=>location.hash==='#materials'?'materials':'plan')
 const [chatHeader,setChatHeader]=useState<HTMLDivElement|null>(null)
 const dock=mapTrack&&!isPlaying&&!embedded?{page,go:visit,chatHeader:phone?chatHeader:null,profilePending}:undefined
 const inProfile=page==='profile'&&!embedded
 const openJobs=()=>dock?visit('jobs'):open('jobs')
 useEffect(()=>{if(modal)close()},[page])
 const profileButton=embedded
   ?<button className="gRound" data-testid="access" aria-label="Доступность" title="Доступность" onClick={()=>open('access')}><Type size={20}/></button>
   :<Cabinet ref={profileRef} gameStatus={gameStatus} inNav={!!mapTrack&&!isPlaying} onPending={setProfilePending}
      openPlan={next=>{panelShow('plan');update({journey:next});window.scrollTo({top:0,behavior:'instant'})}}
      phoneProfile={!isPlaying?{map:()=>visit('map'),target:profileTarget,active:inProfile,open:()=>visit('profile'),back:phoneBack,direction,openDirection,
        ranking:mapTrack?()=>openRanking(true):undefined}:undefined}
      still={access.still||access.contrast} saveJourney={journey=>update({journey})} openJobs={openJobs} onPlanet={setPlanetSeed}
      key={String(s.restored)} journey={journey} stage={p.stage} year={p.year} step={step} sampleMode={s.sampleMode}
      minor={minor} guardian={p.guardian} sber={p.sber} onRestore={loadCabinet} onAccess={()=>open('access')}
      onGuardian={guardian=>change({guardian})} onSber={sber=>change({sber})}/>
 const menuContent=<div className="profileMenu">
     <div className="mapMenuSlot" ref={setMapMenu}/>
     <section className="gMenu" aria-label="Пульс">
       <h3>Пульс</h3>
       {!embedded&&install.menu}
       {!embedded&&!demoStudent&&<button data-testid="sber" onClick={()=>open('sber')}><img src="/mark.svg" width="21" alt=""/>Сбер ID · Демо{p.sber&&<Check size={18}/>}</button>}
       <button onClick={()=>open('help')}><CircleHelp/>Как это работает</button>
       <button onClick={()=>open('audit')}><ShieldCheck/>Данные и ИИ</button>
       {!embedded&&!demoStudent&&<><a href="/hr"><BriefcaseBusiness/>Для работодателей</a><a href="/demo.html" target="_blank" rel="noopener"><MonitorPlay/>Демонстрация</a></>}
     </section>
     {!stage&&<div className="menuRestart"><button className="gText" disabled={busy||dictating} onClick={()=>open('reset')}><RotateCcw size={17}/>Начать заново</button></div>}
    </div>
 const section=mapTrack?(mapTrack.school_area?'План до поступления':'Карта развития'):undefined
 return <PlanetOwner.Provider value={s.sampleMode?sampleSeed:planetSeed}><StreakProvider enabled={!embedded&&!demoStudent&&!s.sampleMode}>
 <StudentAppearance desktop={!phone} disabled={embedded||!!demoStudent||access.contrast||isPlaying||(!dock&&!inProfile)}>
 <div className={'shell gallery'+(embedded?' embedded':'')+(isPlaying?' night':'')+(stage?' welcome':'')+(dock?(phone?' hasPhoneNav':' hasDeskNav'):'')+(inProfile?' phoneProfileOpen':'')} data-page={page}>
   {!isPlaying&&<header className={section?'gHeader mapHeader':'gHeader'}>
     {phone&&dock?.page==='chat'?<div className="chatHeaderSlot" ref={setChatHeader}/>:demoStudent?<div className="demoIdentity" title="Используй вымышленные ответы. Выбери направление и разреши просмотр в личном кабинете."><Logo section={section}/><small>Тестовый студент</small></div>:stage?<div className="welcomeBrand"><Logo/><span>Карьерный навигатор</span></div>:<Logo section={section}/>}
     {dock&&!phone&&<PhoneNav {...dock} desktop/>}
     {!dock&&<div className="gNavSlot" ref={setNav}/>}
     <div className="gToolbar">
       {stage&&guest&&<div className="guestLinks">
         {!client&&<a href="/download/" className="guestDownload" target="_blank" rel="noopener noreferrer" data-testid="auth-download" title="Скачать приложение" aria-label="Скачать приложение"><Download size={18}/><span>Скачать приложение</span></a>}
         <a className="guestLogin" href="#login" data-testid="guest-login">Войти</a>
       </div>}
       {stage&&signedIn&&student&&<span className="studentLogin" data-testid="student-login">{student.login}</span>}
       {profileButton}
       {!dock&&!inProfile&&<button className="gRound" data-testid="menu" aria-label="Меню" title="Меню" aria-haspopup="dialog" aria-expanded={modal==='menu'} onClick={()=>open('menu')}>{phone?<Ellipsis/>:<Menu size={20}/>}</button>}
     </div>
     {!stage&&!result&&!inProfile&&<Progress progress={progress}/>}
   </header>}
   {stage&&!embedded&&!inProfile&&install.banner}
   {saveError&&result&&!inProfile&&!isPlaying&&<div className="studentSync" role="alert">{saveError}
     <button className="gText" onClick={()=>profileRef.current?.open()}>Открыть профиль</button></div>}
   <main className="gMain" aria-busy={busy}>
     {result?<><Career embedded={embedded} sampleMode={s.sampleMode} panel={panel} panelShow={panelShow} nav={{bar:dock?null:nav,menu:mapMenu,closeMenu:close,dock,jobs:embedded?undefined:openJobs,
        profilePending,openProfile:embedded?undefined:()=>profileRef.current?.open()}} journey={result} save={journey=>update({journey})} restored={s.restored}
        ranking={embedded?undefined:{active:page==='ranking',open:()=>openRanking(false),back:phoneBack,general,scope:openRanking}}
        notify={notify} onChoice={onChoice} edit={()=>{if(!s.restored){showAll(true);go('review')}}} reset={()=>open('reset')} refresh={()=>s.restored?open('reset'):request(answers,true,()=>({step:'results'}))}
        still={access.still||access.contrast} onPlaying={play} settings={profileButton}/>{alert}</>:
        <div className={'gGrid '+(stage?'start':'')+' '+step}>
          {stage&&choose()}
          {stage?<PracticePreview pose={world}/>:step!=='review'&&<div className="gArt">
            <StageArt stage={stage} progress={progress} label={step==='chat'?'Знакомимся':'Пульс'}>
              <Planet orbit pose={world} formation={progress}/>
            </StageArt>
          </div>}
          {!stage&&(step==='education'?education():step==='review'?review():chat())}
        </div>}
     {dock?.page==='more'&&<section className="phoneSection morePage" data-testid="more-page">
       <h1 tabIndex={-1}>Ещё</h1>{menuContent}
     </section>}
     {!embedded&&<div className="phoneProfileTarget" ref={setProfileTarget}/>}
   </main>
   {dock&&phone&&<PhoneNav {...dock}/>}
   {modal==='menu'&&<Sheet title="Меню" close={close}>{menuContent}</Sheet>}
   {modal==='jobs'&&result&&<Sheet title="Вакансии и стажировки" close={close} wide>
     <JobsPage journey={result} started={startedIds(result)} openProfile={()=>{
       close()
       if(!document.querySelector('.cbModal[open]'))profileRef.current?.open()
     }}/>
   </Sheet>}
   {!embedded&&install.guide}
   {modal==='sber'&&<Sheet title="Сбер ID · Демо" close={close}>
      <p>Демонстрация подключения. Сервис не запрашивает документы, не обращается в банк и не подтверждает личность.</p>
      <button className="gPrimary" data-testid="sber-toggle" aria-pressed={!!p.sber} onClick={()=>change({sber:!p.sber})}>{p.sber?'Отключить':'Подключить Сбер ID'}</button>
      {p.sber&&<strong role="status">Демо-профиль подключён</strong>}
   </Sheet>}
   {modal==='access'&&<Sheet title="Доступность" close={close}><Access access={access} toggle={toggle}/></Sheet>}
   {modal==='interviewAI'&&offerAI&&step==='review'&&<Sheet title="Разобрать ответы с GigaChat?" close={close}>
     <p>{transferNotice}</p>
     <p>Появятся пояснения к профессиям. Проценты совпадения могут измениться.</p>
     <div className="gEditActions">
       <button type="button" className="softAction" data-testid="interview-ai-cancel" onClick={close}>Отмена</button>
       <button type="button" className="gPrimary" data-testid="interview-ai-confirm" disabled={busy} onClick={analyzeReview}>Разрешить и разобрать</button>
     </div>
   </Sheet>}
   {modal==='audit'&&<Sheet title="Данные и ИИ" close={close}><Audit/></Sheet>}
   {modal==='imports'&&<Sheet title="Опыт и тесты" close={close}>
     <Resume onApply={value=>change({project:value})}/><ScoresImport onApply={value=>change({tests:true,results:value})}/>
     {p.project&&<p>{p.project} <button className="gText" onClick={()=>change({project:undefined})}>Убрать</button></p>}
     {p.tests&&<p>Логика {p.results?.logic??8}/10 · Числа {p.results?.numeric??9}/12 <button className="gText" onClick={()=>change({results:undefined,tests:false})}>Убрать</button></p>}
     <button className="gPrimary" onClick={close}>Готово</button>
   </Sheet>}
   {modal==='help'&&<Sheet title="Как это работает" close={close}>
     <ol className="gHow"><li>Выбери этап учёбы и расскажи об интересах. Отвечай текстом, голосом или выбери вариант.</li><li>Проверь выводы и попробуй рабочие ситуации в каждой профессии.</li><li>Выбери направление. В карте появятся задания и материалы для старта.</li></ol>
     <p>Черновик беседы остаётся в этой вкладке. После выбора направления карта сохраняется в аккаунте. Если профиль открыт работодателю, сохраняй изменения вручную.</p>
     <a className="link" href="/api/v1/guide.pdf" target="_blank" rel="noopener noreferrer">Инструкция в PDF</a>
   </Sheet>}
   {modal==='stage'&&branch&&<Sheet title="Изменить этап учёбы?" close={close}>
      <p>В анкете указан {p.year==='Выпускник'?'выпуск':school?p.year:p.year+' курс'}. Продолжить беседу для {branch.stage==='school'?'школьника':'студента'}?</p>
      <div className="gEditActions">
       <button className="gPrimary" data-testid="switch-stage" disabled={busy} onClick={()=>{
         const keep=branch.stage===p.stage?[...answers,branch.answer]:[...answers,branch.answer].filter(a=>!['experience','behavior','values'].includes(a.id))
         void request(keep,false,undefined,{...p,year:branch.year,stage:branch.stage,project:undefined,tests:false,results:undefined})
       }}>Перейти на {branch.stage==='school'?branch.year:branch.year+' курс'}</button>
       <button className="softAction" disabled={busy} onClick={()=>request([...answers,branch.answer])}>Оставить как есть</button>
      </div>
      {alert}
   </Sheet>}
   {modal==='history'&&<Sheet title="Мои ответы" close={()=>{editing(undefined);error('');close()}}>
     {[...collected].reverse().map(a=><div key={a.id} className="historyItem">
      <strong>{a.question}</strong>
      {edit===a.id?<form className="gEdit" onSubmit={e=>{e.preventDefault()
         if(sensitive(correction)){error('Убери личные сведения из ответа.');return}
         const list=answers.map(v=>v.id===a.id?{...v,text:correction.trim()}:v)
         const person=a.id==='experience'&&p.project?{...p,project:correction.trim()}:p
         void request(list,false,r=>r.question?.id===question?.id?{draft}:{},person)
      }}>
       <textarea autoFocus aria-label="Исправить ответ" maxLength={700} rows={2} value={correction} onChange={e=>{error('');correct(e.target.value)}}/>
       {alert}
       <div className="gEditActions"><button type="submit" className="gPrimary" disabled={busy||!correction.trim()}>Сохранить ответ</button>
         <button type="button" className="gText" disabled={busy} onClick={()=>{editing(undefined);error('')}}>Отмена</button></div>
      </form>:<>
        <button className="factEdit" disabled={busy} onClick={()=>{editing(a.id);correct(a.text);error('')}}>
          <span>{survey?.profile.find(x=>x.id===a.id)?.value??a.text}</span><PenLine size={16}/>
        </button>
        {survey?.insights?.filter(f=>f.id===a.id).map((f,i)=><small key={i}>{f.label} · {f.value} · {f.source}</small>)}
      </>}
     </div>)}
   </Sheet>}
   {modal==='reset'&&<Sheet title="Начать заново?" close={close}>
      <p>Беседа и результаты в этой вкладке будут удалены. Сохранённые в кабинете карты останутся.</p>
      {!s.restored&&!journey?.selected&&step!=='education'&&<label className="restartReason">Почему начинаешь заново?
         <select value={reason} onChange={event=>setReason(event.target.value)}>
          <option value="restart">Можно не отвечать</option><option value="unclear">Неясно, что делать</option><option value="irrelevant">Не подходят рекомендации</option><option value="time">Слишком долго</option><option value="technical">Что-то сломалось</option><option value="other">Другая причина</option>
         </select></label>}
      <div className="actions"><button type="button" className="primary" disabled={busy} onClick={()=>{if(!signedIn)reset();else void flushMap().then(reset).catch(e=>{close();error(warning(e))})}}>Начать заново</button><button type="button" className="link" onClick={close}>Отмена</button></div>
   </Sheet>}
 </div></StudentAppearance></StreakProvider></PlanetOwner.Provider>
}
