import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const folder=await mkdtemp(resolve('tmp','qa-local-project-'))
for(const sub of ['src','tests','node_modules','.github/workflows'])await mkdir(join(folder,sub),{recursive:true})
for(const file of ['src/map.py','src/reader.py','tests/test_run.py','src/load.py','node_modules/third.js','README.md','requirements.txt','.github/workflows/unit.yml'])
  await writeFile(join(folder,file),'TEST_CONTENT_MUST_NEVER_BE_UPLOADED')
async function api(path,token,data){
  const res=await fetch(new URL('/api/v1/'+path,url),{method:data?'POST':'GET',redirect:'error',
   headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined})
  assert.equal(res.status,200,path)
  return res.json()
}
const plan=await api('plan',null,{minor:false,answers:[{id:'interest',text:'Хочу писать код на Python и создавать сервисы'}]})
const browser=await launchBrowser()
try{
 for(const width of [1280,390]){
  const {page,context,capture,checkResults}=await makeSession(browser,{width,height:860,mobile:width<920,name:'git-projects-'+width})
  const by=id=>page.getByTestId(id)
  const btn=name=>page.getByRole('button',{name,exact:true})
  const {token,state}=await api('cabinet/create',null,{consent:true,minor:false,guardian:false})
  const journey={plan,selected:'14',started:['14'],done:{},played:{}}
  await api('cabinet/versions',token,{version:state.version,journey})
  const reviews=[]
  page.on('request',req=>{if(req.url().endsWith('/repositories/review'))reviews.push(req.postDataJSON())})
  page.on('pageerror',err=>console.log(err.message))
  try{
   await page.goto(url.href)
   await by('stage-student').waitFor()
   await page.evaluate(({journey,token})=>{
    sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({step:'results',restored:true,person:{minor:false,year:'1'},answers:[],journey}))
    sessionStorage.setItem('pulse.cabinet.session',token)
   },{journey,token})
   await page.reload()
   await by('study-streak').waitFor()
   if(width===1280){
     const sent=[]
     page.on('request',req=>{if(req.url().endsWith('/plan/ask'))sent.push(req.url())})
     await by('ask').click()
     const input=page.getByLabel('Вопрос наставнику')
     await input.fill('Посмотри мои работы https://github.com/example')
     await page.getByRole('button',{name:'Спросить наставника'}).click()
     await by('git-url').waitFor()
     assert.equal(await by('git-url').inputValue(),'https://github.com/example')
     assert.equal(sent.length,0)
     await page.locator('dialog.aiOverlay button[aria-label="Закрыть"]').click()
     await page.goto(url.href)
     await by('study-streak').waitFor({state:'attached'})
   }
   await by('cabinet-open').click()
   await btn('Портфолио').click()
   await by('git-projects').locator('summary').click()
   await by('git-url').fill('https://github.com/example/travel')
   await by('git-find').click()
   await by('git-title').waitFor()
   assert.equal(await by('git-title').inputValue(),'travel')
   await btn('Источники').click()
   await by('git-local').click()
   await by('git-picker').setInputFiles(folder)
   await by('git-title').fill('Маршруты Авроры')
   await by('git-contribution').fill('Построил маршруты автобусов и проверил пересадки')
   await by('git-ai-agent').click()
   await by('git-help').fill('Агент написал тесты. Я проверил крайние случаи.')
   await by('git-review').click()
   await by('git-report').waitFor()
   assert.equal(reviews.length,1)
   assert.deepEqual(reviews[0].local.languages,{Python:4})
   assert.ok(!/TEST_CONTENT|qa-local-project-|map\.py|tests\/|\.github/.test(JSON.stringify(reviews)))
   assert.match(await by('git-report').innerText(),/Агентная разработка/)
   await by('git-report').scrollIntoViewIfNeeded()
   await capture('review')
   await by('git-save').click()
   await by('git-saved').waitFor()
   assert.match(await by('git-total').innerText(),/5/)
   const items=await api('cabinet/portfolio',token)
   assert.equal(items.items.length,1)
   assert.equal(items.items[0].shared,false)
   await page.reload()
   if(width>=920){
     await by('study-streak').waitFor()
     await by('cabinet-open').click()
   }else await by('profile-page').waitFor()
   await btn('Портфолио').click()
   await by('work-entry').waitFor()
   assert.match(await by('work-entry').innerText(),/Маршруты Авроры/)
   await capture('saved')
   await checkResults()
  }catch(e){console.log((await page.locator('body').innerText()).slice(-400));throw e}
  finally{await context.close()}
 }
}finally{await browser.close()}
