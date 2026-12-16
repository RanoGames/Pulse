import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
const output=await mkdtemp('tmp/profile-qa-')
console.log('Preview',output)
const browser=await launchBrowser()
try{
 for(const [width,height] of [[1440,900],[390,844],[320,568]]){
  const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'})
  try{
   const page=await context.newPage()
   page.setDefaultTimeout(7500)
   const calls=[],errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await context.route('**/*',route=>{
    const target=new URL(route.request().url())
    if(target.origin!==url.origin)return route.abort()
    if(target.pathname.startsWith('/api/'))calls.push(target.pathname)
    return route.continue()
   })
   const by=id=>page.getByTestId(id)
   const mobile=width<=919
   const surface=mobile?by('profile-page'):page.locator('dialog.cbModal[open]')
   const profileURL=mobile?new URL('#profile',url).href:url.href
   const size=()=>surface.evaluate(el=>[document.documentElement,el,el.querySelector('.cbContent')]
     .every(node=>node.scrollWidth-node.clientWidth<=1))
   await page.goto(url.href)
   await by('cabinet-open').waitFor()
   assert(!(await by('access').isVisible()))
   await by('cabinet-open').click()
   await surface.waitFor()
   if(mobile){
     assert.equal(await page.locator('dialog[open]').count(),0)
     assert.equal(await by('cabinet-open').getAttribute('aria-current'),'page')
     assert.equal(await surface.locator('h1').innerText(),'Профиль')
   }
   const demo=by('profile-demo')
   await demo.waitFor()
   await page.evaluate(()=>document.fonts.ready)
   assert.match(await demo.innerText(),/Демо-профиль/)
   assert.equal(await demo.locator('input,textarea,select').count(),0)
   assert.equal(await demo.locator('dt').count(),4)
   assert(await size())
   const avatarWidth=await by('cabinet-open').locator('svg').evaluate(el=>el.getBoundingClientRect().width)
   assert(avatarWidth>=26)
   await page.screenshot({path:output+'/profile-'+width+'.png'})
   assert.equal(await demo.getByRole('button',{name:/Изменить/}).count(),5)
   const count=calls.length
   for(const edit of await demo.getByRole('button',{name:/Изменить/}).all()){
     await edit.click()
     await demo.getByRole('status').waitFor()
     assert(await size())
     assert.equal(page.url(),profileURL)
   }
   assert.equal(calls.length,count)
   await by('access').click()
   await by('access-all').click()
   await page.locator('html[data-large][data-contrast][data-still][data-simple]').waitFor()
   await page.keyboard.press('Escape')
   await page.waitForFunction(()=>document.activeElement?.dataset.testid==='access')
   assert(await size())
   await page.keyboard.press('Escape')
   await page.waitForFunction(()=>document.activeElement?.dataset.testid==='cabinet-open')
   if(mobile){
     await page.waitForURL(url.href)
     await surface.waitFor({state:'hidden'})
     await page.goForward()
     await page.waitForURL(profileURL)
     await demo.waitFor()
     await surface.getByRole('button',{name:'Назад',exact:true}).click()
     await page.waitForURL(url.href)
     await surface.waitFor({state:'hidden'})
   }
   assert.deepEqual(errors,[])
   console.log(width,'profile, edit placeholders, avatar, accessibility and keyboard focus passed')
  }finally{await context.close()}
 }
}finally{await browser.close()}
