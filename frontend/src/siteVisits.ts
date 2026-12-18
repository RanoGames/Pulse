// One random visit per tab. Keep it through the reload after login, and never
// attach the URL, student identity, referrer, typed answers or access key.
const key='pulse.visit.v1'
const expiry=30*60_000
type Visit={id:string,seen:number,ms:number}
function fresh():Visit{
  return {id:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),
    seen:Date.now(),ms:0}
}
function restore():Visit{
  try{
    const raw=sessionStorage.getItem(key)
    if(!raw||raw.length>192)return fresh()
    const old=JSON.parse(raw),age=Date.now()-old?.seen
    if(typeof old?.id==='string'&&/^[a-f0-9]{32}$/.test(old.id)&&Number.isSafeInteger(old.seen)
      &&age>=0&&age<expiry&&Number.isFinite(old.ms)&&old.ms>=0&&old.ms<86_400_000)
      return {id:old.id,seen:old.seen,ms:old.ms}
  }catch{/* In private browsing, use a temporary visit. */}
  return fresh()
}
function start(){
  let visit=restore()
  let visible:number|undefined
  let timer:number|undefined
  function report(leave=false){
    const now=performance.now()
    const time=Date.now()
    if(time-visit.seen>=expiry)visit=fresh()
    else if(visible!==undefined)visit.ms+=Math.min(35_000,Math.max(0,now-visible))
    visible=leave?undefined:now
    visit.seen=time
    try{sessionStorage.setItem(key,JSON.stringify(visit))}catch{/* Optional. */}
    void fetch('/api/v1/visits',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},keepalive:leave,
      body:JSON.stringify({id:visit.id,seconds:Math.floor(visit.ms/1000)})}).catch(()=>{})
  }
  function stop(){
    if(visible===undefined)return
    window.clearInterval(timer)
    report(true)
  }
  function show(){
    if(document.hidden||visible!==undefined)return
    report()
    timer=window.setInterval(()=>report(),30_000)
  }
  document.addEventListener('visibilitychange',()=>document.hidden?stop():show())
  window.addEventListener('pagehide',stop)
  window.addEventListener('pageshow',show)
  show()
}
if(window.top===window&&!/^\/(method|hr|admin|tg)\/?$/.test(location.pathname)
  &&!new URLSearchParams(location.search).has('hr-demo'))start()
export {}
