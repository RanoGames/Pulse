// Run only on an isolated local Pulse server with disposable organizer keys.
import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const partner=JSON.parse(process.env.PULSE_HR_PARTNERS).studio.token
const browser=await launchBrowser()
try{
 for(const width of [1280,390]){
  const {page,context,capture,checkResults}=await makeSession(browser,{width,height:820,mobile:width<920,name:'roles-'+width})
  const paths=[]
  page.setDefaultTimeout(16000)
  page.on('request',req=>paths.push(new URL(req.url()).pathname))
  async function login(key){
    await page.goto(new URL('/admin',url).href)
    await page.getByLabel('Ключ организатора').fill(key)
    await page.getByRole('button',{name:'Войти',exact:true}).click()
    await page.getByRole('group',{name:'Рабочее место'}).waitFor()
  }
  await login(partner)
  await page.waitForURL(/\/hr$/)
  await page.getByRole('button',{name:'Каталог',exact:true}).click()
  await page.getByText('Добавить запись',{exact:true}).waitFor()
  const analytics=page.getByRole('button',{name:'Аналитика',exact:true})
  assert.equal(await analytics.count(),0)
  assert.ok(!paths.some(p=>/\/hr\/(economy|pilot|outcomes)$/.test(p)))
  if(width===1280)await capture('partner-catalog')
  await page.getByRole('button',{name:'Выйти',exact:true}).click()
  await login(process.env.PULSE_HR_TOKEN)
  await analytics.waitFor()
  await page.getByTestId('economy').waitFor()
  assert.ok(paths.some(p=>p.endsWith('/hr/economy')))
  if(width===1280)await capture('admin-view')
  await checkResults()
  await context.close()
 }
}finally{await browser.close()}
