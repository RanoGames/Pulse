import {demoHeaders} from './demoStudent'
import {isMaterialLink} from './safeLink'
import {createPortal} from 'react-dom'
import {useContext,useEffect,useImperativeHandle,useLayoutEffect,useRef,useState,type ReactNode,type Ref} from 'react'
import {ArrowUp,ArrowUpRight,Check,Copy,ChevronRight,FileUp,MessagesSquare,Presentation,RotateCcw,X,UserRound,ArrowLeft,ChevronDown,BookOpen,CalendarClock,ListChecks,BriefcaseBusiness,Bell,Sparkles,Mic2} from 'lucide-react'
import type {PhoneMenu} from './PhoneNav'
import type {Item,Journey,Plan,Track} from './api'
import {planRequest,sensitive} from './api'
import {previewStudy} from './previewStudy'
import {useRecordStudy} from './StudyStreak'
import {DemoPractice} from './sunActivity'
import {session} from './cabinetClient'
import Voice from './Voice'
import {ChatPanel,ChatQuestion,WelcomeChat} from './ChatPanel'
import {activeThread,chatBook,chatId,recentTurns,removeThread,updatedBook,type ChatScope,type ChatThread,type ChatBook} from './chatThreads'
import Vacancy from './Vacancy'
import './MentorFocus.css'
import './MentorPages.css'
import {Planet,planetTone} from './Planet'

type LinkItem=Pick<Item,'id'|'url'|'title'>&{kind?:string,reason?:string,explore?:boolean,roles?:string[],skills?:string[]}
type Estimate=import('./Insight').Estimate
type Signal={level:Estimate,skill:string,label:string}
type TopicKind='material'|'event'|'offer'
type Topic={id:string,title:string,type:TopicKind}
export type MentorHandle={discuss:(item:Pick<Item,'id'|'title'>,type:TopicKind)=>void}
type Suggestion={label:string,plan:Plan,track_id:string}
const fallbackReasons={
 network:'Нет связи с GigaChat',
 timeout:'GigaChat не успел ответить',
 quota:'Достигнут лимит запросов или токенов',
 authorization:'Не удалось войти в GigaChat',
 validation:'Ответ GigaChat не прошёл проверку',
 unavailable:'GigaChat временно недоступен'
}
type Origin={engine?:'local'|'gigachat'|'qwen',fallback?:boolean,fallback_reason?:keyof typeof fallbackReasons}
type Chat=Origin&{signal?:Signal,role:'user'|'assistant',text:string,items?:LinkItem[],general?:boolean}
type Reply=Origin&{signal?:Signal,answer:string,items:LinkItem[],proposal?:Suggestion,track_id:string,action?:'scene'|'rehearse',status?:string}
type Feed={materials:LinkItem[],opportunities?:LinkItem[]}
type Feedback={proposal:Suggestion,feedback:{correct:boolean,why:string}[],focus:string[]}
export type Tab='jobs'|'mentor'|'consult'|'test'|'pace'
export type MapNavigation={dock?:PhoneMenu,jobs?:()=>void,openProfile?:()=>void,profilePending?:number,bar:HTMLDivElement|null,menu:HTMLDivElement|null,closeMenu:()=>void}
type Props={materials:boolean,materialsTarget:HTMLDivElement|null,onPractice:(track:Track)=>void,onLife?:()=>void,nav:MapNavigation,overview:()=>void,profile:()=>void,journey:Journey,save:(j:Journey)=>void,track:Track,download:(type:'map.pptx'|'resume.pdf')=>void,refresh:()=>void}
const labels:Record<Tab,string>={jobs:'Разобрать вакансию',mentor:'Пульс ИИ',consult:'Для консультанта',test:'Разбор и мини-тест',pace:'Настроить темп'}
const presets=['Как попасть на собеседование?','Сравни направления','Только стажировки']
function nextQuestions(messages:Chat[],paused?:boolean){
 if(paused)return ['Возобновить план']
 const assistant=messages.at(-1)?.text??''
 const prior=messages.at(-2)?.text??''
 if(assistant.includes('```python'))return ['Объясни по шагам','Как проверить результат?']
 if(assistant.startsWith('Не нашёл совпадения.'))return assistant.includes('видео, статья')?['Видео','Статья']:[]
 if(/пример отклика|шаблон письма|пример сообщения|пробный вопрос/i.test(assistant)&&assistant.endsWith('?'))
   return ['Да, давай','А если нет опыта?','Только стажировки']
 if(/собеседован|отклик|ваканс|резюме|портфолио/i.test(prior+' '+assistant))
   return ['Что показать в портфолио?','Как оформить резюме?','А если нет опыта?'].filter(x=>x!==prior)
 return presets.filter(x=>x!==prior)
}
const mapTools=[
 {id:'pace',label:labels.pace,test:'pace',Icon:CalendarClock},
 {id:'test',label:labels.test,test:'test',Icon:ListChecks},
 {id:'jobs',label:labels.jobs,test:'jobs',Icon:BriefcaseBusiness},
 {id:'consult',label:labels.consult,test:'consult',Icon:BookOpen}
] as const
function CodeBlock({code,language}:{code:string,language:string}){
 const content=useRef<HTMLElement>(null)
 const [status,setStatus]=useState<'ready'|'copied'|'selected'|'manual'>('ready')
 useEffect(()=>{
   if(status==='ready')return
   const timer=window.setTimeout(()=>setStatus('ready'),status==='copied'?2500:7000)
   return ()=>window.clearTimeout(timer)
 },[status])
 async function copy(){
   try{
     await navigator.clipboard.writeText(code)
     setStatus('copied')
   }catch{
     // Clipboard access may be disabled in an embedded or non-HTTPS page.
     const selection=window.getSelection()
     if(!selection||!content.current){setStatus('manual');return}
     const range=document.createRange()
     range.selectNodeContents(content.current)
     selection.removeAllRanges()
     selection.addRange(range)
     setStatus(selection.toString()?'selected':'manual')
   }
 }
 return <div className="mentorCode">
   <div className="mentorCodeBar">
     <span>{language||'Код'}</span>
     <button type="button" aria-label={('Копировать код '+language).trim()} onClick={copy}>
       {status==='copied'?<Check size={16} aria-hidden="true"/>:<Copy size={16} aria-hidden="true"/>}
       <span aria-live="polite">{status==='copied'?'Скопировано':'Копировать'}</span>
     </button>
   </div>
   {(status==='selected'||status==='manual')&&<small role="status">{status==='selected'?'Код выделен. Скопируй его вручную.':'Выдели и скопируй код вручную.'}</small>}
   <pre dir="ltr"><code ref={content}>{code}</code></pre>
 </div>
}

function AnswerText({text}:{text:string}){
 // Only fenced code has special formatting. Both code and prose stay React text nodes.
 return text.split('```').map((part,i)=>{
   if(i%2===0)return part.trim()?<p key={i}>{part.trim()}</p>:null
   const header=part.match(/^[ \t]*([\w.+#-]{1,32})?[ \t]*\r?\n/)
   const tag=header?.[1]??''
   const language=/^py(?:thon)?3?$/i.test(tag)?'Python':tag
   const code=part.slice(header?.[0].length??0).replace(/\r?\n[ \t]*$/,'')
   return code?<CodeBlock key={i} code={code} language={language}/>:null
 })
}

function MessageBody({message:x,latest}:{message:Chat,latest:boolean}){
 if(x.role==='user')return <p>{x.text}</p>
 const compact=(!x.engine||x.engine==='local')&&!x.text.includes('```')&&!x.text.includes('\n\n')
 const split=compact&&x.text.length>195?x.text.slice(0,170).match(/^([\s\S]{60,}[.!?])\s/)?.[1]:undefined
 const follow=split?x.text.slice(split.length).match(/[^.!?\n]+\?$/)?.[0].trim():undefined
 const more=split?x.text.slice(split.length,follow?-follow.length:undefined).trim():''
 const links=x.items??[]
 const reason=x.fallback_reason&&fallbackReasons[x.fallback_reason]
 const source=x.fallback?['Резервный ответ по карте',reason].filter(Boolean).join(' · '):
   x.engine==='gigachat'?'GigaChat':x.engine==='qwen'?'Qwen':x.general?'Общий ответ':'Ответ по карте'
 return <>
  {(x.engine||x.fallback)&&<small className="answerSource">{source}</small>}
  <AnswerText text={split||x.text}/>
  {more?<details className="readAnswer"><summary>{links.length?'Подробнее и ссылки':'Подробнее'} <ChevronDown size={16}/></summary>
    <p>{more}</p>{!!links.length&&<Links items={links}/> }
   </details>:!!links.length&&(links.length===1&&latest?<Links items={links}/>:<details className="chatMaterials"><summary>Ссылки · {links.length} <ChevronDown size={16}/></summary><Links items={links}/></details>)}
  {follow&&<p className="chatFollow">{follow}</p>}
 </>
}
function Links({items,discuss}:{items:LinkItem[],discuss?:(item:LinkItem)=>void}){
 return <div>{items.map(i=><div key={i.id} className={discuss?'discussLink':undefined}>
   {isMaterialLink(i.url)?<a target="_blank" rel="noopener noreferrer" className="mLink" href={i.url}>
    <span>{i.reason&&<small>{i.reason}</small>}{i.title}</span><ArrowUpRight size={17}/></a>:
    <span className="mLink"><span><small>Пульс · Работа</small>{i.title}</span></span>}
   {discuss&&<button type="button" className="softAction" data-testid="feed-discuss" onClick={()=>discuss(i)} aria-label={'Обсудить «'+i.title+'» с ИИ'} title="Обсудить с ИИ"><MessagesSquare size={18}/></button>}
  </div>)}</div>
}

function courseLibrary(journey:Journey,role:Track,feed?:Feed){
 const {track,done}=previewStudy(journey,role)
 const roles=[track.id,track.title.toLowerCase()]
 const skills=new Set(track.skills.map(s=>s.name.toLowerCase()))
 function matches(item:LinkItem){
   if(item.explore)return false
   if(item.roles?.length)return item.roles.some(r=>roles.includes(r.toLowerCase()))
   if(item.skills?.length)return item.skills.some(s=>skills.has(s.toLowerCase()))
   // The catalogue is already scoped by the API. Untagged partner offers are global.
   return item.kind!=='course'
 }
 const cards=new Map<string,LinkItem>()
 for(const item of track.steps)cards.set(item.id,{...item,reason:done.includes(item.id)?'Пройдено':'В плане'})
 for(const item of track.continuation??[])if(!cards.has(item.id))cards.set(item.id,{...item,reason:'Дальше по плану'})
 for(const item of feed?.materials??[])if(!cards.has(item.id)&&matches(item))cards.set(item.id,item)
 const materials=Array.from(cards.values(),item=>({...item,reason:[item.kind,item.reason].filter(Boolean).join(' · ')}))
 const courses=feed?.opportunities?.filter(item=>item.kind==='course'&&matches(item)&&!cards.has(item.id))??[]
 return {materials,courses}
}

export function Resume({onApply}:{onApply:(s:string)=>void}){
 const [skills,show]=useState<string[]>([])
 const [pick,choose]=useState<string[]>([])
 const [info,note]=useState('')
 const [loading,setLoading]=useState(false)
 async function read(file:File){
   show([]);choose([])
   if(file.size>3145728){note('Выбери файл до 3 МБ.');return}
   setLoading(true)
   try{
    const fmt=(file.name.split('.').pop()||'').toLowerCase()
    const res=await fetch('/api/v1/resume/skills?format='+encodeURIComponent(fmt),{method:'POST',headers:demoHeaders(),body:file,signal:AbortSignal.timeout(16000)})
    const data=await res.json()
    if(!res.ok){note(data.detail);return}
    show(data.skills);choose(data.skills)
    note(data.skills.length?'Оставь только навыки, которые действительно применял.':'Знакомых навыков в тексте не нашлось. Расскажи об опыте в беседе.')
   }catch{note('Не удалось прочитать файл. Расскажи об опыте в беседе.')}
   finally{setLoading(false)}
 }
 return <details className="mResume"><summary><FileUp size={17}/>Добавить опыт из резюме</summary>
   <p>Понадобится обезличенный файл PDF, DOCX или TXT до 3 МБ. Сервер выделит навыки без записи файла на диск и без передачи модели.</p>
   <label className="mPicker">{loading?'Читаем…':'Выбрать файл'}<input type="file" aria-label="Резюме" accept=".docx,.txt,.pdf" disabled={loading} onChange={ev=>{const file=ev.target.files?.[0];ev.target.value='';if(file)void read(file)}}/></label>
   <p role="status">{info}</p>
   {!!skills.length&&<><div className="mPills">{skills.map(x=><button type="button" key={x} aria-pressed={pick.includes(x)} onClick={()=>choose(pick.includes(x)?pick.filter(y=>y!==x):[...pick,x])}>{x}</button>)}</div>
   <button className="link" type="button" disabled={!pick.length} onClick={()=>{onApply('Применял в проектах — '+pick.join(', '));show([]);note('Навыки добавлены. Их можно исправить перед подбором.')}}>Учесть в профиле</button></>}
 </details>
}

export default function Mentor({ref,nav,materials,materialsTarget,onScene,onPractice,onLife,overview,profile,journey:j,track:t,save,download,refresh,onFocus,onTopic,onEstimate}:Props&{onTopic:(id?:string)=>void,onEstimate:(s:Track['skills'][number],level:Estimate,role:Track)=>void,onScene:(track:Track)=>void,ref?:Ref<MentorHandle>,onFocus:(s:Track['skills'][number])=>void}){
 const {plan}=j
 const onPracticeFor=(role:Track)=>{modal.current?.close();requestAnimationFrame(()=>onPractice(role))}
 const openLife=()=>{modal.current?.close();if(onLife)requestAnimationFrame(onLife)}
 const launchTool=(action:()=>void)=>{nav.closeMenu();requestAnimationFrame(action)}
 const current=useRef(j)
 current.current=j
 const active=useRef(false)
 useEffect(()=>{active.current=true;return ()=>{active.current=false}},[])
 const question=useRef<HTMLTextAreaElement>(null)
 const [dialogTab,showDialog]=useState<Tab>()
 const page=nav.dock?.page
 const pageTab=page==='chat'?'mentor':undefined
 const tab=pageTab??dialogTab
 const modal=useRef<HTMLDialogElement>(null)
 useLayoutEffect(()=>{
   if(page&&dialogTab)showDialog(undefined)
 },[page])
 useLayoutEffect(()=>{
   if(dialogTab&&!pageTab&&!modal.current?.open)modal.current?.showModal()
 },[dialogTab,pageTab])
 const [provider,setProvider]=useState<'checking'|'error'|'gigachat'|'local'|'qwen'>('checking')
 const [healthAttempt,recheck]=useState(0)
 const [shareQuestion,setShareQuestion]=useState(false)
 const [consentDraft,setConsentDraft]=useState('')
 const canUseCloud=!t.school_area&&!plan.portrait?.minor
 const canShare=canUseCloud&&provider==='gigachat'&&plan.portrait?.minor===false
 useEffect(()=>{
   if(tab!=='mentor'||!canUseCloud)return
   setProvider('checking')
   const controller=new AbortController()
   const timeout=window.setTimeout(()=>{controller.abort();setProvider('error')},5000)
   fetch('/api/health',{cache:'no-store',signal:controller.signal})
     .then(res=>res.ok?res.json():null)
     .then(data=>{
       if(!controller.signal.aborted)setProvider(['gigachat','local','qwen'].includes(data?.mode)?data.mode:'error')
     })
     .catch(()=>{if(!controller.signal.aborted)setProvider('error')})
     .finally(()=>window.clearTimeout(timeout))
   return ()=>{window.clearTimeout(timeout);controller.abort()}
 },[tab,canUseCloud,healthAttempt])
 const scroll=useRef<HTMLDivElement>(null)
 const [limit,showLimit]=useState(3)
 const [input,write]=useState('')
 const [gitRequest,reviewGit]=useState<{url:string}>()
 const [context,attach]=useState<Topic>()
 useEffect(()=>onTopic(context?.type==='material'?context.id:undefined),[context,onTopic])
 const retry=useRef<{payload:string,id:string} | null>(null)
 const [contextAnswered,answered]=useState(false)
 const initialScope=(source?:ChatScope):ChatScope=>({
   tracks:source?source.tracks.filter(id=>plan.tracks.some(x=>x.id===id)):[t.id],linked:source?.linked??[]
 })
 const initialThread=activeThread(j)
 const [scope,setScope]=useState<ChatScope>(()=>initialScope(initialThread?.draftScope??initialThread))
 const [used,setUsed]=useState<ChatScope|undefined>(()=>initialThread&&initialScope(initialThread))
 const [filterHint,setFilterHint]=useState('')
 const [messages,record]=useState<Chat[]>(()=>activeThread(j)?.messages??[])
 const drafts=useRef(new Map<string,string>())
 const [chatProposal,setChatProposal]=useState<Suggestion>()
 const [toolProposal,setToolProposal]=useState<Suggestion>()
 const [chatError,setChatError]=useState('')
 const [toolError,setToolError]=useState('')
 const pending=tab==='mentor'?chatProposal:tab==='test'||tab==='pace'?toolProposal:undefined
 const setPending=tab==='mentor'?setChatProposal:setToolProposal
 const error=tab==='mentor'?chatError:toolError
 const warn=tab==='mentor'?setChatError:setToolError
 const [busy,working]=useState(false)
 const [list,feed]=useState<Feed>()
 const [feedError,setFeedError]=useState('')
 const [feedAttempt,reloadFeed]=useState(0)
 const [lastRole,setTurn]=useState(scope.tracks[0])
 const turn=scope.tracks.includes(lastRole)?lastRole:scope.tracks[0]??t.id
 const chatRole=plan.tracks.find(x=>x.id===turn)??t
 const [level,setLevel]=useState(t.hours??3)
 const [answers,answer]=useState<number[]>([])
 const [soft,quiz]=useState<{question:string,options:string[]}[]>([])
 const [feedback,grade]=useState<Feedback>()
 const recordStudy=useRecordStudy()
 const demoPractice=useContext(DemoPractice)
 const login=session()
 const [dictating,mic]=useState(false)
 const [selectedKind,filter]=useState('')
 const done=j.done[t.id]??[]
 const showFeed=(materials&&!t.paused)||tab==='jobs'
 const doneKey=done.join(',')
 // Navigating to materials must not cancel an in-flight reply or erase the draft.
 useEffect(()=>{
   if(!showFeed)return
   let live=true
   feed(undefined)
   setFeedError('')
   planRequest<Feed>('feed',plan,t.id,done)
     .then(data=>{if(live)feed(data)})
     .catch(e=>{if(live)setFeedError(e instanceof Error&&e.name==='Error'?e.message:'Не удалось загрузить подборку.')})
   return ()=>{live=false}
 },[showFeed,plan.signature,t.id,doneKey,feedAttempt])
 useEffect(()=>{
   if(tab==='mentor')return
   // Cloud consent and dictation are scoped to one visit, unlike the text draft.
   setShareQuestion(false)
   setConsentDraft('')
   setProvider('checking')
   mic(false)
 },[tab])
 useEffect(()=>{
   // Once the question has been answered, don't bind the next visit to an
   // old material. Keep the attachment when a draft is still being edited.
   if(tab!=='mentor'&&contextAnswered&&!input.trim()){
     attach(undefined)
     answered(false)
   }
 },[tab,contextAnswered,input])
 function persist(chats:ChatBook,base=current.current){
   const next={...base,chats,history:undefined,openChat:false}
   current.current=next
   save(next)
 }
 function pickChat(thread?:ChatThread,book=chatBook(current.current)){
   if(busy||dictating)return
   if(book.active)drafts.current.set(book.active,input)
   const scope=initialScope(thread?.draftScope??thread)
   setUsed(thread&&initialScope(thread));setFilterHint('')
   setScope(scope);setTurn(scope.tracks[0]??t.id)
   write(thread?drafts.current.get(thread.id)??'':'')
   attach(undefined);answered(false);setChatProposal(undefined);setChatError('')
   setConsentDraft('');setShareQuestion(false);retry.current=null
   record(thread?.messages??[])
   persist({...book,active:thread?.id})
   if(window.matchMedia('(pointer:fine)').matches)requestAnimationFrame(()=>question.current?.focus({preventScroll:true}))
 }
 function deleteChat(id:string){
   const book=chatBook(current.current)
   const clean=removeThread(book,id)
   if(book.active===id)pickChat(undefined,clean)
   else{
     setScope(old=>({...old,linked:old.linked.filter(key=>key!==id)}))
     setUsed(old=>old&&({...old,linked:old.linked.filter(key=>key!==id)}))
     persist(clean)
   }
   drafts.current.delete(id)
 }
 function changeScope(next:ChatScope){
   if(busy||dictating)return
   if(used&&(used.tracks.some(id=>!next.tracks.includes(id))||used.linked.some(id=>!next.linked.includes(id))))return
   if(context&&!next.tracks.includes(t.id)){attach(undefined);answered(false)}
   setScope(next);setConsentDraft('');setChatError('');retry.current=null
   if(!next.tracks.includes(lastRole))setTurn(next.tracks[0]??t.id)
   const book=chatBook(current.current)
   if(book.active)persist({...book,threads:book.threads.map(x=>x.id===book.active?{...x,draftScope:next}:x)})
 }
 useImperativeHandle(ref,()=>({discuss}))
 useEffect(()=>{
   if(j.openChat){
     drafts.current.clear()
     pickChat(activeThread(j))
     open('mentor')
   }
 },[j.openChat])
 function discuss(item:Pick<Item,'id'|'title'>,type:TopicKind){
   if(busy||dictating){open('mentor');return}
   // Discussing a card starts an isolated conversation for its own map.
   pickChat()
   setChatProposal(undefined);setChatError('')
   setTurn(t.id);answered(false);attach({id:item.id,title:item.title,type})
   write(type==='event'?'Как подготовиться к этому событию?':type==='offer'?'Почему мне подходит это предложение?':'Как применить это на практике?')
   open('mentor')
   requestAnimationFrame(()=>{question.current?.focus();question.current?.select()})
 }
 function detach(){
   attach(undefined)
   if(!contextAnswered)write('')
   answered(false);setChatError('')
 }
 const played=j.played[t.id]??[]
 const mistakes=t.scene.filter((s,i)=>played[i]!==undefined&&!s.choices[played[i]]?.correct).map(x=>x.skill).filter(Boolean)
 useLayoutEffect(()=>{
   const list=scroll.current
   if(!list||tab!=='mentor')return
   const reply=messages.at(-1)?.role==='assistant'
   if(pending||error||busy||(filterHint&&messages.length))list.scrollTop=list.scrollHeight
   else if(reply){
     // Include quick replies when they fit, but never skip the start of a long answer.
     const last=list.querySelector('.mMessage.assistant:last-child')
     if(last)list.scrollTop+=last.getBoundingClientRect().top-list.getBoundingClientRect().top-10
   }else list.scrollTop=0
 },[messages,pending,busy,error,tab,filterHint])
 useEffect(()=>{
   if(tab==='mentor'&&window.matchMedia('(pointer:fine)').matches)question.current?.focus({preventScroll:true})
 },[tab])
 const request=async(fn:()=>Promise<void>,report=warn)=>{
   if(busy)return
   working(true);report('')
   try{await fn()}catch(e){report(e instanceof Error&&e.name==='Error'?e.message:'Сервис временно недоступен. Попробуй ещё раз.')}
   finally{working(false)}
 }
 function open(next:Tab){
    if(nav.dock&&next==='mentor'){
      showDialog(undefined)
      nav.dock.go('chat')
      return
    }
    showDialog(next);setToolProposal(undefined);grade(undefined);answer([]);setToolError('')
    if(next==='test'&&!soft.length)void request(async()=>{
       const res=await fetch('/api/v1/skills/quick',{headers:demoHeaders()})
       if(!res.ok)throw Error('Проверка временно недоступна.')
       quiz(await res.json())
    },setToolError)
 }
 function adjust(softAnswers:number[]=[],hours?:number){
   void request(async()=>{
     if(login!==session())return
     const r=await planRequest<Feedback>('adjust',plan,t.id,done,{soft:softAnswers,played,hours},demoPractice)
     if(login!==session())return
     if(softAnswers.length)r.feedback.forEach((item,id)=>{
       if(item.correct)recordStudy(undefined,{track:t.id,kind:'quiz',id})
     })
     grade(r);setPending(r.proposal)
   })
 }
 function ask(value:string,allowText=false){
   if(busy||!value.trim()||dictating)return
   setFilterHint('')
   const message=value.trim()
   // A Git assessment is opt-in. Keep the link out of chat history and
   // model prompts and ask for confirmation in the project picker.
   const repo=message.match(/(?:^|[\s(«"\[])(?:\s*)((?:https:\/\/)?(?:www\.)?(?:github\.com|gitverse\.ru|gitlab\.com)\/[a-z\d][a-z\d_.-]*(?:\/[a-z\d_.-]+)?\/?(?:\?tab=repositories)?)(?=$|\s|[,!)»"\];])/i)
   if(!repo&&/(?:github\.com|gitverse\.ru|gitlab\.com)\//i.test(message)){
     setFilterHint('Для разбора пришли прямую ссылку на профиль или репозиторий без дополнительных параметров.')
     setConsentDraft('');warn('')
     return
   }
   if(repo||/(?:оцени|посмотри|разбери|проверь|проанализируй).{0,26}(?:мои проекты|мой репозиторий|профиль на (?:github|gitlab|gitverse|гитхаб))/i.test(message)){
     reviewGit({url:repo?.[1].replace(/\.$/,'')??''})
     write('');setConsentDraft('');warn('')
     return
   }
   if(sensitive(message)){warn('Убери личные сведения из вопроса.');return}
   const draft=input
   write('');setPending(undefined);setConsentDraft('')
   record(old=>[...old,{role:'user',text:message}])
   void request(async()=>{
     let r:Reply
     // Turn accepts 1800 Unicode characters, including the text around a code sample.
     const progress=scope.tracks.length?j.done[turn]??[]:[]
     const extra={message,program_id:scope.tracks.length?j.admission?.[turn]:undefined,
       context_tracks:scope.tracks,context_done:Object.fromEntries(scope.tracks.map(id=>[id,j.done[id]??[]])),
       ...(canShare&&(shareQuestion||allowText)?{share_question:true}:{}),
       ...(context?{context_type:context.type,context_id:context.id}:{}),
       history:recentTurns(chatBook(j),scope.linked,messages)}
     const payload=JSON.stringify([turn,progress,extra,document.documentElement.hasAttribute('data-simple')])
     if(retry.current?.payload!==payload)retry.current={payload,id:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')}
     try{
       r=await planRequest<Reply>('ask',plan,turn,progress,{...extra,client_message_id:retry.current.id})
       retry.current=null
     }catch(e){record(messages);write(draft||message);throw e}
     if(!active.current)return
     if(r.status==='filtered'){
       record(messages);setFilterHint(r.answer)
       return
     }
     if(r.status==='needs_question'){
       record(messages);write(message)
       if(canUseCloud&&plan.portrait?.minor===false&&!shareQuestion&&!allowText){
         setConsentDraft(message)
         if(provider!=='gigachat')recheck(n=>n+1)
       }else warn(r.answer)
       question.current?.focus({preventScroll:true})
       return
     }
     if(r.action&&question.current){
       const role=plan.tracks.find(x=>x.id===r.track_id)
       if(role){
         record(messages)
         if(r.action==='scene'){modal.current?.close();requestAnimationFrame(()=>onScene(role))}
         else onPracticeFor(role)
         return
       }
     }
     if(context)answered(true)
     setUsed(scope)
     const latest=current.current
     const response={role:'assistant' as const,text:r.answer,engine:r.engine,fallback:r.fallback,fallback_reason:r.fallback_reason,general:!scope.tracks.length}
     const recent:Chat[]=[...messages,{role:'user',text:message},{...response,items:r.items,signal:r.signal}]
     record(recent)
     if(window.matchMedia('(pointer:fine)').matches)question.current?.focus({preventScroll:true})
     if(!sensitive(response.text)&&!/[@]|\d{6}|паспорт|снилс|здоров|инвалид|диагноз|овз|забол|лечени/i.test(message)){
       const book=chatBook(latest)
       const prior=activeThread(latest)
       if(prior)drafts.current.delete(prior.id)
       const entry={...scope,id:prior?.id??chatId(),updated:Date.now(),
         messages:[...(prior?.messages??[]),...recent.slice(-2)]}
       persist(updatedBook(book,entry),latest)
     }
     if(nav.dock||modal.current?.open)setPending(r.proposal)
     if(scope.tracks.includes(r.track_id))setTurn(r.track_id)
   })
 }
 function accept(){
    if(!pending)return
    const next:Journey={...j,plan:pending.plan,selected:pending.track_id,done:{},played:{},
      started:pending.plan.tracks.filter(t=>t.id===j.selected||t.id===pending.track_id||j.started?.includes(t.id)).map(t=>t.id)}
    for(const track of next.plan.tracks){
      if(j.done[track.id])next.done[track.id]=j.done[track.id].filter(id=>track.steps.some(s=>s.id===id))
      if(j.played[track.id])next.played[track.id]=j.played[track.id]
    }
    modal.current?.close();setPending(undefined);save(next);nav.dock?.go('map')
 }
 const hint=messages.at(-1)?.signal
 const suggested=hint&&chatRole.skills.find(s=>s.name===hint.skill)
 const alternative=pending?.plan.tracks.find(x=>x.id===pending.track_id)
 const jobs=list?.opportunities?.filter(x=>x.kind!=='course')??[]
 const feedStatus=!list&&(feedError?<div className="error" role="alert">{feedError} <button type="button" className="link" onClick={()=>reloadFeed(v=>v+1)}>Попробовать ещё раз</button></div>:<p role="status">Загружаю подборку…</p>)
 function renderMaterials(){
   if(t.paused)return <p>Подборка на паузе. Напиши наставнику «Возобновить план».</p>
   const library=courseLibrary(j,t,list)
   const visible=library.materials.filter(item=>!selectedKind||item.kind===selectedKind)
   return <>
     <div className="mPills" role="group" aria-label="Формат материала">
       {['','Видео','Статья','Аудио'].map(kind=><button type="button" key={kind} aria-pressed={selectedKind===kind}
         onClick={()=>{filter(kind);showLimit(3)}}>{kind||'Все'}</button>)}
     </div>
     {visible.length?<Links items={visible.slice(0,limit)} discuss={item=>discuss(item,'material')}/>:list&&<p>Материалов такого формата пока нет.</p>}
     {visible.length>limit&&<button type="button" className="softAction moreMaterials" onClick={()=>showLimit(n=>n+3)}>Показать ещё {Math.min(visible.length-limit,3)}</button>}
     {feedStatus}
     {!selectedKind&&!!library.courses.length&&<details><summary>Курсы<ChevronDown size={18}/></summary>
       <Links items={library.courses} discuss={item=>discuss(item,'offer')}/>
     </details>}
   </>
 }
 const panelClass=tab==='mentor'?'mDialog mentorFocus aiPanel':'mDialog'
 const connection=canUseCloud?<>
    {provider==='checking'&&<div className="mentorShare" role="status">Проверяю подключение…</div>}
    {(provider==='local'||provider==='error')&&<div className="mentorShare" role="status">
      <span>{provider==='local'?'По карте, без GigaChat':'Не удалось проверить подключение'}</span>
      <button type="button" className="gText" disabled={busy} onClick={()=>recheck(n=>n+1)}>Проверить</button>
    </div>}
    {canShare&&<button type="button" className="mentorShare" role="switch" aria-checked={shareQuestion}
      aria-label="Передавать текст вопроса в GigaChat" data-testid="mentor-direct" disabled={busy}
      onClick={()=>{setShareQuestion(value=>!value);setConsentDraft('');warn('')}}>
      <span>Отправлять текст в GigaChat
        <small>{shareQuestion?'Без истории, пока диалог открыт. Не вводи личные данные.':'Сейчас отправляется только тема.'}</small>
      </span><i aria-hidden="true"/>
    </button>}
    {provider==='qwen'&&<p>Ответы готовит Qwen.</p>}
 </>:null
 const status=!canUseCloud||provider==='local'?'Локальный режим':provider==='checking'?'Подключение…':provider==='error'?'Нет связи':provider==='gigachat'?'GigaChat':'Qwen'
 const welcome=!messages.length&&!busy&&!context&&!consentDraft
 const content=(settings?:ReactNode,covered?:boolean)=>tab&&<>
    {tab!=='mentor'&&<div className="mTop"><div><span>{t.title}</span><h2>{labels[tab]}</h2></div>
      <button className="iconBtn" aria-label="Закрыть панель" onClick={()=>modal.current?.close()}><X/></button></div>}
    <div className="mScroll" ref={scroll}>
    {tab==='mentor'&&<>
      {welcome&&<WelcomeChat j={j} covered={covered} scope={scope}/>}
      <div role="log" aria-live="polite">{messages.map((x,i)=><div className={'mMessage '+x.role} key={i}>
        <MessageBody message={x} latest={i===messages.length-1}/>
      </div>)}</div>
      {hint&&suggested&&!pending&&!busy&&!context?<button type="button" className="chatHint" data-testid="chat-clarify"
         onClick={()=>{modal.current?.close();requestAnimationFrame(()=>onEstimate(suggested,hint.level,chatRole))}}>
          <span><small>{hint.label}</small>Уточнить опыт · {hint.skill}</span><ChevronRight size={18}/>
        </button>:messages.length>0&&!input.trim()&&!pending&&!busy&&!context&&<div className="mPills chatNext">{nextQuestions(messages,!!scope.tracks.length&&chatRole.paused).filter(x=>x!=='Сравни направления'||scope.tracks.length>1).slice(0,2).map(x=><button key={x} disabled={dictating} onClick={()=>ask(x)}>{x}</button>)}</div>}
    </>}
    {tab==='pace'&&<>
       <p>Сколько часов в неделю получится выделить на практику?</p>
       <div className="mPills">{[1,2,3,5,8].map(x=><button key={x} aria-pressed={level===x} onClick={()=>{setLevel(x);setPending(undefined)}}>{x} ч</button>)}</div>
       <details><summary>Как считаются сроки <ChevronDown size={16}/></summary><p>По часу на задание. Сроки считаем с сегодняшнего дня по времени Екатеринбурга. Длительность самих материалов неизвестна.</p></details>
       {!pending&&<button className="send" disabled={busy||done.length===t.steps.length} onClick={()=>adjust([],level)}>Показать новый план</button>}
       {done.length===t.steps.length&&<p>Пока нет шагов для перераспределения.</p>}
       {!pending&&<button type="button" className="gText pausePlan" disabled={busy} onClick={()=>request(async()=>{
          const r=await planRequest<Reply>('ask',plan,t.id,done,{message:t.paused?'Возобновить план':'Взять паузу'})
          if(r.proposal)setPending(r.proposal)
          else warn(r.answer)
       })}>{t.paused?'Возобновить план':'Взять паузу'}</button>}
    </>}
    {tab==='consult'&&<>
      <h3>Основания выбора</h3>
      <p>{plan.portrait?.signals.join(' · ')||'Интересы стоит уточнить на встрече.'}</p>
      {plan.tracks.map(r=><section className="mRole" key={r.id}>
        <h3>{r.title}</h3><p>{r.why}</p>
        {r.lab&&<p>В практикуме верно {r.lab.score} из {r.lab.total}. {r.lab.advice}</p>}
        <div className="mGraph">{r.skills.map(s=><div key={s.name}><i className={/решено|пример/i.test(s.status)?'known':''}/><span>{s.name}</span><small>{s.status}</small></div>)}</div>
        <p>Вопрос для встречи — какой пример работы поможет проверить навык «{r.skills.find(x=>x.status!=='Есть пример')?.name??r.skills[0]?.name}»?</p>
      </section>)}
      <div className="mTools"><button data-testid="pptx" className="send" onClick={()=>{modal.current?.close();download('map.pptx')}}><Presentation size={18}/>Скачать PPTX</button>
      <button data-testid="resume" className="link" onClick={()=>{modal.current?.close();download('resume.pdf')}}>Резюме без контактов · PDF</button></div>
    </>}
    {tab==='jobs'&&list&&<>
       {onLife&&<button className="softAction" onClick={openLife}><Bell size={16}/>Подписки и результаты</button>}
       <Vacancy track={t} journey={j} offers={jobs} discuss={discuss}
         focus={skill=>{modal.current?.close();requestAnimationFrame(()=>onFocus(skill))}}/>
    </>}
    {tab==='test'&&<>
      <div className="quizGlobe"><Planet orbit tone={planetTone(t)} formation={feedback?1:.17+answers.length*.27}/></div>
      {played.length>0&&<div className="mExercise">
        <h3>По итогам примерки</h3><p>{mistakes.length?'Предлагаю начать с тем, на которых возникли трудности — '+mistakes.join(', ')+'.':'Учту правильные решения в профиле навыков.'}</p>
        {!feedback&&<button className="link" disabled={busy} onClick={()=>adjust()}>Учесть решения в плане <ChevronRight size={16}/></button>}
      </div>}
      {!feedback&&soft.length>0&&<><h3>Общение в команде · {Math.min(3,answers.length+1)} из 3</h3>
       {answers.length<3?<><p>{soft[answers.length].question}</p>
       {soft[answers.length].options.map((s,i)=><button className="mChoice" key={s} onClick={()=>{
         const a=[...answers,i];answer(a);if(a.length===3)adjust(a)
       }}>{s}</button>)}</>:!busy&&<button className="link" onClick={()=>adjust(answers)}>Проверить ответы</button>}</>}
      {feedback?.feedback.map((x,i)=><p key={i}><strong>{x.correct?'Верно. ':'Стоит пересмотреть. '}</strong>{x.why}</p>)}
      {alternative?.exercise&&<p>{alternative.exercise}</p>}
    </>}
    {pending&&alternative&&<section className="mProposal" data-testid="proposal">
       <h3>{alternative.title}</h3>
       <p>{alternative.paused?'Пауза до твоего возвращения':alternative.advice}</p>
       {alternative.steps.map((s,i)=><div key={s.id}>{j.done[alternative.id]?.includes(s.id)?'✓ ':s.week&&!alternative.paused?'Неделя '+s.week+(s.due?' до '+s.due.split('-').reverse().join('.'):'')+' · ':i+1+'. '}{s.title}</div>)}
       <div className="mTools"><button data-testid="accept-change" className="send" onClick={accept}><Check size={17}/>{pending.label}</button>
       <button className="minor" onClick={()=>{setPending(undefined);if(tab==='test')modal.current?.close()}}>Оставить как есть</button></div>
    </section>}
    {tab==='jobs'&&feedStatus}
    {tab==='mentor'&&canShare&&!shareQuestion&&consentDraft&&input.trim()===consentDraft&&
      <div className="mentorShare mentorConsent" role="status">
        <span>Отправить вопрос в GigaChat?
         <small>До закрытия чата отправляются новые вопросы без истории переписки.</small></span>
        <button type="button" className="gPrimary" data-testid="mentor-consent-send" disabled={busy||dictating}
          onClick={()=>{setShareQuestion(true);ask(input,true)}}>Разрешить и отправить</button>
      </div>}
    {busy&&tab!=='jobs'&&<p role="status">{tab==='mentor'?'Готовлю ответ…':'Сверяю с картой…'}</p>}
    {error&&<div className="error" role="alert">{error}{error.includes('Обнови')&&<button className="link" onClick={()=>{modal.current?.close();refresh()}}><RotateCcw size={16}/>Обновить</button>}</div>}
    </div>
    {filterHint&&tab==='mentor'&&<div className="aiFilterHint" data-testid="chat-filtered" role="status">
      <Sparkles size={17} aria-hidden="true"/><span>{filterHint}</span>
      <button type="button" className="aiIcon" aria-label="Скрыть подсказку" onClick={()=>setFilterHint('')}><X size={17}/></button>
    </div>}
    {context&&tab==='mentor'&&<div className="attachedTopic" data-testid="dialog-topic">
      <span><small>{context.type==='event'?'Событие':context.type==='material'?'Материал':'Предложение'}</small>{context.title}</span>
      <button type="button" className="iconBtn" aria-label="Убрать тему" title="Убрать тему" disabled={busy} onClick={detach}><X size={17}/></button>
    </div>}
    {tab==='mentor'&&<form className="mCompose gComposer" onSubmit={e=>{e.preventDefault();ask(input)}}>
      <ChatQuestion ref={question} rotate={welcome&&!covered&&!dictating} track={scope.tracks.length?chatRole:undefined} multiple={scope.tracks.length>1}
       readOnly={busy} rows={1} aria-label="Вопрос наставнику" maxLength={700} value={input} onChange={e=>{warn('');setConsentDraft('');setFilterHint('');write(e.target.value)}}
       onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();ask(input)}}}/>
      {settings}
      <Voice disabled={busy||input.length>=700} onActive={mic} onText={x=>write(old=>(old+' '+x).trim().slice(0,700))}/>
        <button className="gSend" disabled={!input.trim()||busy||dictating} aria-label="Спросить наставника"><ArrowUp size={19}/></button>
    </form>}
 </>
 const body=tab==='mentor'?<ChatPanel j={j} scope={scope} onScope={changeScope} busy={busy||dictating} gitRequest={gitRequest} clearGit={()=>reviewGit(undefined)}
   used={used} onPick={pickChat} onRemove={deleteChat} status={status} connection={connection}
   header={nav.dock?.chatHeader} close={pageTab?undefined:()=>modal.current?.close()}>{content}</ChatPanel>:content()
 return <div className="mentor">
   {materials&&materialsTarget&&createPortal(renderMaterials(),materialsTarget)}
   {!nav.dock&&nav.bar&&createPortal(<nav className="gNav mapNav" aria-label="Разделы карты">
    <button data-testid="all-roles" aria-label="Обучение · Мои направления" onClick={overview}><ArrowLeft/><span>Обучение</span></button>
    {nav.jobs?<button data-testid="tab-jobs" onClick={nav.jobs}><BriefcaseBusiness/>Работа</button>:
      <button data-testid="portrait" onClick={profile}><UserRound/>Интересы</button>}
    <button data-testid="ask" disabled={busy} onClick={()=>open('mentor')}><Sparkles/>ИИ</button>
    {nav.openProfile&&<button type="button" data-testid="cabinet-open" onClick={nav.openProfile}><UserRound/>Профиль{(nav.profilePending??0)>0&&<i className="navNotice" data-testid="cabinet-pending" aria-label="Есть новые сообщения"/>}</button>}
   </nav>,nav.bar)}
   {nav.menu&&createPortal(<section className="gMenu" aria-label="Карта развития">
     <h3>Карта развития</h3>
     {mapTools.map(({id,Icon,label,test})=><button key={id} data-testid={test} disabled={busy} onClick={()=>launchTool(()=>open(id))}><Icon/>{label}</button>)}
     <button data-testid="menu-interview" disabled={busy} onClick={()=>launchTool(()=>onPractice(t))}><Mic2/>Пробное собеседование</button>
     {onLife&&<button data-testid="life" disabled={busy} onClick={()=>launchTool(onLife)}><Bell/>{t.school_area||plan.portrait?.minor?'Подписки':'Результаты и подписки'}</button>}
   </section>,nav.menu)}
   {pageTab?<section className={'mentorPage '+panelClass} data-tab={tab} data-testid={page+'-page'} aria-label="ИИ">
     {body}
   </section>:dialogTab&&<dialog className={panelClass} data-tab={tab} ref={modal} aria-label={labels[dialogTab]} onClose={event=>{
     if(event.target!==event.currentTarget)return
     showDialog(undefined);setPending(undefined);warn('');grade(undefined);if(dialogTab==='mentor'&&context)detach()
   }}>{body}</dialog>}
 </div>
}
