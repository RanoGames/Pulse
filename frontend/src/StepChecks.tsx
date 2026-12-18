import {useEffect,useId,useRef,useState,useSyncExternalStore} from 'react'
import {BadgeCheck,ChevronDown,ChevronRight,X} from 'lucide-react'
import {request,session} from './cabinetClient'
import {flushMap,registered,student} from './studentSession'
import type {Item} from './api'
import './StepChecks.css'

type Status={verified:Record<string,'quiz'|'partner'>,available:string[]}
type Test={challenge:string,questions:{prompt:string,options:string[]}[]}
type Result={passed:boolean,feedback:string}
type Scope={token:string,track:string,signature:string}
type Snapshot=Scope&{data?:Status,error?:string}
const changed='pulse:step-verified'
const tab=Math.random().toString(36)

function subscribe(notify:()=>void){
  window.addEventListener('pulse:progress-changed',notify)
  return ()=>window.removeEventListener('pulse:progress-changed',notify)
}

// Only the cabinet can confirm a material. Local marks never enter this count.
export function useStepChecks(track:string|undefined,signature:string){
  const login=useSyncExternalStore(subscribe,session)
  const token=track&&registered(login)?login:''
  const [snapshot,set]=useState<Snapshot>()
  const [retry,refresh]=useState(0)
  useEffect(()=>{
    if(!track||!token){set(undefined);return}
    const scope={token,track,signature}
    let revision=0
    async function read(){
      const current=++revision
      const live=()=>current===revision&&token===session()
      try{
        const data=await request<Status>('/step-checks?track='+encodeURIComponent(scope.track),token)
        if(live())set({...scope,data})
      }catch{
        if(live())set({...scope,error:'Не удалось загрузить подтверждения.'})
      }
    }
    const resume=()=>{if(!document.hidden)void read()}
    let bus:BroadcastChannel|undefined
    try{bus=new BroadcastChannel(changed)}catch{/* optional */}
    bus?.addEventListener('message',event=>{
      if(event.data!==tab)window.dispatchEvent(new Event(changed))
    })
    window.addEventListener(changed,read)
    window.addEventListener('pulse:step-sync',read)
    window.addEventListener('pulse:map-saved',read)
    window.addEventListener('online',resume)
    document.addEventListener('visibilitychange',resume)
    void read()
    return ()=>{
      revision++
      bus?.close()
      window.removeEventListener(changed,read)
      window.removeEventListener('pulse:step-sync',read)
      window.removeEventListener('pulse:map-saved',read)
      window.removeEventListener('online',resume)
      document.removeEventListener('visibilitychange',resume)
    }
  },[track,token,signature,retry])
  if(!token||!track)return
  const current=snapshot?.token===token&&snapshot.track===track&&snapshot.signature===signature?snapshot:undefined
  return {token,track,signature,data:current?.data,error:current?.error,reload:()=>refresh(n=>n+1)}
}
type Checks=NonNullable<ReturnType<typeof useStepChecks>>

export function stepVerified(){
  window.dispatchEvent(new Event(changed))
  // Other tabs read their own authenticated state. No results cross accounts.
  try{
    const bus=new BroadcastChannel(changed)
    bus.postMessage(tab)
    bus.close()
  }catch{/* optional */}
}

export function CheckSummary({checks,steps,done}:{checks:Checks,steps:Item[],done:string[]}){
  const {data,error,reload}=checks
  const count=steps.filter(s=>data?.verified[s.id]).length
  const pending=data&&steps.some(s=>done.includes(s.id)&&!data.verified[s.id]&&!data.available.includes(s.id))
  return <div className="stepSummary">
    <details>
      <summary><BadgeCheck size={17} aria-hidden/>Для рейтинга
        <b data-testid="step-confirmed-count" aria-live="polite">{data?count+' из '+steps.length:error?'—':'…'}</b>
        <ChevronDown size={16} aria-hidden/>
      </summary>
      <p>Галочка отмечает личный прогресс. Для рейтинга и огонька пройди тест под отмеченным шагом или получи подтверждение учебной платформы. Если снять галочку, подтверждение останется.</p>
    </details>
    {error?<div role="alert">{error} <button type="button" onClick={reload}>Повторить</button></div>:
      pending&&<div role="status">{student?.share?'Чтобы открыть тесты, сохрани карту в профиле.':'Тесты откроются после сохранения карты.'}{' '}
        <button type="button" onClick={()=>void flushMap().catch(()=>{}).then(reload)}>Обновить</button></div>}
  </div>
}

export function StepCheck({checks,step,checked}:{checks:Checks,step:Item,checked:boolean}){
  const verified=checks.data?.verified[step.id]
  if(verified)return <div className="stepVerified" role="status" data-testid="step-verified">
    <BadgeCheck size={17} aria-hidden/>{verified==='partner'?'Подтвердила учебная платформа':'Тест пройден · Шаг подтверждён'}
  </div>
  if(!checked||!checks.data?.available.includes(step.id))return null
  return <Quiz checks={checks} step={step}/>
}

function Quiz({checks,step}:{checks:Checks,step:Item}){
  const {token,track,signature}=checks
  const [test,setTest]=useState<Test>()
  const [index,show]=useState(0)
  const [answers,select]=useState<number[]>([])
  const [busy,work]=useState(false)
  const [message,tell]=useState('')
  const [passed,confirm]=useState(false)
  const group=useId()
  const prompt=useRef<HTMLLegendElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const question=test?.questions[index]
  const last=test&&index===test.questions.length-1
  useEffect(()=>{if(question)prompt.current?.focus()},[question])
  async function send(){
    if(busy||passed||token!==session())return
    work(true)
    tell('')
    const body={track,step:step.id,signature}
    try{
      if(!test){
        const data=await request<Test>('/step-checks/start',token,body)
        if(token!==session())return
        show(0)
        select([])
        setTest(data)
      }else{
        const result=await request<Result>('/step-checks/answer',token,{...body,challenge:test.challenge,answers})
        if(token!==session())return
        setTest(undefined)
        if(result.passed===true){
          confirm(true)
          tell(result.feedback||'Тест пройден.')
          stepVerified()
        }else tell(result.feedback||'Есть ошибка. Повтори материал и попробуй ещё раз.')
      }
    }catch(error){
      if(token!==session())return
      setTest(undefined)
      if(error instanceof Error&&'status' in error){
        if(error.status===409)checks.reload()
        tell(error.message)
      }else tell('Не удалось связаться с Пульсом. Проверь подключение.')
    }finally{work(false)}
  }
  return <div className="stepTest">
    {message&&<div role="status" data-testid="step-test-feedback">{message}</div>}
    {passed?null:!question?<button type="button" ref={trigger} className="stepTestStart" data-testid="step-test-start"
      disabled={busy} onClick={send} aria-label={'Пройти тест · '+step.title}>
      <BadgeCheck size={16} aria-hidden/>{busy?'Загружаю…':message?'Пройти ещё раз':'Тест для рейтинга'}<ChevronRight size={15} aria-hidden/>
    </button>:<form data-testid="step-test" onSubmit={event=>{
      event.preventDefault()
      if(busy||answers[index]===undefined)return
      if(last)void send()
      else show(index+1)
    }}>
      <div className="stepTestHeading">Вопрос {index+1} из {test.questions.length}
        <button type="button" disabled={busy} aria-label="Закрыть тест" onClick={()=>{
          setTest(undefined)
          requestAnimationFrame(()=>trigger.current?.focus())
        }}><X size={17} aria-hidden/></button>
      </div>
      <fieldset disabled={busy} key={index}>
        <legend ref={prompt} tabIndex={-1}>{question.prompt}</legend>
        {question.options.map((text,i)=><label key={i}>
          <input type="radio" name={group} value={i} checked={answers[index]===i} onChange={()=>{
            const next=answers.slice()
            next[index]=i
            select(next)
          }}/>
          <span>{text}</span>
        </label>)}
      </fieldset>
      <div className="stepTestNav">
        {index>0&&<button type="button" disabled={busy} onClick={()=>show(index-1)}>Назад</button>}
        <button type="submit" data-testid="step-test-next" disabled={busy||answers[index]===undefined}>
          {busy?'Проверяю…':last?'Проверить':'Дальше'}
        </button>
      </div>
    </form>}
  </div>
}
