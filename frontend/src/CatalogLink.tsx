import {useEffect,useState} from 'react'
import {ArrowUpRight} from 'lucide-react'
import type {Item} from './api'
import {isHttpsLink} from './safeLink'

type Props={item:Item,detail?:boolean}
type Status='checking'|'missing'|'changed'|'offline'|'ok'

// A saved plan may be older than the current catalogue. Check the actual card
// without sending the plan, profile or interview to the server.
export default function CatalogLink({item,detail=false}:Props){
  const {id,url,title,kind}=item
  const label=detail?'material':'next-material'
  const style=detail?'gOpen':'gPrimary'
  if(!id.startsWith('dev-')){
    return isHttpsLink(url)
      ?<a className={style} href={url} target="_blank" rel="noopener noreferrer" data-testid={label}>Открыть материал <ArrowUpRight size={17}/></a>
      :<span role="status">Для этого шага нет ссылки.</span>
  }
  return <VerifiedCard key={JSON.stringify([id,url,title,kind,item.source])} item={item} detail={detail}/>
}

function VerifiedCard({item,detail}:Props){
  const [status,setStatus]=useState<Status>('checking')
  const [attempt,retry]=useState(0)
  const {id,title,kind,url,source}=item
  useEffect(()=>{
    if(!/^dev-\d+$/.test(id)||url!=='/api/v1/catalog/'+id){setStatus('changed');return}
    const controller=new AbortController()
    let active=true
    const timer=setTimeout(()=>controller.abort(),6000)
    async function check(){
      const res=await fetch(url,{headers:{Accept:'application/json'},cache:'no-store',redirect:'error',signal:controller.signal})
      if(res.status===404)return 'missing'
      if(!res.ok)return 'offline'
      const row=await res.json()
      return row?.id===id&&row.url===url&&row.kind===kind&&row.title===title&&
        typeof row.source==='string'&&row.source.endsWith('строка '+id.slice(4))&&(!source||row.source===source)?'ok':'changed'
    }
    check().then(result=>{if(active)setStatus(result)}).catch(()=>{if(active)setStatus('offline')})
      .finally(()=>clearTimeout(timer))
    return ()=>{active=false;controller.abort();clearTimeout(timer)}
  },[id,url,title,kind,source,attempt])
  if(status==='checking')return <small role="status">Сверяю с каталогом…</small>
  if(status!=='ok')return <div data-testid="catalog-unavailable">
    <p role="status">{status==='offline'?'Не удалось связаться с каталогом.':status==='missing'?'В каталоге больше нет этой записи.':'Карточка изменилась. Ссылка из старого плана скрыта.'}</p>
    <button type="button" className="gText" onClick={()=>{setStatus('checking');retry(n=>n+1)}}>Проверить ещё раз</button>
  </div>
  return <>
    {detail&&<small data-testid="catalog-source">Каталог «Развитие» · строка {id.slice(4)} · {kind.toLowerCase()}. В выгрузке есть только описание.</small>}
    <a className={detail?'gOpen':'gPrimary'} href={url} target="_blank" rel="noopener noreferrer"
      data-testid={detail?'material':'next-material'}>Открыть аннотацию <ArrowUpRight size={17}/></a>
  </>
}
