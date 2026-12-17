import {useEffect,useId,useMemo,useState,type PointerEvent} from 'react'
import {ChevronLeft,ChevronRight,Clock3,History,Radio,RefreshCw} from 'lucide-react'
import './ServerLoad.css'

type Row={
  at:number,cpu:number|null,ram:number|null,ram_gb:number|null,total_gb:number|null,
  active:number,requests:number,avg_ms:number,peak_ms:number,errors:number,ai:number,actions:number,visits:number
}
export type LoadReport={rows:Row[],step:number,end:number}
type Props={load:(minutes:number,end?:number)=>Promise<LoadReport>,focus?:number}
const periods=[[60,'Час'],[1440,'Сутки'],[10080,'7 дней']] as const
const metrics=[
  ['active','Активные вкладки'],['requests','Запросы API'],['actions','Действия'],['visits','Новые визиты'],
  ['ai','Запросы к ИИ'],['errors','Ошибки 5xx'],['avg_ms','Средний ответ'],['peak_ms','Пик ответа']
] as const
type Metric=typeof metrics[number][0]
const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1})
const gb=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2})
const timezone='Asia/Yekaterinburg'
const clock=new Intl.DateTimeFormat('ru-RU',{timeZone:timezone,hour:'2-digit',minute:'2-digit'})
const date=new Intl.DateTimeFormat('ru-RU',{timeZone:timezone,day:'numeric',month:'short'})
const day=new Intl.DateTimeFormat('ru-RU',{timeZone:timezone,day:'2-digit',month:'2-digit'})
const pct=(v:number|null|undefined)=>v==null?'—':number.format(v)+'%'
const ms=(key:Metric)=>key==='avg_ms'||key==='peak_ms'
const value=(row:Row|undefined,key:Metric)=>!row||ms(key)&&!row.requests?undefined:row[key]
function reading(row:Row|undefined,key:Metric){
  const n=value(row,key)
  return n==null?'—':number.format(n)+(ms(key)?' мс':'')
}
function stamp(at:number,step:number){
  const end=step>60?' – '+clock.format((at+step)*1000):''
  return date.format(at*1000)+' · '+clock.format(at*1000)+end
}

// Preserve missing measurements as gaps. In particular, do not draw a line to
// zero between two samples during a restart or before monitoring was enabled.
const width=1000,height=136
function series(rows:(Row|undefined)[],field:'cpu'|'ram'){
  const w=width/rows.length
  let line='',area='',start=0,streak=''
  rows.forEach((row,i)=>{
    const sample=row?.[field]
    if(sample==null)return
    const y=height*(1-Math.max(0,Math.min(100,sample))/100)
    if(!streak){
      start=(i+.1)*w
      streak='M'+start+' '+y
    }
    streak+='L'+(i+.5)*w+' '+y
    if(rows[i+1]?.[field]==null){
      streak+='L'+(i+.9)*w+' '+y
      line+=streak
      area+=streak+'V'+height+'H'+start+'Z'
      streak=''
    }
  })
  return {line,area}
}

function Plot({report,minutes,anchor}:{report:LoadReport,minutes:number,anchor?:number}){
  const id=useId()
  const {step,end}=report
  const [picked,pick]=useState(anchor)
  const [metric,choose]=useState<Metric>('active')
  const count=Math.ceil(minutes*60/step)
  const first=end-(count-1)*step
  const index=(time:number)=>Math.max(0,Math.min(count-1,Math.floor((time-first)/step)))
  const cursor=index(picked??report.rows.at(-1)?.at??end)
  const at=first+cursor*step
  const when=stamp(at,step)
  const rows=useMemo(()=>{
    const map=new Map(report.rows.map(row=>[row.at,row]))
    return Array.from({length:count},(_,i)=>map.get(first+i*step))
  },[report,count,first,step])
  const cpu=useMemo(()=>series(rows,'cpu'),[rows])
  const ram=useMemo(()=>series(rows,'ram'),[rows])
  const peak=Math.max(1,...rows.map(row=>value(row,metric)??0))
  const row=rows[cursor]
  const label=metrics.find(([key])=>key===metric)![1]
  function move(i:number){
    const t=first+Math.max(0,Math.min(count-1,i))*step
    pick(t===end&&anchor===undefined?undefined:t)
  }
  function point(e:PointerEvent<HTMLDivElement>){
    const rect=e.currentTarget.getBoundingClientRect()
    move(Math.floor((e.clientX-rect.left)*count/rect.width))
  }
  const timestamp=(n:number)=>first+Math.round(n*(count-1)/4)*step
  const left=(i:number)=>100*(i+.5)/count+'%'
  const position=(v:number)=>height*(1-Math.min(100,Math.max(0,v))/100)
  return <>
    <div className="srvReadings">
      <div className="srvLegend">
        <span><i/>CPU <b>{pct(row?.cpu)}</b></span>
        <span><i/>RAM <b>{pct(row?.ram)}</b></span>
        {row?.ram_gb!=null&&row.total_gb!=null&&<small>{gb.format(row.ram_gb)} из {gb.format(row.total_gb)} ГБ</small>}
      </div>
      <div className="srvWhen">
        <button type="button" aria-label="Предыдущий интервал" disabled={!cursor} onClick={()=>move(cursor-1)}><ChevronLeft size={18}/></button>
        <time data-testid="load-time" dateTime={new Date(at*1000).toISOString()}>{when}</time>
        <button type="button" aria-label="Следующий интервал" disabled={cursor===count-1} onClick={()=>move(cursor+1)}><ChevronRight size={18}/></button>
      </div>
    </div>
    <div className="srvGraph">
      <div className="srvPlot" role="slider" aria-label="Время замера" aria-valuemin={0} aria-valuemax={count-1}
        aria-valuenow={cursor} aria-valuetext={when+', CPU '+pct(row?.cpu)+', RAM '+pct(row?.ram)+', '+label+' '+reading(row,metric)}
        data-testid="load-chart" tabIndex={0} onPointerDown={point}
        onPointerMove={e=>{if(e.pointerType==='mouse'||e.buttons)point(e)}}
        onKeyDown={e=>{
          const next:Record<string,number>={ArrowLeft:cursor-1,ArrowRight:cursor+1,ArrowDown:cursor-1,ArrowUp:cursor+1,Home:0,End:count-1}
          if(Object.hasOwn(next,e.key)){e.preventDefault();move(next[e.key])}
        }}>
        <div className="srvScale" aria-hidden="true">
          <span>100%</span><span>50%</span><span>0%</span><span>{number.format(peak)}</span><span>0</span>
        </div>
        <svg viewBox="0 0 1000 232" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="var(--green)" stopOpacity=".23"/><stop offset="1" stopColor="var(--green)" stopOpacity=".025"/>
          </linearGradient></defs>
          <path d="M0 0H1000M0 68H1000M0 136H1000M0 166H1000M0 232H1000" stroke="var(--edge)" vectorEffect="non-scaling-stroke"/>
          <path d={cpu.area} fill={'url(#'+id+')'}/>
          <g fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d={cpu.line} stroke="var(--green)" vectorEffect="non-scaling-stroke"/>
            <path d={ram.line} stroke="var(--srvRam)" vectorEffect="non-scaling-stroke"/>
          </g>
          {rows.map((r,i)=>{
            const n=value(r,metric)
            if(!n)return null
            const h=Math.max(2,66*n/peak)
            return <rect key={i} x={(i+.12)*width/count} y={232-h} width={.76*width/count} height={h} rx={2}
              fill="var(--srvBar)" opacity={i===cursor?1:.52}/>
          })}
        </svg>
        <span className="srvCursor" style={{left:left(cursor)}} aria-hidden="true">
          {row?.cpu!=null&&<i style={{top:position(row.cpu)/232*100+'%'}}/>}
          {row?.ram!=null&&<i className="srvRam" style={{top:position(row.ram)/232*100+'%'}}/>}
        </span>
        <span className="srvBarTitle" aria-hidden="true">{label} · {reading(row,metric)}</span>
      </div>
      <div className="srvTimes" aria-hidden="true">{[0,1,2,3,4].map(i=>
        <span key={i}>{(minutes>1440?day:clock).format(timestamp(i)*1000)}</span>)}</div>
    </div>
    {!row&&<small className="srvMissing" role="status">За этот интервал замера нет.</small>}
    <div className="srvMetrics" role="group" aria-label="Что показывать столбцами">
      {metrics.map(([key,title])=><button type="button" key={key} aria-pressed={metric===key} onClick={()=>choose(key)}
        data-testid={'load-'+key}><span>{title}</span><b>{reading(row,key)}</b></button>)}
    </div>
    <small className="srvHint">Выберите показатель для столбцов и точку на графике. Время Екатеринбурга · шаг {step/60} мин.
      {step>60&&' CPU и RAM усреднены, у вкладок показан максимум.'}</small>
  </>
}

function LoadWindow({load,focus}:Props){
  const [minutes,period]=useState(60)
  const [anchor,center]=useState(focus)
  const [report,set]=useState<LoadReport>()
  const [error,warn]=useState(false)
  const [attempt,retry]=useState(0)
  const live=anchor===undefined
  useEffect(()=>{
    let active=true,busy=false
    async function refresh(){
      if(busy||document.hidden)return
      busy=true
      try{
        // A recent visit can sit in the middle of an hour, but longer periods
        // must not request days of future history.
        const end=anchor===undefined?undefined:minutes===60?anchor+1800:
          Math.min(anchor+minutes*30,Math.floor(Date.now()/1000))
        const data=await load(minutes,end)
        if(active){set(data);warn(false)}
      }catch{if(active)warn(true)}
      finally{busy=false}
    }
    void refresh()
    const timer=live?window.setInterval(refresh,30_000):undefined
    if(live||document.hidden)document.addEventListener('visibilitychange',refresh,{once:!live})
    return ()=>{
      active=false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[load,minutes,anchor,live,attempt])
  function change(next:number,now=false){
    set(undefined);warn(false);period(next)
    if(now)center(undefined)
    retry(n=>n+1)
  }
  return <section className="visitsPanel srvLoad" data-testid="server-load" id="server-load" tabIndex={-1}
    aria-label="Нагрузка сервера" aria-busy={!report&&!error}>
    <div className="visitsHeader">
      <div className="srvTitle">
        <h2>Нагрузка сервера</h2>
        {live?<span><Radio size={16}/>Каждые 30 с</span>:<span><History size={16}/>История</span>}
      </div>
      <div className="srvTools">
        {!live&&<button type="button" className="cbLink" data-testid="load-now" onClick={()=>change(60,true)}><Clock3 size={16}/>Сейчас</button>}
        <div className="cbTabs" role="group" aria-label="Период нагрузки">
          {periods.map(([n,label])=><button type="button" key={n} data-testid={'load-period-'+n}
            aria-pressed={n===minutes} onClick={()=>{if(n!==minutes)change(n)}}>{label}</button>)}
        </div>
      </div>
    </div>
    {error&&<div className="srvError" role="alert">Не удалось обновить нагрузку.
      <button type="button" className="cbLink" onClick={()=>change(minutes)}><RefreshCw size={16}/>Повторить</button>
    </div>}
    {report?report.rows.length?<Plot report={report} minutes={minutes} anchor={anchor}/>:
      <p role="status" data-testid="load-empty">За этот период замеров пока нет.</p>:
      !error&&<p role="status">Загружаем данные сервера…</p>}
  </section>
}

export default function ServerLoad(props:Props){
  return <LoadWindow key={props.focus??'live'} {...props}/>
}
