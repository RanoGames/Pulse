import './window/clear.css'
import './MobileGlass.css'
import './MobileGlassDialogs.css'

// The keyboard may shrink only the visual viewport (in particular on iOS).
// Avoid layout work while scrolling a document with no focused editor.
export function applyGlass(){
  const root=document.documentElement
  const viewport=window.visualViewport
  root.dataset.glass='mobile'
  let frame=0
  function reset(){
    root.style.removeProperty('--glass-height')
    root.style.removeProperty('--glass-top')
    delete root.dataset.glassKeyboard
  }
  function update(){
    frame=0
    if(!viewport||viewport.scale!==1||!document.activeElement?.matches('input,textarea,[contenteditable=true]')){
      reset()
      return
    }
    const height=Math.round(viewport.height)
    root.style.setProperty('--glass-height',height+'px')
    root.style.setProperty('--glass-top',Math.round(viewport.offsetTop)+'px')
    root.toggleAttribute('data-glass-keyboard',window.innerHeight-height>85)
  }
  function queue(){
    if(!frame)frame=requestAnimationFrame(update)
  }
  update()
  viewport?.addEventListener('resize',queue)
  viewport?.addEventListener('scroll',queue)
  document.addEventListener('focusin',queue)
  document.addEventListener('focusout',queue)
  return ()=>{
    viewport?.removeEventListener('resize',queue)
    viewport?.removeEventListener('scroll',queue)
    document.removeEventListener('focusin',queue)
    document.removeEventListener('focusout',queue)
    cancelAnimationFrame(frame)
    reset()
    if(root.dataset.glass==='mobile')delete root.dataset.glass
  }
}
