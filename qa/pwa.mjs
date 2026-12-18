import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {createServer} from 'node:http'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
async function openAccount(page){
 await page.goto(url.href)
 await page.getByTestId('auth-login').fill('pwa_'+randomBytes(6).toString('hex'))
 await page.getByTestId('auth-password').fill(randomBytes(15).toString('hex'))
 await page.getByTestId('auth-consent').check()
 await page.getByTestId('auth-submit').click()
 await page.getByTestId('stage-school').waitFor()
}
const browser=await launchBrowser()
let fixture
try{
 const context=await browser.newContext({locale:'ru-RU',viewport:{width:390,height:844},reducedMotion:'reduce'})
 const p=await context.newPage()
 p.setDefaultTimeout(7500)
 await openAccount(p)
 const output=new URL('../output/',import.meta.url)
 await mkdir(output,{recursive:true})
 const id=name=>p.getByTestId('pwa-'+name)
 async function checkLayout(width,height){
   await p.setViewportSize({width,height})
   await id('install').waitFor()
   const ui=await p.evaluate(async()=>{
     await document.fonts.ready
     const demo=document.querySelector('[data-testid=demo]')
     const first=document.querySelector('[data-testid=stage-school]')
     const offer=document.querySelector('.pwaOffer')
     return {fits:document.documentElement.scrollWidth<=innerWidth,
       above:offer.getBoundingClientRect().bottom<=first.getBoundingClientRect().top,
       bottom:Math.round(demo.getBoundingClientRect().bottom)}
   })
   assert.ok(ui.fits&&ui.above&&ui.bottom<=height,JSON.stringify({width,height,...ui}))
   await p.screenshot({path:fileURLToPath(new URL('pwa-phone-'+width+'.png',output))})
 }
 for(const [w,h] of [[320,568],[375,667],[390,844]])await checkLayout(w,h)
 await id('install').click()
 await p.getByRole('dialog',{name:'Пульс на телефоне'}).getByText(/Chrome/).waitFor()
 await p.keyboard.press('Escape')
 await id('dismiss').click()
 await p.reload()
 await p.getByTestId('stage-school').waitFor()
 assert.equal(await id('install').count(),0)
 await p.getByTestId('menu').click()
 await id('menu').click()
 await p.getByRole('button',{name:'Понятно'}).click()
 await p.keyboard.press('Escape')
 await p.evaluate(()=>localStorage.removeItem('pulse.install.hideUntil'))
 await p.reload()
 await id('install').waitFor()
 await p.evaluate(()=>{
   window.prompted=0
   const evt=new Event('beforeinstallprompt',{cancelable:true})
   evt.prompt=async()=>{window.prompted++}
   evt.userChoice=Promise.resolve({outcome:'accepted'})
   window.dispatchEvent(evt)
 })
 await id('install').click()
 await id('install').waitFor({state:'detached'})
 assert.equal(await p.evaluate(()=>window.prompted),1)
 await p.reload()
 await p.getByTestId('stage-school').waitFor()
 assert.equal(await id('install').count(),0)
 const iphone=await browser.newPage({viewport:{width:375,height:812},locale:'ru-RU',userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'})
 iphone.setDefaultTimeout(7500)
 await openAccount(iphone)
 await iphone.getByTestId('pwa-install').click()
 await iphone.getByRole('dialog',{name:'Пульс на телефоне'}).getByText(/Safari/).waitFor()
 await iphone.screenshot({path:fileURLToPath(new URL('pwa-iphone-guide.png',output)),animations:'disabled'})
 await iphone.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}))
 await iphone.reload()
 await iphone.getByTestId('stage-school').waitFor()
 assert.equal(await iphone.getByTestId('pwa-install').count(),0)
 await iphone.close()
 const android=await browser.newPage({viewport:{width:390,height:844},locale:'ru-RU'})
 android.setDefaultTimeout(7500)
 await openAccount(android)
 await android.getByTestId('pwa-install').waitFor()
 await android.evaluate(()=>window.dispatchEvent(new Event('appinstalled')))
 await android.getByTestId('pwa-install').waitFor({state:'detached'})
 await android.goto(new URL('/?study=1',url).href)
 assert.equal(await android.locator('link[rel="manifest"]').count(),0)
 await android.close()
 console.log('PASS install on small screens, manual paths, dismissal, native prompt simulation, standalone')
 await p.waitForFunction(()=>navigator.serviceWorker?.controller)
 const manifestURL=await p.locator('link[rel=manifest]').getAttribute('href')
 assert.equal(manifestURL,'/manifest.webmanifest')
 const manifest=await p.request.get(new URL(manifestURL,url).href)
 assert.equal(manifest.status(),200)
 const data=await manifest.json()
 assert.equal(data.display,'standalone')
 assert.equal(data.start_url,'/')
 for(const side of [192,512]){
   const icon=data.icons.find(i=>i.sizes===side+'x'+side)
   const img=await p.request.get(new URL(icon.src,url).href)
   assert(img.ok())
   const png=await img.body()
   assert.equal(png.readUInt32BE(16),side)
   assert.equal(png.readUInt32BE(20),side)
 }
 if(browser.browserType().name()==='chromium'){
   const client=await context.newCDPSession(p)
   const manifestCheck=await client.send('Page.getAppManifest')
   assert.deepEqual(manifestCheck.errors.filter(e=>e.critical),[])
   const check=await client.send('Page.getInstallabilityErrors')
   // Playwright's isolated context is always private, where installation is disabled.
   assert.deepEqual(check.installabilityErrors.filter(e=>e.errorId!=='in-incognito'),[])
   if(check.installabilityErrors.length)console.log('Playwright private context blocks OS installation.')
 }
 const health=await p.evaluate(async()=>{
   const r=await fetch('/api/health')
   return r.status
 })
 assert.equal(health,200)
 await p.evaluate(()=>sessionStorage.setItem('pwa-test','test-data-private'))
 await context.setOffline(true)
 await p.reload({waitUntil:'domcontentloaded'})
 await p.getByRole('heading',{name:'Нет связи с сервером'}).waitFor()
 assert(!(await p.content()).includes('test-data-private'))
 assert.equal(await p.locator('script').count(),0)
 assert.deepEqual(await p.evaluate(()=>caches.keys()),[])
 await p.screenshot({path:fileURLToPath(new URL('pwa-offline.png',output))})
 assert(await p.evaluate(async()=>{try{await fetch('/api/health',{cache:'no-store'});return false}catch{return true}}))
 await context.setOffline(false)
 await p.getByRole('link',{name:'Повторить попытку'}).click()
 await p.getByTestId('stage-school').waitFor()
 console.log('PASS manifest, icons, offline shell and recovery')

 // A disposable origin lets us simulate successive releases and an unavailable server.
 const sw=await (await p.request.get(new URL('/sw.js',url).href)).text()
 let release='one',status=200,stall=false,attempts=0
 fixture=createServer((req,res)=>{
   if(req.url==='/sw.js'){
     res.setHeader('content-type','text/javascript')
     res.end(sw)
   }else{
     if(req.url==='/'){
       attempts++
       if(stall){stall=false;return}
     }
     res.writeHead(status,{'content-type':'text/html','cache-control':'max-age=7200'})
     res.end('<!doctype html><title>'+release+'</title><h1>'+release+'</h1>')
   }
 })
 await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+fixture.address().port
 await p.goto(origin+'/')
 await p.evaluate(()=>navigator.serviceWorker.register('/sw.js'))
 await p.waitForFunction(()=>navigator.serviceWorker.controller)
 for(const version of ['two','three']){
   release=version
   const r=await p.goto(origin+'/')
   assert(r.fromServiceWorker())
   assert.equal(await p.title(),version)
 }
 for(const path of ['/admin','/tg','/hr','/embed','/api/health','/api/v1/exports/map.pdf','/?key=qa-only']){
   const r=await p.goto(origin+path)
   assert(!r.fromServiceWorker(),path+' must pass through')
 }
 release='retry'
 attempts=0
 stall=true
 await p.goto(origin+'/',{timeout:17000})
 assert.equal(await p.title(),release)
 assert.equal(attempts,2)
 console.log('PASS stalled navigation retried once')
 status=503
 attempts=0
 await p.goto(origin+'/')
 await p.getByRole('heading',{name:'Нет связи с сервером'}).waitFor()
 assert.equal(attempts,1)
 assert.deepEqual(await p.evaluate(()=>caches.keys()),[])
 console.log('PASS two consecutive updates, excluded routes, server failure, zero cached responses')
}finally{
 await browser.close()
 fixture?.close()
}
