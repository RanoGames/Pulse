import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,ArrowUp,BriefcaseBusiness,Check,ChevronRight,GraduationCap,MessagesSquare,Radio,Search} from 'lucide-react'
import {sensitive,type Journey} from './api'
import {guestId} from './guestProfile'
import {studentKey} from './StudentStorage'
import {Sheet} from './GalleryUI'
import {ApplyForm} from './JobsPage'
import {practiceJobs,recruiters,practiceReply,type PracticeJob,type Recruiter} from './practiceJobs'
import './PracticeBoard.css'

type Props={journey:Journey,started:string[],close:()=>void}
type Turn={message:string,time:number}
type Thread={id:string,cancelled:boolean,unanswered?:boolean,turns:Turn[]}
type Book={following:string[],threads:Thread[]}
type Tab='list'|'responses'|'channels'
const labels={list:'Вакансии',responses:'Отклики',channels:'Каналы HR'}
const owner=(job:PracticeJob)=>recruiters.find(r=>r.id===job.recruiter)!
const opening=(id:string)=>practiceJobs.find(j=>j.id===id)!
const delay=1400
const maxTurns=20
const invalid=(value:string)=>sensitive(value)||/(?:\/\/|www\.|[<>]|[\p{L}\d.-]+\.(?:com|ru|рф|me|org|net|io)(?![\p{L}\d]))/iu.test(value)

// Only this tab, this student or guest, and the fictional catalogue. No cabinet writes.
function load(key:string):Book{
  try{
    const b=JSON.parse(sessionStorage.getItem(key)??'null')
    if(b&&Array.isArray(b.following)&&Array.isArray(b.threads)&&b.threads.length<=practiceJobs.length){
      const threads=b.threads.filter((t:Thread)=>t&&opening(t.id)&&typeof t.cancelled==='boolean'&&
        Array.isArray(t.turns)&&t.turns.length>0&&t.turns.length<=maxTurns&&t.turns.every((m:Turn)=>
          m&&typeof m.message==='string'&&m.message.length<=1500&&Number.isSafeInteger(m.time)&&m.time<=Date.now()))
      return {threads,following:recruiters.filter(r=>b.following.includes(r.id)).map(r=>r.id)}
    }
  }catch{/* Storage is optional. */}
  return {following:[],threads:[]}
}

function Avatar({hr}:{hr:Recruiter}){
  return <i className="pAvatar" style={{backgroundColor:hr.color}} aria-hidden="true">{hr.name.split(' ').map(s=>s[0]).join('')}</i>
}
function Person({hr,open}:{hr:Recruiter,open:()=>void}){
  return <button type="button" className="pPerson" data-testid="practice-hr" onClick={open}>
    <Avatar hr={hr}/><span><b>{hr.name}</b><small>{hr.company}</small></span><ChevronRight size={16}/>
  </button>
}
function Conversation({thread,back,open,send,cancel}:{thread:Thread,back:()=>void,open:()=>void,send:(text:string)=>void,cancel:()=>void}){
  const job=opening(thread.id),hr=owner(job)
  const [message,setMessage]=useState('')
  const [now,tick]=useState(()=>Date.now())
  const [confirm,ask]=useState(false)
  const chat=useRef<HTMLDivElement>(null)
  const last=thread.turns.length-1,when=thread.turns[last].time+delay
  const waiting=!thread.cancelled&&now<when
  useEffect(()=>{
    if(!waiting)return
    const timer=setTimeout(()=>tick(Date.now()),Math.max(1,when-Date.now()+10))
    return ()=>clearTimeout(timer)
  },[waiting,when,now])
  useEffect(()=>{if(chat.current)chat.current.scrollTop=chat.current.scrollHeight},[waiting,last])
  const text=message.trim(),privateText=invalid(text)
  const disabled=waiting||privateText||!text||thread.cancelled||last>=maxTurns-1
  return <section className="pConversation">
    <div className="pThreadHead">
      <button className="pIcon" data-testid="practice-back" type="button" onClick={back} aria-label="К откликам"><ArrowLeft size={20}/></button>
      <Person hr={hr} open={open}/>
    </div>
    <div className="pSubject"><span>{job.title}</span><small>{thread.cancelled?'Отклик отозван':'Учебное собеседование'}</small></div>
    <div ref={chat} role="log" aria-label="Учебный диалог с HR" className="pMessages">
      {thread.turns.map((turn,i)=><div className="pExchange" key={i}>
        <p className="pOut">{i===0&&<b><Check size={14}/>Отклик отправлен</b>}{turn.message}</p>
        {i===last&&thread.unanswered?null:i===last&&waiting?<p className="pTyping">HR печатает…</p>:
          <p className="pIn" data-testid="practice-reply">{practiceReply(job,turn.message,i)}</p>}
      </div>)}
    </div>
    {!thread.cancelled&&<>
      {last>=maxTurns-1?<p>Учебная беседа завершена. Можешь попробовать другую роль.</p>:
       <form className="pComposer" onSubmit={e=>{e.preventDefault();if(!disabled){send(text);setMessage('')}}}>
        <textarea data-testid="practice-message" maxLength={600} rows={2} placeholder="Ответь на задачу или спроси о графике" aria-label="Сообщение учебному HR"
          value={message} onChange={e=>setMessage(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!e.repeat&&!disabled)e.currentTarget.form?.requestSubmit()}}}/>
        <button className="pIcon" type="submit" data-testid="practice-send" disabled={disabled} aria-label="Отправить сообщение"><ArrowUp size={21}/></button>
       </form>}
      {privateText&&<small role="alert">Убери контакты, ссылки и личные данные.</small>}
      <button className="gText pWithdraw" type="button" data-testid="practice-withdraw" onClick={()=>ask(true)}>Отозвать отклик</button>
    </>}
    {confirm&&<Sheet title="Отозвать учебный отклик?" close={()=>ask(false)}>
      <div className="jobForm"><p>Диалог останется в этой вкладке. Можно откликнуться заново.</p>
       <button className="gPrimary" type="button" data-testid="practice-confirm" onClick={cancel}>Отозвать отклик</button>
       <button type="button" className="gText" onClick={()=>ask(false)}>Назад</button></div>
    </Sheet>}
  </section>
}

export default function PracticeBoard({journey:j,started,close}:Props){
  const key=studentKey('pulse.training.jobs.v1.'+(guestId()??'student'))
  const [book,setBook]=useState(()=>load(key))
  const [tab,setTab]=useState<Tab>('list')
  const [active,enter]=useState<string>()
  const [post,select]=useState<PracticeJob>()
  const [person,profile]=useState<Recruiter>()
  const [search,query]=useState('')
  const [limit,more]=useState(6)
  const [failed,warn]=useState(false)
  const root=useRef<HTMLDivElement>(null)
  const thread=book.threads.find(t=>t.id===active)
  function save(next:Book){
    setBook(next)
    try{sessionStorage.setItem(key,JSON.stringify(next));warn(false)}catch{warn(true)}
  }
  function update(t:Thread){save({...book,threads:[t,...book.threads.filter(b=>b.id!==t.id)]})}
  function view(next:Tab){setTab(next);enter(undefined);profile(undefined)}
  function showCompany(hr:Recruiter){query(hr.company);more(6);view('list')}
  const follow=(hr:Recruiter)=>book.following.includes(hr.id)
  useEffect(()=>{root.current?.scrollIntoView({block:'start',behavior:'instant'})},[tab,active])
  const norm=(value:string)=>value.toLowerCase().replaceAll('ё','е').replace(/питон|пайтон/g,'python')
  const matches=(job:PracticeJob)=>norm([job.title,job.kind==='internship'?'стажировка':'вакансия',
    job.format,job.hours,owner(job).name,owner(job).company,...job.skills].join(' ')).includes(norm(search.trim()))
  const weight=(job:PracticeJob)=>job.track===j.selected?1000:started.includes(job.track)?500:
    (follow(owner(job))?150:0)+(j.plan.portrait?.directionFit?.[job.track]??0)
  const rows=practiceJobs.filter(matches).sort((a,b)=>weight(b)-weight(a))
  const channels=[...recruiters].sort((a,b)=>Number(follow(b))-Number(follow(a)))
  return <div ref={root} className="pBoard">
    <div className="pHeading">
      <button type="button" className="gText" onClick={close}><ArrowLeft size={17}/>Работа</button>
      <small><GraduationCap size={16}/>Тренажёр</small>
    </div>
    {failed&&<p role="status">Браузер не сохранил переписку. Она доступна до выхода из тренажёра.</p>}
    {thread?<Conversation thread={thread} back={()=>view('responses')} open={()=>profile(owner(opening(thread.id)))}
      send={message=>update({...thread,turns:[...thread.turns,{message,time:Date.now()}]})}
      cancel={()=>{update({...thread,cancelled:true,unanswered:thread.turns.at(-1)!.time+delay>Date.now()});view('responses')}}/>:<>
      <h1>Учебные вакансии</h1>
      <p className="jobIntro">Компании и HR вымышлены. Отклики и ответы сохраняются только в этой вкладке.</p>
      <div className="jobSwitch pTabs" role="group" aria-label="Тренажёр">
        {(['list','responses','channels'] as const).map(t=><button key={t} type="button" data-testid={'practice-'+t}
          aria-pressed={tab===t} onClick={()=>view(t)}>{labels[t]}{t==='responses'&&book.threads.length?' · '+book.threads.length:''}</button>)}
      </div>
      {tab==='list'&&<>
        <label className="pQuery"><Search size={18}/><input aria-label="Поиск учебных вакансий" placeholder="Профессия, навык или компания" type="search" value={search}
          maxLength={100} onChange={e=>{query(e.target.value);more(6)}}/></label>
        <div className="pGrid">{rows.slice(0,limit).map(job=>{
          const hr=owner(job),applied=book.threads.some(t=>t.id===job.id&&!t.cancelled)
          const Icon=job.kind==='internship'?GraduationCap:BriefcaseBusiness
          return <article className="jobCard" key={job.id}>
            <div className="pMeta"><Icon size={17}/>{job.kind==='internship'?'Стажировка':'Вакансия'}
              {started.includes(job.track)&&<small>Твоё направление</small>}</div>
            <h2>{job.title}</h2><small>{job.format} · {job.hours}</small>
            <p>{job.description}</p>
            <div className="pTags">{job.skills.map(s=><span key={s}>{s}</span>)}</div>
            <Person hr={hr} open={()=>profile(hr)}/>
            {applied?<button className="softAction" type="button" onClick={()=>enter(job.id)}><MessagesSquare size={18}/>К переписке</button>:
              <button type="button" className="gPrimary" data-testid="practice-apply" onClick={()=>select(job)}>Откликнуться<ArrowRight size={17}/></button>}
          </article>
        })}</div>
        {!rows.length&&<div className="jobEmpty"><h2>Нет совпадений</h2><button className="gText" onClick={()=>query('')}>Все вакансии</button></div>}
        {limit<rows.length&&<button className="gText pMore" onClick={()=>more(limit+6)}>Показать ещё · {limit} из {rows.length}</button>}
      </>}
      {tab==='channels'&&<div className="pGrid">{channels.map(hr=><article key={hr.id} className="jobCard">
        <div className="pMeta"><Radio size={16}/>{follow(hr)?'Читаю':'Канал HR'}</div>
        <h2>{hr.channel}</h2><p>{hr.post}</p>
        <Person hr={hr} open={()=>profile(hr)}/>
        <button className="gText" onClick={()=>showCompany(hr)}>Вакансии команды<ArrowRight size={16}/></button>
      </article>)}</div>}
      {tab==='responses'&&<div className="pInbox">
        {!book.threads.length&&<div className="jobEmpty"><h2>Здесь появятся твои учебные отклики</h2>
          <button className="gText" onClick={()=>view('list')}>Выбрать вакансию</button></div>}
        {book.threads.map(t=>{
          const job=opening(t.id),hr=owner(job)
          return <button key={t.id} className="pRow" type="button" data-testid="practice-thread" onClick={()=>enter(t.id)}>
            <Avatar hr={hr}/><span><b>{job.title}</b><small>{hr.name} · {hr.company}</small>
            <small className="pStatus">{t.cancelled?'Отклик отозван':'Учебное собеседование'}</small></span><ChevronRight size={18}/>
          </button>
        })}
      </div>}
      {post&&<Sheet title="Пробный отклик" close={()=>select(undefined)}>
        <ApplyForm post={post} busy={false} practice employer={owner(post).name+' · '+owner(post).company}
          send={message=>{update({id:post.id,cancelled:false,turns:[{message,time:Date.now()}]});select(undefined);enter(post.id)}}/>
      </Sheet>}
    </>}
    {person&&<Sheet title="Профиль HR" close={()=>profile(undefined)}>
      <div className="jobForm pProfile">
        <div className="pPerson"><Avatar hr={person}/><span><b>{person.name}</b><small>{person.company} · {person.role}</small></span></div>
        <p>{person.bio}</p>
        <b>{person.channel}</b><p>{person.post}</p>
        <button type="button" data-testid="practice-follow" className="gPrimary" aria-pressed={follow(person)}
          onClick={()=>save({...book,following:follow(person)?book.following.filter(id=>id!==person.id):[...book.following,person.id]})}>
          {follow(person)?<><Check size={18}/>Подписка оформлена</>:<><Radio size={18}/>Подписаться на канал</>}</button>
        <button className="gText" onClick={()=>showCompany(person)}>Все вакансии команды<ArrowRight size={16}/></button>
        <small>Учебный профиль. Подписки ставят каналы и вакансии выше в подборке.</small>
      </div>
    </Sheet>}
  </div>
}
