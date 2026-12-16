import {useCallback,useEffect,useLayoutEffect,useState} from 'react'
import {BriefcaseBusiness,LayoutGrid,Orbit,Sparkles,UserRound} from 'lucide-react'

const tabs=[
  {page:'paths',id:'map-top',label:'Обучение',Icon:Orbit},
  {page:'chat',id:'ask',label:'ИИ',Icon:Sparkles},
  {page:'profile',id:'cabinet-open',label:'Профиль',Icon:UserRound},
  {page:'jobs',id:'tab-jobs',label:'Работа',Icon:BriefcaseBusiness},
  {page:'more',id:'menu',label:'Ещё',Icon:LayoutGrid}
] as const
export type PhonePage=typeof tabs[number]['page']|'map'|'ranking'
export type PhoneMenu={page:PhonePage,go:(page:PhonePage)=>void,chatHeader?:HTMLDivElement|null,profilePending?:number}

export function usePhoneLayout(){
  const [phone,setPhone]=useState(()=>matchMedia('(max-width:919px)').matches)
  useEffect(()=>{
    const media=matchMedia('(max-width:919px)')
    const update=()=>setPhone(media.matches)
    update()
    media.addEventListener('change',update)
    return ()=>media.removeEventListener('change',update)
  },[])
  return phone
}

type Route=PhonePage|`profile/${string}`
function route():Route{
  const hash=location.hash.slice(1)
  if(/^profile\/\d+$/.test(hash))return hash as Route
  if(hash==='ranking')return hash
  return hash==='profile'||hash==='interests'?'profile':tabs.find(t=>t.page===hash)?.page??'map'
}

// Keep the selected track in the journey. History only records the current
// section, so Back never discards answers, changes role or resets the plan.
export function usePhonePages(phone:boolean,hasMap:boolean){
  const [current,select]=useState(route)
  const detail=current.startsWith('profile/')?current.slice(8):undefined
  const section=detail?'profile':current as PhonePage
  // The ranking has its own address on both phone and desktop.
  const page=(phone||section==='ranking')&&(hasMap||section==='profile')?section:'map'
  const direction=hasMap&&page==='profile'?detail:undefined
  const openDirection=useCallback((id:string)=>{
    if(page!=='profile'||!hasMap)return
    history.pushState({pulseFrom:'profile'},'',location.pathname+location.search+'#profile/'+id)
    select('profile/'+id as Route)
  },[page,hasMap])
  const go=useCallback((next:PhonePage)=>{
    if(next===page){
      if(direction){
        if(history.state?.pulseFrom==='profile')history.back()
        else{
          history.replaceState({pulseFrom:null},'',location.pathname+location.search+'#profile')
          select('profile')
        }
        return
      }
      const still=document.documentElement.hasAttribute('data-still')||matchMedia('(prefers-reduced-motion: reduce)').matches
      document.querySelector<HTMLElement>('.gMain h1[tabindex]:not([hidden] *)')?.focus({preventScroll:true})
      window.scrollTo({top:0,behavior:still?'instant':'smooth'})
      return
    }
    history.pushState({...history.state,pulseFrom:page},'',location.pathname+location.search+'#'+next)
    select(next)
  },[page,direction])
  const back=useCallback(()=>{
    if(direction){go('profile');return}
    if(history.state?.pulseFrom)history.back()
    else{
      history.replaceState(history.state,'',location.pathname+location.search)
      select('map')
    }
  },[direction,go])
  useEffect(()=>{
    const sync=()=>select(route())
    window.addEventListener('popstate',sync)
    window.addEventListener('hashchange',sync)
    return ()=>{
      window.removeEventListener('popstate',sync)
      window.removeEventListener('hashchange',sync)
    }
  },[])
  useLayoutEffect(()=>{
    if(section===page)return
    if(route()!=='map')history.replaceState({...history.state,pulseFrom:null},'',location.pathname+location.search)
    select('map')
  },[section,page])
  useEffect(()=>{
    if(page==='map')return
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!event.defaultPrevented&&!document.querySelector('dialog[open]')){
        event.preventDefault()
        back()
      }
    }
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[page,back])
  useLayoutEffect(()=>{
    if(!phone&&page!=='ranking')return
    const title=page==='ranking'?'Рейтинг':page==='profile'?'Профиль':hasMap?(page==='map'?'Карта развития':tabs.find(t=>t.page===page)?.label):undefined
    const previous=document.title
    if(title)document.title='Пульс · '+title
    if(page!=='profile'&&!document.activeElement?.matches('[data-testid=cabinet-open]')){
      document.querySelector<HTMLElement>('.gMain h1[tabindex]:not([hidden] *)')?.focus({preventScroll:true})
    }
    window.scrollTo({top:0,behavior:'instant'})
    return ()=>{if(title)document.title=previous}
  },[phone,hasMap,page])
  return {page,go,back,direction,openDirection}
}

export function PhoneNav({page,go,profilePending=0}:PhoneMenu){
  const active=page==='map'||page==='ranking'?'paths':page
  const index=tabs.findIndex(t=>t.page===active)
  return <div className="phoneSlot">
    <nav className="gNav phoneTabs" aria-label="Основная навигация" data-testid="phone-nav">
      <div className="phoneTrack">
        {tabs.map(({page:key,id,Icon,label})=><button type="button" key={key}
          data-testid={id} onClick={()=>go(key)} aria-current={active===key?'page':undefined}>
          <Icon size={22} aria-hidden="true"/><span>{label}</span>
          {key==='profile'&&profilePending>0&&<i className="navNotice" data-testid="cabinet-pending" aria-label="Есть новые сообщения"/>}
        </button>)}
        {index>=0&&<i aria-hidden="true" style={{left:(index+.5)*100/tabs.length+'%'}}/>}
      </div>
    </nav>
  </div>
}
