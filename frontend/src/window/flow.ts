import './flow.css'

const tabs:Record<string,string>={
  map:'.planPane>.gTabs',
  profile:'.cbStudent .cbTabs',
  jobs:'.jobsPage>.jobSwitch',
}
const geometryKeys=['--flow-x','--flow-y','--flow-w','--flow-h']
function hasDetail(nodes:NodeList){
  for(const node of nodes)if(node instanceof Element&&node.matches('.profileFocus,.pathDirectory'))return true
  return false
}

// Route changes, tabs and profile details are React-owned. Keep all geometry
// reads in ResizeObserver, after layout, and track just the visible tab bar.
export function attachFlow(surface:HTMLElement){
  const root=document.documentElement
  const reduced=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)')
  const quiet=()=>reduced.matches||root.matches('[data-still],[data-window-still],[data-simulation],[data-contrast]')
  const content=surface.querySelector<HTMLElement>('.gallery .gMain')
  const gallery=content?.parentElement
  const main=()=>gallery?.classList.contains('hasDeskNav')?content:null
  const page=()=>main()?gallery?.dataset.page??'':''
  let current=page()
  let bar:HTMLElement|null=null
  let selected:HTMLElement|null=null
  let check:Animation|undefined
  // Open a sheet along the line from its trigger to the centre of the pane.
  function anchor(event:Event){
    const sheet=event.target
    if(!(sheet instanceof HTMLDialogElement)||!sheet.classList.contains('gSheet')||sheet.open||quiet())return
    const opener=document.activeElement
    if(!opener||!surface.contains(opener))return
    const box=opener.getBoundingClientRect()
    const x=(box.left+box.width/2-innerWidth/2)*.13
    const y=(box.top+box.height/2-innerHeight/2)*.13
    sheet.style.setProperty('--sheet-x',x+'px')
    sheet.style.setProperty('--sheet-y',y+'px')
  }
  const size=new ResizeObserver(()=>{
    if(!bar||!selected||!selected.isConnected)return
    const width=selected.offsetWidth
    if(!width)return
    const geometry=[selected.offsetLeft,selected.offsetTop,width,selected.offsetHeight]
    for(let i=0;i<geometryKeys.length;i++){
      const value=geometry[i]+'px'
      const key=geometryKeys[i]
      if(bar.style.getPropertyValue(key)!==value)bar.style.setProperty(key,value)
    }
    if(!bar.hasAttribute('data-flow'))bar.setAttribute('data-flow','')
  })
  function follow(next:HTMLElement|null){
    if(next!==bar){
      size.disconnect()
      if(bar){
        bar.removeAttribute('data-flow')
        for(const key of geometryKeys)bar.style.removeProperty(key)
      }
      bar=next
      selected=null
      if(bar)size.observe(bar)
    }
    const button=bar?.querySelector<HTMLElement>(':scope>button[aria-pressed=true]')??null
    if(button===selected)return false
    const switched=!!selected&&!!button
    if(selected)size.unobserve(selected)
    selected=button
    if(selected)size.observe(selected)
    return switched
  }
  function locate(){
    return follow(tabs[current]?content?.querySelector<HTMLElement>(tabs[current])??null:null)
  }
  const toTop=()=>main()?.scrollTo({top:0,behavior:'instant'})
  const mut=new MutationObserver(records=>{
    const next=page()
    if(next!==current){
      current=next
      locate()
      toTop()
      return
    }
    if(!current)return
    let refresh=false,detail=false
    for(const r of records){
      const target=r.target
      if(!(target instanceof HTMLElement))continue
      if(r.attributeName==='aria-pressed'){
        if(target.parentElement===bar)refresh=true
      }else if(r.attributeName==='aria-checked'){
        if(target.classList.contains('gCheck')&&!quiet()){
          check?.cancel()
          check=target.animate([{scale:'.9'},{scale:'1'}],{duration:155,easing:'ease-out'})
        }
      }else if(r.attributeName==='data-direction'){
        if(target.classList.contains('profileFocus'))detail=true
      }else if(r.type==='childList'){
        // These are direct React insertion points. Skip unrelated updates in
        // the chat, planet canvas, task lists and forms without walking them.
        const cls=target.classList
        if((cls.contains('studyProfile')||cls.contains('pathsPage'))&&
           (hasDetail(r.addedNodes)||hasDetail(r.removedNodes)))detail=true
        if(target===bar)refresh=true
        if(!bar&&tabs[current]&&(cls.contains('cbContent')||cls.contains('phoneProfileTarget')||
          cls.contains('jobsPage')||cls.contains('planPane')||target===content))refresh=true
      }
    }
    if(bar&&!bar.isConnected)locate()
    else if(refresh){
      if(!bar)locate()
      else if(follow(bar)&&current==='profile')detail=true
    }
    if(detail)toTop()
  })
  const samePage=(e:MouseEvent)=>{
    if(current!=='map'&&current!=='ranking'&&e.target instanceof Element&&e.target.closest('.desktopSlot button[aria-current]')){
      main()?.scrollTo({top:0,behavior:quiet()?'instant':'smooth'})
    }
  }
  // The field list has its full layout height while ::details-content uncovers
  // it. Keep the summary on screen and leave a user's own scrolling alone.
  let pendingFields=0
  function showFields(event:Event){
    const fold=event.target
    if(!(fold instanceof HTMLDetailsElement)||!fold.matches('.cbIdentity>.cbFold'))return
    window.clearTimeout(pendingFields)
    const viewport=main()
    if(!fold.open||!viewport||!fold.closest('[data-clear]'))return
    const top=viewport.scrollTop
    pendingFields=window.setTimeout(()=>{
      if(!fold.isConnected||!fold.open||Math.abs(top-viewport.scrollTop)>1)return
      const card=fold.parentElement!,fields=fold.querySelector('dl')
      if(!fields)return
      const area=viewport.getBoundingClientRect()
      const rect=card.getBoundingClientRect()
      const bottom=Math.max(rect.bottom,fields.getBoundingClientRect().bottom+14)
      const shift=Math.min(bottom-area.bottom+18,rect.top-area.top-18)
      if(shift>1)viewport.scrollTo({top:top+shift,behavior:quiet()?'instant':'smooth'})
    },quiet()?0:155)
  }
  surface.addEventListener('beforetoggle',anchor,true)
  surface.addEventListener('toggle',showFields,true)
  surface.addEventListener('click',samePage,{capture:true,passive:true})
  mut.observe(surface,{subtree:true,childList:true,attributeFilter:['aria-pressed','aria-checked','data-page','data-direction']})
  locate()
  return ()=>{
    window.clearTimeout(pendingFields)
    surface.removeEventListener('toggle',showFields,true)
    surface.removeEventListener('beforetoggle',anchor,true)
    surface.removeEventListener('click',samePage,true)
    mut.disconnect()
    check?.cancel()
    follow(null)
  }
}
