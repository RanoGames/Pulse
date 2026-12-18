// Real browser test of the public widget, the built React app and its API.
// Both origins use the same isolated child. Do not write widget sessions to demo analytics.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { launchBrowser } from './browser.mjs'

const backend=fileURLToPath(new URL('../backend/',import.meta.url))
const py=join(backend,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python')
const local='127.0.0.1'
const sample={area:'Экономика',year:'2',project:'Анализ расходов в Excel',logic:7,numeric:11,minor:true}
const ignored={email:'private@example.invalid',firstName:'hidden-name',lastName:'hidden-surname',passport:'private-doc',documentDemo:true,health:'hidden-sensitive',guardian:true,sber:true,telephone:'hidden-phone',userId:'hidden-id',university:'hidden-college',notes:'private-notes'}
const localFetch=async (base,path)=>{
  const res=await fetch(new URL(path,base),{redirect:'error',signal:AbortSignal.timeout(3000)})
  assert.equal(res.status,200,path)
  return res
}
let widgetOrigin,partnerHTML
const host=createServer((req,res)=>{
  if(req.url!=='/partner.html'){res.writeHead(204);res.end();return}
  // Keep the real host page, changing only the script source and the example payload.
  const html=partnerHTML.replace('src="/pulse-widget.js"', 'src="'+widgetOrigin+'/pulse-widget.js"')
    .replace(/profile:\{[^}]*\}/,'profile:'+JSON.stringify({...sample,...ignored}))
    .replace(/onChoice:role=>([^\r\n]+)/,'onChoice:role=>{window.selected=role;$1}')
  res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(html)
})
host.listen(0,local)
await once(host,'listening')
const external='http://'+local+':'+host.address().port
// Let the OS choose an available port. Stdin EOF also stops uvicorn on Windows.
const script=`
import sys, socket, threading, uvicorn, os, secrets, tempfile, pathlib
temp = tempfile.TemporaryDirectory()
os.environ.update(PULSE_CABINET_DB=temp.name+'/widget.db',PULSE_ECONOMY_DB=temp.name+'/usage.db',
                  PULSE_SIGNING_KEY=secrets.token_hex(32),PULSE_OPPORTUNITIES_PATH='')
import cabinet_store
cabinet_store.HOME=pathlib.Path(temp.name)
import main
if os.getenv('PULSE_QA_DIST'):
    main.DIST=pathlib.Path(os.environ['PULSE_QA_DIST']).resolve()
sock=socket.socket()
sock.bind(("127.0.0.1",0))
print(sock.getsockname()[1],flush=True)
server=uvicorn.Server(uvicorn.Config("main:app",log_level="error",access_log=False))
def listen():
    sys.stdin.buffer.read(1)
    server.should_exit=True
threading.Thread(target=listen,daemon=True).start()
server.run(sockets=[sock])
`
const child=spawn(process.env.PULSE_TEST_PYTHON||(existsSync(py)?py:'python'),['-B','-c',script],{
  cwd:backend,windowsHide:true,stdio:['pipe','pipe','inherit'],
  env:{...process.env,PULSE_EMBED_ORIGINS:external,GIGACHAT_CREDENTIALS:'',GIGACHAT_ACCESS_TOKEN:'',PULSE_LLAMA_URL:'',PULSE_AUDIT_MEMORY:'1',PULSE_CABINET_POSTGRES:''}
})
let browser
try{
  const port=Number(await new Promise((resolve,reject)=>{
    child.stdout.once('data',line=>resolve(line.toString().trim()))
    child.once('error',reject);child.once('exit',()=>reject(Error('Widget server exited during startup')))
  }))
  assert(Number.isInteger(port)&&port>0)
  widgetOrigin='http://'+local+':'+port
  for(let n=0;n<60;n++){
    try{
      const {mode}=await (await localFetch(widgetOrigin,'/api/health')).json()
      assert.equal(mode,'local')
      break
    }catch(error){if(n===59||child.exitCode!==null)throw error;await wait(150)}
  }
  const policy=async path=>(await localFetch(widgetOrigin,path)).headers.get('content-security-policy')
  partnerHTML=await (await localFetch(widgetOrigin,'/partner.html')).text()
  assert.equal(await policy('/embed'),"frame-ancestors 'self'")
  assert.equal(await policy('/embed?origin='+encodeURIComponent(external)),"frame-ancestors 'self' "+external)
  assert.equal(await policy('/embed?origin=https://unlisted.example'),"frame-ancestors 'self'")
  assert(!(await policy('/')).includes(external))
  assert(!(await policy('/partner.html')).includes(external))
  browser=await launchBrowser()
  await exercise(widgetOrigin,widgetOrigin,1440)
  await exercise(external,widgetOrigin,390)
} finally {
  child.stdin.end()
  host.closeAllConnections();host.close()
  await browser?.close()
  if(child.exitCode===null){
    const timer=setTimeout(()=>child.kill(),3500)
    try{await once(child,'close')}finally{clearTimeout(timer)}
  }
}

async function exercise(origin,server,width){
  const ctx=await browser.newContext({locale:'ru-RU',viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'})
  try{
    const page=await ctx.newPage(),violations=[],bodies=[],requests=[]
    page.setDefaultTimeout(origin===server?35000:7000)
    page.on('pageerror',err=>violations.push(err.message))
    await ctx.route('**/*',async r=>{
      const req=r.request(),u=new URL(req.url())
      if(![origin,server].includes(u.origin)){violations.push('nonlocal request');return r.abort()}
      requests.push(req.url())
      if(req.method()==='POST'){
        if(u.origin!==server)violations.push('POST sent to partner')
        bodies.push({path:u.pathname,value:req.postDataJSON()})
      }
      await r.continue()
    })
    await ctx.addInitScript(()=>{
      window.received=[]
      window.addEventListener('message',e=>{
        if(e.data?.type?.startsWith('pulse:'))window.received.push({origin:e.origin,data:e.data})
      })
    })
    await page.goto(origin+'/partner.html')
    const frame=page.frameLocator('#helper iframe')
    const link=frame.getByRole('link',{name:'Открыть Пульс'})
    await link.waitFor()
    const childFrame=page.frames().find(f=>f.url().startsWith(server+'/embed?'))
    assert(childFrame)
    assert.equal(new URL(childFrame.url()).searchParams.get('origin'),origin)
    assert.equal(await frame.locator('input,textarea,form').count(),0)
    assert.equal(await link.getAttribute('target'),'_blank')
    assert.match(await link.getAttribute('rel'),/noopener/)
    // A login is required and is never performed inside a partner's frame.
    assert.deepEqual(await childFrame.evaluate(()=>window.received),[])
    assert.deepEqual(await page.evaluate(()=>window.received),[])
    assert.ok(!requests.some(r=>/\/api\/(?:interview|v1\/(?:plan|cabinet))/.test(r)))
    assert.ok(bodies.every(r=>r.path==='/api/v1/visits'))
    assert.deepEqual(violations,[])
    console.log('PASS',width,'allowed frame, no forwarded profile, sign-in outside frame')
  }finally{await ctx.close()}
}
