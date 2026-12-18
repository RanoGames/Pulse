import {createContext,useContext,useLayoutEffect,useRef,useSyncExternalStore,type ReactNode} from 'react'
import {Blend} from 'lucide-react'
import {studentKey} from './StudentStorage'

const root=document.documentElement
// Old previews enabled glass by default. Only an explicit profile choice
// should start the effects in the student app.
const key=()=>studentKey('pulse.appearance.v1')
const AppearanceAvailable=createContext(false)
// Separate loaders preserve Vite's distinct CSS preload lists in production.
const themes={
  desktop:()=>import('./window/theme'),
  mobile:()=>import('./mobileTheme'),
}
function preference(){
  try{return localStorage.getItem(key())==='glass'}catch{return false}
}
// The cabinet may finish restoring after this module was imported.
let active:{owner:string,value:boolean}|undefined
function readGlass(){
  const owner=key()
  if(active?.owner!==owner)active={owner,value:preference()}
  return active.value
}
const events=new EventTarget()
function observe(f:()=>void){
  events.addEventListener('change',f)
  return ()=>events.removeEventListener('change',f)
}
function useGlass(){return useSyncExternalStore(observe,readGlass)}

// A landscape phone can cross the desktop breakpoint. Keep touch devices on
// the lightweight material and honour system accessibility in both modes.
const solid=window.matchMedia('(forced-colors: active), (prefers-reduced-transparency: reduce)')
const touch=window.matchMedia('(hover: none) and (pointer: coarse)')
function observeDisplay(f:()=>void){
  for(const media of [solid,touch])media.addEventListener('change',f)
  return ()=>{for(const media of [solid,touch])media.removeEventListener('change',f)}
}
function chooseGlass(value:boolean){
  active={owner:key(),value}
  try{localStorage.setItem(key(),value?'glass':'classic')}catch{/* Private browsing. */}
  events.dispatchEvent(new Event('change'))
}

export function StudentAppearance({desktop,disabled,children}:{desktop:boolean,disabled:boolean,children:ReactNode}){
  const display=useSyncExternalStore(observeDisplay,()=>solid.matches?'solid':touch.matches?'touch':'fine')
  const allowed=!disabled&&display!=='solid'&&!root.hasAttribute('data-window-preview')
  const mode=useGlass()&&allowed?(desktop&&display==='fine'?'desktop':'mobile'):null
  const surface=useRef<HTMLDivElement>(null)
  // Keep the application mounted across changes so the current tab, drafts
  // and focus survive. Phones never load the desktop lens engine.
  useLayoutEffect(()=>{
    if(!mode)return
    const el=surface.current!,page=el.parentElement!
    let cancelled=false,detach:(()=>void)|undefined
    themes[mode]().then(({applyGlass})=>{
      if(!cancelled)detach=applyGlass(page,el)
    }).catch(()=>{
      if(!cancelled)chooseGlass(false)
    })
    return ()=>{cancelled=true;detach?.()}
  },[mode])
  return <AppearanceAvailable.Provider value={allowed}>
    <div className="studentTheme">
      {mode==='desktop'&&<div className="plate" aria-hidden="true"/>}
      <div ref={surface}>{children}</div>
    </div>
  </AppearanceAvailable.Provider>
}

export function GlassSwitch(){
  const enabled=useGlass()
  if(!useContext(AppearanceAvailable))return null
  return <button className="glassSwitch" aria-label="Liquid Glass 80%" title={enabled?'Выключить Liquid Glass':'Включить Liquid Glass'}
    type="button" aria-pressed={enabled} onClick={()=>chooseGlass(!enabled)} data-testid="glass-toggle">
    <Blend size={19} strokeWidth={1.85} aria-hidden="true"/><span>Liquid Glass 80%</span>
    <i aria-hidden="true"/>
  </button>
}
