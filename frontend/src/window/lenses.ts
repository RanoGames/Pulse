import {bevel} from '../crystal/Pane'

const targets='.desktopSlot .gNav,.planPane>.gTabs,.planPane>.gRoad,.planPane>.gAside,.courseEvent,.learningPlanet>.rankingOpen,.learningPlanet>.legacyEntry'

// Reuse the thin specular rim across pages. No displacement texture or
// backdrop reads per frame. Only generate a missing size after first paint.
export function attachLenses(surface:HTMLElement){
  const cache=new Map<string,string>()
  const mounted=new Set<HTMLElement>()
  const pending=new Set<HTMLElement>()
  let timer=0

  function paint(){
    timer=0
    const el=pending.values().next().value
    if(!el)return
    pending.delete(el)
    if(el.isConnected){
      const w=el.offsetWidth,h=el.offsetHeight
      const r=Math.min(w/2,h/2,parseFloat(getComputedStyle(el).borderTopLeftRadius))
      if(w>8&&h>8&&r&&w*h<1150000){
        const key=[w,h,r,devicePixelRatio].join('-')
        let url=cache.get(key)
        if(!url){
          const canvas=document.createElement('canvas')
          bevel(w,h,r,canvas,false)
          url='url("'+canvas.toDataURL()+'")'
          if(cache.size>=20)cache.delete(cache.keys().next().value!)
        }
        cache.delete(key)
        cache.set(key,url)
        el.style.setProperty('--facet',url)
      }else el.style.removeProperty('--facet')
    }
    if(pending.size)schedule()
  }
  function schedule(){
    if(timer)return
    timer=window.requestIdleCallback
      ?window.requestIdleCallback(paint,{timeout:160})
      :window.setTimeout(paint,20)
  }
  const sizes=new ResizeObserver(entries=>{
    for(const {target} of entries)pending.add(target as HTMLElement)
    schedule()
  })
  function add(el:HTMLElement){
    if(mounted.has(el))return
    mounted.add(el)
    sizes.observe(el)
  }
  const changes=new MutationObserver(records=>{
    for(const el of mounted){
      if(surface.contains(el))continue
      sizes.unobserve(el)
      pending.delete(el)
      mounted.delete(el)
    }
    for(const record of records)for(const node of record.addedNodes){
      if(!(node instanceof HTMLElement)||!node.isConnected)continue
      if(node.matches(targets))add(node)
      node.querySelectorAll<HTMLElement>(targets).forEach(add)
    }
  })
  changes.observe(surface,{childList:true,subtree:true})
  surface.querySelectorAll<HTMLElement>(targets).forEach(add)
  return ()=>{
    if(window.cancelIdleCallback)window.cancelIdleCallback(timer)
    else clearTimeout(timer)
    changes.disconnect()
    sizes.disconnect()
    mounted.forEach(el=>el.style.removeProperty('--facet'))
  }
}
