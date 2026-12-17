import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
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
const hex=()=>randomBytes(16).toString('hex')
const browser=await launchBrowser()
try{
 for(const width of [1280,390]){
  const {page,context,capture,checkResults}=await makeSession(browser,{width,height:860,mobile:width<920,name:'git-projects-'+width})
  const by=id=>page.getByTestId(id)
  const btn=name=>page.getByRole('button',{name,exact:true})
  const {token}=await api('cabinet/register',null,{login:'Git_'+hex().slice(0,12),password:hex(),consent:true,planet_seed:hex()})
  const plan=await api('plan',token,{minor:false,answers:[{id:'interest',text:'Хочу писать код на Python и создавать сервисы'}]})
  const journey={plan,selected:'14',started:['14'],done:{},played:{}}
  await api('cabinet/versions',token,{version:0,journey})
  const reviews=[]
  page.on('request',req=>{if(req.url().endsWith('/repositories/review'))reviews.push(req.postDataJSON())})
  page.on('pageerror',err=>console.log(err.message))
  try{
   await page.addInitScript(key=>sessionStorage.setItem('pulse.cabinet.session',key),token)
   await page.goto(url.href)
   await by('ask').waitFor()
   // Mock Git and cloud traffic. The authenticated student and local review are real.
   const projects=[]
   const cloud=[]
   let responseMode='generated'
   const profile='https://github.com/3ako'
   const project={name:'ZakoOpt',url:profile+'/ZakoOpt'}
   const other={name:'weather',url:profile+'/weather'}
   const fork={name:'fork',url:profile+'/fork',fork:true}
   const sources=[{url:profile,host:'github.com'}]
   const listed=width===1280
   const issued=[]
   await page.route('**/repositories/challenge',r=>{
     assert.deepEqual(r.request().postDataJSON(),{url:project.url})
     const file='pulse-verify-'+(issued.length+1).toString(16).padStart(32,'0')+'.txt'
     issued.push(file)
     return r.fulfill({json:{file,expires:Math.floor(Date.now()/1000)+900,replaces:false}})
   })
   await page.route('**/api/health',r=>r.fulfill({json:{mode:'gigachat',database:'sqlite',status:'ok'}}))
   await page.route('**/cabinet/repositories',r=>r.fulfill({json:projects.length?sources:[]}))
   await page.route('**/repositories/projects',r=>{
     assert.equal(r.request().method(),'POST')
     assert.ok(r.request().headers().authorization==='Bearer '+token)
     const data=r.request().postDataJSON()
     projects.push(data)
     const rows=data.url===profile?(listed?[other,project]:[other]):[project,other,fork].filter(p=>p.url===data.url)
     return r.fulfill({json:{sources,projects:rows}})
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
       next:'Добавь тест на ошибку ввода.',question:'Как обрабатываются ошибки ввода?'}
     return r.fulfill({json:{item:{title:data.title,review},exp:0,signature:'test'}})
   })
   const sent=[]
   await page.route('**/plan/ask',r=>{sent.push(r.request().url());return r.abort()})
   // A Git request is independent of the exhausted conversation allowance.
   await page.route('**/api/v1/ai/allowance',r=>r.fulfill({json:{remaining:0}}))
   const include=by('git-include-code')
   const contribution=async()=>{
     await by('git-contribution').fill('Добавил проверку ошибок ввода')
     await by('git-ai-none').click()
   }
   const unverifiedCode=async()=>{
     await by('git-review').click()
     await by('git-engine').waitFor()
     const review=cloud.at(-1)
     assert.equal(review.url,project.url)
     assert.ok(review.use_model&&review.compose_cloud&&review.include_code&&review.project_scope)
     assert.equal(review.control_file,undefined)
     assert.match(await by('git-engine').innerText(),/2 фрагмента кода/)
     assert.match(await by('git-points').innerText(),/Без баллов/)
     assert.match(await by('git-control-status').innerText(),/не подтверждён/)
     assert.equal(sent.length,0)
   }
   const connect=async()=>{
     assert.equal(await by('git-url').inputValue(),project.url)
     await by('git-find').filter({hasText:'Подключить 3ako и открыть ZakoOpt'}).waitFor()
     assert.equal(await by('git-mismatch').count(),0)
     await by('git-find').click()
     await by('git-title').waitFor()
     assert.equal(await by('git-title').inputValue(),project.name)
     assert.deepEqual(projects,[{url:profile,remember:true},...(listed?[]:[{url:project.url,remember:false}])])
     assert.deepEqual(cloud,[])
     assert.deepEqual(issued,[])
     assert.equal(sent.length,0)
     await capture('project-form')
     await contribution()
     await page.getByText(/Разбор проекта не расходует 5 сообщений/).waitFor()
     assert.equal(await by('git-use-model').isChecked(),false)
     assert.equal(await include.count(),0)
     await by('git-use-model').check()
     assert.equal(await include.isChecked(),false)
     assert.ok(await include.isEnabled())
     await include.check()
     await by('git-review').scrollIntoViewIfNeeded()
     await capture('code-without-proof')
     await unverifiedCode()
     assert.deepEqual(issued,[])
     console.log('PASS',width,'direct link',listed?'in profile list':'via second lookup')
   }
   await by('ask').click()
   const exhausted=by('chat-allowance').filter({hasText:/исчерпан|0 из 5/})
   await exhausted.waitFor()
   const input=page.getByLabel('Вопрос наставнику')
   await input.fill(listed?'Проверь проект ('+project.url+')':project.url)
   await input.press('Enter')
   await by('git-url').waitFor()
   assert.equal(await by('git-url').inputValue(),project.url)
   await by('git-find').filter({hasText:'Подключить 3ako и открыть ZakoOpt'}).waitFor()
   assert.equal(await by('git-mismatch').count(),0)
   assert.deepEqual(projects,[])
   assert.equal(sent.length,0)
   await capture('direct-link')
   if(listed)await connect()
   await page.locator('dialog.aiOverlay button[aria-label="Закрыть"]').click()
   await exhausted.waitFor()
   await by('cabinet-open').click()
   await by('profile-page').waitFor()
   await btn('Портфолио').click()
   await by('git-projects').locator('summary').click()
   if(!listed){
     await by('git-url').fill(project.url)
     await connect()
     await btn('Другой проект').click()
   }
   const count=projects.length
   for(const link of ['https://github.com/other/ZakoOpt','https://github.com/3ako-other/ZakoOpt',
     project.url+'/blob/main/README.md','https://github.com.evil.invalid/3ako/ZakoOpt']){
      await by('git-url').fill(link)
      await by('git-mismatch').waitFor()
      assert.equal(await by('git-find').isDisabled(),true)
   }
   assert.equal(projects.length,count)
   await by('git-url').fill(project.url)
   await by('git-find').click()
   await by('git-title').waitFor()
   assert.deepEqual(projects.slice(count),[{url:project.url,remember:false}])
   assert.equal(await by('git-title').inputValue(),project.name)
   await contribution()
   assert.equal(await by('git-use-model').isChecked(),false)
   assert.equal(await include.count(),0)
   await by('git-review').click()
   await by('git-engine').waitFor()
   const rules=cloud.at(-1)
   assert.equal(rules.compose_cloud,false)
   assert.equal(rules.use_model,false)
   assert.equal(rules.include_code,undefined)
   assert.match(await by('git-engine').innerText(),/без генерации/)
   assert.match(await by('git-points').innerText(),/Без баллов/)
   assert.match(await by('git-control-status').innerText(),/не подтверждён/)
   assert.equal(rules.control_file,undefined)
   await btn('Уточнить вклад').click()
   const challenge=async()=>{
     await by('git-challenge').click()
     await by('git-control-file').waitFor()
     assert.equal(await by('git-control-file').innerText(),issued.at(-1))
   }
   await challenge()
   await by('git-control-file').scrollIntoViewIfNeeded()
   await capture('control-file')
   await by('git-use-model').check()
   assert.equal(await include.isChecked(),false)
   await include.check()
   await by('git-control-skip').click()
   assert.equal(await by('git-control-file').count(),0)
   assert.ok(await include.isChecked(),'Skipping verification must not revoke code consent')
   await unverifiedCode()
   await btn('Уточнить вклад').click()
   assert.equal(await include.isChecked(),false,'Repeated code sharing requires a fresh opt-in')
   await challenge()
   await by('git-use-model').check()
   await include.check()
   await by('git-use-model').uncheck()
   assert.equal(await include.count(),0)
   await by('git-use-model').check()
   assert.equal(await include.isChecked(),false,'Revoking consent also clears code consent')
   await by('git-review').click()
   await by('git-engine').waitFor()
   const summary=cloud.at(-1)
   assert.equal(summary.compose_cloud,true)
   assert.equal(summary.control_file,issued.at(-1))
   assert.match(await by('git-control-status').innerText(),/подтверждён доступ на запись/)
   assert.equal(summary.use_model,true)
   assert.equal(summary.compose_local,false)
   assert.equal(summary.include_code,undefined,'Metadata consent does not allow sending code')
   assert.match(await by('git-engine').innerText(),/Разбор от GigaChat/)
   assert.match(await by('git-points').innerText(),/2 из 5/)
   await capture('cloud-fixture')
   await btn('Уточнить вклад').click()
   assert.ok(await include.isEnabled())
   assert.equal(await include.isChecked(),false)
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
   await include.check()
   await btn('Источники').click()
   await by('git-url').fill(profile+'/weather')
   await by('git-find').click()
   assert.equal(await by('git-title').inputValue(),'weather')
   assert.equal(await by('git-control-file').count(),0)
   assert.equal(await by('git-use-model').isChecked(),false)
   await by('git-use-model').check()
   assert.equal(await include.isChecked(),false,'Consent does not follow a different repository')
   responseMode='generated'
   await contribution()
   await by('git-review').click()
   await by('git-engine').waitFor()
   const metadata=cloud.at(-1)
   assert.equal(metadata.url,other.url)
   assert.ok(metadata.use_model&&metadata.compose_cloud)
   assert.equal(metadata.include_code,undefined)
   assert.equal(metadata.control_file,undefined)
   assert.match(await by('git-engine').innerText(),/Разбор от GigaChat/)
   assert.match(await by('git-points').innerText(),/Без баллов/)
   assert.equal(sent.length,0)
   console.log('PASS',width,'Git at zero chat allowance, code consent independent of points')
   await btn('Другой проект').click()
   await by('git-url').fill(fork.url)
   await by('git-find').click()
   assert.equal(await by('git-title').inputValue(),fork.name)
   await by('git-use-model').check()
   assert.equal(await by('git-challenge').count(),0)
   assert.equal(await page.locator('[data-testid="git-include-code"]:enabled').count(),0)
   await btn('Источники').click()
   await by('git-local').click()
   await by('git-picker').setInputFiles(folder)
   await by('git-title').fill('Маршруты Авроры')
   await by('git-contribution').fill('Построил маршруты автобусов и проверил пересадки')
   await by('git-ai-agent').click()
   await by('git-help').fill('Агент написал тесты. Я проверил крайние случаи.')
   await by('git-review').click()
   await by('git-report').waitFor()
   assert.equal(reviews.length,9)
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
