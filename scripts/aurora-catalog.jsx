import {createRoot} from 'react-dom/client'
import {useEffect,useRef,useState} from 'react'
import {ArrowRight,ArrowLeft,Search,BusFront,Gamepad2,Building2,CheckCircle2,ChevronDown,X,Orbit,Users} from 'lucide-react'
import CityGame from '../frontend/src/CityGame'
import {PlanetStill,planetColor} from '../frontend/src/PlanetPalette'
import {PlanetOwner} from '../frontend/src/PlanetIdentity'
import roles from '../docs/aurora-missions.json'
import '@fontsource-variable/onest'
import './aurora-catalog.css'

const seed='ab20086a60aa98c2db241cf881a48283'
const key=id=>'pulse.aurora.workshop.progress'+(id===14?'':'.'+id)
const read=id=>{try{const n=Number(localStorage.getItem(key(id)));return Number.isInteger(n)&&n>=0&&n<=10?n:0}catch{return 0}}
const fromHash=()=>roles.find(r=>r.id===Number(location.hash.slice(1)))?.id??14
const lower=s=>s.toLowerCase().replaceAll('ё','е')
const pad=n=>String(n).padStart(2,'0')

function Guide(){
 const [id,select]=useState(fromHash)
 const role=roles.find(r=>r.id===id)
 const [filter,search]=useState('')
 const [playing,play]=useState(()=>document.body.hasAttribute('data-residents')?{mode:'show',level:10,residents:true}:null)
 const [progress,save]=useState(()=>read(id))
 const [drawer,open]=useState(false)
 const article=useRef(null)
 const rows=roles.filter(r=>lower([r.name,r.title,r.story,r.reward,...r.steps.flat()].join(' ')).includes(lower(filter.trim())))
 const python=id===14
 function change(n){
   if(id!==n)history.replaceState(null,'','#'+n)
   select(n)
   save(read(n))
   open(false)
   article.current.scrollTop=0
 }
 useEffect(()=>{
   if(!filter)document.querySelector('.professions [aria-current]')?.scrollIntoView({block:'nearest'})
 },[id,drawer,filter])
 function launch(mode,level){
   play({mode,level})
 }
 function pass(level){
   if(!playing||playing.mode==='show')return
   if(playing.mode==='study'){
     const best=Math.max(progress,level)
     save(best)
     try{localStorage.setItem(key(id),String(best))}catch{}
   }
   play({...playing,level:Math.max(level,playing.level)})
 }
 return <PlanetOwner.Provider value={seed}>
   <div className="workshop" style={{'--sky':planetColor(id)}}>
    <button className="picker" onClick={()=>open(!drawer)} aria-expanded={drawer}>
      <Orbit size={21}/><span>Профессии · 36</span><ChevronDown size={17}/>
    </button>
    <aside className={drawer?'shown':''}>
     <div className="workTitle"><Orbit size={31}/><div>Пульс <span>Аврора</span></div>
     <button className="dismiss" aria-label="Закрыть список" onClick={()=>open(false)}><X/></button></div>
     <div className="workSub">36 профессий · 360 заданий</div>
     <label className="find"><Search size={17}/><input aria-label="Профессия или навык" type="search" placeholder="Профессия или навык" value={filter}
        onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&rows.length)change(rows[0].id);if(e.key==='Escape')search('')}}/></label>
     <nav className="professions" aria-label="Профессии">{rows.map(r=>
       <button key={r.id} aria-current={r.id===id?'page':undefined} onClick={()=>change(r.id)}>
        <span style={{color:planetColor(r.id)}}>{pad(r.id)}</span>{r.name}{(r.id===id?progress:read(r.id))===10&&<CheckCircle2 size={17}/>}
       </button>)}
       {!rows.length&&<p>Совпадений нет. <button onClick={()=>search('')}>Все профессии</button></p>}
     </nav>
    </aside>
    <main ref={article} className="guide">
     <article>
      <header className="cover">
       <div className="coverText"><div className="kicker">{pad(id)} / 36 · {python?'Практика Python':'Городской маршрут'}</div>
        <h1>{role.name}</h1>
        <h2>{role.title}</h2><p>{role.story}</p>
       </div>
       <PlanetStill tone={id} turning/>
       <div className="actions"><button className="solid" onClick={()=>launch('study',progress)}><Gamepad2 size={19}/>{progress===0?'Начать игру':progress===10?'Мой город':'Продолжить · '+(progress+1)}</button>
          {python?<><button onClick={()=>launch('show',10)}><BusFront size={17}/>Смотреть рейс</button>
          <button onClick={()=>launch('next',4)}>С задания 5 <ArrowRight size={16}/></button></>:
          <button onClick={()=>launch('show',10)}><Building2 size={17}/>Посмотреть финал</button>}
          <button onClick={()=>play({mode:'show',level:10,residents:true})}><Users size={17}/>Жители</button>
       </div>
      </header>
      <div className="takeaway"><CheckCircle2 size={20}/><div><strong>Идея для портфолио</strong>{role.reward}</div></div>
      <div className="line"><h2>Маршрут из 10 шагов</h2><span>Пройдено {progress} из 10</span></div>
      <ol className="missions">{role.steps.map(([title,task,scene,skill],i)=>
       <li key={i}><b>{i<progress?'✓':pad(i+1)}</b><div><h3>{title}</h3><p>{task}</p>
       <div className="effect"><ArrowRight size={15}/><span>{scene}</span></div>
       <div className="learn">Навык <span>{skill}</span></div></div></li>)}</ol>
       <footer className="paging"><button onClick={()=>change(id===1?36:id-1)}><ArrowLeft size={17}/>Назад</button>
        <button onClick={()=>change(id%36+1)}>Следующая профессия<ArrowRight size={17}/></button></footer>
     </article>
    </main>
   </div>
   {playing&&<CityGame seed={seed} tone={id} explore={python?undefined:role.name} level={playing.level} demoRide={playing.mode==='show'} residents={playing.residents}
     journalKey={key(id)+'.log'} profile={false} close={()=>play(null)} finish={pass} backLabel="К списку"/>}
 </PlanetOwner.Provider>
}
createRoot(document.getElementById('root')).render(<Guide/>)
