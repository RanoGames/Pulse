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
     await input.fill('Проверь проект (https://github.com/example/travel)')
     await page.getByRole('button',{name:'Спросить наставника'}).click()
     await by('git-url').waitFor()
     assert.equal(await by('git-url').inputValue(),'https://github.com/example/travel')
     await by('git-mismatch').waitFor()
     assert.equal(await by('git-profile-link').count(),1)
     assert.equal(sent.length,0)
     await page.locator('dialog.aiOverlay button[aria-label="Закрыть"]').click()
     await page.goto(url.href)
     await by('study-streak').waitFor({state:'attached'})
   }
   await by('cabinet-open').click()
   await btn('Портфолио').click()
   // Intercept the external project and cloud leg only. Never fetch a remote repository in QA.
   const projects=[]
   const cloud=[]
   let responseMode='generated'
   const profile='https://github.com/example'
   const project={name:'travel',url:profile+'/travel'}
   const issued=[]
   await page.route('**/repositories/challenge',r=>{
     assert.deepEqual(r.request().postDataJSON(),{url:project.url})
     const file='pulse-verify-'+(issued.length+1).toString(16).padStart(32,'0')+'.txt'
     issued.push(file)
     return r.fulfill({json:{file,expires:Math.floor(Date.now()/1000)+900,replaces:false}})
   })
   await page.route('**/api/health',r=>r.fulfill({json:{mode:'gigachat',database:'sqlite',status:'ok'}}))
   await page.route('**/repositories/projects',r=>{
     projects.push(r.request().postDataJSON())
     const other={name:'weather',url:profile+'/weather'}
     return r.fulfill({json:{sources:[{url:profile,host:'github.com'}],projects:[projects.at(-1).url===other.url?other:project]}})
   })
   await page.route('**/repositories/review',r=>{
     const data=r.request().postDataJSON()
     if(data.local)return r.fallback()
     cloud.push(data)
     const generated=!!data.compose_cloud&&responseMode!=='failed'
     const verified=!!data.control_file&&data.control_file===issued.at(-1)
     const review={source:'GitHub',complexity:'Модульный',readiness:'Нужна проверка запуска',
       signals:['README'],skills:['Python'],ai:'Без ИИ',fork:false,partial:false,
       score_reason:verified?'+2 за структуру':'Без баллов',points:verified?2:0,
       control_verified:verified,engine:generated?'gigachat':'rules',generated,
       ...(data.include_code?{code_samples_used:responseMode==='generated'?2:0}:{}),
       assessment:'Обнаружено несколько модулей.',
       next:'Добавь тест на пересадку.',question:'Как определяется остановка?'}
     return r.fulfill({json:{item:{title:'travel',review},exp:0,signature:'test'}})
   })
   await by('git-projects').locator('summary').click()
   await by('git-url').fill('https://github.com/example/travel')
   await by('git-mismatch').waitFor()
   await by('git-profile-link').click()
   assert.equal(await by('git-url').inputValue(),profile)
   assert.deepEqual(projects,[])
   await by('git-find').click()
   await by('git-match').waitFor()
   assert.deepEqual(projects,[{url:profile,remember:true}])
   assert.equal(await by('git-url').inputValue(),project.url)
   for(const link of ['https://github.com/other/travel','https://github.com/example-other/travel',
     'https://github.com/example/travel/blob/main/README.md','https://github.com.evil.invalid/example/travel']){
      await by('git-url').fill(link)
      await by('git-mismatch').waitFor()
      assert.equal(await by('git-find').isDisabled(),true)
   }
   assert.equal(projects.length,1)
   await by('git-url').fill(project.url)
   await by('git-find').click()
   await by('git-title').waitFor()
   assert.deepEqual(projects[1],{url:project.url,remember:false})
   assert.equal(await by('git-title').inputValue(),'travel')
   await by('git-contribution').fill('Добавил точки пересадки')
   await by('git-ai-none').click()
   await by('git-use-model').waitFor()
   assert.equal(await by('git-use-model').isChecked(),false)
   const include=by('git-include-code')
   assert.equal(await include.count(),0)
   await by('git-review').click()
   await by('git-engine').waitFor()
   assert.equal(cloud[0].compose_cloud,false)
   assert.equal(cloud[0].use_model,false)
   assert.equal(cloud[0].include_code,undefined)
   assert.match(await by('git-engine').innerText(),/без генерации/)
   assert.match(await by('git-points').innerText(),/Без баллов/)
   assert.match(await by('git-control-status').innerText(),/не подтверждён/)
   assert.equal(cloud[0].control_file,undefined)
   await btn('Уточнить вклад').click()
   const challenge=async()=>{
     await by('git-challenge').click()
     await by('git-control-file').waitFor()
     assert.equal(await by('git-control-file').innerText(),issued.at(-1))
   }
   await challenge()
   await by('git-control-file').scrollIntoViewIfNeeded()
   await capture('control-file')
   await by('git-control-skip').click()
   assert.equal(await by('git-control-file').count(),0)
   await challenge()
   await by('git-use-model').check()
   assert.equal(await include.isChecked(),false)
   await include.check()
   await by('git-use-model').uncheck()
   assert.equal(await include.count(),0)
   await by('git-use-model').check()
   assert.equal(await include.isChecked(),false,'Revoking consent also clears code consent')
   await by('git-review').click()
   await by('git-engine').waitFor()
   assert.equal(cloud[1].compose_cloud,true)
   assert.equal(cloud[1].control_file,issued.at(-1))
   assert.match(await by('git-control-status').innerText(),/подтверждён доступ на запись/)
   assert.equal(cloud[1].use_model,true)
   assert.equal(cloud[1].compose_local,false)
   assert.equal(cloud[1].include_code,undefined,'Metadata consent does not allow sending code')
   assert.match(await by('git-engine').innerText(),/Разбор от GigaChat/)
   assert.match(await by('git-points').innerText(),/2 из 5/)
   await capture('cloud-fixture')
   await btn('Уточнить вклад').click()
   assert.ok(await include.isDisabled())
   for(const [mode,description] of [
     ['generated',/2 фрагмента кода/],['summary',/только сводку/],['failed',/по правилам/]
   ]){
     responseMode=mode
     assert.equal(await by('git-control-file').count(),0)
     await challenge()
     assert.equal(await include.isChecked(),false)
     await include.check()
     if(mode==='generated')await capture('code-consent')
     await by('git-review').click()
     await by('git-engine').waitFor()
     const latest=cloud.at(-1)
     assert.ok(latest.use_model&&latest.compose_cloud&&latest.include_code&&latest.project_scope&&!latest.compose_local)
     assert.equal(latest.control_file,issued.at(-1))
     assert.match(await by('git-engine').innerText(),description)
     assert.match(await by('git-points').innerText(),/2 из 5/)
     await btn('Уточнить вклад').click()
   }
   await btn('Источники').click()
   await by('git-url').fill(profile+'/weather')
   await by('git-find').click()
   assert.equal(await by('git-title').inputValue(),'weather')
   assert.equal(await by('git-control-file').count(),0)
   assert.equal(await by('git-use-model').isChecked(),false)
   await by('git-use-model').check()
   assert.equal(await include.isChecked(),false,'Consent does not follow a different repository')
   await btn('Источники').click()
   await by('git-local').click()
   await by('git-picker').setInputFiles(folder)
   await by('git-title').fill('Маршруты Авроры')
   await by('git-contribution').fill('Построил маршруты автобусов и проверил пересадки')
   await by('git-ai-agent').click()
   await by('git-help').fill('Агент написал тесты. Я проверил крайние случаи.')
   await by('git-review').click()
   await by('git-report').waitFor()
   assert.equal(reviews.length,6)
   const localReview=reviews.at(-1)
   assert.deepEqual(localReview.local.languages,{Python:4})
   assert.equal(localReview.compose_cloud,false)
   assert.equal(localReview.use_model,false)
   assert.equal(localReview.include_code,undefined)
   assert.equal(localReview.control_file,undefined)
   assert.ok(!/TEST_CONTENT|qa-local-project-|map\.py|tests\/|\.github/.test(JSON.stringify(reviews)))
   assert.match(await by('git-report').innerText(),/Агентная разработка/)
   await by('git-report').scrollIntoViewIfNeeded()
   await capture('review')
   await page.evaluate(()=>window.addEventListener('pulse:portfolio-changed',()=>{window.portfolioUpdated=true},{once:true}))
   await by('git-save').click()
   await by('git-saved').waitFor()
   assert.equal(await page.evaluate(()=>window.portfolioUpdated),true)
   assert.match(await by('git-total').innerText(),/0/)
   const items=await api('cabinet/portfolio',token)
   assert.equal(items.items.length,1)
   assert.equal(items.items[0].review.points,0)
   assert.equal(items.items[0].shared,false)
   await page.reload()
   // Both navigation layouts restore the dedicated profile route after reload.
   await by('profile-page').waitFor()
   assert.equal(new URL(page.url()).hash,'#profile')
   await btn('Портфолио').click()
   await by('work-entry').waitFor()
   assert.match(await by('work-entry').innerText(),/Маршруты Авроры/)
   await capture('saved')
   await checkResults()
  }catch(e){console.log((await page.locator('body').innerText()).slice(-400));throw e}
  finally{await context.close()}
 }
}finally{await browser.close()}
