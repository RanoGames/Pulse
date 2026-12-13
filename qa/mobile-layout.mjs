import assert from 'node:assert/strict'
import {makeSession,url} from './checks.mjs'
import {launchBrowser} from './browser.mjs'

// Keep these interviews out of the platform's conversion metrics.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs mobile-layout')
const browser=await launchBrowser()
const issues=[]
async function check(width,height){
 const {context,page,capture,checkResults}=await makeSession(browser,{width,height,mobile:true,name:'mobile-'+width})
 const by=id=>page.getByTestId(id)
 const dismiss=async()=>{await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'hidden'})}
 const submit=target=>Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/interview')),target.tap()])
 try {
  await page.addInitScript(()=>{
   Object.defineProperty(navigator,'canShare',{value:data=>data.files[0]?.type==='application/pdf'})
   Object.defineProperty(navigator,'share',{value:async data=>{
     window.sharedHeader=await data.files[0].slice(0,4).text()
   }})
  })
  await page.goto(url.href);await by('stage-student').waitFor();await capture('welcome')
  await by('menu').tap();await by('sber').waitFor();await capture('menu');await dismiss()
  await by('demo').tap();await capture('education')
  await submit(by('next'))
  for(let i=0;i<8;i++){
   await page.locator('[data-testid="review"],[data-testid="example"]:not(:disabled)').first().waitFor()
   if(await by('review').count())break
   if(!i)await capture('question')
   await submit(by('example').first())
  }
  await by('review').waitFor();await capture('review')
  await by('match-5').tap();await by('confirm').tap();await by('choose').first().waitFor()
  await capture('compare')
  await by('choose').first().tap();await by('map').waitFor();await capture('map')
  await page.route('**/api/health',r=>r.fulfill({json:{mode:'local',status:'ok',telegram_enabled:false}}))
  await by('exports').tap()
  await by('share-pdf').waitFor()
  await capture('exports')
  assert.equal(await by('tg-link').count(),0)
  await by('share-pdf').tap()
  await page.waitForFunction(()=>window.sharedHeader==='%PDF')
  await page.locator('dialog[open]').waitFor({state:'hidden'})
  await page.unroute('**/api/health')
  await by('more').tap();await by('menu-interview').waitFor();await capture('tools');await dismiss()
  // Show the additional consent control without connecting this test site to GigaChat.
  await page.route('**/api/health',r=>r.fulfill({json:{mode:'gigachat',status:'ok'}}))
  await by('ask').tap()
  const field=page.getByLabel('Вопрос наставнику')
  await field.waitFor();await by('mentor-direct').waitFor();await capture('chat')
  await field.fill('Какой первый шаг?')
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/v1/plan/ask')),field.press('Enter')])
  await page.locator('.mMessage.assistant').waitFor();await capture('reply')
  await page.setViewportSize({width,height:Math.round(height*.57)})
  await field.tap();await capture('keyboard')
  const scroll=await page.locator('.mDialog[open] .mScroll').boundingBox()
  const input=await field.boundingBox()
  assert.ok(scroll.height>=96,'No space to read the reply with the keyboard open')
  assert.ok(input.y>=scroll.y+scroll.height&&input.y+input.height<=page.viewportSize().height,'Composer outside the viewport')
  await checkResults()
 }catch(error){issues.push(width+' '+error.message);await capture('failure').catch(()=>{})}
 finally{await context.close()}
}
try{
 await Promise.all([[320,568],[360,740],[390,844],[430,932]].map(([w,h])=>check(w,h)))
 assert.deepEqual(issues,[])
}finally{await browser.close()}
