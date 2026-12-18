import {useEffect,useState,type ReactNode} from 'react'
import {ArrowLeft,BriefcaseBusiness,Download,Type} from 'lucide-react'
import App from './App'
import {Access,Logo,Sheet,useAccess} from './GalleryUI'
import {partnerId,type Partner} from './demoStudent'
import {remember,request,session} from './cabinetClient'
import {restore} from './api'
import {getStudentId,selectStudent} from './StudentStorage'
import {initGuest} from './guestProfile'
import {authenticate,enter,forget,isUnauthorized,logout,registered,resumeStudent,student,type Mode} from './studentSession'
import StudentAuth from './StudentAuth'
import './StudentEntry.css'

type OldCabinet={minor:boolean,guardian:boolean,locked?:boolean}

const params=new URLSearchParams(location.search)
const appClient=['windows','linux'].includes(params.get('desktop')??'')||['android','ios'].includes(params.get('mobile')??'')

function entry():Mode|'guest'{
  if(location.hash==='#login'||location.hash==='#attend'||location.hash.startsWith('#attend='))return 'login'
  return location.hash==='#register'?'register':'guest'
}
function AuthPage({mode,link,back}:{mode:Mode,link?:OldCabinet,back?:boolean}){
  const [legacy,setLegacy]=useState(false)
  const [busy,work]=useState(false)
  const [error,warn]=useState('')
  const [partner,setPartner]=useState<string>()
  const {access,toggle}=useAccess()
  const [settings,show]=useState(false)
  const [draft]=useState(restore)
  const minor=link?.minor??(draft.journey?.plan.portrait?.minor||draft.person.minor||undefined)
  useEffect(()=>{
    setLegacy(false)
    warn('')
    document.title=mode==='register'?'Пульс · Регистрация':'Пульс · Вход'
    window.scrollTo(0,0)
    if(partnerId)request<{partners:Partner[]}>('/partners','').then(({partners})=>{
      setPartner(partners.find(p=>p.id===partnerId)?.name)
    }).catch(()=>{})
  },[mode])
  return <div className="shell gallery welcome studentWelcome">
    <header className="gHeader">
      <div className="welcomeBrand"><Logo/><span>Карьерный навигатор</span></div>
      <div className="gToolbar">
        {back&&<a className="authEmployer guestReturn" href="#guest" data-testid="guest-return" aria-label="К опросу" title="К опросу"><ArrowLeft size={18}/><span>К опросу</span></a>}
        <a className="authEmployer" href="/hr"><BriefcaseBusiness size={18}/>Работодателям</a>
        <button type="button" className="gRound" aria-label="Доступность" onClick={()=>show(true)}><Type size={20}/></button>
      </div>
      {!appClient&&<a className="authDownload" data-testid="auth-download" href="/download/" target="_blank" rel="noopener noreferrer"
        title="Скачать Пульс для Android, Linux или Windows в новой вкладке">
        <Download size={18} aria-hidden="true"/>Скачать приложение
      </a>}
    </header>
    <main className="gMain">
      {legacy&&mode==='login'?<section className="studentAuth authCompact oldCabinet"><div className="authPanel">
        <h1>Старый ключ</h1>
        <p>Введи ключ от своего кабинета. Затем создай логин и пароль, чтобы продолжить обучение с сохранённой картой.</p>
        <form method="post" onSubmit={async e=>{
          e.preventDefault()
          if(busy)return
          const value=String(new FormData(e.currentTarget).get('legacy')??'').trim()
          work(true);warn('')
          try{
            if(registered(value))throw Error('Используй логин и пароль.')
            await request('/me',value)
            remember(value);enter('#register')
          }catch(e){work(false);warn(e instanceof Error&&e.name==='Error'?e.message:'Не удалось открыть кабинет.')}
        }}>
          <label className="authField">Ключ доступа<input name="legacy" type="password" autoComplete="off" required maxLength={256} data-testid="legacy-key"/></label>
          {error&&<p role="alert">{error}</p>}
          <button type="submit" className="gPrimary" disabled={busy} data-testid="legacy-enter">Проверить ключ</button>
          <button type="button" className="gText" disabled={busy} onClick={()=>setLegacy(false)}>Вернуться ко входу по логину</button>
        </form></div></section>:<StudentAuth initialMode={mode} partner={partner} minor={minor} guardian={link?.guardian}
        linking={!!link} onCancelLink={()=>{forget();enter('#login')}}
        onModeChange={next=>{location.hash=next}}
        onSubmit={(action,name,password,guardian,child)=>authenticate(action,name,password,guardian,child,link?session():'')}
        onLegacy={()=>setLegacy(true)}/>}
    </main>
    {settings&&<Sheet title="Доступность" close={()=>show(false)}><Access access={access} toggle={toggle}/></Sheet>}
  </div>
}
export default function StudentEntry({children}:{children?:ReactNode}){
  const [mode,show]=useState(entry)
  const [link,setLink]=useState<OldCabinet>()
  const standalone=children===undefined
  const [ready,setReady]=useState(false)
  const [error,warn]=useState(false)
  useEffect(()=>{
    const sync=()=>show(entry())
    const restored=(e:PageTransitionEvent)=>{if(e.persisted)location.reload()}
    window.addEventListener('hashchange',sync)
    window.addEventListener('pageshow',restored)
    return ()=>{window.removeEventListener('hashchange',sync);window.removeEventListener('pageshow',restored)}
  },[])
  useEffect(()=>{
    const token=session()
    let live=true
    if(!token){
      if(getStudentId())selectStudent()
      if(!standalone)setReady(true)
      else void initGuest().then(()=>{if(live)setReady(true)}).catch(()=>{if(live)warn(true)})
      return ()=>{live=false}
    }
    // A legacy cabinet can only be migrated. It never grants access to the interview.
    const resume=registered(token)?resumeStudent(token):request<OldCabinet>('/me',token).then(old=>{
      if(live)setLink({minor:old.minor,guardian:old.guardian,locked:old.locked})
    })
    resume.then(()=>{if(live)setReady(true)}).catch(e=>{
      if(!live)return
      if(isUnauthorized(e)){forget();enter('#login')}
      else warn(true)
    })
    return ()=>{live=false}
  },[standalone])
  if(error&&!session()&&standalone){
    if(mode!=='guest')return <AuthPage mode={mode} back/>
    return <main className="studentWait" role="status"><Logo/><p>Не удалось открыть опрос. Проверь подключение.</p>
      <button className="gPrimary" onClick={()=>location.reload()}>Повторить</button>
      <a className="gText" href="#login">Войти в аккаунт</a></main>
  }
  if(!ready)return <main className="studentWait" role="status"><Logo/>{error?<><p>Не удалось открыть кабинет. Проверь подключение.</p>
    <button className="gPrimary" onClick={()=>location.reload()}>Повторить</button>
    <button className="gText" onClick={()=>void logout(session()).catch(()=>{forget();enter('#login')})}><ArrowLeft size={17}/>Выйти на этом устройстве</button></>:<p>Открываем Пульс…</p>}</main>
  if(link?.locked)return <Suspended/>
  if(!registered()){
    if(standalone&&!link&&mode==='guest')return <App/>
    return <AuthPage mode={link||mode==='guest'?'register':mode} link={link} back={standalone&&!link}/>
  }
  if(!student)return <Suspended/>
  return children??<App/>
}

// Do not mount the guest journey while a student's consent is suspended.
function Suspended(){
  const [agree,allow]=useState(false)
  const [busy,work]=useState(false)
  const [error,warn]=useState('')
  const [remove,confirm]=useState(false)
  async function act(action:'resume'|'logout'|'remove'){
    work(true)
    try{
      if(action==='logout')await logout(session())
      else if(action==='remove'){
        await request('/me',session(),undefined,'DELETE')
        forget();enter('#login')
      }else{
        await request('/guardian',session(),{agree})
        enter()
      }
    }catch(e){
      if(isUnauthorized(e)){forget();enter('#login')}
      else{warn('Не удалось связаться с кабинетом. Попробуй ещё раз.');work(false)}
    }
  }
  return <main className="studentWait"><Logo/><h1>Кабинет приостановлен</h1>
    <label className="cbConsent"><input type="checkbox" checked={agree} onChange={()=>allow(!agree)}/>Я законный представитель и разрешаю хранение карты в этом кабинете.</label>
    <button className="gPrimary" disabled={!agree||busy} onClick={()=>void act('resume')}>Возобновить доступ</button>
    <button className="gText" disabled={busy} onClick={()=>void act('logout')}>Выйти</button>
    <button className="cbDanger" disabled={busy} onClick={()=>confirm(!remove)}>{remove?'Отмена':'Удалить кабинет'}</button>
    {remove&&<button className="cbDanger" disabled={busy} onClick={()=>void act('remove')}>Удалить все сохранения навсегда</button>}
    {error&&<p role="alert">{error}</p>}</main>
}
