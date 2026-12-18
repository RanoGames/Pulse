import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {ArrowRight,ArrowUpRight,BriefcaseBusiness,Check,ChevronDown,GraduationCap,MessagesSquare,Send} from 'lucide-react'
import {planRequest,sensitive,type Journey} from './api'
import {payload,request,session} from './Cabinet'
import {Sheet} from './GalleryUI'
import {previewStudy} from './previewStudy'
import {studentKey} from './StudentStorage'
import {isHttpsLink} from './safeLink'
import './JobsPage.css'

const PracticeBoard=lazy(()=>import('./PracticeBoard'))

type Props={journey:Journey,started:string[],openProfile:()=>void}
type Posting={id:string,title:string,kind:'vacancy'|'internship',url?:string,deadline?:string}
type Offer=Posting&{description:string,matched:string[],missing:string[],fit:'match'|'open'}
type Application=Posting&{status:'pending'|'accepted'|'declined'|'cancelled',when:string,letter?:string}
type Account={share:boolean,version:number,minor:boolean,applications:Application[],partner?:{name:string}}
const statuses={pending:'Вы откликнулись',accepted:'Отклик принят',declined:'Отклик отклонён',cancelled:'Отклик отозван'}
const limit=1500
const isJob=(item:Posting)=>item.kind==='internship'||item.kind==='vacancy'
const date=(text:string)=>new Date(text).toLocaleDateString('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'})
const errorText=(e:unknown)=>e instanceof Error&&e.name==='Error'?e.message:'Не удалось связаться с Пульсом. Попробуй ещё раз.'

// Only the isolated design viewer uses sample postings. It never writes to the cabinet.
const preview=location.hostname==='127.0.0.1'&&window.parent!==window&&
  ['plan','roles'].includes(new URLSearchParams(location.search).get('design')??'')
const previewKey=()=>studentKey('pulse.design.jobs.v1')

function previewOffers(j:Journey,started:string[]):Offer[]{
  const learned=new Set<string>()
  for(const track of j.plan.tracks.filter(t=>started.includes(t.id))){
    const study=previewStudy(j,track)
    for(const skill of track.skills)if(skill.status==='Есть пример')learned.add(skill.name)
    for(const skill of track.skills)if(skill.status==='Есть пример')learned.add(skill.name)
    for(const step of study.track.steps)if(study.done.includes(step.id))learned.add(step.skill)
    for(const [i,answer] of (j.played[track.id]??[]).entries()){
      const scene=track.scene[i]
      if(scene?.skill&&scene.choices[answer]?.correct)learned.add(scene.skill)
    }
  }
  const samples:(Posting&{description:string,skills:string[]})[]=[
    {id:'sample-design',title:'Дизайнер интерфейсов',kind:'internship',
      description:'Изучать, как студенты выбирают курсы, собирать прототипы и проверять их на интервью.',
      skills:['Исследование потребностей','Прототипирование']},
    {id:'sample-data',title:'Аналитик данных',kind:'internship',
      description:'Готовить запросы к данным об обучении и показывать результаты в отчётах.',
      skills:['SQL','Визуализация данных']},
    {id:'sample-python',title:'Разработчик Python',kind:'vacancy',
      description:'Автоматизировать сбор статистики и дорабатывать небольшие сервисы в команде с наставником.',
      skills:['Python','Git']},
    {id:'sample-product',title:'Младший продуктовый аналитик',kind:'vacancy',
      description:'Проводить интервью, работать с данными и проверять гипотезы о продукте.',
      skills:['Исследование потребностей','Python']}
  ]
  return samples.map<Offer>(({skills,...item})=>{
    const matched=skills.filter(s=>learned.has(s))
    const missing=skills.filter(s=>!learned.has(s))
    return {...item,matched,missing,fit:missing.length?'open':'match'}
  }).sort((a,b)=>b.matched.length-a.matched.length)
}
function previewApplications():Application[]{
  try{
    const rows=JSON.parse(sessionStorage.getItem(previewKey())??'[]')
    return Array.isArray(rows)?rows.filter(row=>row&&isJob(row)&&typeof row.id==='string'&&row.id.startsWith('sample-')):[]
  }catch{return []}
}

function Heading({post,when}:{post:Posting,when?:string}){
  const intern=post.kind==='internship'
  const Icon=intern?GraduationCap:BriefcaseBusiness
  return <div className="jobTitle">
    <i><Icon size={20} aria-hidden="true"/></i>
    <div><small>{intern?'Стажировка':'Вакансия'}{when?' · '+date(when):post.deadline?' · до '+date(post.deadline):''}</small>
      <h3>{post.title}</h3>
    </div>
  </div>
}

export function ApplyForm({post,send,busy,employer,practice=false}:{post:Posting,send:(letter:string)=>void,busy:boolean,employer?:string,practice?:boolean}){
  const [withLetter,choose]=useState(false)
  const [letter,write]=useState('')
  const field=useRef<HTMLTextAreaElement>(null)
  useEffect(()=>{if(withLetter)field.current?.focus()},[withLetter])
  const text=withLetter?letter.trim():''
  const invalid=sensitive(text)||/(?:\/\/|www\.|[<>]|[\p{L}\d.-]+\.(?:com|ru|рф|me|org|net|io)(?![\p{L}\d]))/iu.test(text)
  const blocked=busy||invalid||(withLetter&&!text)
  return <form className="jobForm" onSubmit={e=>{e.preventDefault();if(!blocked)send(text)}}>
    <Heading post={post}/>
    {employer&&<strong>Получатель отклика · {employer}</strong>}
    <p>{practice?'Учебный отклик останется в этой вкладке. Письмо и профиль никому не отправятся.':preview?'Это пробный отклик. Он останется в этой вкладке.':
      'Пульс сохранит текущую карту. Работодатель увидит общий профиль, навыки по всем начатым направлениям и отклик.'}</p>
    <div className="jobSwitch" role="group" aria-label="Сопроводительное письмо">
      <button type="button" disabled={busy} aria-pressed={!withLetter} data-testid="job-without-letter"
        onClick={()=>choose(false)}>Без письма</button>
      <button type="button" disabled={busy} aria-pressed={withLetter} data-testid="job-with-letter"
        onClick={()=>choose(true)}>С письмом</button>
    </div>
    {withLetter&&<label className="jobLetter">Сопроводительное письмо
      <textarea data-testid="job-letter" aria-label="Сопроводительное письмо" ref={field}
        onChange={e=>write(e.target.value)} value={letter} maxLength={limit} required readOnly={busy}
        placeholder="Расскажи о проекте и о том, чем можешь быть полезен команде." rows={5}
        onKeyDown={e=>{
          if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){
            e.preventDefault()
            if(!e.repeat&&!blocked)e.currentTarget.form?.requestSubmit()
          }
        }}/>
      <small>{letter.length} / {limit} · Enter отправит отклик. Shift + Enter добавит строку.</small>
      {invalid?<small className="jobError" role="alert">Убери контакты, ссылки и личные данные.</small>:
        <small>Без контактов, ссылок и личных данных.</small>}
    </label>}
    <button className="gPrimary" type="submit" data-testid="job-submit" disabled={blocked}>
      <Send size={17} aria-hidden="true"/>{busy?'Отправляем…':'Отправить отклик'}
    </button>
  </form>
}

export default function JobsPage({journey:j,started,openProfile}:Props){
  const [training,setTraining]=useState(false)
  const [offers,setOffers]=useState<Offer[]>()
  const [account,setAccount]=useState<Account>()
  const [responses,showResponses]=useState(false)
  const [choice,select]=useState<{post:Posting,action:'apply'|'cancel'}>()
  const [retry,reload]=useState(0)
  const [loadingError,fail]=useState('')
  const [error,warn]=useState('')
  const [busy,work]=useState(false)
  const [samples,saveSamples]=useState(()=>preview?previewApplications():[])
  const key=preview?'':session()
  const restricted=j.plan.portrait?.minor===true||!!j.plan.portrait?.grade||j.plan.tracks.some(t=>!!t.school_area)
  const signature=JSON.stringify([j.plan.signature,j.selected,started,j.done,j.played])
  const applications=preview?samples:account?.applications?.filter(isJob)??[]
  const saved=applications.filter(a=>a.status!=='cancelled')
  const refresh=()=>reload(value=>value+1)

  useEffect(()=>{
    if(!j.selected||restricted)return
    if(preview){setOffers(previewOffers(j,started));return}
    let active=true
    setOffers(undefined);fail('');setAccount(undefined)
    const board=planRequest<{offers:Offer[]}>('jobs',j.plan,j.selected,j.done[j.selected]??[],
      {all_done:j.done,started,played:j.played})
    const me=key?request<Account>('/me',key).catch(e=>{
      if(e.status!==401)throw e
      return undefined
    }):undefined
    Promise.all([board,me]).then(([data,owner])=>{
      if(!active)return
      setAccount(owner)
      setOffers(data.offers.filter(isJob))
    }).catch(e=>{if(active)fail(errorText(e))})
    return ()=>{active=false}
  },[signature,key,retry,restricted])

  function start(post:Posting,action:'apply'|'cancel'){
    warn('')
    select({post,action})
  }
  async function submit(letter=''){
    if(!choice||busy||!j.selected||restricted)return
    const {post,action}=choice
    work(true);warn('')
    try{
      if(preview){
        const row:Application={id:post.id,kind:post.kind,title:post.title,when:new Date().toISOString(),
          status:action==='cancel'?'cancelled':'pending',letter:letter||undefined}
        const next=[row,...samples.filter(x=>x.id!==post.id)]
        sessionStorage.setItem(previewKey(),JSON.stringify(next))
        saveSamples(next)
      }else{
        if(!key||key!==session()||!account||account.minor)throw Error('Открой профиль и войди в кабинет.')
        let version=account.version
        if(action==='apply'){
          if(!account.share)throw Error('Разреши работодателю просматривать профиль в разделе «Доступ».')
          const saved=await request<Account>('/versions',key,{version,journey:payload(j)})
          setAccount(saved)
          window.dispatchEvent(new Event('pulse:progress-changed'))
          if(!saved.share||session()!==key)throw Error('Открой профиль и проверь доступ для работодателя.')
          version=saved.version
        }
        const updated=await request<Account>('/applications',key,{id:post.id,action,version,...(letter?{letter}:{})})
        setAccount(updated)
      }
      select(undefined)
    }catch(e){warn(errorText(e))}
    finally{work(false)}
  }

  function result(a:Application){
    return <div className="jobStatus">
      <strong role="status" data-testid="job-submitted">
        {a.status==='pending'&&<Check size={18} aria-hidden="true"/>}{statuses[a.status]}</strong>
      {a.letter&&<details><summary>Сопроводительное письмо <ChevronDown size={16}/></summary><p>{a.letter}</p></details>}
      {(a.status==='pending'||a.status==='accepted')&&<button type="button" className="gText"
        data-testid="job-withdraw" disabled={busy} onClick={()=>start(a,'cancel')}>Отозвать отклик</button>}
    </div>
  }
  function group(fit:Offer['fit']){
    const rows=offers?.filter(o=>o.fit===fit)
    if(!rows?.length)return null
    return <section className="jobGroup" data-testid={'job-'+fit}>
      <h2>{fit==='match'?'Подходят по профилю':'Можно попробовать'}</h2>
      {fit==='open'&&<p>Здесь готовы рассмотреть кандидатов, даже если совпали не все навыки.</p>}
      {rows.map(post=>{
        const current=saved.find(a=>a.id===post.id)
        return <article className="jobCard" key={post.id}>
          <Heading post={post}/>
          {!!post.matched.length&&<p className="jobMatch"><Check size={17} aria-hidden="true"/>{post.matched.join(' · ')}</p>}
          {!!post.missing.length&&<p>Можно подтянуть — {post.missing.join(' · ')}</p>}
          <details>
            <summary>О позиции <ChevronDown size={16}/></summary>
            <p>{post.description}</p>
            {!preview&&isHttpsLink(post.url)&&<a href={post.url} target="_blank" rel="noopener noreferrer">
              У работодателя <ArrowUpRight size={17}/></a>}
          </details>
          {current?result(current):<button className="gPrimary" type="button" disabled={busy} data-testid="job-apply"
            onClick={()=>start(post,'apply')}>Откликнуться</button>}
        </article>
      })}
    </section>
  }
  const showBlocked=restricted||account?.minor
  const needsProfile=!preview&&choice?.action==='apply'&&!account?.share
  if(training)return <section className="phoneSection jobsPage" data-testid="jobs-page">
    <Suspense fallback={<p role="status">Открываем учебные вакансии…</p>}>
      <PracticeBoard journey={j} started={started} close={()=>setTraining(false)}/>
    </Suspense>
  </section>
  return <section className="phoneSection jobsPage" data-testid="jobs-page">
    <h1 tabIndex={-1}>Работа</h1>
    {!preview&&<button type="button" className="jobDemoStart" data-testid="job-demo-start" onClick={()=>setTraining(true)}>
      <i><MessagesSquare size={22}/></i>
      <span><b>Попробовать откликнуться</b><small>Учебные вакансии и переписка с вымышленными HR</small></span>
      <ArrowRight size={20}/>
    </button>}
    {account?.partner&&<small>Работодатель · {account.partner.name}</small>}
    {showBlocked?<p>Можно потренироваться на учебных вакансиях. Отклики работодателям доступны с 18 лет после окончания школы.</p>:
      !j.selected?<p>Выбери направление, чтобы посмотреть вакансии.</p>:<>
      <p className="jobIntro">{preview?'Демо · Вакансии вымышлены. Отклики остаются в этой вкладке.':'Вакансии и стажировки по всем начатым направлениям.'}</p>
      <div className="jobSwitch" role="group" aria-label="Работа">
        <button type="button" aria-pressed={!responses} onClick={()=>showResponses(false)}>Подборка</button>
        <button type="button" data-testid="job-responses" aria-pressed={responses}
          onClick={()=>showResponses(true)}>Отклики{saved.length?' · '+saved.length:''}</button>
      </div>
      {loadingError?<div role="alert" className="jobEmpty"><p>{loadingError}</p><button className="gText" onClick={refresh}>Повторить</button></div>:
        !offers?<p role="status">Подбираем вакансии…</p>:
        responses?<div className="jobGroup">
          {applications.length?applications.map(a=><article key={a.id} className="jobCard">
            <Heading post={a} when={a.when}/>{result(a)}
          </article>):<div className="jobEmpty">
            <h2>Пока нет откликов</h2><p>Здесь появятся твои отклики и решения работодателей.</p>
            <button type="button" className="gText" onClick={()=>showResponses(false)}>К подборке</button>
          </div>}
          {!preview&&<button className="gText" type="button" onClick={refresh}>Обновить</button>}
        </div>:offers.length?<>{group('match')}{group('open')}</>:
          <div className="jobEmpty"><h2>Пока нет открытых позиций</h2>
            <p>Проверь подборку позже или уточни интересы в профиле.</p>
            <button className="gText" onClick={refresh}>Обновить</button>
          </div>}
      {error&&!choice&&<p className="jobError" role="alert">{error}</p>}
      {choice&&<Sheet title={choice.action==='cancel'?'Отозвать отклик?':'Отклик на позицию'} close={()=>select(undefined)}>
        {needsProfile?<div className="jobForm">
          <Heading post={choice.post}/>
          <p>{account?'В профиле открой «Доступ» и разреши работодателю просмотр.':'Создай кабинет или войди в него. Затем разреши работодателю просмотр профиля в разделе «Доступ».'}</p>
          <button type="button" className="gPrimary" onClick={()=>{select(undefined);openProfile()}}>Открыть профиль</button>
        </div>:choice.action==='apply'?<ApplyForm post={choice.post} send={submit} busy={busy} employer={account?.partner?.name}/>:
          <div className="jobForm">
            <Heading post={choice.post}/>
            <button type="button" className="gPrimary" data-testid="job-confirm-withdraw" disabled={busy} onClick={()=>submit()}>Отозвать отклик</button>
            <button type="button" className="gText" disabled={busy} onClick={()=>select(undefined)}>Оставить отклик</button>
          </div>}
        {error&&<p className="jobError" role="alert">{error}</p>}
      </Sheet>}
    </>}
  </section>
}
