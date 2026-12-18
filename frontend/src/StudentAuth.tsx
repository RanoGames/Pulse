import {useEffect,useId,useState,type FormEvent} from 'react'
import {ArrowRight,Eye,EyeOff,KeyRound,LoaderCircle} from 'lucide-react'
import {Planet} from './Planet'
import './StudentAuth.css'

type Mode='register'|'login'
type Props={
  initialMode?:Mode, compact?:boolean, linking?:boolean, minor?:boolean, guardian?:boolean, partner?:string
  onSubmit:(mode:Mode,login:string,password:string,guardian:boolean,minor:boolean)=>Promise<void>
  onLegacy?:()=>void, onModeChange?:(mode:Mode)=>void, onCancelLink?:()=>void
}
type Problem={field?:'login'|'password'|'consent'|'guardian',message:string}
const username=/^[а-яёА-ЯЁa-zA-Z0-9._-]{3,32}$/

export default function StudentAuth({initialMode='register',compact,linking,minor,guardian,partner,onSubmit,onLegacy,onModeChange,onCancelLink}:Props){
  const id=useId()
  const [selected,select]=useState<Mode>(initialMode)
  const [visible,reveal]=useState(false)
  const [busy,working]=useState(false)
  const [problem,warn]=useState<Problem>()
  const mode=linking?'register':onModeChange?initialMode:selected
  const registering=mode==='register'
  const needGuardian=registering&&minor&&!guardian
  const Heading=compact?'h2':'h1'
  useEffect(()=>{
    reveal(false)
    warn(undefined)
  },[mode])
  const changeMode=()=> (onModeChange??select)(registering?'login':'register')
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy)return
    const form=event.currentTarget
    const values=new FormData(form)
    const login=String(values.get('login')??'')
    const password=String(values.get('password')??'')
    const invalid=(field:Problem['field'],message:string)=>{
      warn({field,message})
      if(field)form.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.focus()
    }
    if(!username.test(login))return invalid('login','Введи от 3 до 32 символов. Подойдут русские или латинские буквы, цифры, точка, дефис и подчёркивание.')
    const length=[...password].length
    if(length<8||length>128||!password.trim())return invalid('password','Введи от 8 до 128 символов. Пароль не может состоять только из пробелов.')
    if(registering&&!values.has('consent'))return invalid('consent','Подтверди согласие на сохранение карты и прогресса.')
    if(needGuardian&&!values.has('guardian'))return invalid('guardian','Для создания аккаунта нужно согласие законного представителя.')
    working(true)
    warn(undefined)
    try{
      const byParent=values.get('consent')==='guardian'
      const child=minor??byParent
      await onSubmit(mode,login,password,Boolean(child&&(guardian||byParent||values.has('guardian'))),child)
    }catch(error){
      warn({message:error instanceof Error&&/[а-яё]/i.test(error.message)?error.message:'Не удалось связаться с Пульсом. Попробуй ещё раз.'})
    }finally{working(false)}
  }
  function validation(field:Problem['field']){
    return problem?.field===field?{'aria-invalid':true,'aria-describedby':id+'-error'}:undefined
  }
  return <section className={'studentAuth '+(compact?'authCompact':'authFull')} aria-labelledby={id+'-title'}>
    <div className="authPanel">
      {partner&&<p className="authPartner">{partner}</p>}
      <div className="authTitle">
        <Heading id={id+'-title'}>{linking?'Привяжи логин':registering?<>Создай <span>аккаунт</span></>:<>Войди в <span>Пульс</span></>}</Heading>
        {!compact&&<div className="authMini"><Planet/></div>}
      </div>
      {linking?<p className="authIntro">Карта и прогресс сохранятся. После привязки старый ключ перестанет действовать. Вход будет по логину и паролю.</p>:
        <p className="authIntro">{registering?'Уже есть аккаунт?':'Впервые в Пульсе?'}{' '}
          <button type="button" className="authSwitch" data-testid="auth-switch" onClick={changeMode} disabled={busy}>
            {registering?'Войти':'Зарегистрироваться'}
          </button>
        </p>}
      <form method="post" noValidate onSubmit={submit} aria-busy={busy} onChange={()=>problem&&warn(undefined)}>
        <div className="authField">
          <label htmlFor={id+'-login'}>Логин</label>
          <input required name="login" id={id+'-login'} data-testid="auth-login" autoComplete="username"
            spellCheck={false} autoCorrect="off" autoCapitalize="none" disabled={busy} {...validation('login')}
            placeholder={registering?'3–32 символа':'Введи логин'}/>
        </div>
        <div className="authField">
          <label htmlFor={id+'-password'}>Пароль</label>
          <div className="authPassword">
            <input key={mode} required name="password" id={id+'-password'} data-testid="auth-password"
              autoComplete={registering?'new-password':'current-password'} type={visible?'text':'password'}
              spellCheck={false} autoCorrect="off" autoCapitalize="none" disabled={busy}
              aria-describedby={registering?id+'-hint':undefined} {...validation('password')}
              placeholder={registering?'8–128 символов':'Введи пароль'}/>
            <button type="button" aria-label={visible?'Скрыть пароль':'Показать пароль'} aria-controls={id+'-password'}
              onClick={()=>reveal(!visible)} disabled={busy}>{visible?<EyeOff size={20}/>:<Eye size={20}/>}</button>
          </div>
          {registering&&<small id={id+'-hint'}>Сохрани пароль. Сбросить его пока нельзя.</small>}
        </div>
        {registering&&minor===undefined&&<div role="radiogroup" aria-label="Согласие на сохранение карты и прогресса">
          <label className="authCheck">
            <input type="radio" name="consent" value="adult" required data-testid="auth-consent" disabled={busy} {...validation('consent')}/>
            <span>Мне есть 18 лет. Разрешаю сохранять мою карту и прогресс.</span>
          </label>
          <label className="authCheck">
            <input type="radio" name="consent" value="guardian" required data-testid="auth-guardian" disabled={busy} {...validation('consent')}/>
            <span>Я законный представитель и разрешаю создать аккаунт ученика и сохранять его карту и прогресс.</span>
          </label>
        </div>}
        {registering&&minor!==undefined&&<label className="authCheck">
          <input type="checkbox" name="consent" required data-testid="auth-consent" disabled={busy} {...validation('consent')}/>
          <span>Разрешаю автоматически сохранять карту и прогресс. Пульс хранит до 12 версий карты, пока я не удалю аккаунт.</span>
        </label>}
        {needGuardian&&<label className="authCheck">
          <input type="checkbox" name="guardian" required data-testid="auth-guardian" disabled={busy} {...validation('guardian')}/>
          <span>Я законный представитель и разрешаю создать аккаунт и сохранять карту ученика.</span>
        </label>}
        {problem&&<p role="alert" id={id+'-error'}>{problem.message}</p>}
        <button type="submit" className="gPrimary" data-testid="auth-submit" disabled={busy}>
          {busy?<>{registering?'Сохраняем…':'Входим…'}<LoaderCircle size={19}/></>:
            <>{linking?'Привязать логин':registering?'Создать аккаунт':'Войти'}<ArrowRight size={19}/></>}
        </button>
      </form>
      {!registering&&onLegacy&&<div className="authOptions">
        <button type="button" data-testid="auth-legacy" onClick={onLegacy} disabled={busy}><KeyRound size={16}/>Привязать старый ключ</button>
      </div>}
      {linking&&onCancelLink&&<div className="authOptions">
        <button type="button" onClick={onCancelLink} disabled={busy}>Войти в другой аккаунт</button>
      </div>}
      {!compact&&<p className="authPrivacy">Для статистики Пульс записывает IP-адрес, время и длительность визита. С одного IP доступно 5 запросов к ИИ без сброса. Разбор Git-проектов в лимит не входит.</p>}
    </div>
    {!compact&&<div className="authArt"><Planet orbit/></div>}
  </section>
}
