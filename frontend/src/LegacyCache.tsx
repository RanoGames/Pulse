import {useState} from 'react'
import {HardDrive,ChevronDown} from 'lucide-react'
import {isAccountPlanet,usePlanetSeed,validSeed} from './PlanetIdentity'

// Only obsolete progress counters for this planet. Old journals (.log) may
// contain original writing, so even explicit cleanup leaves them alone.
function entries(seed:string){
  if(!validSeed(seed)||!isAccountPlanet(seed))return []
  const keys=['pulse.aurora.v1.'+seed,'pulse.sun.exercises.v1.'+seed,'pulse.streak.v1.'+seed]
  for(let id=1;id<=36;id++)keys.push('pulse.aurora.career.v1.'+seed+'.'+id)
  try{return keys.filter(k=>localStorage.getItem(k)!==null)}catch{return []}
}

export function LegacyCache(){
  const seed=usePlanetSeed()
  return <Cache key={seed} seed={seed}/>
}
function Cache({seed}:{seed:string}){
  const [keys,update]=useState(()=>entries(seed))
  const [confirm,ask]=useState(false)
  const [message,tell]=useState('')
  if(!keys.length&&!message)return null
  function clear(){
    try{
      const current=entries(seed)
      for(const key of keys)if(current.includes(key))localStorage.removeItem(key)
      update(entries(seed))
      tell('Старые счётчики очищены.')
    }catch{tell('Браузер не разрешил очистку.')}
    ask(false)
  }
  return <details className="profileSection profileInterests" data-testid="legacy-cache">
    <summary><HardDrive size={18}/>Старый кэш игры<ChevronDown size={17}/></summary>
    {message&&<p role="status">{message}</p>}
    {!!keys.length&&<>
      <p>Остались старые счётчики игры и занятий на этом устройстве. Сервер их больше не использует. Журнал, настройки и прогресс в аккаунте сохранятся.</p>
      {confirm?<><p>Убрать эти счётчики из браузера? Восстановить их не получится.</p>
        <button type="button" className="profileLink profileOffers" onClick={clear}>Да, очистить счётчики</button>
        <button type="button" className="profileLink" onClick={()=>ask(false)}>Отмена</button></>:
        <button type="button" className="profileLink profileOffers" onClick={()=>ask(true)}>Очистить старый кэш</button>}
    </>}
  </details>
}
