// Run node scripts/export-aurora.mjs first. Exercises the packaged game without network access.
import {launchBrowser} from './browser.mjs'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'

const {outputFiles}=await esbuild.build({entryPoints:['frontend/src/quests/Arts.ts'],bundle:true,format:'esm',write:false})
const {arts}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const browser=await launchBrowser()
try{
 const page=await browser.newPage({viewport:{width:1170,height:820},serviceWorkers:'block',reducedMotion:'reduce'})
 const errors=[]
 page.setDefaultTimeout(12000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(/GL_INVALID|too many errors|GL_OUT_OF_MEMORY|Maximum update/.test(m.text()))errors.push(m.text())})
 await page.route(/https?:.*/,route=>{errors.push(route.request().url());route.abort()})
 const by=id=>page.getByTestId(id),game=by('legacy-game'),canvas=by('legacy-scene')
 const path=pathToFileURL('tmp/Aurora/Pulse-Aurora.html').href
 await page.goto(path+'#16')
 const enter=async (id,final=false)=>{
   const roles=page.locator('.professions button')
   assert.equal(await roles.count(),36)
   await roles.nth(id-1).click()
   await page.locator('.actions button').nth(+final).click()
   await page.locator('[data-testid="legacy-scene"][data-zoom]').waitFor()
   assert.equal(await canvas.getAttribute('data-tone'),String(id))
 }
 const back=async()=>{await by('legacy-back').click();await game.waitFor({state:'hidden'})}
 await enter(16,true)
 await by('quest-complete').waitFor()
 await back()
 await enter(16)
 assert.equal(await game.getAttribute('data-level'),'0')
 for(const [i,t] of arts[16].entries()){
   const q=page.locator('.qControl')
   assert.equal(await page.locator('.lcPanel').getAttribute('data-kind'),t.kind)
   if(t.kind==='number'){
     for(const [j,value] of t.answers.entries())await q.locator('input').nth(j).fill(value)
   }else if(t.kind==='match'){
     for(const [j,value] of t.answers.entries())await q.locator('select').nth(j).selectOption(value)
   }else if(t.kind==='tune')await q.locator('input[type=number]').fill(t.answers[0])
   else for(const a of t.answers)await q.getByRole('button',{name:a,exact:true}).first().click()
   if(i===2){
     const preview=page.locator('.qTicket')
     assert.match(await preview.innerText(),/18:10/)
     await by('quest-tour').click()
     assert.equal(await game.getAttribute('data-mode'),'explore')
     await by('quest-tour').click()
     assert.match(await preview.innerText(),/18:10/)
   }
   await by('quest-run').click()
   await by('quest-next').waitFor()
   assert.equal(await canvas.getAttribute('data-work'),String(i+1))
   await by('quest-next').click()
 }
 const download=page.waitForEvent('download')
 await by('quest-complete').getByText('Скачать журнал решений').click()
 const file=await download
 const text=await readFile(await file.path(),'utf8')
 assert.equal(text.match(/Навык —/g)?.length,10)
 assert.match(text,/Обсерватория на холме/)
 await back()
 await page.reload()
 await enter(16)
 await by('quest-complete').waitFor()
 await back()
 await enter(3)
 assert.equal(await game.getAttribute('data-level'),'0')
 await back()
 await enter(14)
 await by('legacy-code').fill('print("Аврора")')
 await by('legacy-run').click()
 await by('legacy-next').waitFor()
 await back()
 await enter(16)
 assert.equal(await game.getAttribute('data-level'),'10')
 assert.deepEqual(errors,[])
 console.log('Offline HTML, final preview, 10 missions and ticket, journal download, persistence, separate Python OK')
}finally{await browser.close()}
