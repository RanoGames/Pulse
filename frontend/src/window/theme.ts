import './window.css'
import {attachFlow} from './flow'
import {attachLenses} from './lenses'
import './clear.css'
import './theme.css'
import './surfaces.css'

// Use the existing page and scroll surface in place. There is no window
// controller, resize/drag handler or second instance of the student app.
export function applyGlass(page:HTMLElement,surface:HTMLElement){
  const root=document.documentElement
  root.dataset.glass='desktop'
  page.classList.add('windowDesk','windowFrame')
  page.setAttribute('data-clear','')
  surface.classList.add('windowSurface')
  const stopFlow=attachFlow(surface)
  const stopLenses=attachLenses(surface)
  return ()=>{
    stopFlow()
    stopLenses()
    surface.classList.remove('windowSurface')
    page.classList.remove('windowDesk','windowFrame')
    page.removeAttribute('data-clear')
    if(root.dataset.glass==='desktop')delete root.dataset.glass
  }
}
