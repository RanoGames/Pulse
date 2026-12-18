import {useId} from 'react'
import {LoaderCircle,Sparkles} from 'lucide-react'
import type {InterviewAnalysis} from './api'

type Status=InterviewAnalysis['status']
const notes:Record<Exclude<Status,'used'|'local'>,string>={
  unavailable:'GigaChat не ответил. Подбор по каталогу готов, можно продолжать.',
  insufficient:'Для разбора мало деталей. Уточни ответы своими примерами или продолжи с подбором по каталогу.',
  limit:'Лимит разборов исчерпан. Подбор по каталогу готов. Лимит сообщений в чате не изменился.',
  private:'В ответах могут быть личные сведения. Убери их или продолжи с подбором по каталогу.'
}
export const transferNotice='GigaChat один раз получит тексты ответов, включая расшифровку речи. Аудио не отправляем. Не указывай личные данные. Лимит в 5 сообщений не расходуется.'

export function InterviewSwitch({checked,disabled,compact,onChange}:{
  checked:boolean,disabled:boolean,compact?:boolean,onChange:(checked:boolean)=>void
}){
  const hint=useId()
  return <div className={'interviewChoice'+(compact?' compact':'')}>
    <button type="button" role="switch" aria-checked={checked} aria-describedby={hint}
      data-testid="interview-ai-toggle" disabled={disabled} onClick={()=>onChange(!checked)}>
      <Sparkles aria-hidden="true" size={17}/>Разобрать ответы с GigaChat
      <span className="interviewKnob" aria-hidden="true"/>
    </button>
    <small id={hint}>В конце опроса {transferNotice}</small>
  </div>
}

export function InterviewPending(){
  return <span role="status" className="interviewPending" data-testid="interview-ai-pending">
    <LoaderCircle aria-hidden="true" size={18}/>GigaChat разбирает ответы…
  </span>
}

export function InterviewAction({status,pending,disabled,onAnalyze}:{
  status:Status,pending:boolean,disabled:boolean,onAnalyze:()=>void
}){
  if(pending)return <InterviewPending/>
  return <div className="interviewResult" data-testid="interview-ai-status" data-status={status}>
    {status==='used'?<span className="interviewBadge" role="status" data-testid="interview-ai-badge">
      <Sparkles size={15} aria-hidden="true"/>Разбор GigaChat
    </span>:<>
      {status!=='local'&&<small role="status">{notes[status]}</small>}
      <button type="button" data-testid="interview-ai-analyze" disabled={disabled}
        aria-haspopup="dialog" onClick={onAnalyze}>
        <Sparkles aria-hidden="true" size={16}/>Разобрать ответы с GigaChat
      </button>
    </>}
  </div>
}
