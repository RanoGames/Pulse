// Touch uses an explicit hold. Emulated mouse hover on a phone must not
// reopen the hint after a tap, and a hold must never activate the lesson.
export function markerHints(system:HTMLElement,onHold:()=>void,onChange:()=>void){
  let active:HTMLButtonElement|undefined
  let timer=0,held=false
  const selector='button:is([data-step],.cityMarker)'
  const marker=(node:EventTarget|null)=>node instanceof Element?node.closest<HTMLButtonElement>(selector):null
  function clear(){
    window.clearTimeout(timer)
    held=false
    if(!active)return
    active.removeAttribute('data-peek')
    active=undefined
    onChange()
  }
  function position(){
    if(!active)return
    const box=active.getBoundingClientRect()
    const label=active.querySelector<HTMLElement>('.pinText')
    if(!label||!active.isConnected){clear();return}
    const center=box.left+box.width/2
    const half=label.offsetWidth/2+10
    const safe=Math.max(half,Math.min(document.documentElement.clientWidth-half,center))
    active.style.setProperty('--shift',(safe-center)+'px')
    const above=box.top>label.offsetHeight+14&&box.top>system.getBoundingClientRect().top+42
    active.toggleAttribute('data-above',above)
  }
  function show(button:HTMLButtonElement){
    clear()
    active=button
    button.setAttribute('data-peek','')
    position()
    onChange()
  }
  function over(e:PointerEvent){
    const button=marker(e.target)
    if(e.pointerType==='mouse'&&button&&!e.buttons&&button!==active)show(button)
  }
  function out(e:PointerEvent){
    if(e.pointerType==='mouse'&&active&&marker(e.target)===active&&marker(e.relatedTarget)!==active)clear()
  }
  function focus(e:FocusEvent){
    const button=marker(e.target)
    if(button?.matches(':focus-visible'))show(button)
  }
  function blur(e:FocusEvent){
    if(active===e.target)clear()
  }
  function context(e:MouseEvent){
    if(marker(e.target))e.preventDefault()
  }
  function outside(e:PointerEvent){
    if(active&&!system.contains(e.target as Node))clear()
  }
  system.addEventListener('pointerover',over)
  system.addEventListener('pointerout',out)
  system.addEventListener('focusin',focus)
  system.addEventListener('focusout',blur)
  system.addEventListener('contextmenu',context)
  document.addEventListener('pointerdown',outside,true)
  return {
    get visible(){return !!active},
    start(button:HTMLButtonElement,type:string){
      clear()
      // The phone preview can be operated with a desktop mouse as well.
      if(!button.matches(selector)||(type==='mouse'&&innerWidth>=700))return
      timer=window.setTimeout(()=>{
        if(!button.isConnected||!button.matches(selector))return
        show(button)
        held=true
        onHold()
      },430)
    },
    finish(cancel:boolean){
      window.clearTimeout(timer)
      if(cancel)clear()
      else if(held)timer=window.setTimeout(clear,1600)
    },
    clear,position,
    dispose(){
      clear()
      system.removeEventListener('pointerover',over)
      system.removeEventListener('pointerout',out)
      system.removeEventListener('focusin',focus)
      system.removeEventListener('focusout',blur)
      system.removeEventListener('contextmenu',context)
      document.removeEventListener('pointerdown',outside,true)
    }
  }
}
