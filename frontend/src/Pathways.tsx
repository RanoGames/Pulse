import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Plus,Search} from 'lucide-react'
import {planRequest,studentHeaders,type Journey,type Plan,type Track} from './api'
import {Planet,planetScore,planetTone} from './Planet'
import {previewStudy} from './previewStudy'
import {roleTitle} from './Insight'
import DirectionSky,{findDirections,normalize} from './DirectionSky'
import {FitBadge,FitHelp,SuggestedTracks,useFitOrder} from './DirectionFit'
import type {PlanetFlight} from './PlanetArrival'
import './Pathways.css'

export function startedTracks(j:Journey){
  const ids=new Set([j.selected,...(j.started??[])])
  return j.plan.tracks.filter(t=>ids.has(t.id)||t.added||j.done[t.id]?.length||j.played[t.id]?.length)
}
export function startedIds(j:Journey){return startedTracks(j).map(t=>t.id)}
export function summaryFor(j:Journey,t:Track){
  const study=previewStudy(j,t)
  const score=planetScore(study.track,study.done)
  return {...score,track:t,title:roleTitle(t,j.plan.tracks),steps:study.track.steps.filter(s=>study.done.includes(s.id))}
}

type Directory={directions:{id:string,title:string,skills:string[]}[],limit:number}
type Props={journey:Journey,select:(t:Track,flight?:PlanetFlight)=>void,add:(j:Journey)=>void,busy:boolean,openRanking?:()=>void,catalogOnly?:boolean}
export default function Pathways({journey:j,select,add,busy,openRanking,catalogOnly=false}:Props){
  const [directory,show]=useState(catalogOnly)
  const [catalog,store]=useState<Directory>()
  const [query,search]=useState('')
  const [filter,filterBy]=useState('')
  const [pending,wait]=useState('')
  const [error,warn]=useState('')
  const [attempt,retry]=useState(0)
  const searchField=useRef<HTMLInputElement>(null)
  const activeRequest=useRef<AbortController|null>(null)
  const latest=useRef(j)
  latest.current=j
  const tracks=j.plan.tracks
  const started=startedTracks(j)
  const suggested=filter.trim()&&findDirections(started,filter).length?[]:findDirections(tracks.filter(t=>!started.includes(t)),filter)
  const blocked=busy||!!pending
  useEffect(()=>()=>activeRequest.current?.abort(),[])
  useEffect(()=>{
    if(!directory)return
    searchField.current?.focus({preventScroll:true})
    if(catalog)return
    const controller=new AbortController()
    fetch('/api/v1/plan/directions'+(j.plan.portrait?.grade||tracks.some(t=>t.school_area)?'?school=true':''),{headers:studentHeaders(),signal:controller.signal,redirect:'error'})
      .then(async r=>{if(!r.ok)throw Error();return r.json()})
      .then(data=>{if(!controller.signal.aborted)store(data)})
      .catch(()=>{if(!controller.signal.aborted)warn('Не удалось открыть список направлений.')})
    return ()=>controller.abort()
  },[directory,attempt])
  async function begin(id:string){
    // The API needs a reference in the signed plan. A suggested track isn't an enrolment.
    const reference=j.selected??tracks[0]?.id
    if(!reference||blocked)return
    const request=new AbortController()
    activeRequest.current=request
    wait(id);warn('')
    try{
      const {plan}=await planRequest<{plan:Plan}>('add-direction',j.plan,reference,j.done[reference]??[],{direction_id:id})
      if(request.signal.aborted)return
      if(j.plan.signature!==latest.current.plan.signature||!plan.tracks.some(t=>t.id===id))throw Error('Карта изменилась. Выбери направление ещё раз.')
      const current=latest.current
      add({...current,plan,selected:id,started:[...startedIds(current),id],
        done:{...current.done,[id]:[]},played:{...current.played,[id]:[]}})
    }catch(e){warn(e instanceof Error?e.message:'Не удалось добавить направление.')}
    finally{wait('')}
  }
  const scores=started.map(t=>summaryFor(j,t))
  const count=scores.reduce((n,x)=>n+x.completed,0)
  const scoresById=j.plan.portrait?.directionFit
  const {sorted,list,control}=useFitOrder(scoresById)
  const limitReached=!!catalog&&tracks.length>=catalog.limit
  const options=sorted([
    ...tracks.map(t=>({id:t.id,title:roleTitle(t,tracks),skills:t.skills.map(s=>s.name),track:t})),
    ...(!limitReached&&catalog?catalog.directions.filter(d=>!tracks.some(t=>t.id===d.id)).map(d=>({...d,track:undefined})):[])
  ].filter(d=>normalize([d.title,d.track?.title,...d.skills].join(' ')).includes(normalize(query))))
  return <section className={catalogOnly?'firstDirectory':'phoneSection pathsPage'} data-testid={catalogOnly?'other-catalog':'paths-page'}>
    {!directory?<><h1 tabIndex={-1}>Мои направления</h1>
    <p className="pathCount">В обучении — {started.length} · Пройдено шагов — {count}</p>
    <DirectionSky mode="paths" journey={j} rows={scores} current={j.selected} open={select} scores={scoresById}
      resume={select} openRanking={openRanking}
      query={filter} search={filterBy} disabled={blocked}/>
    <SuggestedTracks tracks={suggested} all={tracks} select={select} blocked={blocked} scores={scoresById}/>
    <button className="gPrimary pathAdd" data-testid="path-add" disabled={blocked} type="button"
      onClick={()=>{show(true);search(filter);warn('')}}>{tracks.length>=36?<Search size={20}/>:<Plus size={20}/>}{tracks.length>=36?'Каталог направлений':'Добавить направление'}</button>
    </>:<>
      {!catalogOnly&&<>
        <button type="button" className="phoneParent" disabled={blocked} onClick={()=>show(false)}><ArrowLeft size={17}/>Мои направления</button>
        <h1 tabIndex={-1}>Каталог направлений</h1>
      </>}
      <div className="pathDirectory">
        <div className="pathTools">
          <label className="pathSearch"><Search size={18}/><input ref={searchField} aria-label="Поиск направления" data-testid="path-search"
            value={query} onChange={e=>search(e.target.value)} type="search" placeholder={catalogOnly?'Профессия или навык':'Поиск'}/></label>
          {control}
        </div>
        <FitHelp scores={scoresById}/>
        {error&&<p role="alert">{error} {!catalog&&<button className="gText" onClick={()=>{warn('');retry(n=>n+1)}}>Повторить</button>}</p>}
        {!catalog&&!error&&<p role="status">Загружаю направления…</p>}
        {limitReached&&<p>Все направления уже в карте. Выбери, что продолжить.</p>}
        {catalog&&<div className="pathOptions" ref={list} data-testid="catalog-list">
          {options.map(({id,title,track,skills})=>
            <button type="button" key={id} data-direction={id} data-testid={track?'path-continue':'path-start'}
              disabled={blocked} onClick={()=>track?select(track):begin(id)}>
              <Planet tone={planetTone({id})}/>
              <span>{title}<small>{track?started.includes(track)?'Уже в обучении':'По твоим интересам':
                pending===id?'Создаю карту…':skills.join(' · ')}</small></span>
              <FitBadge score={scoresById?.[id]}/>{track?<ArrowRight size={17}/>:<Plus size={17}/>}
            </button>)}
          {!options.length&&<p>Попробуй другое название или навык.</p>}
        </div>}
      </div>
    </>}
  </section>
}
