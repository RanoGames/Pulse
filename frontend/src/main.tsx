import {demoStudent,demoReady} from './demoStudent'
import './siteVisits'
import {createRoot} from 'react-dom/client'
import '@fontsource-variable/onest'
import App from './App'
import StudentEntry from './StudentEntry'
import {request} from './cabinetClient'
import {embeddedStudent} from './StudentStorage'
import './styles.css'
import './career.css'
import UxStudy from './UxStudy'
import Embedded from './Embedded'
import {HRPanel} from './Cabinet'
import './Mentor.css'
import './gallery.css'
import './road.css'
import './monument.css'
import './clarity.css'
import './onboarding-fixes.css'
import './Welcome.css'
import './Insight.css'
import './Focus.css'
import './Orbit.css'
import './PhoneNav.css'
import './ChatPanel.css'
import './LiquidGlass.css'
import {lazy,Suspense,useEffect,useState} from 'react'

const MiniApp=lazy(()=>import('./MiniApp'))
const Method=lazy(()=>import('./Method'))

function DemoEntry(){
  const [allowed,setAllowed]=useState<boolean>()
  useEffect(()=>{
    // The local expiry is only a hint. The server verifies the signed HR pass.
    if(!demoReady()){setAllowed(false);return}
    request<{partners:unknown[]}>('/partners','').then(r=>setAllowed(!r.partners.length)).catch(()=>setAllowed(false))
  },[])
  if(allowed===undefined)return <p role="status">Проверяем доступ…</p>
  if(allowed)return <App/>
  return <main className="demoExpired"><h1>Нужна новая тестовая анкета</h1>
    <p>Войди с тестовым ключом и нажми «Добавить тестового студента».</p>
    <a href="/hr">К кабинету работодателя</a></main>
}

function Page(){
  const params=new URLSearchParams(location.search)
  if(demoStudent)return <DemoEntry/>
  if(/^\/(?:hr|admin)\/?$/.test(location.pathname))return <HRPanel/>
  if(/^\/tg\/?$/.test(location.pathname))return <MiniApp/>
  if(/^\/method\/?$/.test(location.pathname))return <Method/>
  // Keep credentials out of third-party frames. A direct visit still requires sign-in.
  if(embeddedStudent)return <main className="demoExpired"><h1>Пульс</h1>
    <p>Открой сайт в новой вкладке, чтобы войти или создать аккаунт.</p>
    <a href="/" target="_blank" rel="noopener noreferrer">Открыть Пульс</a></main>
  if(location.pathname==='/embed')return <StudentEntry><Embedded/></StudentEntry>
  if(params.get('study')==='1')return <StudentEntry><UxStudy renderAssistant={onChoice=><App embedded onChoice={onChoice}/>}/></StudentEntry>
  if(params.get('assistant')==='1')return <StudentEntry><App embedded/></StudentEntry>
  return <StudentEntry/>
}
createRoot(document.getElementById('root')!).render(<Suspense fallback={<p role="status">Загружаем…</p>}><Page/></Suspense>)
