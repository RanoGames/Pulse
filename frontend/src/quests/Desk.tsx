import {useLayoutEffect,useState} from 'react'
import {ArrowRight,Check,ChevronDown,Download,Lightbulb,RotateCcw,Trophy} from 'lucide-react'
import {grade,ready,shuffled,transcript,type Task} from './Core'
import {decks} from './Decks'
import {routes,stopFor} from './Routes'
import type {stories} from './Stories'
import {journal,saveJournal} from '../gameStorage'
import './Desk.css'

type Story=typeof stories[number]
type Props={
  story:Story,stage:number,level:number,solved:boolean,choose:(step:number)=>void,
  project?:(picture:string)=>void,demo?:boolean,journalKey?:string,confirmedLog?:()=>string[],checking?:boolean,
  onSolved:(answers:string[],ownText?:string)=>Promise<void>|void
}
const labels={
  pick:'Выбор',slots:'Конструктор',number:'Расчёт',grid:'Сетка',
  order:'Последовательность',match:'Связи',write:'Свой ответ',tune:'Настройка'
}
function download(story:Story,rows:string[]){
  const text=['Пульс  /  Аврора     •     Журнал практики',story.name+'  /  '+story.title,story.story,
    ...story.steps.map((s,i)=>[i+1+'. '+s.title,rows[i]??(decks[story.id][i].kind==='write'
      ?'Свой ответ доступен только в том сеансе, где он был написан.':'Запись ответа недоступна'),'Навык — '+s.skill].join('\n')),
    'Идея для портфолио',story.reward].join('\n\n')
  const link=document.createElement('a')
  link.download='Аврора — '+story.name.replace(/[\\/:*?"<>|]/g,'-')+'.txt'
  link.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/plain;charset=utf-8'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

// A live ticket for the cable car, assembled by the interface designer.
function Ticket({stage,values:v,task}:{stage:number,values:string[],task:Task}){
  if(![2,3,5,7].includes(stage))return null
  const editing=stage===2
  const [place,time,seats,action]=decks[16][2].answers
  const show=(a:string)=>!editing||v.includes(a)
  return <div className="qTicket" aria-label="Макет билета">
    <div>{show(place)?place:'—'}<strong>{show(time)?'18:10':'—'}</strong></div>
    {editing?<div>{show(seats)?seats:'—'}{show(action)&&<b>{action}</b>}</div>:
      stage===3?<div>Билеты <span>−　{v[2]||'…'}　+</span></div>:
      stage===5?<div>{v[1]||'…'} бил. <b>{v[0]||'…'} жетонов</b></div>:
      <div className="qMeasure"><i style={{width:(Number(v[0])||task.bounds![0])/3.2+'%'}}/></div>}
    {editing&&v.filter(a=>!task.answers.includes(a)).map(a=><small key={a}>{a}</small>)}
  </div>
}

function Controls({task:t,values:v,change}:{task:Task,values:string[],change:(v:string[])=>void}){
  const [pool]=useState(()=>shuffled(t))
  function field(i:number,text:string){const next=v.slice();next[i]=text;change(next)}
  function toggle(a:string){change(v.includes(a)?v.filter(x=>x!==a):[...v,a])}
  const undo=(index:number)=>change(v.filter((_,i)=>i!==index))
  if(t.kind==='write')return <>
    <textarea placeholder="Напиши свой вариант…" aria-label="Твой ответ" maxLength={700} value={v[0]??''} onChange={e=>field(0,e.target.value)}/>
    <small>Проверка по ключевым словам. Используй вымышленные данные.</small>
  </>
  if(t.kind==='number'||t.kind==='match')return <div className="qFields">
    {t.fields!.map((name,i)=><label key={i}><span>{name}</span>{t.kind==='number'?
      <input type="text" inputMode={Number(t.answers[i])<0?'text':'decimal'} maxLength={16} placeholder="Ответ" value={v[i]??''} onChange={e=>field(i,e.target.value)}/>:
      <select value={v[i]??''} onChange={e=>field(i,e.target.value)}>
        <option value="">Выбери пару</option>
        {pool.map(a=><option key={a} value={a}>{a}</option>)}
      </select>}
      {t.kind==='match'&&v[i]?.length>18&&<small>{v[i]}</small>}</label>)}
  </div>
  if(t.kind==='tune'){
    const [min,max]=t.bounds!
    return <div className="qTune">
      <label>{t.fields![0]}<input aria-label="Точное значение" type="number" min={min} max={max} value={v[0]??''} onChange={e=>field(0,e.target.value)}/></label>
      <input type="range" min={min} max={max} aria-label={t.fields![0]} value={v[0]||min} onChange={e=>field(0,e.target.value)}/>
      <small><span>{min}</span><span>{max}</span></small>
    </div>
  }
  if(t.kind==='grid'){
    const w=t.pattern![0].length
    return <div className="qGrid" style={{gridTemplateColumns:'repeat('+w+',minmax(0,40px))'}}>
      {Array.from(t.pattern!.join(''),(_,i)=><button key={i} data-cell={i}
        aria-label={'Строка '+(Math.floor(i/w)+1)+', столбец '+(i%w+1)} aria-pressed={v.includes(String(i))}
        onClick={()=>toggle(String(i))}>{i+1}</button>)}
    </div>
  }
  if(t.kind==='pick')return <>
    <small>{t.answers.length===1?'Выбери один вариант':'Выбери несколько вариантов · '+v.length+' из '+t.answers.length}</small>
    <div className="qPicks">{pool.map(a=><button key={a} aria-pressed={v.includes(a)}
      onClick={()=>t.answers.length===1?change([a]):toggle(a)}>
      <span>{v.includes(a)&&<Check size={14}/>}</span>{a}
    </button>)}</div>
  </>
  const used=v.slice()
  return <>
    {t.kind==='slots'?<pre className="qCode">{t.template!.split('___').map((part,i)=><span key={i}>{part}
      {i<t.answers.length&&<button disabled={!v[i]} onClick={()=>undo(i)}>{v[i]??' '+(i+1)+' '}</button>}</span>)}</pre>:
      v.length>0&&<div className="qSequence">{v.map((a,i)=><button key={i} onClick={()=>undo(i)}><b>{i+1}</b>{a}</button>)}</div>}
    <small>{v.length===t.answers.length?'Нажми на вставленный фрагмент, чтобы забрать его обратно.':
      t.kind==='slots'?'Заполни пропуски по порядку.':'Выбирай действия по порядку.'} {v.length} / {t.answers.length}</small>
    <div className="qPool">{pool.map((a,i)=>{
      const index=used.indexOf(a)
      if(index!==-1)used.splice(index,1)
      return <button key={i} disabled={index!==-1||v.length===t.answers.length} onClick={()=>change([...v,a])}>{a}</button>
    })}</div>
  </>
}

export function Desk({story,stage,level,solved,project,onSolved,choose,journalKey,confirmedLog,checking,demo}:Props){
  const task=decks[story.id][stage]
  const [values,set]=useState<string[]>([])
  const [error,warn]=useState('')
  const [attempts,count]=useState(0)
  const key=journalKey??'pulse.aurora.'+story.id+'.log'
  const step=story.steps[stage]
  const route=routes[story.id]
  useLayoutEffect(()=>{
    // Only the grid leaves the editor, never arbitrary user text.
    if(task?.kind!=='grid'||!project)return
    if(demo){project(task.pattern!.join('/'));return}
    const width=task.pattern![0].length
    project(task.pattern!.map((row,i)=>Array.from(row,(_,j)=>values.includes(String(i*width+j))?'1':'0').join('')).join('/'))
  },[values,task,project,demo])
  if(!step)return <section className="lcPanel lcWon" data-testid="quest-complete">
    <div className="lcMedal"><Trophy size={36}/></div>
    <div className="lcEyebrow">{demo?'Просмотр финала · без зачёта':'10 из 10 заданий'}</div>
    <h2>{story.title}</h2><p>{route.changes[9]}</p>
    <div className="qIdea"><b>Идея для портфолио</b>{story.reward}</div>
    {!demo&&<button className="lcRun" onClick={()=>download(story,confirmedLog?confirmedLog():journal(key))}><Download size={18}/>Скачать журнал решений</button>}
    <button className={demo?'lcRun':'lcReplay'} data-testid="quest-recap" onClick={()=>choose(0)}><RotateCcw size={16}/>{demo?'Посмотреть все 10 изменений':'Пройти ещё раз'}</button>
  </section>
  function change(v:string[]){set(v);warn('')}
  async function submit(){
    if(checking)return
    const msg=grade(task,values)
    if(msg){warn(msg);count(n=>n+1);return}
    warn('')
    if(!demo&&!confirmedLog){
      const rows=journal(key)
      rows[stage]=transcript(task,values)
      saveJournal(key,rows)
    }
    try{await onSolved(values,task.kind==='write'?values[0]:undefined)}
    catch(e){warn(e instanceof Error?e.message:'Повтори проверку ответа.')}
  }
  return <section className="lcPanel" data-kind={task.kind}>
    {level>stage&&level<story.steps.length&&!solved&&<button type="button" className="lcReplay" onClick={()=>choose(level)}>Продолжить с задания {level+1}<ArrowRight size={16}/></button>}
    <div className="lcEyebrow">{demo?'Демо · ':''}{stage+1} / 10 · {labels[task.kind]}</div>
    <h2>{step.title}</h2>
    {solved?<div className="qSuccess" role="status">
      <b><Check size={19}/>{route.names[stopFor(story.id,stage)]}</b>
      <p>{route.changes[stage]}</p>
      <div className="qIdea"><b>Навык</b>{step.skill}</div>
      <button className="lcRun" data-testid="quest-next" onClick={()=>choose(stage+1)}>{stage===9?'К итогам':demo?'Дальше по маршруту':'Следующее задание'}<ArrowRight size={18}/></button>
      <details className="lcDocs"><summary>{demo?'Задание и пример решения':'Моё решение'}<ChevronDown size={16}/></summary><p>{demo?task.prompt:step.effect}</p><pre>{transcript(task,demo?task.answers:values)}</pre></details>
    </div>:<>
      {story.id===18&&stage===0?<div className="qExample"><p>{task.prompt}</p>
        <div role="img" aria-label="Образец рыбы. В первом ряду клетки 3 и 7, во втором со 2 по 4 и с 6 по 7, средний ряд весь, низ симметричен.">
          {Array.from(task.pattern!.join(''),(v,i)=><i key={i} data-lit={v}/>)}
        </div></div>:<p>{task.prompt}</p>}
      {task.kind==='grid'&&<small className="qNote">Клетки загораются в городе по мере заполнения.</small>}
      {confirmedLog&&task.kind==='write'&&<small>Сервер проверит текст без сохранения. В журнале он будет доступен до обновления страницы.</small>}
      <div className="qTools"><details className="lcDocs">
        <summary><Lightbulb size={15}/>Подсказка<ChevronDown size={15}/></summary><p>{task.hint}</p>
        <div className="qIdea qBrief"><b>{story.title}</b>{story.story}</div>
      </details><button onClick={()=>change([])} disabled={checking||!values.length}><RotateCcw size={14}/>Сбросить</button></div>
      {story.id===16&&<Ticket task={task} stage={stage} values={values}/>}
      <div className="qControl" inert={checking}><Controls task={task} values={values} change={change}/></div>
      {error&&<div className="lcFeedback" role="status" data-testid="quest-error">{error}</div>}
      {attempts>=2&&<details className="lcDocs"><summary>Разобрать ответ<ChevronDown size={16}/></summary><p>{task.hint}</p><pre>{transcript(task,task.answers)}</pre></details>}
      <button className="lcRun" data-testid="quest-run" disabled={checking||!ready(task,values)} onClick={submit}>{checking?'Проверяем…':'Проверить'}<ArrowRight size={18}/></button>
    </>}
    {level===10&&!solved&&<button className="lcReplay" onClick={()=>choose(10)}>К результату</button>}
  </section>
}
