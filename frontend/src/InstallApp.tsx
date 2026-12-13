import {useEffect,useState} from 'react'
import {ChevronRight,Download,Share,X} from 'lucide-react'
import {Sheet} from './GalleryUI'
import './InstallApp.css'

type InstallPrompt=Event & {
  prompt:()=>Promise<unknown>
  userChoice:Promise<{outcome:'accepted'|'dismissed'}>
}
declare global {
  interface Window {pulseInstallPrompt?:InstallPrompt}
}

const mobile=matchMedia('(max-width: 710px), (pointer: coarse)')
const standalone=matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)')
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
const snooze='pulse.install.hideUntil'
const installed='pulse.install.installed'
function remembered(key:string){
  try{return Number(localStorage.getItem(key))>Date.now()}catch{return false}
}
function remember(key:string){
  try{localStorage.setItem(key,String(Date.now()+30*86400000))}catch{/* private browsing */}
}
function eligible(){
  return mobile.matches&&!!document.querySelector('link[rel=manifest]')&&!standalone.matches&&
    !(navigator as Navigator & {standalone?:boolean}).standalone
}

export function useInstallApp(){
  const [available,setAvailable]=useState(eligible)
  const [muted,setMuted]=useState(()=>remembered(snooze))
  const [done,setDone]=useState(()=>!window.pulseInstallPrompt&&remembered(installed))
  const [guide,setGuide]=useState(false)
  const [busy,setBusy]=useState(false)
  function dismiss(){setMuted(true);remember(snooze)}
  function complete(){
    delete window.pulseInstallPrompt
    setGuide(false);setDone(true);remember(installed)
  }
  useEffect(()=>{
    const update=()=>setAvailable(eligible())
    const ready=()=>setDone(false)
    window.addEventListener('beforeinstallprompt',ready)
    window.addEventListener('appinstalled',complete)
    mobile.addEventListener('change',update)
    standalone.addEventListener('change',update)
    return ()=>{
      window.removeEventListener('beforeinstallprompt',ready)
      window.removeEventListener('appinstalled',complete)
      mobile.removeEventListener('change',update)
      standalone.removeEventListener('change',update)
    }
  },[])
  async function install(){
    const prompt=window.pulseInstallPrompt
    if(!prompt){setGuide(true);return}
    delete window.pulseInstallPrompt
    setBusy(true)
    try{
      await prompt.prompt()
      if((await prompt.userChoice).outcome==='accepted')complete()
      else dismiss()
    }catch{setGuide(true)}
    finally{setBusy(false)}
  }
  if(!available||done)return {}
  return {
    banner:!muted&&<aside className="pwaOffer" aria-label="Приложение на телефоне">
      <button type="button" disabled={busy} onClick={install} data-testid="pwa-install">
        <Download size={19}/>Установить Пульс<ChevronRight size={17}/>
      </button>
      <button type="button" data-testid="pwa-dismiss" aria-label="Скрыть предложение установки" onClick={dismiss}><X size={18}/></button>
    </aside>,
    menu:<button type="button" disabled={busy} onClick={install} data-testid="pwa-menu"><Download/>Установить Пульс</button>,
    guide:guide&&<Sheet title="Пульс на телефоне" close={()=>setGuide(false)}>
      {ios?<ol className="gHow pwaSteps">
        <li>Открой сайт в Safari и нажми <Share aria-hidden size={17}/> «Поделиться».</li>
        <li>Выбери «На экран „Домой“».</li>
        <li>Если есть переключатель «Открыть как веб-приложение», включи его. Нажми «Добавить».</li>
      </ol>:<ol className="gHow pwaSteps">
        <li>Открой сайт в Chrome на телефоне.</li>
        <li>В меню ⋮ нажми «Установить и создать ярлык» → «Установить». В некоторых версиях пункт называется «Добавить на главный экран».</li>
        <li>Подтверди установку. Если кнопки нет, попробуй открыть сайт в обычной вкладке браузера.</li>
      </ol>}
      <button type="button" className="gPrimary" onClick={()=>{dismiss();setGuide(false)}}>Понятно</button>
    </Sheet>
  }
}
