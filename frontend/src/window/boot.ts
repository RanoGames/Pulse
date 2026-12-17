// Set the temporary student before loading the modules that read the session.
async function startWindow(){
  if(!['/','/index.html','/window.html','/clear.html'].includes(location.pathname)) {
    await import('../main')
    return
  }
  const response=await fetch('/api/preview/window',{cache:'no-store',mode:'same-origin'})
  if(!response.ok)throw Error('preview unavailable')
  const demo=await response.json()
  if(!demo.seed||!demo.token||!demo.state?.journey)throw Error('invalid preview')
  if(sessionStorage.getItem('pulse.window.preview')!==demo.seed){
    sessionStorage.setItem('pulse.cabinet.session',demo.token)
    sessionStorage.setItem('pulse.planet.account.v1',demo.seed)
    sessionStorage.setItem('pulse.gallery.v1',JSON.stringify(demo.state))
    sessionStorage.setItem('pulse.window.preview',demo.seed)
  }
  // The current preview uses the same profile setting as the student app.
  // Keep the original movable window on its separate comparison route.
  if(location.pathname==='/clear.html'||matchMedia('(max-width:919px)').matches) {
    await import('../main')
    return
  }
  document.documentElement.setAttribute('data-window-preview','')
  await import('./Desk')
}
startWindow().catch(()=>{
  const message=document.querySelector('#splash span')
  if(message)message.textContent='Не удалось открыть демо. Обнови страницу.'
})
