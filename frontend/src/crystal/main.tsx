import {createRoot} from 'react-dom/client'
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react'
import {LayoutGrid,Sparkles,UserRound,NotebookPen,BriefcaseBusiness,Search,ChevronRight,ChevronLeft,
  ArrowRight,ArrowUpRight,ArrowUp,ArrowLeft,Check,X,Clock3,Plus,Bookmark,GraduationCap,
  CheckCircle2,BookOpen,SquarePen,ChevronDown,Lightbulb,MapPin,PenLine} from 'lucide-react'
import {Pane} from './Pane'
import {StudyObject} from './StudyObject'
import {answerQuestion,exercises,type Topic} from './practice'
import './crystal.css'

const titles:Record<Topic,string>={python:'Python',data:'Аналитика',design:'UI/UX-дизайн',web:'Веб-разработка',sql:'SQL',git:'Git'}
const topics=Object.keys(titles) as Topic[]
const lessons:Record<Topic,string>={python:'Циклы в Python',data:'Конверсия',design:'Текст кнопки',web:'Ссылки в HTML',sql:'Фильтры SQL',git:'Первый коммит'}
const queue:Topic[]=['python','sql','git','data','design','web']
const links=[
  ['home','Обучение',LayoutGrid],['chat','Пульс ИИ',Sparkles],['notes','Заметки',NotebookPen],
  ['jobs','Работа',BriefcaseBusiness],['profile','Профиль',UserRound]
] as const
type Page=typeof links[number][0]|'lesson'|'plan'|'search'
const heading:Record<Page,string>={home:'Моё обучение',plan:'Моё обучение',lesson:'Моё обучение',chat:'Пульс ИИ',profile:'Мой профиль',jobs:'Работа',notes:'Мои заметки',search:'Поиск'}
const prompts=['Что учить дальше?','Что добавить в портфолио?','Пройти собеседование']
const vacancies=[
  {id:'python',title:'Стажёр Python',format:'Удалённо',info:'Вместе с наставником ты будешь писать обработчики для учебного сервиса, работать со списками и проверять код тестами.'},
  {id:'data',title:'Младший аналитик',format:'Москва · гибрид',info:'Помоги команде понять, как студенты выбирают курсы. Будешь считать конверсию, писать SQL-запросы и визуализировать данные.'},
  {id:'design',title:'Дизайнер интерфейсов',format:'Удалённо',info:'Спроектируй путь студента от первого входа до выбора стажировки. Подготовь макет в Figma и проведи три коротких теста.'}
] as const

function useSaved<T,>(field:string,initial:T){
  const key='pulse.crystal.v1.'+field
  const [value,set]=useState<T>(()=>{
    try{return JSON.parse(localStorage.getItem(key)??'null')??initial}catch{return initial}
  })
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Session only. */}},[key,value])
  return [value,set] as const
}

function Avatar(){
  return <svg className="avatar" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="portraitBg" x2="1" y2="1"><stop stopColor="#eca884"/><stop offset="1" stopColor="#ffe2c9"/></linearGradient>
      <linearGradient id="portraitHair" x1="0" x2="1" y2=".6"><stop stopColor="#633531"/><stop offset=".7" stopColor="#241823"/></linearGradient>
    </defs>
    <circle cx="32" cy="32" r="32" fill="url(#portraitBg)"/>
    <path d="M17 56C19 45 9 29 16 17Q23 3 37 9C54 13 48 31 51 49L45 62Z" fill="url(#portraitHair)"/>
    <path d="M7 64Q9 47 27 44L38 44Q56 47 58 64" fill="#186653"/>
    <path d="M27 33L26 44Q31 54 39 44L37 33Z" fill="#c5785a"/>
    <path d="M20 24Q21 39 32 41Q43 40 45 23Q38 22 32 15Q29 21 20 24" fill="#f3b18a"/>
    <path d="M13 64Q14 46 25 43L32 64M51 64Q50 46 40 43L34 64" fill="#f4ead7"/>
    <path d="M25 26h3m8 0h3m-9 9q2 2 5 0" fill="none" stroke="#794538" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
}

function Brand(){
  return <div className="brand"><svg viewBox="0 0 42 42" fill="none" aria-hidden="true">
    <path d="M4 23A17 17 0 1 0 29 6M22 4A17 17 0 0 0 6 14" stroke="currentColor" strokeWidth="4.3" strokeLinecap="round"/>
    <path d="M5 23H13L17 14L22 28L27 17L38 8" stroke="currentColor" strokeWidth="3.6" strokeLinejoin="round" strokeLinecap="round"/>
  </svg>Пульс</div>
}

function Progress({count,open}:{count:number,open:()=>void}){
  const colors=['#68eac3','#28c896','#0cb382','#0ea877','#47cfaa','#80ead0']
  return <button className="sheet progress" onClick={open} aria-label={'Открыть план. Пройдено '+count+' из 6 заданий'}>
    <div className="gauge">
      <svg viewBox="0 0 126 126" aria-hidden="true">
        {colors.map((color,i)=><circle key={color} cx="63" cy="63" r="53" pathLength="360" fill="none"
          stroke={i<count?color:['#d4cafa','#b9ceee','#a7e4dc'][i%3]} strokeWidth="14" strokeDasharray="59.5 300.5" transform={'rotate('+(i*60-90)+' 63 63)'}/>)}
        <circle cx="63" cy="63" r="59" stroke="#ffffff55" fill="none" strokeWidth="1.6"/>
      </svg>
      <b>{count}<small> / 6</small></b>
    </div>
    Заданий пройдено
  </button>
}

function Calendar({offset,set}:{offset:number,set:(n:number)=>void}){
  const date=new Date()
  const day=(n:number)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+n)
  return <div role="group" aria-label="Дни занятий" className="sheet dates">
    <button aria-label="Предыдущий день" onClick={()=>set(offset-1)}><ChevronLeft/></button>
    {[-2,-1,0,1,2].map(n=>{
      const d=day(offset+n),label=d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})
      return <button key={+d} title={label} aria-label={label} aria-pressed={n===0} onClick={()=>set(offset+n)}>{d.getDate()}</button>
    })}
    <button aria-label="Следующий день" onClick={()=>set(offset+1)}><ChevronRight/></button>
  </div>
}

function Lesson({topic,passed,finish,back,ask}:{topic:Topic,passed:boolean,finish:()=>void,back:()=>void,ask:()=>void}){
  const [selected,choose]=useState<number>()
  const task=exercises[topic]
  const ok=selected===task.correct
  return <div className="scroll lesson">
    <button className="back" onClick={back}><ArrowLeft/>К направлениям</button>
    <div className="sheet detail">
      <div className="row lessonHead"><div><small>{titles[topic]} · {passed?'Повторение':'Практика'}</small><h2>{lessons[topic]}</h2></div><StudyObject id={topic}/></div>
      <p>{task.intro}</p><h3>{task.prompt}</h3>
      <div className="options">{task.options.map((o,i)=><button key={o} data-testid={'answer-'+i}
        className={selected===i?ok?'valid':'wrong':''} onClick={()=>{choose(i);if(task.correct===i)finish()}}>
        <span>{selected===i?ok?<Check/>:<X/>:i+1}</span>{o}
      </button>)}</div>
      {selected===undefined?<button className="back" onClick={ask}><Lightbulb/>Попросить подсказку</button>:
        <div role="status" data-testid={ok?'lesson-success':'retry'} className="feedback"><b>{ok?'Верно! Задание пройдено.':'Попробуй ещё раз.'}</b> {task.explanation}
          {ok&&<button className="pill green" onClick={back}>К обзору <ArrowRight/></button>}
        </div>}
    </div>
  </div>
}

type Pair={question:string,reply:string}
function Chat({messages,send,draft,edit,topic,select,restart}:{
  messages:Pair[],send:(q:string)=>void,draft:string,edit:(v:string)=>void,topic:Topic,select:(id:Topic)=>void,restart:()=>void
}){
  const feed=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(feed.current)feed.current.scrollTop=feed.current.scrollHeight},[messages])
  return <div className="chat">
    <div className="row"><label className="choice"><GraduationCap/><select aria-label="Направление в чате" value={topic} onChange={e=>select(e.target.value as Topic)}>
      {topics.map(id=><option key={id} value={id}>{titles[id]}</option>)}</select><ChevronDown/></label>
      <small>Демо · локальные ответы</small>
      <button className="pill" onClick={restart}><SquarePen/>Новый чат</button></div>
    <div className="scroll messages" ref={feed} role="log" aria-live="polite">
      {!messages.length?<div className="greeting"><div className="aiBall"><Sparkles/></div><h2>Чем помочь?</h2>
      <p>Выбери направление и задай вопрос о карьере.</p></div>:
        messages.map(({question,reply},i)=><div className="pair" key={i}><p className="bubble sent">{question}</p><p data-testid="reply" className="bubble received"><Sparkles/>{reply}</p></div>)}
    </div>
    <div className="promptList">{prompts.map(q=><button key={q} className="pill" onClick={()=>send(q)}>{q}</button>)}</div>
    <form className="sheet write" onSubmit={e=>{e.preventDefault();send(draft)}}>
      <textarea data-testid="chat-field" autoFocus aria-label="Вопрос" placeholder="Напиши свой вопрос" maxLength={1000} value={draft} onChange={e=>edit(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(draft)}}}/>
      <button className="round green" aria-label="Отправить" disabled={!draft.trim()}><ArrowUp/></button>
    </form>
  </div>
}

function Jobs(){
  const [opened,open]=useState<number>()
  const [applied,apply]=useSaved<Record<number,string>>('applicationsById',{})
  const [saved,save]=useSaved<number[]>('favorites',[])
  const [letter,edit]=useState('')
  const [filter,pick]=useState('Все')
  const rows=vacancies.map((v,i)=>({...v,i})).filter(({i})=>filter==='Все'||(filter==='Отклики'?i in applied:saved.includes(i)))
  return <div className="scroll jobs">
    <div className="row"><div className="sheet chips">{['Все','Избранное','Отклики'].map(f=><button key={f} onClick={()=>pick(f)} aria-pressed={filter===f}>{f}</button>)}</div>
      <small>Учебные вакансии</small></div>
    {!rows.length&&<div className="sheet detail">Здесь пока пусто. Открой «Все», чтобы выбрать вакансию.</div>}
    {rows.map(({title,id,format,info,i})=><article key={title} className="sheet job">
      <div className="row"><button className="itemTitle" onClick={()=>{open(opened===i?undefined:i);edit('')}} aria-expanded={opened===i}>
        <StudyObject id={id}/><span><b>{title}</b><small><MapPin/>{format}</small></span><ChevronDown/></button>
        <button className="round" aria-pressed={saved.includes(i)} aria-label={'В избранное · '+title}
          onClick={()=>save(saved.includes(i)?saved.filter(v=>v!==i):[...saved,i])}><Bookmark fill={saved.includes(i)?'currentColor':'none'}/></button>
      </div>
      {opened===i&&<div className="position"><p>{info}</p>
        {i in applied?<><p><Check/> Тестовый отклик сохранён на этом устройстве</p>{applied[i]&&<p>{applied[i]}</p>}</>:<>
          <textarea placeholder="Сопроводительное письмо · по желанию" aria-label="Сопроводительное письмо" value={letter} onChange={e=>edit(e.target.value)}/>
          <div className="row"><small>Работодатель ничего не получит</small><button className="pill green" onClick={()=>apply({...applied,[i]:letter.trim()})}>Откликнуться</button></div>
        </>}
      </div>}
    </article>)}
  </div>
}

function Dashboard(){
  const [page,go]=useState<Page>('home')
  const [topic,select]=useState<Topic>('python')
  const [completed,complete]=useSaved<Topic[]>('done',['data','web','design'])
  const [offset,day]=useState(0)
  const [messages,record]=useState<Pair[]>([])
  const [question,type]=useState('')
  const [filter,search]=useState('')
  const [notes,note]=useSaved('notes','')
  const [name,rename]=useSaved('name','Анна Смирнова')
  const [role,setRole]=useSaved('role','Начинающий разработчик')
  const [editing,modify]=useState(false)
  const [draft,setDraft]=useState('')
  const [bio,setBio]=useState('')
  const pending=queue.filter(q=>!completed.includes(q))
  function visit(next:Page){
    search('');modify(false)
    go(next)
  }
  function open(id:Topic){select(id);go('lesson')}
  function send(q:string){
    const value=q.trim()
    if(value){
      record(prev=>[...prev,{question:value,reply:answerQuestion(value,topic)}])
      type('')
    }
    visit('chat')
  }
  const quick=(e:FormEvent)=>{e.preventDefault();send(question)}
  const date=new Date()
  date.setDate(date.getDate()+offset)
  const agenda=offset===0?pending:queue.filter((_,i)=>Math.abs(offset+i)%2===0)
  const tab=['lesson','plan'].includes(page)?'home':page
  const nav=<><Brand/><nav aria-label="Разделы">{links.map(([key,label,Icon])=>
    <button key={key} data-testid={key==='home'?key:'nav-'+key} aria-current={tab===key?'page':undefined} onClick={()=>visit(key)}>
      <Icon/><span>{label}</span>{tab!==key&&<ChevronRight className="chevron"/>}
    </button>)}</nav></>
  const header=<><h1>{heading[page]}</h1>
    <button className="round" title="Поиск по направлениям" aria-label="Поиск по направлениям" onClick={()=>visit(page==='search'?'home':'search')}>{page==='search'?<X/>:<Search/>}</button>
    <button className="portrait" title="Мой профиль" aria-label="Мой профиль" onClick={()=>visit('profile')}><Avatar/></button></>
  const lessonRow=(id:Topic)=><button key={id} className="lessonRow" onClick={()=>open(id)}>
    <StudyObject id={id}/><span>{lessons[id]}<small>{titles[id]} · {completed.includes(id)?'Пройдено':'Практика'}</small></span>
    {completed.includes(id)?<CheckCircle2 className="success"/>:<ChevronRight/>}</button>
  const tabs=<div className="sheet chips switcher">{(['home','plan'] as const).map((id,i)=>
    <button key={id} aria-pressed={page===id} onClick={()=>visit(id)}>{i?'Мой план':'Обзор'}</button>)}</div>
  let content:ReactNode
  if(page==='home')content=<div className="dashboard">
    {tabs}<Calendar offset={offset} set={day}/>
    <div className="courses"><h2>Мои направления</h2>
      <div className="courseGrid">{topics.map(key=>
        <button className={'sheet tile '+key} data-testid={'topic-'+key} key={key} onClick={()=>open(key)}>
          <StudyObject id={key}/><span>{titles[key]}</span>
        </button>
      )}</div>
    </div>
    <div className="agenda">
      <Progress count={completed.length} open={()=>visit('plan')}/>
      <section className="sheet today">
        <h3>{offset===0?'Сегодня':date.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}
          {offset===0?<Clock3/>:<button className="tiny" onClick={()=>day(0)}>Сегодня</button>}</h3>
        <div className="entries">
          {agenda.length?agenda.slice(0,3).map((id,i)=><button key={id} onClick={()=>open(id)}>
            <i>{i===0?<BookOpen/>:i===1?<GraduationCap/>:<PenLine/>}</i><span>{lessons[id]}</span><ChevronRight/>
          </button>):<p>Все задания пройдены!</p>}
        </div>
        <button className="all" onClick={()=>visit('plan')}>Весь план<ArrowUpRight/></button>
      </section>
    </div>
    <form className="ask" onSubmit={quick}><label className="sheet"><Sparkles/><input aria-label="Вопрос Пульс ИИ" data-testid="quick-question" maxLength={600}
      placeholder="Спроси Пульс ИИ" value={question} onChange={e=>type(e.target.value)}/></label>
      <button className="pill green">Спросить<ArrowUpRight/></button></form>
  </div>
  else if(page==='plan')content=<div className="plan"><div className="row">{tabs}<small>Пройдено {completed.length} из {topics.length}</small></div>
    <div className="sheet scroll list">{[...pending,...completed].map(lessonRow)}</div></div>
  else if(page==='lesson')content=<Lesson topic={topic} passed={completed.includes(topic)} back={()=>visit('home')}
    ask={()=>send('Подскажи по заданию')} finish={()=>{if(!completed.includes(topic))complete([...completed,topic])}}/>
  else if(page==='chat')content=<Chat messages={messages} send={send} draft={question} edit={type} topic={topic} select={select} restart={()=>{record([]);type('')}}/>
  else if(page==='notes')content=<div className="notes">
    <div className="row"><h2>Блокнот</h2><button className="pill" onClick={()=>note(notes+(notes?'\n\n':'')+titles[topic]+' · '+exercises[topic].practice)}><Plus/>Идея проекта · {titles[topic]}</button></div>
    <textarea data-testid="notes-field" aria-label="Заметки" value={notes} onChange={e=>note(e.target.value)} className="sheet" placeholder="Запиши идею или план на завтра…"/>
    <small>Только в этом браузере · {notes.length} симв.</small>
  </div>
  else if(page==='search'){
    const matches=topics.filter(id=>(titles[id]+' '+lessons[id]).toLowerCase().includes(filter.toLowerCase().trim()))
    content=<div className="plan">
      <label className="sheet find"><Search/><input autoFocus aria-label="Найти направление" value={filter} onChange={e=>search(e.target.value)}
        placeholder="Найти направление или задание" onKeyDown={e=>{if(e.key==='Enter'&&matches.length)open(matches[0])}}/></label>
      <div className="sheet scroll list">{matches.length?matches.map(lessonRow):<p>Ничего не нашлось. Попробуй Python, SQL или Git.</p>}</div>
    </div>
  }
  else if(page==='jobs')content=<Jobs/>
  else content=<div className="scroll profile">
    <section className="sheet detail"><small>Учебный профиль</small>
      {editing?<form onSubmit={e=>{e.preventDefault();if(draft.trim()){rename(draft.trim());setRole(bio.trim());modify(false)}}}>
        <label>Имя<input value={draft} required maxLength={60} onChange={e=>setDraft(e.target.value)} autoFocus/></label>
        <label>О себе<input value={bio} maxLength={100} onChange={e=>setBio(e.target.value)}/></label>
        <button className="green pill" disabled={!draft.trim()}>Сохранить</button>
      </form>:<>
        <h2>{name}</h2><p>{role}</p>
        <button className="pill" onClick={()=>{setDraft(name);setBio(role);modify(true)}}><PenLine/>Изменить профиль</button></>}
    </section>
    <Progress count={completed.length} open={()=>visit('plan')}/>
    <div className="sheet detail summary"><h3>Мои достижения</h3><div className="tags">{completed.map(t=><button key={t} className="pill" onClick={()=>open(t)}><Check/>{titles[t]}</button>)}</div>
      <button className="back" onClick={()=>visit('jobs')}><BriefcaseBusiness/>Посмотреть вакансии<ArrowRight/></button>
    </div>
  </div>
  return <Pane nav={nav} header={header}><main key={page} className={'view-'+page}>{content}</main></Pane>
}

createRoot(document.getElementById('root')!).render(<Dashboard/>)
