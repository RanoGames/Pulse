// Run with node qa/isolated.mjs student-login. Uses only synthetic accounts.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const browser=await launchBrowser()
const reports=new URL('./reports/student-login/',import.meta.url)
await mkdir(reports,{recursive:true})
const name='Марс_'+randomBytes(4).toString('hex')
const pass=randomBytes(17).toString('hex')
const errors=[]
async function visitCount(){
 const response=await fetch(new URL('/api/v1/method/visits',url),{
   headers:{Authorization:'Bearer '+process.env.PULSE_METHOD_TOKEN},redirect:'error'
 })
 assert.equal(response.status,200)
 return (await response.json()).visits
}
async function device(width,visits){
 const p=await browser.newPage({viewport:{width,height:width>600?860:844},locale:'ru-RU',serviceWorkers:'block',reducedMotion:'reduce'})
 p.setDefaultTimeout(13000)
 await p.route('**/*',r=>new URL(r.request().url()).origin===url.origin||r.request().url().startsWith('data:')?r.continue():r.abort())
 p.on('pageerror',e=>{errors.push(e.message);console.log('Page error',e.message)})
 if(visits)p.on('response',response=>{
   const r=response.request()
   if(r.method()==='POST'&&r.url().endsWith('/api/v1/visits')){
     visits.push({status:response.status(),data:r.postDataJSON(),headers:r.headers()})
   }
 })
 await p.goto(url.href)
 return p
}
async function shot(p,title){
 const {fileURLToPath}=await import('node:url')
 await p.evaluate(()=>document.fonts.ready)
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
 await p.screenshot({path:fileURLToPath(new URL(title+'.png',reports)),fullPage:true})
}
async function checkDownload(page){
 const link=page.getByRole('link',{name:'Скачать приложение',exact:true})
 await link.waitFor()
 assert.equal(await link.getAttribute('href'),'/download/')
 assert.equal(await link.getAttribute('target'),'_blank')
 assert.ok(await link.evaluate(a=>a.getBoundingClientRect().bottom<=innerHeight))
 await link.click({trial:true})
}
async function submit(p,action,login,password,expected=200){
 const by=id=>p.getByTestId(id)
 await by('auth-login').fill(login)
 await by('auth-password').fill(password)
 if(action==='register')await by('auth-consent').check()
 const res=p.waitForResponse(r=>r.url().endsWith('/cabinet/'+action))
 await by('auth-submit').click()
 const r=await res
 assert.equal(r.status(),expected)
 if(expected!==200){await p.locator('.studentAuth [role=alert]').waitFor();return}
 await p.waitForFunction(()=>!location.hash&&document.querySelector('.studentAuth')===null)
}
try{
 const before=await visitCount(),visits=[]
 const p=await device(1366,visits)
 const by=id=>p.getByTestId(id)
 const hit=async target=>{const el=typeof target==='string'?by(target):target;await el.waitFor();await el.evaluate(n=>n.click())}
 async function requiresAccount(){
   await by('auth-consent').waitFor()
   assert.equal(await by('auth-guest').count(),0)
   assert.equal(await by('stage-student').count(),0)
   assert.equal(await by('stage-school').count(),0)
   assert.equal(await by('interview').count(),0)
   await p.getByText(/IP-адрес/).waitFor()
 }
 await requiresAccount()
 await checkDownload(p)
 await shot(p,'register')
 for(const client of ['?desktop=windows','?desktop=linux','?mobile=android']){
   await p.goto(new URL(client,url).href)
   await requiresAccount()
   assert.equal(await by('auth-download').count(),0)
 }
 for(const path of ['#profile','#start','#paths','#ranking/all','?study=1','?assistant=1','/embed']){
   await p.goto(new URL(path,url).href)
   await requiresAccount()
 }
 await p.evaluate(()=>sessionStorage.setItem('pulse.demo.access',String(Math.floor(Date.now()/1000)+3600)+'.'+'0'.repeat(64)))
 await p.goto(new URL('?hr-demo=1',url).href)
 await p.getByText('Нужна новая тестовая анкета').waitFor()
 assert.equal(await by('stage-student').count(),0)
 await p.goto(new URL('/partner.html',url).href)
 const frame=p.frameLocator('iframe[title="Карьерный помощник"]')
 await frame.getByRole('link',{name:'Открыть Пульс'}).waitFor()
 assert.equal(await frame.locator('input').count(),0)
 assert.equal(await frame.getByTestId('interview').count(),0)
 await p.goto(url.href)
 await requiresAccount()
 console.log('PASS registration required for direct URLs, unknown hashes, widget and unauthorized demo')
 await submit(p,'register',name,pass)
 await by('stage-student').waitFor()
 assert.equal(await by('student-login').innerText(),name)
 await p.reload()
 await by('student-login').waitFor()
 assert.ok(visits.length>=2)
 assert.equal(new Set(visits.map(v=>v.data.id)).size,1)
 for(const {data,status,headers} of visits){
   assert.equal(status,204)
   assert.deepEqual(Object.keys(data).sort(),['id','seconds'])
   assert.equal(headers.authorization,undefined)
   assert.equal(headers.referer,undefined)
 }
 assert.equal(await visitCount(),before+1)
 console.log('PASS one visit across registration and reloads, no credentials or URL sent')
 await hit('stage-student')
 await hit(p.getByRole('combobox'))
 await hit(p.getByRole('option').nth(1))
 await p.locator('[name=area]').fill('Информатика')
 await hit('adult')
 await hit('next')
 for(let i=0;i<8;i++){
   await p.locator('[data-testid="review"],[data-testid="example"]:not(:disabled)').first().waitFor()
   if(await by('review').count())break
   const [r]=await Promise.all([p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/interview')),hit(by('example').first())])
   await r.finished()
 }
 await hit('match-5')
 await hit('confirm')
 const v=()=>p.waitForResponse(r=>r.url().endsWith('/cabinet/versions')&&r.request().method()==='POST')
 const first=v()
 await hit(by('choose').first())
 assert.equal((await first).status(),200)
 const next=v()
 await hit(p.locator('.gStep .gCheck').first())
 assert.equal((await next).status(),200)
 assert.equal(await p.evaluate(x=>[...Object.values(sessionStorage),...Object.values(localStorage)].some(v=>v.includes(x)),pass),false)
 console.log('PASS registration, interview, signed map, autosave')
 const phone=await device(390)
 await phone.getByTestId('auth-consent').waitFor()
 await phone.getByRole('link',{name:'Работодателям'}).waitFor()
 assert.equal(await phone.getByTestId('stage-student').count(),0)
 await shot(phone,'register-mobile')
 await phone.setViewportSize({width:320,height:568})
 await checkDownload(phone)
 await shot(phone,'register-compact')
 await phone.setViewportSize({width:390,height:844})
 await submit(phone,'register',name.toLowerCase(),pass,409)
 await phone.getByTestId('auth-switch').click()
 await phone.waitForURL(/#login$/)
 await checkDownload(phone)
 await submit(phone,'login',name,pass+'x',401)
 await submit(phone,'login',name.toLowerCase(),pass)
 await phone.locator('.gStep .gCheck[aria-checked=true]').first().waitFor()
 assert.equal(await phone.locator('.gStep .gCheck').count(),10)
 await phone.getByTestId('cabinet-open').click()
 await phone.getByTestId('account-logout').waitFor()
 assert.equal(await phone.getByTestId('profile-demo').count(),0)
 const old=await phone.evaluate(()=>sessionStorage.getItem('pulse.cabinet.session'))
 await phone.getByTestId('account-logout').click()
 await phone.getByTestId('auth-submit').waitFor()
 assert.equal(await phone.evaluate(()=>sessionStorage.getItem('pulse.cabinet.session')),null)
 assert.equal((await phone.request.get(new URL('/api/v1/cabinet/me',url).href,{headers:{Authorization:'Bearer '+old}})).status(),401)
 await phone.getByTestId('auth-switch').click()
 await submit(phone,'register','other_'+name,pass)
 await phone.getByTestId('stage-student').waitFor()
 assert.equal(await phone.locator('.gStep').count(),0)
 await p.reload()
 await p.locator('.gStep .gCheck[aria-checked=true]').first().waitFor()
 assert.deepEqual(errors,[])
 console.log('PASS second device, duplicate, wrong password, logout, independent sessions, separate user')
 const legacy=await device(390)
 const legacyBy=id=>legacy.getByTestId(id)
 const resp=await legacy.request.post(new URL('/api/v1/cabinet/create',url).href,{data:{consent:true}})
 const oldCabinet=await resp.json()
 await legacyBy('auth-switch').click()
 await legacyBy('auth-legacy').click()
 await legacyBy('legacy-key').fill(oldCabinet.token)
 await legacyBy('legacy-enter').click()
 await legacy.getByRole('heading',{name:'Привяжи логин'}).waitFor()
 await legacy.goto(new URL('#profile',url).href)
 await legacy.getByRole('heading',{name:'Привяжи логин'}).waitFor()
 assert.equal(await legacyBy('stage-school').count(),0)
 await submit(legacy,'register','old_'+name,pass)
 await legacyBy('student-login').waitFor()
 const bearer=await legacy.evaluate(()=>sessionStorage.getItem('pulse.cabinet.session'))
 const state=key=>legacy.request.get(new URL('/api/v1/cabinet/me',url).href,{headers:{Authorization:'Bearer '+key}})
 assert.equal((await state(oldCabinet.token)).status(),401)
 assert.equal((await (await state(bearer)).json()).id,oldCabinet.state.id)
 await legacyBy('stage-school').click()
 await legacy.getByRole('combobox').click()
 await legacy.getByRole('option').nth(1).click()
 await legacyBy('minor').click()
 await legacyBy('next').click()
 await legacy.getByRole('alert').getByText(/согласие/).or(legacy.locator('.error').filter({hasText:'согласие'})).first().waitFor()
 await legacyBy('guardian').click()
 await legacyBy('next').click()
 await legacyBy('interview').waitFor()
 const minor=await (await state(bearer)).json()
 assert.equal(minor.guardian&&minor.minor,true)
 const revoke=await legacy.request.post(new URL('/api/v1/cabinet/guardian',url).href,{headers:{Authorization:'Bearer '+bearer},data:{agree:false}})
 assert.equal(revoke.status(),200)
 await legacy.reload()
 await legacy.getByText('Кабинет приостановлен').waitFor()
 assert.equal(await legacyBy('interview').count(),0)
 assert.deepEqual(errors,[])
 console.log('PASS old key migration, guardian consent and suspension')
}finally{await browser.close()}
