import {useRef,useState} from 'react'
import {ArrowRight,ArrowUpRight,BriefcaseBusiness,ChartNoAxesColumn,Check,CodeXml,PenTool,RotateCcw} from 'lucide-react'
import {Sheet} from './GalleryUI'
import {Planet} from './Planet'
import type {orbitState} from './Orbit'

// These starter puzzles are deliberately separate from assessed work and saved plans.
const previews=[
  {
    name:'Аналитик',Icon:ChartNoAxesColumn,
    prompt:'В понедельник на курс записались 20 из 100 посетителей, а во вторник — 30 из 200. Когда доля записавшихся была выше?',
    options:['В понедельник','Во вторник','Доля одинаковая'],correct:0,
    why:'В понедельник записались 20% посетителей, во вторник — 15%. Чтобы сравнить дни с разным числом посетителей, аналитик считает доли.'
  },
  {
    name:'Дизайнер',Icon:PenTool,
    prompt:'После отправки анкеты человек видит только красную рамку. Что поможет ему исправить ошибку, даже если он плохо различает цвета?',
    options:['Сделать рамку ярче','Рядом с полем написать, что исправить','Показать вверху страницы слово «Ошибка»'],correct:1,
    why:'Подсказка «Укажи дату в формате ДД.ММ.ГГГГ» рядом с полем сразу показывает, где ошибка и как её исправить.'
  },
  {
    name:'Разработчик',Icon:CodeXml,
    prompt:'Студент дважды нажал «Записаться» из-за медленного интернета. Как гарантировать, что за ним останется только одно место на занятии?',
    options:['Попросить нажимать один раз','Скрыть кнопку после ответа сервера','Разрешить одну запись на пару «студент и занятие» в базе'],correct:2,
    why:'Ограничение в базе сохраняет одну запись, даже если оба запроса придут одновременно. На время ожидания можно ещё и отключить кнопку.'
  }
]

export default function PracticePreview({pose}:{pose:ReturnType<typeof orbitState>}){
  const [index,show]=useState<number|null>(null)
  const [answer,pick]=useState<number|null>(null)
  const [visited,record]=useState<number[]>([])
  const [correct,score]=useState(0)
  const question=useRef<HTMLHeadingElement>(null)
  function open(next:number){
    if(index===null){record([]);score(0)}
    show(next)
    pick(null)
    if(index!==null)requestAnimationFrame(()=>question.current?.focus())
  }
  const item=index===null?null:previews[index]
  const next=previews.findIndex((_,i)=>i!==index&&!visited.includes(i))
  const points=correct+Number(answer===item?.correct)
  return <aside className="practicePreview" aria-label="Пробные задачи">
    <div className="previewArt"><Planet orbit formation={0} pose={pose}/></div>
    <div className="previewTitle"><h2>Примерь профессию</h2><p>Нажми на название и реши одну задачу</p></div>
    <div className="previewRoles">
      {previews.map(({name,Icon},i)=><button type="button" key={name} onClick={()=>open(i)}
        aria-haspopup="dialog" data-testid={'preview-role-'+i}>
        <Icon size={19}/>{name}<ArrowUpRight size={17}/>
      </button>)}
    </div>
    <button className="previewCompact" type="button" onClick={()=>open(0)} data-testid="preview-short" aria-haspopup="dialog">
      <BriefcaseBusiness size={17}/>Примерить профессию
    </button>
    {item&&index!==null&&<Sheet title={item.name} close={()=>show(null)}>
      <div className="previewQuestion">
        <small>Пробная задача {visited.length+1} из {previews.length} · Без сохранения</small>
        <h3 ref={question} tabIndex={-1}>{item.prompt}</h3>
        {item.options.map((option,i)=><button key={option} type="button" className="previewOption"
          aria-pressed={i===answer} aria-disabled={answer!==null} onClick={()=>answer===null&&pick(i)}>
          <span>{answer!==null&&i===item.correct?<Check size={18} aria-label="Верно"/>:'АБВ'[i]}</span>{option}
        </button>)}
        <div role="status">{answer!==null&&<p><strong>{answer===item.correct?'Верно!':'Правильный ответ — '+ 'АБВ'[item.correct]+'.'}</strong> {item.why}</p>}</div>
        {next<0&&answer!==null&&<strong role="status" data-testid="preview-score">Примерка завершена. Верных ответов — {points} из {previews.length}.</strong>}
        <div className="previewActions">
          {answer!==null&&answer!==item.correct&&<button type="button" className="gText" onClick={()=>open(index)}><RotateCcw size={16}/>Ещё раз</button>}
          {next<0?<button type="button" className="gPrimary" data-testid="preview-finish" onClick={()=>show(null)}>Завершить<Check size={17}/></button>:
            <button type="button" className="gPrimary" disabled={answer===null} onClick={()=>{
              if(answer===null)return
              record([...visited,index]);score(points);open(next)
            }}>Другая роль<ArrowRight size={17}/></button>}
        </div>
      </div>
    </Sheet>}
  </aside>
}
