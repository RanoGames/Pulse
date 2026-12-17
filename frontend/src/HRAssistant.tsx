import {useRef, useState} from 'react'
import {Check, ChevronDown, ChevronUp, LockKeyhole, Send, Sparkles} from 'lucide-react'
import {request, useAction, type Candidate} from './Cabinet'
import {useReviewEngine} from './GitProjects'
import './HRAssistant.css'

type Engine='local'|'gigachat'|'qwen'
const mode=(engine:Engine,generated?:boolean)=>engine==='local'?'По правилам, без модели':
  engine==='qwen'?(generated?'Написано локальной Qwen':'Qwen выбрала формулировки'):
  generated?'Написано GigaChat':'GigaChat выбрал формулировки'
type Copy={title:string,description:string,skills:string[]}
type Source={title:string,description:string,skills:string[]|null,style?:string}
type Answer={draft:Copy|null,source:Source,reply:string,engine:Engine,generated?:boolean}
type Turn={message:string,answer:Answer}

export function DraftAssistant({token,item,manual,locked,apply,dirty}:{
 token:string,item:Copy&{kind:string},manual:boolean,locked:boolean,
 apply:(copy:Copy)=>void,dirty:(value:boolean)=>void
}){
 const [open,toggle]=useState(false)
 const engine=useReviewEngine(true,'hr')
 const [allowCloud,consent]=useState(false)
 const cloud=engine==='gigachat'&&allowCloud
 const [message,write]=useState('')
 const [turns,remember]=useState<Turn[]>([])
 const [base,setBase]=useState('')
 const [confirm,setConfirm]=useState('')
 const [applied,showApplied]=useState(false)
 const {busy,run,feedback,warn}=useAction()
 const preview=useRef<HTMLDivElement>(null)
 const last=turns.at(-1)?.answer
 const draft=last?.draft
 const form:Source={title:item.title,description:item.description,skills:manual?item.skills:null}
 const snapshot=JSON.stringify({...form,kind:item.kind})
 const changed=!!last&&base!==snapshot
 const disabled=busy||locked||engine==='checking'
 function submit(text:string,reset=false){
   if(disabled)return
   const source=reset||!last?form:last.source
   const body=text.trim()
   dirty(true)
   setConfirm('')
   void run(async()=>{
     let answer:Answer
     try{
       answer=await request<Answer>('/hr/catalog/draft',token,{...source,kind:item.kind,message:body,
         compose_local:engine==='qwen',compose_cloud:cloud})
     }catch(e){dirty(!!last||!!message);throw e}
     if(!last||reset)setBase(snapshot)
     remember([...(reset?[]:turns.slice(-5)),{message:body||'Сделать черновик по полям формы',answer}])
     write('')
     requestAnimationFrame(()=>preview.current?.scrollIntoView({block:'nearest'}))
   })
 }
 function transfer(){
   if(!draft||disabled)return
   if(changed&&confirm!==snapshot){setConfirm(snapshot);return}
   apply(draft)
   dirty(false)
   remember([])
   consent(false)
   setConfirm('')
   showApplied(true)
   toggle(false)
 }
 return <section className={'hrAssist'+(open?' isOpen':'')}>
   <button type="button" className="cbLink hrAssistHead" data-testid="hr-draft-open" aria-expanded={open}
     onClick={()=>{toggle(!open);showApplied(false)}}>
     <Sparkles size={17}/>{engine==='local'||engine==='offline'?'Помощник по вакансии':'Черновик с ИИ'}{open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}
   </button>
   {applied&&<small role="status"><Check size={14}/> Черновик перенесён в форму. Можно править до публикации.</small>}
   {!open&&(!!last||!!message||busy)&&<small>Откройте помощника, чтобы применить черновик или продолжить вручную.</small>}
   {open&&<>
    <p>Опишите, кто вам нужен и чем предстоит заниматься. Проверьте текст и навыки перед публикацией.</p>
    {!last&&<small>{engine==='checking'?'Проверяем доступность ИИ…':engine==='qwen'?'Локальная Qwen использует текст вакансии и ваши правки.':
      engine==='gigachat'?'Не указывайте контакты, имена и секреты.':'Помощник работает по правилам. Укажите название и задачи в двух строках.'}</small>}
    {turns.length>1&&<details className="hrPrevious">
      <summary>Предыдущие сообщения · {turns.length-1}</summary>
      {turns.slice(0,-1).map((t,i)=><div key={i}>
        <p className="hrPrompt">{t.message}</p><p>{t.answer.reply}</p>
        {t.answer.draft&&<p>{t.answer.draft.description}</p>}
      </div>)}
    </details>}
    {last&&<div className="hrDialogue" aria-live="polite" ref={preview}>
      <p className="hrPrompt">{turns.at(-1)?.message}</p>
      <small data-testid="hr-draft-engine">{mode(last.engine,last.generated)}</small><p>{last.reply}</p>
      {draft&&<div className="hrPreview" data-testid="hr-draft-preview">
        <small>Предпросмотр · ещё не опубликовано</small>
        <h3>{draft.title}</h3>
        <p>{draft.description}</p>
        <strong>Навыки для отбора</strong>
        {draft.skills.length?<div className="hrTags">{draft.skills.map(s=><span key={s}>{s}</span>)}</div>:<small>Без отбора по навыкам</small>}
        <small>При применении изменятся только название, описание и навыки.</small>
      </div>}
      {changed&&<div className="hrChanged">
       <p>Поля формы изменились. Применение заменит ваши правки в названии, описании и навыках.</p>
       <button className="cbLink" type="button" disabled={disabled||!!message.trim()} onClick={()=>submit('',true)}>Собрать заново из формы</button>
      </div>}
      {draft&&<button type="button" data-testid="hr-draft-apply" className="cbAction" disabled={disabled||!!message.trim()} onClick={transfer}>
       <Check size={16}/>{changed&&confirm===snapshot?'Подтвердить замену':'Применить'}
      </button>}
    </div>}
    {draft&&<div className="hrTags">
      {['Короче','По пунктам','Дружелюбнее'].map(s=><button type="button" key={s} disabled={disabled||!!message.trim()} onClick={()=>submit(s)}>{s}</button>)}
    </div>}
    <label>{draft?'Что изменить?':'Сообщение помощнику'}
     <textarea data-testid="hr-draft-message" rows={2} maxLength={600} disabled={disabled}
       value={message} onChange={e=>{write(e.target.value);dirty(!!last||!!e.target.value);warn('')}}
       placeholder={draft?'Например, добавь гибкий график':last?'Напишите ответ…':'Аналитик данных\nСверять продажи в SQL и Excel'}
       onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!last||message.trim())submit(message)}}}/>
    </label>
    {engine==='gigachat'&&<label className="cbConsent">
      <input type="checkbox" checked={allowCloud} disabled={disabled} data-testid="hr-draft-cloud" onChange={e=>consent(e.target.checked)}/>
      <span>Разрешаю подготовить черновик в GigaChat
        <small>Передадим название, описание, тип, стиль и правки этой вакансии. Без разрешения сработают правила Пульса.</small>
      </span>
    </label>}
    {feedback}
    <div className="cbLine">
     <button className="cbLink" data-testid="hr-draft-send" type="button" disabled={disabled||!!last&&!message.trim()} onClick={()=>submit(message)}>
       <Send size={15}/>{busy?'Готовим ответ…':cloud?'Отправить в GigaChat':last?'Отправить':'Сделать черновик'}
     </button>
     {(last||message)&&<button type="button" className="cbLink" disabled={disabled} onClick={()=>{
       write('');remember([]);warn('');dirty(false);setConfirm('');toggle(false);consent(false)
     }}>Отменить черновик</button>}
    </div>
   </>}
 </section>
}

type Position={id?:string,title:string}
type Row={skill:string,level:'practice'|'example'|'check',required:boolean,evidence:string[]}
type Review={rows:Row[],questions:{skill:string,text:string}[],engine:Engine,generated?:boolean,overview:string,position?:string,
             application:boolean,closed:boolean,filters:boolean}
const groups=[
 ['practice','Сильные стороны','Есть верное решение в учебной примерке. Уровень самостоятельной работы стоит уточнить.'],
 ['example','Примеры работ','Попросите показать результат и объяснить личный вклад. Упоминание навыка и код в проекте сами по себе не подтверждают авторство.'],
 ['check','Что ещё проверить','Открытых данных о практике недостаточно. Навык может быть у кандидата.']
] as const

export function CandidateReview({token,candidate,offers,current}:{
 token:string,candidate:Candidate,offers:Position[],current?:Position
}){
 const applications=candidate.applications
 const contexts=[
   {value:'',title:'Только открытый профиль'},
   ...applications.map(a=>({value:a.submission,title:'Отклик · '+a.title})),
   ...offers.filter(p=>p.id&&!applications.some(a=>a.id===p.id)).map(p=>({value:p.id!,title:p.title}))
 ]
 const [value,select]=useState(()=>current?.id?(applications.find(a=>a.id===current.id)?.submission??current.id):applications[0]?.submission??'')
 const [report,set]=useState<Review>()
 const engine=useReviewEngine(true,'hr')
 const {busy,run,warn,feedback}=useAction()
 function review(){
   set(undefined)
   void run(async()=>{
     const context=value.startsWith('partner-')?{offer:value}:value?{submission:value}:{}
     set(await request<Review>('/hr/review',token,{candidate:candidate.id,...context,compose_cloud:engine==='gigachat'}))
   })
 }
 return <section className="hrAssist hrReport">
   <small><LockKeyhole size={13}/> Только для HR</small>
   {contexts.length>1&&<label>С чем сравнить навыки
    <select value={value} data-testid="hr-review-context" disabled={busy} onChange={e=>{select(e.target.value);set(undefined);warn('')}}>
      {contexts.map(c=><option key={c.value} value={c.value}>{c.title}</option>)}
    </select>
   </label>}
   {engine==='gigachat'&&!report&&<small>При нажатии передадим GigaChat требования, названия навыков и типы подтверждений без имени, ссылок, контактов и текста отклика.</small>}
   <button type="button" className="cbLink hrAssistHead" data-testid="hr-review-open" aria-expanded={!!report} disabled={busy||engine==='checking'}
     onClick={()=>report?set(undefined):review()}><Sparkles size={17}/>
     {busy?'Разбираем навыки…':report?'Свернуть разбор':engine==='gigachat'?'Разобрать навыки в GigaChat':
       engine==='qwen'?'Разобрать навыки с ИИ':engine==='checking'?'Проверяем доступность ИИ…':'Разобрать навыки по правилам'}
     {report?<ChevronUp size={16}/>:<ChevronDown size={16}/>}
   </button>
   {feedback}
   {report&&<div className="hrBrief" data-testid="hr-review-result" aria-live="polite">
    <strong>{report.position||'Открытый профиль'}</strong>
    <small data-testid="hr-review-engine">Вывод и вопросы · {mode(report.engine,report.generated)}</small>
    <p>{report.overview}</p>
    <small>{report.application?'Учтён открытый отклик. ':''}
      {report.closed?'Позиция закрыта, сравнение с требованиями недоступно.':
       report.filters?'Требования отмечены по текущим фильтрам позиции.':'Без обязательных навыков для сравнения.'}</small>
    {groups.map(([level,title,note])=>{
      const rows=report.rows.filter(row=>row.level===level)
      if(!rows.length&&level==='example')return null
      return <section className="hrFindings" key={level}>
        <h3>{title}</h3>
        {rows.map(r=><div key={r.skill}>
          <strong>{r.skill}</strong>{r.required&&<span>В требованиях</span>}
          <p>{r.evidence.join(' · ')}</p>
        </div>)}
        <small>{rows.length?note:level==='practice'?'Пока нет верных решений в примерке по этим темам.':
          'Для оценки самостоятельности попросите показать работу и объяснить ход решения.'}</small>
      </section>
    })}
    {!!report.questions.length&&<section className="hrFindings">
      <h3>Что спросить</h3>
      {report.questions.map(q=><div key={q.skill}><strong>{q.skill}</strong><p>{q.text}</p></div>)}
    </section>}
    <small>Основание — открытые студентом сведения и учебные результаты. Решение о приглашении остаётся за вами.</small>
   </div>}
 </section>
}
