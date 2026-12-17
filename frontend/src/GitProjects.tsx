import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,Check,ChevronDown,ChevronRight,CircleAlert,FolderGit2,GitBranch,Link2,LoaderCircle,LockKeyhole,Unlink} from 'lucide-react'
import {request,useAction} from './Cabinet'
import {useAiAllowance} from './useAiAllowance'
import {portfolioChanged} from './projectPoints'
import type {PortfolioState} from './Portfolio'
import {localInventory,type Inventory} from './localGit'
import './GitProjects.css'

type Link={host:string,url:string}
type Project={url:string,name:string,language?:string,description?:string,fork?:boolean,local?:Inventory}
type List={sources:Link[],projects:Project[]}
type Challenge={file:string,expires:number,replaces:boolean}
export type Review={
  control_verified?:boolean
  source:string,complexity:string,readiness:string,signals:string[],skills:string[],ai:string,fork:boolean,partial:boolean,
  points?:number,score_reason?:string,engine?:string,generated?:boolean,code_samples_used?:number,languages?:Record<string,number>,assessment?:string,assistance?:string,next?:string,question?:string
  code_selected?:number,code_groups?:{languages:string[],assessment:string,next:string,question:string}[]
}
type CloudChoice='off'|'summary'|'code'
type Ticket={item:{title:string,review:Review},exp:number,signature:string}
const aiTypes=[['none','Без ИИ'],['advice','Советы и объяснения'],['coding','Вайбкодинг'],['agent','Агентная разработка']]
const empty={title:'',contribution:'',ai:'',assistance:'',use_model:false}
const base='/repositories'
const folder={webkitdirectory:''}
function label(r:Review,choice:CloudChoice){
  const count=r.code_samples_used??0
  const requested=choice==='code'||r.code_samples_used!=null
  if(r.engine==='gigachat'&&r.generated){
    if(count>0)return 'Разбор от GigaChat · '+count+(count===1?' фрагмент кода':count<5?' фрагмента кода':' фрагментов кода')
    return requested?'GigaChat разобрал только сводку проекта. Фрагменты кода в разбор не вошли.':'Разбор от GigaChat по сводке проекта'
  }
  if(r.engine==='gigachat')return requested?'GigaChat выбрал рекомендации без разбора кода.':'GigaChat выбрал рекомендации'
  if(r.engine==='qwen')return r.generated?'Разбор написан локальной Qwen':'Qwen выбрала рекомендации'
  if(requested)return 'Разбор кода от GigaChat недоступен. Пульс проверил структуру проекта по правилам.'
  if(choice==='summary')return 'GigaChat не подготовил разбор. Пульс проверил проект по правилам.'
  return 'По правилам, без генерации'
}

export function useReviewEngine(active=true,scope:'repository'|'hr'='repository'){
  const [engine,select]=useState<'checking'|'local'|'qwen'|'gigachat'|'offline'>('checking')
  useEffect(()=>{
    if(!active)return
    let live=true
    const controller=new AbortController()
    const timer=window.setTimeout(()=>controller.abort(),5000)
    select('checking')
    fetch('/api/health',{cache:'no-store',redirect:'error',signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then(data=>{
        const mode=data?.[scope+'_mode']??data?.mode
        if(live)select(['local','qwen','gigachat'].includes(mode)?mode:'offline')
      })
      .catch(()=>{if(live)select('offline')})
      .finally(()=>window.clearTimeout(timer))
    return ()=>{live=false;controller.abort();window.clearTimeout(timer)}
  },[active,scope])
  return engine
}

// Fast feedback only. The server independently checks the connected account and the public repository.
function parseGit(value:string){
  const match=value.trim().match(/^(?:https:\/\/)?(?:www\.)?(github\.com|gitlab\.com|gitverse\.ru)\/([a-z0-9][a-z0-9_.-]{0,99})(?:\/([a-z0-9_.-]{1,104}))?\/?(\?tab=repositories)?$/i)
  if(!match)return
  const host=match[1].toLowerCase(),owner=match[2],repo=match[3]?.replace(/\.git$/i,'')??''
  if(owner.endsWith('.')||owner.includes('..')||repo.endsWith('.')||repo.includes('..')||repo.length>100||
    (match[3]&&(!repo||match[4]||/\.git$/i.test(repo)))||
    (host==='gitverse.ru'&&/^(api|login|logout|auth|settings|docs|blog)$/i.test(owner)))return
  const profile='https://'+host+'/'+owner
  return {host,owner,profile,repo}
}

export function GitReport({report:r,choice='off'}:{report:Review,choice?:CloudChoice}){
  const points=r.control_verified&&!r.fork?r.points:0
  return <section className="gitReport" data-testid="git-report">
    <div className="gitLine"><strong><GitBranch size={16}/>{r.source}</strong>
      {r.points!=null&&<span className="gitPoints" data-testid="git-points">{points?'+'+points+' из 5':'Без баллов'}</span>}</div>
    {!r.fork&&r.source!=='Локальная папка'&&<small className="gitReason" data-testid="git-control-status">
      {r.control_verified?'На момент разбора подтверждён доступ на запись. Личный вклад указан со слов студента.':
        r.points==null?'Доступ на запись не подтверждён.':
        'Доступ на запись не подтверждён. Для баллов повтори разбор с проверочным файлом.'}</small>}
    {r.score_reason&&(r.control_verified||r.fork||r.source==='Локальная папка')&&<small className="gitReason">{r.score_reason}</small>}
    <dl><div><dt>По структуре</dt><dd>{r.complexity}</dd></div><div><dt>Готовность</dt><dd>{r.readiness}</dd></div></dl>
    {r.languages&&!!Object.keys(r.languages).length&&<div className="gitLang">{Object.entries(r.languages).map(([name,n])=>
      <span key={name}>{name} · {n}</span>)}</div>}
    <small>{r.signals.join(' · ')||'Признаков для оценки пока мало.'}</small>
    {r.partial&&<small>Площадка или браузер показали только часть проекта.</small>}
    {r.fork&&<small>Это форк. Вклад в исходный проект нужно показать отдельно. Баллы за копию не начисляются.</small>}
    {r.next&&<small className="gitMode" data-testid="git-engine">{label(r,choice)}</small>}
    {!!r.code_selected&&<small>Разобрано фрагментов — {r.code_samples_used??0} из {r.code_selected} отобранных. ИИ может ошибаться. Сверь выводы с кодом проекта.</small>}
    {r.code_groups?.[0]&&<strong>Разбор 1 · {r.code_groups[0].languages.join(' + ')}</strong>}
    {r.assessment&&<p>{r.assessment}</p>}
    <p><b>Помощь ИИ</b> · {r.ai}{r.assistance&&' · '+r.assistance}</p>
    {!!r.skills.length&&<div className="workSkills">{r.skills.map(s=><span key={s}>{s}</span>)}</div>}
    {r.next&&<div className="gitCoach"><strong>Что доработать</strong><p>{r.next}</p><p>{r.question}</p></div>}
    {r.code_groups?.slice(1).map((group,index)=><details className="gitCoach" key={index}>
      <summary>Разбор {index+2} · {group.languages.join(' + ')}</summary>
      <p>{group.assessment}</p><strong>Как проверить</strong><p>{group.next}</p><p>{group.question}</p>
    </details>)}
    <small>Код не запускался. Навыки и личный вклад требуют подтверждения.</small>
    {r.points!=null&&<details><summary>Как считаются баллы</summary>
      <small>{r.score_reason?'Компактный проект даёт 1 балл, модульный — 2, многокомпонентный — 3. Ещё по баллу за README с зависимостями и за тесты с настройкой CI. При неполном обзоре максимум 2. Папки, форки и проекты без кода баллов не дают.':'Сохранённый разбор по прежним правилам.'}</small>
      <small>В общем рейтинге учитываются только подтверждённые репозитории. Повторный разбор обновляет баллы за проект. Работодатели баллы не видят.</small></details>}
  </section>
}

type Props={token:string,onSaved?:(s:PortfolioState)=>void,inline?:boolean,initialUrl?:string}
export function GitProjects({token,onSaved,inline,initialUrl=''}:Props){
  const [sources,links]=useState<Link[]>([])
  const [url,update]=useState(initialUrl)
  const [loaded,ready]=useState(false)
  const [failed,failedLoad]=useState(false)
  const [retry,reload]=useState(0)
  const [cloudChoice,consent]=useState<CloudChoice>('off')
  const [projects,list]=useState<Project[]>()
  const [chosen,pick]=useState<Project>()
  const [local,folderMode]=useState(false)
  const [form,set]=useState(empty)
  const [preview,show]=useState<Ticket>()
  const [proof,setProof]=useState<Challenge>()
  const [copied,setCopied]=useState(false)
  const [saved,done]=useState(false)
  const [opened,toggle]=useState(!!inline)
  const engine=useReviewEngine(opened)
  const [loading,message]=useState('')
  const top=useRef<HTMLDivElement>(null)
  const {feedback,run,warn,info,busy}=useAction()
  const clear=()=>{warn('');info('');done(false);show(undefined);setProof(undefined);setCopied(false)}
  const parsed=parseGit(url)
  const linked=sources.find(s=>s.host===parsed?.host)
  const matching=!!parsed&&linked?.url.toLowerCase()===parsed.profile.toLowerCase()
  const linkIssue=!url.trim()?'':!parsed?'Нужна прямая ссылка на профиль или проект без дополнительных параметров.':
    linked&&!matching?'Подключён другой профиль — '+linked.url.replace('https://','')+'. Выбери его проект или сначала отключи профиль.':''
  const canBrowse=loaded&&!!parsed&&!linkIssue
  const localModel=engine==='qwen'
  const cloudModel=engine==='gigachat'&&!!chosen&&!chosen.local
  const remaining=useAiAllowance(cloudModel&&opened)
  const useModel=cloudModel?cloudChoice!=='off'&&remaining!==0:localModel&&form.use_model
  const includeCode=cloudModel&&useModel&&!!proof&&cloudChoice==='code'
  const clearProof=()=>{setProof(undefined);if(cloudChoice==='code')consent('summary')}
  function reset(){
    clear();pick(undefined);set(empty);consent('off')
  }
  useEffect(()=>{
    if(!opened||!token)return
    let stale=false
    ready(false);failedLoad(false)
    request<Link[]>(base,token).then(rows=>{if(!stale){links(rows);ready(true)}}).catch(()=>{if(!stale)failedLoad(true)})
    return ()=>{stale=true}
  },[opened,token,retry])
  function choose(p:Project){
    clear();pick(p);consent('off')
    set({...empty,title:p.local?'':p.name,use_model:localModel})
    requestAnimationFrame(()=>top.current?.scrollIntoView({block:'start'}))
  }
  const browse=(link:string,attach=false)=>run(async()=>{
    const target=parseGit(link)
    if(!target)return
    message(attach?'Подключаю профиль…':'Ищу открытые проекты…')
    list(undefined)
    const projectUrl=target.repo?target.profile+'/'+target.repo:''
    const fetchProjects=async(url:string,remember:boolean)=>{
      const result=await request<List>(base+'/projects',token,{url,remember})
      links(result.sources)
      return result.projects
    }
    // Connecting a profile and reviewing a project are separate permissions.
    const rows=await fetchProjects(attach?target.profile:projectUrl||target.profile,attach)
    list(rows)
    if(projectUrl){
      const match=(row:Project)=>row.url.toLowerCase()===projectUrl.toLowerCase()
      let project=rows.find(match)
      // The provider returns only the first 12 projects of a profile.
      if(!project&&attach){
        message('Профиль подключён. Ищу проект…')
        project=(await fetchProjects(projectUrl,false)).find(match)
      }
      if(!project)throw new Error('В этом профиле не найден открытый проект по указанной ссылке.')
      choose(project)
    }else if(!rows.length)info('Открытых проектов не видно. Попробуй прямую ссылку или выбери папку.')
    else if(attach)info('Профиль подключён. Выбери проект для разбора.')
  })
  const disconnect=(link:string)=>run(async()=>{
    message('Отключаю профиль…')
    links(await request<Link[]>(base+'/disconnect',token,{url:link}))
    list(undefined);update('');info('Профиль отключён. Сохранённые работы остались в портфолио.')
  })
  const issueProof=()=>run(async()=>{
    if(!chosen?.url||chosen.fork)return
    message('Готовлю код для проверки…')
    const challenge=await request<Challenge>(base+'/challenge',token,{url:chosen.url})
    if(cloudChoice==='code')consent('summary')
    setCopied(false);setProof(challenge)
  })
  async function copyName(){
    if(!proof)return
    try{await navigator.clipboard.writeText(proof.file);setCopied(true)}
    catch{info('Выдели имя файла и скопируй вручную.')}
  }
  const check=()=>run(async()=>{
    if(!chosen||!form.ai)return
    // Another tab may have used the last request after the user opted in.
    if(!useModel)consent('off')
    message(includeCode?'Проверяю проект и отбираю код для GigaChat…':'Проверяю структуру и готовность проекта…')
    const result=await request<Ticket>(base+'/review',token,{...form,url:chosen.url,local:chosen.local,
      use_model:useModel,compose_local:useModel&&localModel&&!chosen.local,compose_cloud:useModel&&cloudModel,
      ...(includeCode?{include_code:true,project_scope:true}:{}),...(proof?{control_file:proof.file}:{})})
    show(result)
    requestAnimationFrame(()=>top.current?.scrollIntoView({block:'start'}))
  })
  const save=()=>run(async()=>{
    message('Сохраняю работу…')
    const state=await request<PortfolioState>(base+'/save',token,preview)
    portfolioChanged()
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
        <GitReport report={preview.item.review} choice={cloudChoice}/>
        {preview.item.review.control_verified&&!!preview.item.review.points&&!saved&&<small>{proof?.replaces?'Новый результат заменит предыдущий в общем рейтинге.':'Сохрани проект в портфолио, чтобы Пульс добавил баллы в общий рейтинг.'}</small>}
        {saved?<p className="gitDone" data-testid="git-saved" role="status"><Check size={18}/>Сохранено в портфолио{preview.item.review.control_verified&&preview.item.review.points?' · Баллы сохранены для общего рейтинга':' · Только для тебя'}</p>:
          <button type="button" className="gitPrimary" data-testid="git-save" disabled={busy} onClick={save}><LockKeyhole size={16}/>{proof?.replaces?'Обновить работу в портфолио':'Сохранить в портфолио'}</button>}
        <div className="gitLine">
          {!saved&&<button type="button" disabled={busy} onClick={()=>{show(undefined);warn('');clearProof()
            if(proof)info('Для обновления баллов или повторной передачи кода нужен новый проверочный файл.') }}>Уточнить вклад</button>}
          <button type="button" onClick={reset} disabled={busy}>Другой проект<ChevronRight size={16}/></button>
        </div>
      </div>:<form className="gitStack" onSubmit={e=>{e.preventDefault();check()}}>
        <button type="button" className="gitBack" disabled={busy} onClick={reset}><ArrowLeft size={16}/>Источники</button>
        <div className="gitMeta"><strong>{chosen.name}</strong>
          {chosen.language&&<small>Основной язык · {chosen.language}</small>}
          {chosen.description&&<p>{chosen.description}</p>}
          <small>{chosen.local?Object.entries(chosen.local.languages).map(([k,v])=>k+' · '+v).join(' / ')||'Нет распознанных языков':chosen.url}</small>
          {chosen.fork&&<small>Форк · расскажи, что изменил в своей копии.</small>}
        </div>
        {chosen.url&&!chosen.fork&&<section className="gitControl" aria-label="Подтверждение доступа">
          <strong>Доступ на запись</strong>
          {proof?<><small>Добавь в корень основной ветки пустой файл с этим именем и опубликуй коммит. Затем запусти разбор.</small>
            <code data-testid="git-control-file" dir="ltr">{proof.file}</code>
            <div className="gitLine"><button type="button" onClick={copyName}>{copied?'Имя скопировано':'Скопировать имя'}</button>
              <button type="button" data-testid="git-challenge" disabled={busy} onClick={issueProof}>Новый код</button></div>
            <small>Код действует 15 минут, до {new Date(proof.expires*1000).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}. После проверки файл можно убрать.</small>
            {proof.replaces&&<small>При сохранении обновится существующая работа. Она снова станет видна только тебе. Вложения сохранятся.</small>}
            <button type="button" disabled={busy} data-testid="git-control-skip" onClick={()=>{clearProof();warn('')}}>Без баллов и отправки кода</button>
          </>:<><small>Для обычного разбора достаточно заполнить форму ниже. Проверочный файл нужен для баллов и отправки кода в GigaChat.</small>
            <button type="button" data-testid="git-challenge" disabled={busy} onClick={issueProof}>Получить код для проверки</button></>}
        </section>}
        <label>Название для портфолио<input data-testid="git-title" value={form.title} onChange={e=>set({...form,title:e.target.value})} minLength={2} maxLength={100} required/></label>
        <label>Что ты сделал сам?<textarea data-testid="git-contribution" value={form.contribution} onChange={e=>set({...form,contribution:e.target.value})}
          placeholder="Например, спроектировал API и проверил обработку ошибок" required minLength={5} maxLength={320}/></label>
        <fieldset><legend>Как ты использовал ИИ при разработке проекта?</legend>
          <div className="gitTiles">{aiTypes.map(([value,name])=><button type="button" key={value} data-testid={'git-ai-'+value}
            aria-pressed={form.ai===value} onClick={()=>set({...form,ai:value,assistance:value==='none'?'':form.assistance})}>{name}</button>)}</div>
        </fieldset>
        {form.ai&&form.ai!=='none'&&<label>Что поручил ИИ и как проверил?<textarea data-testid="git-help" required minLength={4} maxLength={140} value={form.assistance}
          placeholder="Агент добавил тесты, я сверил результаты вручную" onChange={e=>set({...form,assistance:e.target.value})}/></label>}
        {!chosen.local&&<small>Пульс проверит структуру, README и до {includeCode?'восьми':'двух'} открытых файлов. Исходники не запускаются и не сохраняются.</small>}
        {cloudModel&&remaining===0?<small role="status" data-testid="git-limit">С этого IP уже использованы все 5 запросов к ИИ. Можно проверить проект по правилам Пульса и сохранить результат.</small>:
        localModel||cloudModel?<label className="gitCheck">
          <input type="checkbox" disabled={busy} data-testid="git-use-model" checked={useModel}
            onChange={e=>cloudModel?consent(e.target.checked?'summary':'off'):set({...form,use_model:e.target.checked})}/>
          <span>{cloudModel?'Разрешаю разбор в GigaChat':'Разбор с локальной Qwen'}
          {cloudModel&&remaining!==undefined&&<small>Осталось запросов с этого IP — {remaining} из 5</small>}
          <small>{cloudModel?'Передадим сводку о структуре и технологиях без ссылки, текста README и твоих ответов. Для передачи кода нужно отдельное разрешение.':
            chosen.local?'Qwen выберет рекомендации по сводке. Содержимое папки не читается.':'Модель учтёт описание проекта, фрагмент README и твои ответы.'}</small></span></label>:
          <small>{engine==='checking'?'Проверяю доступность ИИ…':engine==='offline'?'Связь с ИИ недоступна. Разбор пройдёт по правилам.':
            engine==='gigachat'?'Папка разбирается по правилам. Для GigaChat выбери открытый проект по ссылке.':'Разбор по правилам Пульса, без модели.'}</small>}
        {cloudModel&&useModel&&<label className="gitCheck gitCode">
          <input type="checkbox" disabled={busy||!proof} data-testid="git-include-code" checked={includeCode}
            onChange={e=>consent(e.target.checked?'code':'summary')}/>
          <span>Разрешаю отправить фрагменты кода в GigaChat
            {!proof&&<small>{chosen.fork?'Для форков доступна только сводка.':'Сначала получи код для проверки выше. Пульс проверит файл до передачи исходников.'}</small>}
            <small>За один запрос отправим до двух фрагментов. Проверь, что в коде нет ключей и личных данных. Автоматический фильтр может их пропустить.</small>
          </span>
        </label>}
        {!form.ai&&<small>Выбери вариант участия ИИ в разработке, чтобы начать разбор.</small>}
        <button className="gitPrimary" disabled={busy||!form.ai||engine==='checking'} data-testid="git-review">
          {includeCode?'Разобрать код с GigaChat':cloudModel?useModel?'Разобрать с GigaChat':'Разобрать без ИИ':'Разобрать проект'}</button>
      </form>}</>:<>
      <div className="gitTabs">
        <button type="button" aria-pressed={!local} disabled={busy} onClick={()=>{clear();folderMode(false)}}><Link2 size={16}/>По ссылке</button>
        <button type="button" aria-pressed={local} data-testid="git-local" disabled={busy} onClick={()=>{clear();folderMode(true)}}><FolderGit2 size={17}/>Папка Git</button>
      </div>
      {local?<div className="gitStack">
        <p>Папку можно разобрать и сохранить в портфолио. Для баллов нужен открытый проект с подтверждённым доступом на запись.</p>
        <small>Браузер покажет запрос доступа к папке. Обработаем названия на устройстве. На сервер уйдут только количества, языки, признаки проекта и ответы в анкете. Содержимое файлов не читается.</small>
        <label className="gitPicker">Выбрать папку<input type="file" data-testid="git-picker" {...folder} multiple onChange={e=>{localPicker(e.currentTarget.files);e.currentTarget.value=''}}/></label>
      </div>:<>
        {loaded&&sources.map(s=><div className="gitSource" key={s.host}>
          <button type="button" disabled={busy} onClick={()=>{update(s.url);browse(s.url)}}><GitBranch size={17}/>{s.url.replace('https://','')}</button>
          <button type="button" disabled={busy} aria-label={'Отключить '+s.host} title="Отключить профиль" onClick={()=>disconnect(s.url)}><Unlink size={16}/></button></div>)}
        <form className="gitStack" onSubmit={e=>{e.preventDefault();if(canBrowse)browse(url,!matching)}}>
          <label>Ссылка на профиль или проект
            <input autoComplete="off" autoCapitalize="off" inputMode="url" required minLength={8} maxLength={240}
              data-testid="git-url" placeholder="https://github.com/user/project" value={url} disabled={busy} aria-invalid={loaded&&!!linkIssue}
              onChange={e=>{update(e.target.value);list(undefined);clear()}}/></label>
          <div aria-live="polite" className="gitFeedback">
            {!loaded?failed?<button type="button" className="gitRetry" onClick={()=>reload(v=>v+1)}>Попробовать загрузить профили ещё раз</button>:
              <small>Проверяю подключённые профили…</small>:
             linkIssue?<small className="gitHint bad" data-testid="git-mismatch"><CircleAlert size={16}/>{linkIssue}</small>:
             matching?<small className="gitHint" data-testid="git-match"><Check size={16}/>Ссылка соответствует подключённому профилю</small>:
             parsed?<small className="gitHint"><Link2 size={16}/>Сохраним {parsed.host}/{parsed.owner} в твоём профиле</small>:
             <small>Можно подключить по одному профилю GitHub, GitLab и GitVerse. Для разбора подойдут только их открытые проекты.</small>}
          </div>
          <button className="gitPrimary" type="submit" data-testid="git-find" disabled={busy||!canBrowse}>
            {matching?parsed?.repo?'Перейти к разбору':'Показать проекты':
              loaded&&parsed?.repo&&!linked?'Подключить '+parsed.owner+' и открыть '+parsed.repo:'Подключить профиль'}</button>
          {!matching&&!linkIssue&&<small>Для подключения достаточно ссылки. Баллы за проект можно получить после проверки доступа на запись.</small>}
        </form>
        {projects&&projects.length>0&&<div className="gitResults"><strong>Выбери проект · {projects.length}</strong>
          {projects.length===12&&<small>Показаны первые 12. Для остальных вставь прямую ссылку выше.</small>}
          {projects.map(p=><button type="button" key={p.url} data-testid="git-project" onClick={()=>choose(p)} disabled={busy}>
            <span><b>{p.name}</b>{(p.language||p.fork)&&<small>{[p.language,p.fork&&'Форк'].filter(Boolean).join(' · ')}</small>}{p.description&&<small>{p.description}</small>}</span><ChevronRight size={18}/></button>)}</div>}
      </>}
    </>}
    {busy&&<p role="status" className="gitLoading"><LoaderCircle size={16}/>{loading}</p>}{feedback}
  </div>
  if(inline)return body
  return <details className="gitFold" data-testid="git-projects" open={opened} onToggle={e=>toggle(e.currentTarget.open)}>
    <summary><FolderGit2 size={21}/><span>Разбор Git-проектов<small>Подключить GitHub, GitVerse или GitLab</small></span><ChevronDown size={17}/></summary>
    {opened&&body}
  </details>
}
