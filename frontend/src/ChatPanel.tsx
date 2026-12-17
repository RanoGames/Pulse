import {useEffect,useLayoutEffect,useRef,useState,type ComponentPropsWithRef,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {Check,ChevronRight,FolderGit2,History,LockKeyhole,MessageCircle,PanelLeft,Search,SlidersHorizontal,SquarePen,Trash2,X} from 'lucide-react'
import type {Journey,Track} from './api'
import {studentHeaders} from './api'
import {chatBook,threadName,type ChatScope,type ChatThread} from './chatThreads'
import {startedTracks} from './Pathways'
import {Planet,planetTone} from './Planet'
import {ChatSolar} from './ChatSolar'
import {roleTitle} from './Insight'
import {session} from './Cabinet'
import {GitProjects} from './GitProjects'

type Controls={
  gitRequest?:{url:string},clearGit?:()=>void,
  j:Journey,scope:ChatScope,used?:ChatScope,busy:boolean,header?:HTMLDivElement|null,
  onScope:(scope:ChatScope)=>void,onPick:(chat?:ChatThread)=>void,onRemove:(id:string)=>void,
  close?:()=>void,connection:ReactNode,status:string,children:(settings:ReactNode,covered:boolean)=>ReactNode
}

function formatDay(ms:number){
  if(!ms)return 'Раньше'
  const today=new Date()
  const date=new Date(ms)
  if(date.toDateString()===today.toDateString())return 'Сегодня'
  today.setDate(today.getDate()-1)
  if(date.toDateString()===today.toDateString())return 'Вчера'
  return date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})
}

function ChatList({j,onPick,onDelete}:{j:Journey,onPick:Controls['onPick'],onDelete:(chat:ChatThread)=>void}){
  const [query,search]=useState('')
  const book=chatBook(j)
  const filter=query.trim().toLowerCase()
  const all=book.threads.filter(x=>!filter||x.messages.some(m=>m.text.toLowerCase().includes(filter)))
  const names=(x:ChatThread)=>x.tracks.map(id=>j.plan.tracks.find(t=>t.id===id)?.title).filter(Boolean).join(' · ')
  return <>
    <button type="button" className="aiNewChat" onClick={()=>onPick()}><SquarePen size={18}/>Новый чат</button>
    {!!book.threads.length&&<label className="aiSearch"><Search size={17}/><input aria-label="Поиск по чатам" type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Найти чат"/></label>}
    <div className="aiHistoryList">
      {all.map((x,i)=><div key={x.id}>
        {(!i||formatDay(x.updated)!==formatDay(all[i-1].updated))&&<h3>{formatDay(x.updated)}</h3>}
        <div className="aiHistoryRow" data-active={x.id===book.active}>
          <button type="button" className="aiHistoryOpen" data-testid="chat-thread" aria-current={x.id===book.active?'true':undefined} onClick={()=>onPick(x)}>
            <MessageCircle size={17}/><span><strong>{threadName(x)}</strong><small>{names(x)||'Без направлений'}</small></span>
          </button>
          <button type="button" className="aiIcon" aria-label={'Удалить чат «'+threadName(x)+'»'} data-testid="chat-delete" onClick={()=>onDelete(x)}><Trash2 size={17}/></button>
        </div>
      </div>)}
      {!all.length&&<div className="aiEmpty"><History size={30}/><strong>{filter?'Ничего не нашлось':'Здесь появятся твои чаты'}</strong>
       <span>{filter?'Попробуй другой запрос.':'Задай первый вопрос, чтобы сохранить беседу.'}</span></div>}
    </div>
    <p className="aiPrivacy">История хранится в этой вкладке. Для другого устройства сохрани чат в профиле.</p>
  </>
}

function scopeTracks(j:Journey,scope:ChatScope){
  const active=startedTracks(j)
  return j.plan.tracks.filter(t=>active.includes(t)||scope.tracks.includes(t.id))
}

export function ChatPanel({j,scope,used,busy,header,onScope,onPick,onRemove,close,connection,status,children,gitRequest,clearGit}:Controls){
  const [panel,show]=useState<'settings'|'history'|'git'>()
  const [locked,lock]=useState(false)
  const [target,remove]=useState<ChatThread>()
  const overlay=useRef<HTMLDialogElement>(null)
  const book=chatBook(j)
  const others=book.threads.filter(x=>x.id!==book.active)
  const [left,setLeft]=useState<number>()
  useEffect(()=>{
    let revision=0
    const get=()=>{
      const read=++revision
      void fetch('/api/v1/ai/allowance',{headers:studentHeaders(),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})
        .then(async r=>r.ok?await r.json():undefined)
        .then(info=>{if(read===revision&&Number.isInteger(info?.remaining))setLeft(info.remaining)})
        .catch(()=>{})
    }
    const change=(e:Event)=>{revision++;setLeft((e as CustomEvent<number>).detail)}
    get()
    window.addEventListener('focus',get)
    window.addEventListener('pulse:ai-left',change)
    return ()=>{revision++;window.removeEventListener('focus',get);window.removeEventListener('pulse:ai-left',change)}
  },[])
  const current=book.threads.find(x=>x.id===book.active)
  const tracks=scopeTracks(j,scope)
  const [query,search]=useState('')
  const filter=query.trim().toLocaleLowerCase('ru').replaceAll('ё','е')
  const visible=tracks.filter(t=>roleTitle(t,j.plan.tracks).toLocaleLowerCase('ru').replaceAll('ё','е').includes(filter))
  const complete=scope.tracks.length===tracks.length
  function selectAll(){
    // Used directions always stay in the context. Keep the primary choice first.
    const next=complete?used?.tracks??[]:[...new Set([...scope.tracks,...tracks.map(t=>t.id)])]
    onScope({...scope,tracks:next})
  }
  function openSettings(){search('');show('settings')}
  useEffect(()=>{if(gitRequest)show('git')},[gitRequest])
  useLayoutEffect(()=>{
    const dialog=overlay.current
    if(!dialog||!panel)return
    dialog.showModal()
    return ()=>{if(dialog.open)dialog.close()}
  },[panel])
  useLayoutEffect(()=>{
    const dialog=overlay.current
    if(!dialog)return
    dialog.querySelector<HTMLElement>('h2')?.focus({preventScroll:true})
    dialog.scrollTop=0
  },[panel,locked,target])
  function hide(){lock(false);remove(undefined);show(undefined);clearGit?.()}
  function back(){
    if(panel==='git'){clearGit?.();show('settings')}
    else if(locked)lock(false)
    else if(target)remove(undefined)
    else hide()
  }
  function pick(thread?:ChatThread){hide();onPick(thread)}
  function toggle(key:keyof ChatScope,id:string){
    const old=scope[key]
    if(used?.[key].includes(id)){lock(true);return}
    onScope({...scope,[key]:old.includes(id)?old.filter(x=>x!==id):[...old,id]})
  }
  const headerRow=<div className="aiHeader">
    <button type="button" className="aiIcon" aria-label="История чатов" data-testid="chat-history" title="История чатов" disabled={busy} onClick={()=>show('history')}><PanelLeft size={21}/></button>
    <div className="aiHeading">
      <h1 tabIndex={-1}>{current?threadName(current):'Пульс ИИ'}</h1>
      <span data-testid="chat-allowance" title="На один IP-адрес доступно 5 запросов к ИИ за всё время. Анкета и обучение лимит не расходуют.">
        {left===0?'Лимит ИИ исчерпан':status+(left===undefined?'':' · Осталось '+left+' из 5')}
      </span>
    </div>
    <button type="button" className="aiIcon" aria-label="Новый чат" title="Новый чат" disabled={busy} data-testid="chat-new" onClick={()=>pick()}><SquarePen size={21}/></button>
    {close&&<button type="button" className="aiIcon" aria-label="Закрыть панель" onClick={close}><X size={21}/></button>}
  </div>
  return <>
    {header?createPortal(headerRow,header):headerRow}
    {children(<button type="button" className="aiSettings" data-testid="chat-settings" aria-label="Настройки чата" title="Настройки чата" aria-haspopup="dialog" aria-expanded={panel==='settings'}
      disabled={busy} onClick={openSettings}><SlidersHorizontal size={21}/></button>,!!panel)}
    {panel&&<dialog ref={overlay} className={'aiOverlay '+(locked||target?'aiConfirm':panel==='history'?'aiHistory':'aiOptions')}
      aria-labelledby="aiOverlayHeading" onCancel={e=>{e.preventDefault();back()}}
      onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)back()}}}>
      {locked?<div data-testid="chat-locked" role="alert">
        <LockKeyhole size={24}/><h2 id="aiOverlayHeading" tabIndex={-1}>Информация уже в чате</h2>
        <p>ИИ уже учёл эти данные в ответе. Чтобы продолжить без них, начни новый чат. Эта переписка останется в истории.</p>
        <button type="button" className="gPrimary" data-testid="chat-locked-new" onClick={()=>pick()}>Создать новый чат</button>
        <button type="button" className="aiBack" data-testid="chat-back" onClick={()=>lock(false)}>Назад</button>
      </div>:target?<div>
        <Trash2 size={24}/><h2 id="aiOverlayHeading" tabIndex={-1}>Удалить чат?</h2>
        <p>«{threadName(target)}» исчезнет из истории этой вкладки. Сохранённая копия в кабинете останется.</p>
        <button type="button" className="aiDelete" data-testid="chat-delete-confirm" onClick={()=>{onRemove(target.id);remove(undefined)}}>Удалить чат</button>
        <button type="button" className="aiBack" onClick={()=>remove(undefined)}>Отмена</button>
      </div>:<>
        <div className="aiOverlayTop">
          <h2 id="aiOverlayHeading" tabIndex={-1}>{panel==='history'?'Чаты':panel==='git'?'Разбор Git-проектов':'Настройки чата'}</h2>
          <button type="button" className="aiIcon" aria-label="Закрыть" onClick={hide}><X size={21}/></button>
        </div>
        {panel==='history'?<ChatList j={j} onPick={pick} onDelete={remove}/>:panel==='git'?<>
          <div className="aiOptionList">
            {session()?<GitProjects key={session()} token={session()} inline initialUrl={gitRequest?.url}/>:<p>Войди или зарегистрируйся в «Профиле». В «Портфолио» подключи свой GitHub, GitVerse или GitLab. По ссылке доступны только открытые проекты из подключённого профиля.</p>}
          </div>
          <button type="button" className="aiBack" onClick={back}>К настройкам чата</button>
        </>:<>
        {tracks.length>6&&<div className="aiScopeTools">
          <label className="aiSearch"><Search size={17}/><input aria-label="Поиск направления" type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Поиск направления"/></label>
          <div><span aria-live="polite">Выбрано {scope.tracks.length} из {tracks.length}</span>
            {!filter&&<button type="button" className="gText" data-testid="chat-select-all" onClick={selectAll} disabled={used?.tracks.length===tracks.length}>
              {complete?used?.tracks.length?'Снять новые':'Снять все':'Выбрать все'}
            </button>}
          </div>
        </div>}
        <div className="aiOptionList">
          {tracks.length<=6&&<h3>Мои направления</h3>}
          {used?<p>Замок отмечает то, что ИИ уже учёл. Новые отметки можно снять до отправки вопроса.</p>:
            tracks.length<=6&&<p>Выбери, какие навыки и прогресс учитывать. Можно снять все отметки.</p>}
          {!visible.length&&<p>Нет направлений с таким названием.</p>}
          {visible.map(t=>{
            const selected=scope.tracks.includes(t.id)
            return <button type="button" className="aiOption" key={t.id} data-direction={t.id} data-testid="chat-scope" aria-pressed={selected} onClick={()=>toggle('tracks',t.id)}>
              <Planet tone={planetTone(t)}/><span>{roleTitle(t,j.plan.tracks)}</span>
              <i>{selected&&(used?.tracks.includes(t.id)?<LockKeyhole size={14} aria-label="Уже учтено"/>:<Check size={16}/>)}</i>
            </button>
          })}
          {!filter&&!!others.length&&<>
            <h3>Другие чаты</h3>
            <p>Можно подключить до трёх чатов. Пульс учтёт последний вопрос и ответ из каждого при следующем сообщении.</p>
            {others.map(x=><button type="button" key={x.id} className="aiOption" data-testid="chat-link" disabled={!scope.linked.includes(x.id)&&scope.linked.length>=3}
              aria-pressed={scope.linked.includes(x.id)} onClick={()=>toggle('linked',x.id)}>
              <MessageCircle size={17}/><span>{threadName(x)}</span><i>{scope.linked.includes(x.id)&&(used?.linked.includes(x.id)?<LockKeyhole size={14} aria-label="Уже учтено"/>:<Check size={16}/>)}</i>
            </button>)}
          </>}
          {!filter&&<button type="button" className="aiOption" data-testid="chat-projects" onClick={()=>show('git')}><FolderGit2 size={19}/><span>Разбор Git-проектов</span><ChevronRight size={16}/></button>}
          {!filter&&connection&&<><h3>Режим ответа</h3>{connection}</>}
        </div>
        <button type="button" className="gPrimary" data-testid="chat-scope-done" onClick={hide}>Готово</button>
        </>}
      </>}
    </dialog>}
  </>
}

type QuestionProps=ComponentPropsWithRef<'textarea'>&{track?:Track,multiple:boolean,rotate:boolean}
export function ChatQuestion({track,multiple,rotate,...field}:QuestionProps){
  const [tick,advance]=useState(0)
  const prompts=[
    'Напиши свой вопрос',
    track?.paused?'Возобновить план':track?'Что делать дальше?':'Как выбрать профессию?',
    multiple?'Сравнить направления':track?.school_area?'Узнать о поступлении':'Что добавить в портфолио?',
    track?'Пройти собеседование':'Как найти стажировку?'
  ]
  const active=rotate&&!field.value
  useEffect(()=>{
    if(!active){advance(0);return}
    const timer=window.setInterval(()=>{
      if(!document.hidden)advance(i=>i+1)
    },3000)
    return ()=>window.clearInterval(timer)
  },[active])
  const rolling=active&&tick>0
  const prompt=prompts[active?tick%prompts.length:0]
  // Only the decorative pair remounts. The real input keeps its focus, selection and native placeholder.
  return <>
    <textarea {...field} placeholder={prompt} data-rolling={rolling||undefined}/>
    {rolling&&<span key={tick} className="aiPromptRoll" aria-hidden="true">
      <span>{prompts[(tick-1)%prompts.length]}</span>
      <span>{prompt}</span>
    </span>}
  </>
}

export function WelcomeChat({j,scope,covered=false}:{j:Journey,scope:ChatScope,covered?:boolean}){
  const compact=scopeTracks(j,scope).length>6
  return <div className="aiWelcome">
    <ChatSolar selected={scope.tracks} tracks={j.plan.tracks} wide={compact} covered={covered}/>
    <h2>Чем помочь?</h2>
  </div>
}
