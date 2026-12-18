import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

// Run with node qa/isolated.mjs access-policy, never against saved student sessions.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
const browser=await launchBrowser()
try{
 for (const [width,height] of [[1366,768],[375,812]]) {
   const {context,page,calls,checkResults}=await makeSession(browser,{width,height,name:'access-policy-'+width})
   const by=id=>page.getByTestId(id)
   const key=k=>page.keyboard.press(k)
   async function checkLayout(){
     await page.evaluate(()=>document.fonts.ready)
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   }
   async function hit(id,k='Enter'){
     const target=typeof id==='string'?by(id):id
     await target.waitFor()
     for(let i=0;i<36;i++){
       if(await target.evaluate(e=>document.activeElement===e)){
         assert(await target.evaluate(e=>e.matches(':focus-visible')),String(id))
         await key(k)
         return
       }
       await key('Tab')
     }
     throw Error('Cannot reach '+id+' at '+width)
   }
   try {
     await page.goto(url.href)
     await by('guest-login').waitFor()
     assert.equal(await by('auth-submit').count(),0)
     await hit('cabinet-open')
     await by('guest-profile').waitFor()
     assert.equal(await by('profile-demo').count(),0)
     await hit('access')
     await hit('access-all')
     await hit('access-simple','Space')
     assert.equal(await by('access-all').innerText(),'Включить всё')
     await hit('access-all')
     await page.locator('html[data-large][data-contrast][data-still][data-simple]').waitFor()
     assert.equal(await page.getByRole('switch',{checked:true}).count(),4)
     const small=await page.getByRole('dialog',{name:'Доступность'}).getByRole('button').or(page.getByRole('switch')).evaluateAll(buttons=>
       buttons.filter(b=>b.getBoundingClientRect().height<44).map(b=>[b.className,b.innerText,b.getBoundingClientRect().height]))
     assert.deepEqual(small,[])
     await checkLayout()
     await key('Escape')
     await page.waitForFunction(()=>document.activeElement?.dataset.testid==='access')
     await key('Escape')
     await page.waitForFunction(()=>document.activeElement?.dataset.testid==='cabinet-open')
     await page.reload()
     await page.locator('html[data-large][data-contrast][data-still][data-simple]').waitFor()
     await hit('stage-student')
     await hit(page.getByRole('combobox'))
     await key('Home')
     await key('Enter')
     assert.equal(await page.locator('.gAge,[data-testid=adult],[data-testid=minor],[data-testid=guardian]').count(),0)
     await checkLayout()
     await hit('next')
     await by('interview').waitFor()
     assert.equal(calls.at(-1)?.education.year,'1')
     assert(!('minor' in calls.at(-1)))
     assert(!('guardian' in calls.at(-1)))
     await page.getByText('Что хочешь выбрать или найти?',{exact:true}).waitFor()
     await checkLayout()
     // Consent is explicitly chosen at signup. Exercise both options from the keyboard.
     await page.goto(new URL('#register',url).href)
     await by('auth-consent').waitFor()
     assert.equal(await by('auth-consent').isChecked(),false)
     assert.equal(await by('auth-guardian').isChecked(),false)
     await hit('auth-consent','Space')
     assert.equal(await by('auth-consent').isChecked(),true)
     await key('ArrowDown')
     assert.equal(await by('auth-guardian').isChecked(),true)
     assert.equal(await by('auth-consent').isChecked(),false)
     await key('ArrowUp')
     assert.equal(await by('auth-guardian').isChecked(),false)
     await hit('guest-return')
     await by('interview').waitFor()
     await checkResults()
   } finally {await context.close()}
 }
} finally {await browser.close()}
