// node qa/isolated.mjs role-complete
import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'

const base=new URL(process.env.PULSE_URL)
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(base.hostname,'127.0.0.1')
const browser=await launchBrowser()
try{
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:width>710?720:844},
    serviceWorkers:'block',reducedMotion:'reduce',permissions:[]})
  const page=await context.newPage()
  const by=id=>page.getByTestId(id)
  const errors=[],attempts=[]
  page.setDefaultTimeout(11000)
  page.on('pageerror',e=>errors.push(e.message))
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    return url.origin===base.origin||url.protocol==='data:'?route.continue():route.abort()
  })
  page.on('request',req=>{
    if(req.url().endsWith('/api/v1/plan/adjust'))attempts.push(req.postDataJSON().played)
  })
  await page.goto(base.href)
  for(const first of (width>710?[2,0,1]:[0])){
    await by(width>710?'preview-role-'+first:'preview-short').click()
    const seen=new Set()
    for(let i=0;i<3;i++){
      const box=page.locator('.previewQuestion')
      const prompt=await box.locator('h3').innerText()
      assert(!seen.has(prompt))
      seen.add(prompt)
      await box.locator('.previewOption').nth(i).click()
      if(i<2)await box.getByText('Другая роль').click()
    }
    await by('preview-score').waitFor()
    assert.equal(await page.getByText('Другая роль').count(),0)
    await by('preview-finish').click()
    await page.locator('.previewQuestion').waitFor({state:'detached'})
  }
  await by('stage-student').click()
  await page.getByRole('combobox',{name:'Курс'}).click()
  await page.getByRole('option',{name:'1 курс',exact:true}).click()
  async function submit(button){
    const [res]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/interview'),button.click()])
    assert.equal(res.status(),200)
    return res.json()
  }
  let survey=await submit(by('next'))
  for(let n=0;n<10&&survey.question;n++){
    await by('interview').getByRole('heading',{name:survey.question.text,exact:true}).waitFor()
    survey=await submit(by('example').first())
  }
  await by('match-5').click()
  await by('confirm').click()
  const card=by('results').locator('article.gCard').first()
  await card.getByTestId('play').click()
  const prompts=new Set()
  for(let i=0;i<3;i++){
    const title=await by('scene').locator('h1').innerText()
    assert(!prompts.has(title))
    prompts.add(title)
    await by('option').nth(i).click()
    await by('verdict').waitFor()
    if(i===0){
      await by('leave').click()
      await card.getByTestId('play').click()
    }else if(i===1)await by('scene-next').click()
  }
  await by('score').waitFor()
  await by('leave').click()
  await card.getByTestId('play').click()
  await by('score').waitFor()
  assert.equal(await by('scene-next').count(),0)
  assert.equal(await by('scene-breakdown').locator('li').count(),3)
  await by('choose').click()
  await by('map').waitFor()
  assert.deepEqual(attempts,[[0],[0,1],[0,1,2]])
  assert.deepEqual(errors,[])
  console.log('PASS',width,'three starter tasks, role resume, finish, review, map')
  await context.close()
 }
}finally{await browser.close()}
