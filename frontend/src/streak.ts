export const initialFreezes=5
const dayMs=86400000
export type StreakLog={days:string[],steps:string[]}
type StreakTotals={length:number,freezes:number,earned:boolean}
export type StreakSnapshot=StreakLog&StreakTotals&{today:string}

// The standalone design preview is the only mode using the device's day.
export function localDay(now=new Date()){
  return new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())).toISOString().slice(0,10)
}

function isDay(value:unknown):value is string{
  return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
    Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
}

export function readStreak(raw:string|null):StreakLog{
  try{
    const saved=JSON.parse(raw??'null')
    if(Array.isArray(saved?.days)&&Array.isArray(saved.steps)){
      const days=[...new Set<string>(saved.days.filter(isDay))].sort()
      return {days,steps:saved.steps.filter((step:unknown)=>typeof step==='string')}
    }
  }catch{/* A broken save should not block the plan. */}
  return {days:[],steps:[]}
}

// Marking the same plan step again is not a new task. A freshly graded
// answer can earn another flame on a later day, including on a replay.
export function creditDay(log:StreakLog,today:string,step?:string):StreakLog{
  if(step&&log.steps.includes(step))return log
  const earned=log.days.includes(today)
  if(earned&&!step)return log
  return {
    days:earned?log.days:[...log.days,today].sort(),
    steps:step?[...log.steps,step]:log.steps
  }
}

export function mergeStreaks(a:StreakLog,b:StreakLog):StreakLog{
  return {
    days:[...new Set([...a.days,...b.days])].sort(),
    steps:[...new Set([...a.steps,...b.steps])].sort()
  }
}

export function streakFor(log:StreakLog,today:string){
  const now=Date.parse(today)/dayMs
  const earned=new Set(log.days.filter(day=>day<=today).map(day=>Date.parse(day)/dayMs))
  const first=earned.values().next().value??now
  const frozen=new Set<number>()
  let length=0,last:number|undefined
  // Only fully elapsed dates count as absences. Compute from completions
  // each time so opening a page can neither earn a day nor spend twice.
  function coverGap(until:number){
    if(last===undefined)return
    for(let d=last+1;d<until;d++){
      if(frozen.size===initialFreezes){length=0;break}
      frozen.add(d)
    }
  }
  for(const day of earned){
    coverGap(day)
    length++
    last=day
  }
  coverGap(now)
  const week=Array.from({length:7},(_,i)=>{
    const day=now-6+i
    const date=new Date(day*dayMs)
    const state=earned.has(day)?'earned':frozen.has(day)?'frozen':day===now?'today':
      day<first?'empty':'missed'
    return {date:date.toISOString().slice(0,10),weekday:date.getUTCDay(),state} as const
  })
  return {length,freezes:initialFreezes-frozen.size,earned:earned.has(now),week}
}

export function studyCalendar(log:StreakLog,today:string,confirmed?:StreakTotals){
  const projection=streakFor(log,today)
  // For a signed-in student the week is a view of the server's days. Neither
  // a locally recomputed total nor the browser's clock can award a flame.
  const {length,freezes,earned}=confirmed??projection
  const end=Date.parse(today)
  const active=(n:number)=>log.days.filter(d=>d<=today&&end-Date.parse(d)<n*dayMs).length
  return {length,freezes,earned,week:projection.week,lastWeek:active(7),lastMonth:active(30)}
}
