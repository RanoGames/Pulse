import {useEffect,useState} from 'react'
import {Clock3,Eye,EyeOff,Globe2,Info,Monitor,RefreshCw,ShieldBan,Smartphone,Sparkles,Tablet,Users} from 'lucide-react'
import './Visits.css'
import ServerLoad,{type LoadReport} from './ServerLoad'
type LoadServer=(minutes:number,end?:number)=>Promise<LoadReport>

type Day={date:string,visits:number}
type Visit={at:string,ip:string,seconds:number,device:'desktop'|'mobile'|'tablet'|'other'}
export type VisitReport={
  visits:number,unique_ips:number,avg_seconds:number,ai_requests:number,ai_blocked:number,
  daily:Day[],recent:Visit[]
}
const periods=[[1,'Сегодня'],[7,'7 дней'],[30,'30 дней']] as const
const devices={desktop:['Компьютер',Monitor],mobile:['Телефон',Smartphone],tablet:['Планшет',Tablet],other:['Другое',Globe2]} as const
const number=new Intl.NumberFormat('ru-RU')
const localTime=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Yekaterinburg',dateStyle:'short',timeStyle:'medium'})
const calendarDay=new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',day:'numeric',month:'long'})
function duration(seconds:number){
  const n=Math.max(0,Math.round(seconds))
  if(n>=3600)return Math.floor(n/3600)+' ч '+Math.floor(n/60)%60+' мин'
  return n>=60?Math.floor(n/60)+' мин '+n%60+' с':n+' с'
}

function Daily({days}:{days:Day[]}){
  const peak=Math.max(1,...days.map(row=>row.visits))
  const [selected,select]=useState(days.length-1)
  const label=(d:Day)=>calendarDay.format(new Date(d.date+'T00:00:00Z'))+' · '+number.format(d.visits)
  return <section className="visitsPanel">
    <div className="visitsHeader"><h2>Заходы по дням</h2>
      <strong className="visitsSelected" data-testid="visits-selected">{label(days[selected])}</strong>
    </div>
    <div className="visitsChart" role="group" aria-label="Число заходов по дням">
      {days.map((d,i)=><button type="button" key={d.date} aria-label={label(d)} aria-pressed={i===selected}
        onFocus={()=>select(i)} onClick={()=>select(i)} onPointerEnter={()=>select(i)}>
        <span className="visitsBar"><i style={{height:(d.visits/peak*100)+'%',minHeight:d.visits?3:0}}/></span>
        {(days.length<=7||i%5===0||i===days.length-1)&&<span aria-hidden="true">{d.date.slice(-2)}</span>}
      </button>)}
    </div>
  </section>
}

function Recent({rows,focus}:{rows:Visit[],focus:(at:number)=>void}){
  // Keep the IP out of the DOM until the owner reveals an individual visit.
  const [visible,reveal]=useState<number>()
  useEffect(()=>{
    const mask=()=>reveal(undefined)
    document.addEventListener('visibilitychange',mask)
    window.addEventListener('pagehide',mask)
    return ()=>{
      document.removeEventListener('visibilitychange',mask)
      window.removeEventListener('pagehide',mask)
    }
  },[])
  return <section className="visitsPanel visitsLog">
    <div className="visitsHeader"><h2>Последние заходы</h2><small>До 50 записей за выбранный период</small></div>
    {rows.length?<table aria-label="Последние заходы">
      <thead><tr><th scope="col">Дата и время</th><th scope="col">Длительность</th><th scope="col">Устройство</th><th scope="col">IP-адрес</th></tr></thead>
      <tbody>{rows.map((row,i)=>{
        const [device,Icon]=devices[row.device]??devices.other
        const open=i===visible
        return <tr key={i}>
          <td><button type="button" className="visitAt" data-testid="visit-load" title="Показать нагрузку во время захода"
            onClick={()=>focus(Math.floor(Date.parse(row.at)/1000))}><time dateTime={row.at}>{localTime.format(new Date(row.at))}</time></button></td>
          <td data-label="На сайте">{duration(row.seconds)}</td>
          <td><span className="visitsDevice"><Icon size={16} aria-hidden/>{device}</span></td>
          <td><button type="button" className="visitsIp" data-testid="visits-ip" aria-expanded={open}
            aria-label={(open?'Скрыть':'Показать')+' IP-адрес, запись '+(i+1)}
            onClick={()=>reveal(open?undefined:i)}>
            {open?<EyeOff size={17} aria-hidden/>:<Eye size={17} aria-hidden/>}
            {open?'Скрыть IP':'Показать IP'}
          </button>{open&&<code>{row.ip}</code>}</td>
        </tr>
      })}</tbody>
    </table>:<p data-testid="visits-empty">За этот период заходов пока нет.</p>}
  </section>
}

function Summary({report:r,loadServer}:{report:VisitReport,loadServer:LoadServer}){
  const [focus,changeFocus]=useState<{at:number,key:number}>()
  function inspect(at:number){
    changeFocus(old=>({at,key:(old?.key??0)+1}))
    requestAnimationFrame(()=>document.getElementById('server-load')?.scrollIntoView({block:'start'}))
  }
  const stats=[
    ['Заходы',number.format(r.visits),Users],
    ['Уникальные IP',number.format(r.unique_ips),Globe2],
    ['Среднее время',r.visits?duration(r.avg_seconds):'—',Clock3],
    ['Запросы к ИИ',number.format(r.ai_requests),Sparkles],
    ['Сверх лимита',number.format(r.ai_blocked),ShieldBan]
  ] as const
  return <>
    <dl className="visitsStats" data-testid="visits-stats">{stats.map(([name,value,Icon])=>
      <div key={name}><dt><Icon aria-hidden size={18}/>{name}</dt><dd>{value}</dd></div>
    )}</dl>
    <p className="visitsNote"><Info aria-hidden size={17}/>На один IP-адрес доступно 5 запросов к ИИ за всё время. Разбор Git-проектов в лимит не входит. Смена периода не сбрасывает лимит.</p>
    {r.daily.length>1&&r.visits>0&&<Daily days={r.daily}/>}
    <ServerLoad key={focus?.key} load={loadServer} focus={focus?.at}/>
    {!!r.recent.length&&<small>Нажми на время захода, чтобы увидеть нагрузку в эту минуту. Часовой пояс — Екатеринбург.</small>}
    <Recent rows={r.recent} focus={inspect}/>
  </>
}

export default function Visits({load,loadServer}:{load:(days:number)=>Promise<VisitReport>,loadServer:LoadServer}){
  const [days,choose]=useState(7)
  const [attempt,retry]=useState(0)
  const [report,set]=useState<VisitReport>()
  const [error,warn]=useState(false)
  const busy=!error&&!report
  useEffect(()=>{
    let active=true
    load(days).then(data=>{if(active)set(data)}).catch(()=>{if(active)warn(true)})
    return ()=>{active=false}
  },[days,attempt,load])
  function refresh(period:number){
    set(undefined)
    warn(false)
    choose(period)
    retry(n=>n+1)
  }
  return <section className="visits" aria-busy={busy} aria-label="Статистика посещений">
    <div className="visitsHeader">
      <div className="cbTabs" role="group" aria-label="Период отчёта">
        {periods.map(([n,label])=><button type="button" key={n} aria-pressed={n===days} onClick={()=>{if(n!==days)refresh(n)}}>{label}</button>)}
      </div>
      <button type="button" className="cbLink" disabled={busy} onClick={()=>refresh(days)}><RefreshCw size={17} aria-hidden/>Обновить</button>
    </div>
    {busy?<p role="status">Загружаем статистику…</p>:report?<Summary report={report} loadServer={loadServer}/>:
      <p className="cbError" role="alert">Не удалось загрузить статистику. Обновите отчёт или войдите заново.</p>}
  </section>
}
