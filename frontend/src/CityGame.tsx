import {useEffect,useLayoutEffect,useMemo,useRef,useState,type KeyboardEvent,type ReactNode} from 'react'
import {ArrowLeft,ArrowRight,BookOpen,Building2,BusFront,ChevronDown,Check,Code2,FerrisWheel,Landmark,Lightbulb,LocateFixed,MapPin,Maximize2,Minimize2,Minus,Play,Plus,RotateCcw,Route,Scan,Ship,Sparkles,Trophy,Users} from 'lucide-react'
import {missions,runMission,type MissionResult} from './LegacyPython'
import {cityPatch} from './CitySite'
import {mountCity} from './CityArt'
import type {RideInfo} from './CityRide'
import {cruises} from './quests/Waterway'
import {routes,stopFor} from './quests/Routes'
import {cityViews,steps,venues,type District} from './CityViews'
import {PlanetStill} from './PlanetPalette'
import './CityGame.css'
import {Desk} from './quests/Desk'
import {stories} from './quests/Stories'
import type {LifeInfo} from './quests/CityLife'
import {Residents} from './quests/Residents'

type GameProps={
  seed:string,tone:number,explore?:string,level:number,profile:boolean,close:()=>void
  finish:(level:number,answers:string[],ownText?:string)=>Promise<void>|void
  backLabel?:string,demoRide?:boolean,journalKey?:string,confirmedLog?:()=>string[],residents?:boolean
}
const files=['sign','power','lamps','sensor','seats','route','queue','board','passengers','night_bus']

const sights=[
  ['city','Обзор',Building2],['arrival','Въезд',Route],['center','Центр',Landmark],
  ['park','Парк',FerrisWheel],['port','Порт',Ship]
] as const

function Scene({seed,tone,stage,reading,replay,trip,expanded,expand,work,tour,sketch,step,solved,observing,children}:{
  step:number,solved:boolean,sketch?:string,work?:number,tour:boolean,seed:string,tone:number,stage:number,reading:MissionResult,
  replay:number,trip:number,expanded:boolean,expand:()=>void,observing:boolean,children:ReactNode
}){
  const scene=useRef<HTMLCanvasElement>(null)
  const [district,moveTo]=useState<District>(steps[stage]??'city')
  const [building,focus]=useState<string>()
  const [ride,showRide]=useState<RideInfo|null>(null)
  const [life,setLife]=useState<LifeInfo>()
  const control=useRef<ReturnType<typeof mountCity>|null>(null)
  const patch=cityPatch(tone,seed)
  const degrees=(rad:number)=>Math.abs(rad*180/Math.PI).toFixed(1)+'°'
  const coords=degrees(patch.lat)+(patch.lat<=0?' с. ш.':' ю. ш.')+'  '+degrees(patch.lon)+(patch.lon>=0?' в. д.':' з. д.')
  const sign=stage>0?'Аврора':reading.sign??'Авроа'
  const power=stage>1?100:stage===1?reading.power??10:10
  const lamps=stage>=3?'1234':stage<2?'':(reading.lights??[]).join('')
  const python=tone===14
  const path=routes[tone]
  const [snapshot,compare]=useState<number>()
  const canCompare=!!path&&!tour&&!observing&&(solved||step===10)
  const before=canCompare&&snapshot===step
  const showing=before?(step===10?0:step):work
  const active=path?stopFor(tone,step):0
  const title=district in cityViews?cityViews[district as keyof typeof cityViews][0]:
    district==='waterway'?cruises[tone]:district==='line'?'Маршрут':district==='follow'?'В пути':path.names[venues.findIndex(k=>k===district)]
  useLayoutEffect(()=>{compare(undefined)},[step,tour,observing])
  const restored=python?Math.min(missions.length,stage+Number(reading.ok)):4
  const bus=python&&stage>=4?ride:null
  useLayoutEffect(()=>{
    const city=mountCity(scene.current!,patch,seed,(id,label)=>{moveTo(id);focus(label)},showRide,setLife)
    control.current=city
    return ()=>{city.stop();control.current=null}
  },[seed,patch])
  useLayoutEffect(()=>{
    control.current?.update({power,sign,lamps,restored:Math.min(restored,4)},stage,python?reading:undefined,showing,tour,before?undefined:sketch,step)
  },[seed,patch,sign,power,lamps,restored,stage,python,reading,showing,tour,sketch,before,step])
  useLayoutEffect(()=>{if(replay)control.current?.replay()},[replay])
  useLayoutEffect(()=>{if(trip)control.current?.restartBus()},[trip])
  useLayoutEffect(()=>{control.current?.observe(observing)},[seed,patch,observing])
  const status=stage===1?'Мощность '+power+'%':stage===2?'Фонари '+lamps.length+' / 4':
    stage===3?'Причал · 5 лк':''
  const label=expanded?'Свернуть город':'Развернуть город'
  return <><div className={expanded?'lcWorld lcExpanded':'lcWorld'}><div className="lcScene">
    <canvas ref={scene} data-testid="legacy-scene" data-tone={tone} data-work={showing} data-lesson={step} data-site={coords} data-sign={sign} data-power={power} data-lights={lamps} data-night="true" data-restored={restored}
      tabIndex={0} role="img" aria-label={'Ночная Аврора у воды. Перемещай карту левой кнопкой мыши, пальцем или стрелками. Поворачивай средней кнопкой, двумя пальцами или клавишами Q и E. Вывеска «'+sign+'». Мощность '+power+'%. Горит фонарей — '+lamps.length+' из 4.'+(restored>=4?' Причал освещён.':'')}/>
    <label className="lcLocation" title={'Выбрать район · '+coords}>
      <MapPin size={14}/><span>{bus?.following?'Районы':building??title}</span><ChevronDown size={14}/>
      <select aria-label="Перейти в район" data-testid="city-district" value={bus?.following?'bus':building?'detail':district}
        onChange={e=>control.current?.visit(e.target.value as District,true)}>
        {bus?.following&&<option value="bus" disabled>Ночной рейс</option>}
        {building&&<option value="detail" disabled>{building}</option>}
        {path&&<optgroup label="Места твоего маршрута">
          {venues.map((key,i)=><option value={key} key={key}>{path.names[i]}{active===i?' · задание':''}</option>)}
          <option value="line">Весь маршрут</option>
          {cruises[tone]&&<option value="waterway">{cruises[tone]}</option>}
          {!!showing&&<option value="follow">Ехать с транспортом</option>}
        </optgroup>}
        {Object.entries(cityViews).map(([id,[label]])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    {path&&<>
      <div className="qMap" hidden>
        <svg aria-hidden="true"><polyline/></svg>
        {venues.map((key,i)=><button key={key} type="button" aria-label={path.names[i]} data-active={active===i}
          data-testid={'place-'+i} onClick={()=>control.current?.visit(key)}><MapPin size={16}/><span>{path.names[i]}</span></button>)}
      </div>
      {canCompare&&<button className="qCompare" title={before?'Показать результат':'Показать, как было'} data-testid="quest-compare" aria-pressed={before}
        onClick={()=>compare(before?undefined:step)}>{before?'До':'После'}<RotateCcw size={14}/></button>}
      {cruises[tone]&&work===10&&district!=='line'&&<button className="qWater" data-testid="quest-river"
        onClick={()=>control.current?.visit(district==='waterway'?venues[active]:'waterway')}><Ship size={16}/>{district==='waterway'?'К заданию':cruises[tone]}</button>}
      <div className="qRideBar">
        <button data-testid="quest-map" onClick={()=>control.current?.visit(district==='line'||district==='follow'?venues[active]:'line')}>
          {district==='line'||district==='follow'?<><MapPin size={15}/>К заданию</>:<><Route size={16}/>Маршрут</>}
        </button>
        {!!showing&&district!=='follow'&&<button data-testid="quest-ride" aria-label="Следовать за транспортом" title="Следовать за транспортом" onClick={()=>control.current?.visit('follow')}><BusFront size={16}/></button>}
      </div>
    </>}
    {district==='arrival'&&!bus?.following&&<button className="lcDrive" title="Повторить въезд" aria-label="Повторить въезд" data-testid="city-drive" onClick={()=>control.current?.visit('arrival',true)}><RotateCcw size={15}/></button>}
    {status&&district!=='arrival'&&<span className="lcStatus">{status}</span>}
    {bus&&(bus.following?<div className="lcRide" data-testid="city-bus-status" data-onboard={bus.onboard}
      data-waiting={bus.waiting} data-stop={bus.stop} data-moving={bus.moving} data-second={bus.second}>
      <strong><BusFront size={15}/>{bus.action}</strong>
      <span>{bus.second&&'Рейс 2 · '}В салоне {bus.onboard}/8
        {bus.free!==undefined?' · Свободно '+bus.free:!bus.moving&&bus.waiting>0?' · Ждут '+bus.waiting:''}
      </span>
    </div>:<button className="lcFollow" data-testid="city-follow-bus" onClick={()=>control.current?.followBus()}>
      <BusFront size={16}/>К автобусу
    </button>)}
    {observing&&life&&!life.tracking&&<button className="lcFollow lrCenter" data-testid="life-center" onClick={()=>control.current?.recenter()}>
      <LocateFixed size={16}/>К жителю
    </button>}
    <div className="lcCamera" role="group" aria-label="Камера города">
      <button onClick={()=>control.current?.zoom(1/1.14)} data-testid="city-zoom-out" title="Отдалить" aria-label="Отдалить"><Minus size={17}/></button>
      <button onClick={()=>control.current?.zoom(1.14)} data-testid="city-zoom-in" title="Приблизить" aria-label="Приблизить"><Plus size={17}/></button>
      {!observing&&<button onClick={()=>control.current?.reset()} data-testid="city-reset-view" title="Исходный ракурс" aria-label="Исходный ракурс"><Scan size={17}/></button>}
      <button onClick={expand} title={label} aria-label={label} aria-pressed={expanded} data-testid="city-expand">{expanded?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
    </div>
    {expanded&&!bus&&!path&&<div className="lcHint">
      <span>ЛКМ — двигать карту · Зажми колёсико для поворота</span>
      <span>Один палец — двигать карту · Два — поворачивать и менять масштаб</span>
    </div>}
  </div>
  {tour&&!expanded&&!observing&&<nav className="lcSights" aria-label="Виды города">
    {sights.map(([id,text,Icon])=><button type="button" key={id} aria-label={cityViews[id][0]}
      aria-pressed={!building&&district===id} onClick={()=>control.current?.visit(id,true)}><Icon size={20}/>{text}</button>)}
  </nav>}
  {!observing&&children}
  </div>
  {observing&&<Residents info={life} tone={tone} compact={expanded} next={()=>control.current?.nextResident()}
    speed={rate=>control.current?.setRate(rate)} invite={i=>control.current?.invite(i)}
    guest={()=>control.current?.followGuest()} stop={i=>control.current?.lookAtStop(i)}/>}
  </>
}

function colour(code:string){
  return code.split(/("[^"\n]*"|'[^'\n]*'|#[^\n]*|\b(?:print|if|else|for|in|range|def|return|min|assert|board|after_stop|\d+)\b)/g).map((part,i)=>{
    if(i%2===0)return part
    const name=part.startsWith('#')?'comment':/^["']/.test(part)?'string':/^\d/.test(part)?'number':
      /^(print|range|min|board|after_stop)$/.test(part)?'function':'keyword'
    return <span className={'lc-'+name} key={i}>{part}</span>
  })
}

// The editable layer remains a native textarea for selection, IME and touch.
function Editor({value,change,run,reset,stage}:{value:string,change:(v:string)=>void,run:()=>void,reset:()=>void,stage:number}){
  const ink=useRef<HTMLPreElement>(null)
  function keyboard(e:KeyboardEvent<HTMLTextAreaElement>){
    if(e.nativeEvent.isComposing)return
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();run();return}
    if(e.key!=='Enter'&&(e.key!=='Tab'||e.shiftKey))return
    e.preventDefault()
    const field=e.currentTarget
    const pos=field.selectionStart,line=value.slice(0,pos).split('\n').at(-1)??''
    const insert=e.key==='Tab'?'    ':'\n'+(line.match(/^ */)?.[0]??'')+(line.trimEnd().endsWith(':')?'    ':'')
    if(value.length+insert.length-field.selectionEnd+pos>1500)return
    field.setRangeText(insert,pos,field.selectionEnd,'end')
    change(field.value)
  }
  return <div className="lcEditor">
    <div><Code2 size={16}/>{files[stage]}.py<button type="button" aria-label="Вернуть исходный код" title="Вернуть исходный код" onClick={reset} data-testid="legacy-reset"><RotateCcw size={15}/>Сбросить</button></div>
    <div className="lcInput">
      <pre aria-hidden="true" ref={ink}>{value.split('\n').map((line,i)=>
        <span className="lcLine" key={i} data-line={i+1}>{line?colour(line):'\u200b'}</span>)}</pre>
      <textarea data-testid="legacy-code" aria-label="Код Python" value={value} onKeyDown={keyboard}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} wrap="soft" maxLength={1500}
        onChange={e=>change(e.target.value)}
        onScroll={e=>{
          const el=e.currentTarget
          if(ink.current)ink.current.style.transform='translateY('+-el.scrollTop+'px)'
        }}/>
    </div>
  </div>
}

export default function CityGame({seed,tone,explore,level,finish,profile,close,backLabel,demoRide,journalKey,confirmedLog,residents=false}:GameProps){
  const dialog=useRef<HTMLDialogElement>(null)
  const [stage,setStage]=useState(level)
  const story=tone===14?undefined:stories[tone-1]
  const [tour,setTour]=useState(false)
  const [observing,observe]=useState(residents)
  const [sketch,project]=useState<string>()
  const [solved,mark]=useState(false)
  const [checking,check]=useState(false)
  const [drafts]=useState(()=>missions.map(m=>m.initial))
  const [code,setCode]=useState(drafts[stage]??'')
  const [result,respond]=useState<MissionResult>()
  const [replay,showLights]=useState(0)
  const [trip,showTrip]=useState(0)
  const [expanded,enlarge]=useState(false)
  const [hint,reveal]=useState(false)
  const [stamp,flash]=useState(0)
  const docs=useRef<HTMLDetailsElement>(null)
  const done=stage===missions.length
  const current=missions[stage]
  const back=backLabel??(profile?'В профиль':'К планете')
  const latest=useRef(close)
  latest.current=close
  const exit=()=>{
    if(history.state?.aurora)history.back()
    else latest.current()
  }
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    el.querySelector('h1')?.focus({preventScroll:true})
    if(!history.state?.aurora)history.pushState({...history.state,aurora:true},'')
    const previous=()=>latest.current()
    window.addEventListener('popstate',previous)
    return ()=>{
      window.removeEventListener('popstate',previous)
      el.close()
    }
  },[])
  useLayoutEffect(()=>{dialog.current!.scrollTop=0},[stage,expanded,tour,solved,observing])
  useEffect(()=>{
    if(!stamp)return
    if(result?.ok&&stage>=4){
      // Bring the animated result back into view on small screens.
      dialog.current!.scrollTop=0
      return
    }
    const action=dialog.current?.querySelector('.lcRun')
    if(action&&action.getBoundingClientRect().bottom>innerHeight-16)action.scrollIntoView({block:'end'})
    else if(action&&dialog.current&&dialog.current.scrollHeight<=innerHeight+30)dialog.current.scrollTop=0
  },[stamp])
  function choose(i:number){
    if(checking||i===stage)return
    project(undefined);mark(!!story&&!!demoRide&&i<10);setStage(i);respond(undefined);setCode(drafts[i]??'');showLights(0);showTrip(0);reveal(false)
  }
  function change(text:string){drafts[stage]=text;setCode(text);respond(undefined)}
  async function verify(answers:string[],ownText?:string){
    check(true)
    try{await finish(stage+1,answers,ownText)}
    finally{check(false)}
  }
  async function run(){
    if(checking||result?.ok)return
    if(docs.current)docs.current.open=false
    const outcome=runMission(stage,code)
    if(outcome.ok){
      try{await verify([code])}
      catch(e){
        respond({ok:false,output:'',message:e instanceof Error?e.message:'Повтори проверку кода.'})
        flash(n=>n+1)
        return
      }
    }
    respond(outcome)
    flash(n=>n+1)
    if(outcome.ok&&stage===missions.length-1)setStage(missions.length)
  }
  const initial=useMemo(()=>story||done?{ok:true,output:'',message:''}:runMission(stage,current.initial),[stage,current,done,story])
  const reading=result??initial
  return <dialog ref={dialog} className={story?tour&&!observing?'lcGame lcExplore':'lcGame lcQuest':'lcGame'} aria-labelledby="lc-title" data-testid="legacy-game"
    data-mode={story?tour?'explore':'quest':'python'} data-level={level} data-observing={observing}
    onCancel={e=>{e.preventDefault();if(expanded)enlarge(false);else if(observing)observe(false);else exit()}} onKeyDown={e=>e.stopPropagation()}>
    <div className="lcWrap">
      <div className="lcTop">
        <button type="button" onClick={exit} aria-label={back} data-testid="legacy-back"><ArrowLeft size={20}/><span>{back}</span></button>
        <h1 id="lc-title" tabIndex={-1}>{story&&<PlanetStill tone={tone}/>}{explore||story?.name||'Спасение легаси'}</h1>
        <div className="lcViews">
          <button type="button" className="lcPeople" data-testid={observing?'life-exit':'city-life'} onClick={()=>observe(!observing)}>
            {observing?<><ArrowLeft size={17}/>{tour?'К обзору':'К заданиям'}</>:<><Users size={17}/>Жители</>}
          </button>
          {!observing&&(story?<button type="button" className="lcLights" data-testid="quest-tour" aria-label={tour?'Вернуться к заданиям':'Осмотреть город'}
            onClick={()=>setTour(!tour)}>{tour?<Code2 size={19}/>:<Building2 size={19}/>}<span>{tour?'К заданиям':'Весь город'}</span></button>:<span><Code2 size={17}/> Python</span>)}
        </div>
      </div>
      <div className="lcLayout">
        <Scene seed={seed} tone={tone} stage={story?10:stage} step={stage} solved={solved} tour={tour} sketch={sketch} work={story?stage+Number(solved):undefined} reading={reading} replay={replay} trip={trip} expanded={expanded} expand={()=>enlarge(!expanded)} observing={observing}>
          {tour&&!expanded&&<button className="lcReplay qRelight qTourLights" onClick={()=>showLights(n=>n+1)}><Sparkles size={16}/>Зажечь огни города заново</button>}
          {!tour&&<div className="lcTrail" role="group" aria-label="Задания города">
            <div className="lcChapter" data-current={stage<4}>{story?'Знакомство':'Вернуть свет'}</div>
            <div className="lcChapter" data-current={stage>=4}>{story?'Практика':'Ночной рейс'}</div>
            {(story?.steps??missions).map((m,i)=>{
              const unlocked=i<=level
              return <button type="button" key={m.title} disabled={checking||!unlocked} onClick={()=>choose(i)} title={m.title}
                className={i<level?'repaired':''} data-testid={'legacy-step-'+i}
                aria-label={(i+1)+'. '+m.title+(i<level?', выполнено':!unlocked?', закрыто':'')} aria-current={i===stage?'step':undefined}>
                <span>{i+1}</span>
              </button>
            })}
          </div>}
        </Scene>
        {story?<div className="qHolder" hidden={tour||observing}>
          <Desk key={stage} story={story} stage={stage} level={level} solved={solved} journalKey={journalKey} confirmedLog={confirmedLog} checking={checking}
            demo={demoRide} choose={choose} project={project} onSolved={async(answers,text)=>{await verify(answers,text);mark(true)}}/>
        </div>:done?<section className="lcPanel lcWon" data-testid="legacy-complete">
          <div className="lcMedal"><Trophy size={36}/></div>
          <div className="lcEyebrow">{demoRide?'Демонстрация · Python':missions.length+' из '+missions.length+' заданий'}</div>
          <h2>{demoRide?'Ночной рейс':'Первый рабочий проект'}</h2>
          <p>{!demoRide&&'Ты вернул свет в Аврору и запустил ночной автобус. '}Первым рейсом до университета доедут восемь студентов. За двумя оставшимися автобус вернётся в парк.</p>
          <button type="button" className="lcRun" data-testid="legacy-replay-bus" onClick={()=>{showTrip(n=>n+1);enlarge(true)}}>
            <BusFront size={19}/>Смотреть рейс
          </button>
          <button type="button" className="lcReplay" data-testid="legacy-replay-lights" onClick={()=>{showLights(n=>n+1);dialog.current!.scrollTop=0}}>
            <Sparkles size={17}/>Зажечь огни ещё раз
          </button>
          <button type="button" className="lcReplay" onClick={()=>{drafts.splice(0,drafts.length,...missions.map(m=>m.initial));choose(0)}}>
            <RotateCcw size={16}/>Пройти ещё раз</button>
          {result?.bus?.loads&&<details className="lcDocs">
            <summary><Route size={17}/>Отчёт первого рейса<ChevronDown size={16}/></summary>
            <dl className="lcReport">
              <dt>Вокзал</dt><dd>В салоне {result.bus.loads[0]} из 8</dd>
              <dt>Мэрия</dt><dd>В салоне {result.bus.loads[1]} из 8</dd>
              <dt>Парк</dt><dd>В салоне {result.bus.loads[2]} из 8</dd>
              <dt>Университет</dt><dd>Вышли {result.bus.onboard}</dd>
              <dt>Ждут в парке</dt><dd>{result.bus.left}</dd>
            </dl>
          </details>}
        </section>:<section className="lcPanel" key={stage}>
          {level>stage&&level<missions.length&&!result?.ok&&<button type="button" className="lcReplay" onClick={()=>choose(level)}>Продолжить с задания {level+1}<ArrowRight size={16}/></button>}
          <div className="lcEyebrow">Задание {stage+1} из {missions.length}</div>
          <h2>{current.title}</h2>
          <p>{current.task}</p>
          <details className="lcDocs" data-testid="legacy-docs" ref={docs}>
            <summary><BookOpen size={17}/>Справка по Python<ChevronDown size={16}/></summary>
            <p>{current.docs}</p>
            <pre>{colour(current.example)}</pre>
            <button type="button" onClick={()=>reveal(!hint)} aria-expanded={hint}><Lightbulb size={15}/>{hint?'Скрыть подсказку':'Дай подсказку'}</button>
            {hint&&<p>{current.hint}</p>}
          </details>
          {confirmedLog&&<small>Сервер проверит код без сохранения. Не указывай личные данные и пароли.</small>}
          <div inert={checking}><Editor stage={stage} value={code} change={change} run={run} reset={()=>change(current.initial)}/></div>
          {result&&<div role="status" key={stamp} className={'lcFeedback '+(result.ok?'good':'oops')} data-testid="legacy-output">
            <div>{result.ok?<Check size={18}/>:<Lightbulb size={18}/>}{result.message}</div>
            {result.output&&<details><summary>Вывод программы</summary><pre>{result.output}</pre></details>}
          </div>}
          {result?.ok?<button type="button" className="lcRun" data-testid="legacy-next" onClick={()=>choose(stage+1)}>
            {stage===3?'Перейти к ночному рейсу':'Следующее задание'}<ArrowRight size={18}/>
          </button>:<button type="button" className="lcRun" data-testid="legacy-run" disabled={checking} onClick={run} title="Ctrl + Enter">
            <Play size={16} fill="currentColor"/>{checking?'Проверяем…':'Запустить код'}
          </button>}
          {level===missions.length&&<button type="button" className="lcReplay" onClick={()=>choose(level)}>К восстановленному городу</button>}
        </section>}
      </div>
    </div>
  </dialog>
}
