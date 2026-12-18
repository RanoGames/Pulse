import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
import {checkAppearance,glassStudent,setGlass} from './glass-controls.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs glass-pages')
const browser=await launchBrowser()
try{
 const {page,checkResults}=await makeSession(browser,{width:1366,height:840,name:'glass-pages'})
 const by=id=>page.getByTestId(id)
 const account=await glassStudent()
 await page.addInitScript(key=>sessionStorage.setItem('pulse.cabinet.session',key),account.token)
 await page.goto(url.href)
 await by('desktop-nav').waitFor()
 await checkAppearance(page,false)
 const draft='Какие навыки стоит развивать в первую очередь?'
 const editor=by('chat-page').getByLabel('Вопрос наставнику')
 await by('ask').click()
 await editor.fill(draft)
 await checkAppearance(page,false)
 await by('cabinet-open').click()
 await setGlass(page,true)
 await by('ask').click()
 assert.equal(await editor.inputValue(),draft,'Draft after enabling Liquid Glass')
 await checkAppearance(page,true)
 await by('cabinet-open').click()
 await by('profile-page').waitFor()
 await page.reload()
 await by('desktop-nav').waitFor()
 await checkAppearance(page,true,true)
 const assertGlassPane=async selector=>{
   const pane=page.locator(selector).first()
   await pane.waitFor()
   const surface=await pane.evaluate(el=>{
     const style=getComputedStyle(el)
     return {base:style.backgroundColor,gradient:style.backgroundImage.includes('gradient'),rim:style.boxShadow!=='none'}
   })
   assert.deepEqual(surface,{base:'rgba(0, 0, 0, 0)',gradient:true,rim:true},selector)
 }
 await assertGlassPane('.cbPage .cbIdentity')
 await by('access').click()
 await assertGlassPane('dialog.gSheet[open]')
 await page.locator('dialog.gSheet[open]').getByRole('button',{name:'Закрыть',exact:true}).click()
 await page.locator('dialog.gSheet[open]').waitFor({state:'detached'})
 await page.emulateMedia({forcedColors:'active'})
 await checkAppearance(page,false)
 await page.emulateMedia({forcedColors:'none'})
 await checkAppearance(page,true,true)
 const routes=[['map-top','paths'],['ask','chat'],['cabinet-open','profile'],['tab-jobs','jobs'],['menu','more']]
 for(const [id,route] of routes){
   await by(id).click()
   await by(route+'-page').waitFor()
   assert.equal(new URL(page.url()).hash,'#'+route)
   assert.equal(await page.locator('dialog[open]').count(),0)
   await checkAppearance(page,true,route==='profile')
   for(const width of [390,919,920,1366]){
     await page.setViewportSize({width,height:840})
     const nav=by(width<920?'phone-nav':'desktop-nav')
     await nav.waitFor()
     await by(route+'-page').waitFor()
     await checkAppearance(page,true,route==='profile')
     assert.equal(await page.locator('.phoneTabs').count(),1)
     assert.equal(await by(id).getAttribute('aria-current'),'page')
     const state=await nav.evaluate(el=>({
       overflow:document.documentElement.scrollWidth>innerWidth+1,
       buttons:[...el.querySelectorAll('button')].map(btn=>{
         const r=btn.getBoundingClientRect()
         return btn.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
       })
     }))
     assert.deepEqual(state,{overflow:false,buttons:routes.map(()=>true)},route+' '+width)
   }
 }
 await page.goBack()
 await by('jobs-page').waitFor()
 await page.goForward()
 await by('more-page').waitFor()
 await by('ask').click()
 await editor.fill(draft)
 await by('cabinet-open').click()
 await setGlass(page,false)
 await by('ask').click()
 assert.equal(await editor.inputValue(),draft,'Draft after disabling Liquid Glass')
 await by('cabinet-open').click()
 await by('profile-page').waitFor()
 await page.reload()
 await by('desktop-nav').waitFor()
 await checkAppearance(page,false,true)
 // Re-enter on a phone wider than the desktop breakpoint, with a saved preference.
 const mobile=await browser.newContext({hasTouch:true,viewport:{width:960,height:440},serviceWorkers:'block'})
 try{
   const phone=await mobile.newPage()
   await phone.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
   await phone.addInitScript(({token,id})=>{
     sessionStorage.setItem('pulse.cabinet.session',token)
     localStorage.setItem('pulse.owner.'+id+'.pulse.appearance.v1','glass')
   },account)
   await phone.goto(new URL('#profile',url).href)
   await phone.getByTestId('profile-page').waitFor()
   await checkAppearance(phone,true,true)
 }finally{await mobile.close()}
 await checkResults()
}finally{await browser.close()}
