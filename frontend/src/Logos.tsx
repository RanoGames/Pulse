import {createRoot} from 'react-dom/client'
import {useEffect,useState} from 'react'
import {ArrowUpRight,Check,Download,Menu,Orbit,Sparkles,UserRound} from 'lucide-react'
import '@fontsource-variable/onest'
import {brands} from './brand'
import './Logos.css'

function Gallery(){
  const [selected,choose]=useState(()=>location.hash.slice(1))
  const brand=brands.find(b=>b.id===selected)??brands[0]
  const src='/brand/'+brand.id+'.svg'
  const demo='/design?screen=plan&device=phone&role=designer&done=7&multi=python&section=profile&logo='+brand.id
  useEffect(()=>{
    document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href=src
    history.replaceState(null,'','#'+brand.id)
  },[brand])
  const wordmark=<div className="wordmark"><img key={brand.id} src={src} alt=""/>Пульс</div>
  return <main>
    <header>
      <div>
        <div className="eyebrow"><span/>Пульс для студентов</div>
        <h1>Планета «Пульса»</h1>
      </div>
      <section className="actions">
        <a href={src} download={'pulse-'+brand.id+'.svg'}><Download size={18}/>Скачать SVG</a>
        {location.hostname==='127.0.0.1'&&<a href={demo}>В приложении <ArrowUpRight size={19}/></a>}
      </section>
    </header>
    <div className="options" role="group" aria-label="Выбери логотип">
      {brands.map((b,i)=><button type="button" className="sample" key={b.id} aria-pressed={b===brand}
        title={b.summary} onClick={()=>choose(b.id)} data-logo={b.id}>
        <div className="number">0{i+1}</div><span className="chosen">{b===brand&&<Check size={16}/>}</span>
        <img src={'/brand/'+b.id+'.svg'} alt={b.summary}/>
        <strong>{b.name}</strong>
      </button>)}
    </div>
    <section className="examples" aria-label="Примеры использования">
      <div className="product">
        <div className="appbar">
          {wordmark}
          <div className="nav"><Orbit/>Обучение<Sparkles/>ИИ<UserRound/>Профиль</div>
          <Menu className="menu" size={21}/>
        </div>
        <div className="sizes">
          {[64,36,24,16].map(size=><div key={size}><div className="slot"><img width={size} height={size} src={src} alt=""/></div>{size} px</div>)}
        </div>
      </div>
      <div className="dark">
        <i/><i/><i/>
        <div className="lockup">{wordmark}</div>
      </div>
    </section>
  </main>
}
createRoot(document.getElementById('root')!).render(<Gallery/>)
