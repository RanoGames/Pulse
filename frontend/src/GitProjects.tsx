import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,Check,ChevronDown,ChevronRight,FolderGit2,GitBranch,Link2,LoaderCircle,LockKeyhole,Unlink} from 'lucide-react'
import {request,useAction} from './Cabinet'
import type {PortfolioState} from './Portfolio'
import {localInventory,type Inventory} from './localGit'
import './GitProjects.css'

type Link={host:string,url:string}
type Project={url:string,name:string,language?:string,description?:string,fork?:boolean,local?:Inventory}
type List={sources:Link[],projects:Project[]}
export type Review={
  source:string,complexity:string,readiness:string,signals:string[],skills:string[],ai:string,fork:boolean,partial:boolean,
  points?:number,engine?:string,generated?:boolean,languages?:Record<string,number>,assessment?:string,assistance?:string,next?:string,question?:string
}
type Ticket={item:{title:string,review:Review},exp:number,signature:string}
const aiTypes=[['none','Без ИИ'],['advice','Советы и объяснения'],['coding','Вайбкодинг'],['agent','Агентная разработка']]
const empty={title:'',contribution:'',ai:'',assistance:'',use_model:true}
const base='/repositories'
const folder={webkitdirectory:''}
const label=(r:Review)=>r.generated?'Разбор написан локальной Qwen':r.engine==='qwen'?'Qwen выбрала рекомендации':
  r.engine==='gigachat'?'GigaChat выбрал рекомендации':'По правилам, без генерации'

export function GitReport({report:r}:{report:Review}){
  return <section className="gitReport" data-testid="git-report">
    <div className="gitLine"><strong><GitBranch size={16}/>{r.source}</strong>
      {r.points!=null&&<span className="gitPoints">+{r.points} из 5</span>}</div>
    <dl><div><dt>По структуре</dt><dd>{r.complexity}</dd></div><div><dt>Готовность</dt><dd>{r.readiness}</dd></div></dl>
    {r.languages&&!!Object.keys(r.languages).length&&<div className="gitLang">{Object.entries(r.languages).map(([name,n])=>
      <span key={name}>{name} · {n}</span>)}</div>}
    <small>{r.signals.join(' · ')||'Признаков для оценки пока мало.'}</small>
    {r.partial&&<small>Площадка или браузер показали только часть проекта.</small>}
    {r.fork&&<small>Это форк. Вклад в исходный проект нужно показать отдельно. Баллы за копию не начисляются.</small>}
    {r.assessment&&<p>{r.assessment}</p>}
    <p><b>Помощь ИИ</b> · {r.ai}{r.assistance&&' · '+r.assistance}</p>
    {!!r.skills.length&&<div className="workSkills">{r.skills.map(s=><span key={s}>{s}</span>)}</div>}
    {r.next&&<div className="gitCoach"><strong>Что доработать</strong><p>{r.next}</p><p>{r.question}</p><small>{label(r)}</small></div>}
    <small>Код не запускался. Навыки и личный вклад требуют подтверждения.</small>
    {r.points!=null&&<details><summary>Как считаются баллы</summary><small>По одному за код, README, зависимости, тесты и настройки CI. Без кода или за форк — ноль. Баллы доступны только тебе и не влияют на рейтинг и отбор.</small></details>}
  </section>
}

type Props={token:string,onSaved?:(s:PortfolioState)=>void,inline?:boolean,initialUrl?:string}
export function GitProjects({token,onSaved,inline,initialUrl=''}:Props){
  const [sources,links]=useState<Link[]>([])
  const [url,update]=useState(initialUrl)
  const [remember,rememberLink]=useState(false)
  const [projects,list]=useState<Project[]>()
  const [chosen,pick]=useState<Project>()
  const [local,folderMode]=useState(false)
  const [form,set]=useState(empty)
  const [preview,show]=useState<Ticket>()
  const [saved,done]=useState(false)
  const [opened,toggle]=useState(!!inline)
  const [loading,message]=useState('')
  const top=useRef<HTMLDivElement>(null)
  const {feedback,run,warn,info,busy}=useAction()
  const clear=()=>{warn('');info('');done(false);show(undefined)}
  function reset(){
    clear();pick(undefined);set(empty)
  }
  useEffect(()=>{
    if(!opened||!token)return
    let stale=false
    request<Link[]>(base,token).then(rows=>{if(!stale)links(rows)}).catch(e=>{if(!stale)warn(e.message)})
    return ()=>{stale=true}
  },[opened,token])
  function choose(p:Project){
    clear();pick(p)
    set({...empty,title:p.local?'':p.name})
    top.current?.scrollIntoView({block:'nearest'})
  }
  const browse=(link:string,attach=false)=>run(async()=>{
    message('Ищу открытые проекты…')
    list(undefined)
    const result=await request<List>(base+'/projects',token,{url:link.trim(),remember:attach})
    links(result.sources);list(result.projects);rememberLink(false)
    if(result.projects.length===1)choose(result.projects[0])
    else if(!result.projects.length)info('Открытых проектов не видно. Попробуй прямую ссылку или выбери папку.')
  })
  const disconnect=(link:string)=>run(async()=>{
    message('Отключаю профиль…')
    links(await request<Link[]>(base+'/disconnect',token,{url:link}))
    list(undefined);update('');info('Профиль отключён. Сохранённые работы остались в портфолио.')
  })
  const check=()=>run(async()=>{
    if(!chosen||!form.ai)return
    message('Проверяю структуру и готовность проекта…')
    const result=await request<Ticket>(base+'/review',token,{...form,url:chosen.url,local:chosen.local,compose_local:form.use_model&&!chosen.local})
    show(result)
  })
  const save=()=>run(async()=>{
    message('Сохраняю работу…')
    const state=await request<PortfolioState>(base+'/save',token,preview)
    done(true);onSaved?.(state)
  })
  const localPicker=(files:FileList|null)=>{
    if(!files?.length)return
    const inventory=localInventory(files)
    if(!Object.keys(inventory.languages).length&&!inventory.flags.length){
      warn('Не вижу знакомых файлов проекта. Выбери папку с исходниками или README.');return
    }
    choose({url:'',name:'Проект с устройства',local:inventory})
  }
  const body=<div className="gitBody" ref={top} aria-busy={busy}>
    {chosen?<>{preview?<div className="gitStack">
        <h3>{preview.item.title}</h3>
        <GitReport report={preview.item.review}/>
        {saved?<p className="gitDone" data-testid="git-saved"><Check size={18}/>Сохранено в портфолио · Только для тебя</p>:
          <button type="button" className="gitPrimary" data-testid="git-save" disabled={busy} onClick={save}><LockKeyhole size={16}/>Сохранить в портфолио</button>}
        <div className="gitLine">
          {!saved&&<button type="button" disabled={busy} onClick={()=>{show(undefined);warn('')}}>Уточнить вклад</button>}
          <button type="button" onClick={reset} disabled={busy}>Другой проект<ChevronRight size={16}/></button>
        </div>
      </div>:<form className="gitStack" onSubmit={e=>{e.preventDefault();check()}}>
        <button type="button" className="gitBack" disabled={busy} onClick={reset}><ArrowLeft size={16}/>Источники</button>
        <div className="gitMeta"><strong>{chosen.name}</strong>
          <small>{chosen.local?Object.entries(chosen.local.languages).map(([k,v])=>k+' · '+v).join(' / ')||'Нет распознанных языков':chosen.url}</small>
          {chosen.fork&&<small>Форк · расскажи, что изменил в своей копии.</small>}
        </div>
        <label>Название для портфолио<input data-testid="git-title" value={form.title} onChange={e=>set({...form,title:e.target.value})} minLength={2} maxLength={100} required/></label>
        <label>Что ты сделал сам?<textarea data-testid="git-contribution" value={form.contribution} onChange={e=>set({...form,contribution:e.target.value})}
          placeholder="Например, спроектировал API и проверил обработку ошибок" required minLength={5} maxLength={320}/></label>
        <fieldset><legend>Как помогал ИИ?</legend>
          <div className="gitTiles">{aiTypes.map(([value,name])=><button type="button" key={value} data-testid={'git-ai-'+value}
            aria-pressed={form.ai===value} onClick={()=>set({...form,ai:value,assistance:value==='none'?'':form.assistance})}>{name}</button>)}</div>
        </fieldset>
        {form.ai&&form.ai!=='none'&&<label>Что поручил ИИ и как проверил?<textarea data-testid="git-help" required minLength={4} maxLength={140} value={form.assistance}
          placeholder="Агент добавил тесты, я сверил результаты вручную" onChange={e=>set({...form,assistance:e.target.value})}/></label>}
        <label className="gitCheck"><input type="checkbox" checked={form.use_model} onChange={e=>set({...form,use_model:e.target.checked})}/>
          <span>Подключить ИИ к разбору<small>{chosen.local?'Модель выберет рекомендации по числам и признакам проекта. Содержимое папки не читается.':'Локальная Qwen сможет учесть описание, фрагмент README и твои ответы. Облачной модели доступны только признаки проекта. Код и ссылки модели не передаются.'}</small></span></label>
        <button className="gitPrimary" disabled={busy||!form.ai} data-testid="git-review">Разобрать проект</button>
      </form>}</>:<>
      <div className="gitTabs">
        <button type="button" aria-pressed={!local} disabled={busy} onClick={()=>{clear();folderMode(false)}}><Link2 size={16}/>По ссылке</button>
        <button type="button" aria-pressed={local} data-testid="git-local" disabled={busy} onClick={()=>{clear();folderMode(true)}}><FolderGit2 size={17}/>Папка Git</button>
      </div>
      {local?<div className="gitStack">
        <p>Выбери папку с проектом на этом устройстве. Git можно использовать без публикации.</p>
        <small>Браузер покажет запрос доступа к папке. Обработаем названия на устройстве. На сервер уйдут только количества, языки, признаки проекта и ответы в анкете. Содержимое файлов не читается.</small>
        <label className="gitPicker">Выбрать папку<input type="file" data-testid="git-picker" {...folder} multiple onChange={e=>{localPicker(e.currentTarget.files);e.currentTarget.value=''}}/></label>
      </div>:<>
        {sources.map(s=><div className="gitSource" key={s.host}>
          <button type="button" disabled={busy} onClick={()=>{update(s.url);browse(s.url)}}><GitBranch size={17}/>{s.url.replace('https://','')}</button>
          <button type="button" disabled={busy} aria-label={'Отключить '+s.host} title="Отключить профиль" onClick={()=>disconnect(s.url)}><Unlink size={16}/></button></div>)}
        <form className="gitStack" onSubmit={e=>{e.preventDefault();browse(url,remember)}}>
          <label>Ссылка на профиль или репозиторий
            <input autoComplete="off" autoCapitalize="off" inputMode="url" required minLength={8} maxLength={240}
              data-testid="git-url" placeholder="https://github.com/имя" value={url} onChange={e=>{update(e.target.value);list(undefined);warn('')}}/></label>
          <small>GitHub, GitVerse или GitLab. До 12 открытых проектов. Пароль и токен не нужны.</small>
          <label className="gitCheck"><input type="checkbox" checked={remember} onChange={e=>rememberLink(e.target.checked)}/>
            <span>Запомнить ссылку на профиль в кабинете<small>По одному профилю на площадку. Для прямой ссылки на проект оставь выключенным.</small></span></label>
          <button className="gitPrimary" data-testid="git-find" disabled={busy||!url.trim()}>{remember?'Подключить профиль':'Найти проекты'}</button>
        </form>
        {projects&&projects.length>0&&<div className="gitResults"><strong>Выбери проект · {projects.length}</strong>
          {projects.map(p=><button type="button" key={p.url} data-testid="git-project" onClick={()=>choose(p)} disabled={busy}>
            <span><b>{p.name}</b>{(p.language||p.fork)&&<small>{[p.language,p.fork&&'Форк'].filter(Boolean).join(' · ')}</small>}{p.description&&<small>{p.description}</small>}</span><ChevronRight size={18}/></button>)}</div>}
      </>}
    </>}
    {busy&&<p role="status" className="gitLoading"><LoaderCircle size={16}/>{loading}</p>}{feedback}
  </div>
  if(inline)return body
  return <details className="gitFold" data-testid="git-projects" open={opened} onToggle={e=>toggle(e.currentTarget.open)}>
    <summary><FolderGit2 size={21}/><span>Разбор Git-проектов<small>GitHub, GitVerse, GitLab и папка с кодом</small></span><ChevronDown size={17}/></summary>
    {opened&&body}
  </details>
}
