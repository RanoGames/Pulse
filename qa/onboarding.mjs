import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

// Run with node qa/isolated.mjs onboarding. These tasks must work before the interview.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
const browser=await launchBrowser()
try{
  for(const [width,height] of [[1440,900],[768,1024],[390,844],[320,568]]){
    const {context,page,capture,checkResults,calls}=await makeSession(browser,{
      width,height,mobile:width<711,name:'onboarding-'+width
    })
    const by=id=>page.getByTestId(id)
    const role=i=>by('preview-role-'+i)
    const first=width>710?role(0):by('preview-short')
    const field=page.locator('input[name=area]')
    const back=()=>page.locator('.gBack').click()
    const session=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')))
    const personal=async()=>{
      assert.equal(await field.inputValue(),'')
      assert.equal(await by('adult').getAttribute('aria-pressed'),'false')
      assert.equal(await by('minor').getAttribute('aria-pressed'),'false')
      assert.equal(await by('own-profile').count(),0)
      const {person}=await session()
      assert.equal(person.year,'')
      assert.equal(person.tests,false)
      assert.equal(person.project,undefined)
    }
    try{
      await page.goto(url.href)
      await first.waitFor()
      await capture('home')
      const before=await session()
      const entries=width>710?[role(0),role(1),role(2)]:[first]
      for(const entry of entries){
        const bounds=await entry.boundingBox()
        assert.ok(bounds.width>90&&bounds.y+bounds.height<=height,'Task button must be visible')
        assert.ok(await entry.evaluate(el=>{
          const r=el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
        }),'Clipped task button')
      }
      await first.click()
      const panel=page.getByRole('dialog')
      const options=panel.locator('.previewOption')
      for(let i=0;i<3;i++){
        assert.equal(await panel.getAttribute('aria-label'),['Аналитик','Дизайнер','Разработчик'][i])
        assert.equal(await options.count(),3)
        if(!i){
          await options.nth(1).click()
          await panel.getByText('Ещё раз').click()
          assert.equal(await panel.locator('[role=status]').textContent(),'')
        }
        await options.nth(i).click()
        await panel.getByText('Верно!',{exact:true}).waitFor()
        await capture('example-'+i)
        if(i<2)await panel.getByText('Другая роль').click()
      }
      await page.keyboard.press('Escape')
      await panel.waitFor({state:'detached'})
      assert.deepEqual(await session(),before)
      assert.equal(calls.length,0)
      await by('demo').click()
      await by('own-profile').waitFor()
      await page.reload()
      await by('own-profile').waitFor()
      assert.equal(await field.inputValue(),'Бизнес-информатика')
      await back()
      await by('stage-student').click()
      await personal()
      // Going back to the same personal draft should still keep the user's own work.
      await field.fill('Лингвистика')
      await by('minor').click()
      await back()
      await by('stage-student').click()
      assert.equal(await field.inputValue(),'Лингвистика')
      assert.equal(await by('minor').getAttribute('aria-pressed'),'true')
      await back()
      await by('demo').click()
      await by('own-profile').click()
      await personal()
      // Check a pre-update draft that predates the explicit flag.
      await back()
      await by('demo').click()
      await by('own-profile').waitFor()
      await page.evaluate(()=>{
        const key='pulse.gallery.v1',saved=JSON.parse(sessionStorage.getItem(key))
        delete saved.sampleMode
        sessionStorage.setItem(key,JSON.stringify(saved))
      })
      await page.reload()
      await by('own-profile').waitFor()
      await back()
      await by('stage-student').click()
      await personal()
      await checkResults()
    } finally {await context.close()}
  }
} finally {await browser.close()}
