import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

// Only the temporary organizer, local rules engine and database created by isolated.mjs.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs hr-assistant')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const hr=process.env.PULSE_HR_TOKEN
assert.ok(hr&&process.env.PULSE_CABINET_PARTNER?.startsWith('qa-'))
const health=await (await fetch(new URL('/api/health',url),{redirect:'error'})).json()
assert.equal(health.mode,'local')
assert.equal(health.database,'sqlite')

async function api(path,token,data){
  const res=await fetch(new URL('/api/v1/'+path,url),{
    method:data?'POST':'GET',redirect:'error',
    headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},
    body:data?JSON.stringify(data):undefined
  })
  assert.equal(res.status,200,path+' request failed')
  return res.json()
}
const catalog=async()=>(await api('cabinet/hr/catalog',hr)).items
const before=await catalog()
const title='Стажёр аналитик'
const description='Сверять продажи в SQL. Готовить отчёты в Excel.'
const deadline=new Date(Date.now()+14*86400000).toISOString().slice(0,10)
const browser=await launchBrowser()
try{
 const {page,context,checkResults}=await makeSession(browser,{width:1280,height:900,name:'hr-assistant'})
 try{
   const by=id=>page.getByTestId(id)
   const button=name=>page.getByRole('button',{name,exact:true})
   const writes=[]
   page.on('request',req=>{
     const path=new URL(req.url()).pathname
     if(req.method()==='POST'&&/^\/api\/v1\/cabinet\/hr\/(catalog|invite|decision)$/.test(path))writes.push(path)
   })
   async function submit(id,path){
     const [response]=await Promise.all([
       page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/v1/cabinet/hr/'+path),
       by(id).click()
     ])
     assert.equal(response.status(),200,path)
     const data=await response.json()
     if(path!=='catalog')assert.equal(data.engine,'local')
     return data
   }
   await page.goto(new URL('/hr',url).href)
   await page.getByLabel('Ключ организатора').fill(hr)
   await button('Войти').click()
   await button('Каталог').click()
   await button('Добавить запись').click()
   const editor=page.getByRole('dialog',{name:'Новая публикация'})
   const name=editor.getByRole('textbox',{name:'Название',exact:true})
   const body=editor.getByRole('textbox',{name:'Описание',exact:true})
   await editor.getByRole('combobox',{name:'Тип'}).selectOption('internship')
   await name.fill(title)
   await body.fill(description)
   await editor.getByLabel('Убрать SQL',{exact:true}).waitFor()
   await by('hr-draft-open').click()
   const first=await submit('hr-draft-send','catalog/draft')
   const preview=by('hr-draft-preview')
   await preview.getByText(title,{exact:true}).waitFor()
   assert.ok(first.draft.skills.includes('SQL')&&first.draft.skills.includes('Excel'))
   assert.equal(await body.inputValue(),description)
   assert.ok(await by('hr-publish').isDisabled())
   await by('hr-draft-message').fill('Добавь гибкий график')
   assert.ok(await by('hr-draft-apply').isDisabled())
   const revision=await submit('hr-draft-send','catalog/draft')
   await preview.getByText(/гибкий график/i).waitFor()
   assert.notEqual(revision.draft.description,first.draft.description)
   assert.equal(await body.inputValue(),description)
   assert.deepEqual(await catalog(),before)

   // A concurrent manual change must survive until HR confirms its replacement.
   await name.fill('Младший аналитик')
   await by('hr-draft-apply').click()
   assert.equal(await name.inputValue(),'Младший аналитик')
   await button('Подтвердить замену').click()
   await preview.waitFor({state:'detached'})
   assert.equal(await name.inputValue(),title)
   assert.equal(await body.inputValue(),revision.draft.description)
   assert.equal(await editor.getByLabel('Ссылка на источник').inputValue(),'')
   await editor.getByLabel('Заявки до').fill(deadline)
   await by('hr-partial').check()
   assert.deepEqual(writes,[])
   assert.deepEqual(await catalog(),before)
   const posted=await submit('hr-publish','catalog')
   await editor.waitFor({state:'detached'})
   await page.locator('.hrPost').first().getByRole('heading',{name:title}).waitFor()
   const items=await catalog()
   assert.equal(items.length,before.length+1)
   const offer=items.find(item=>item.id===posted.id)
   assert.ok(offer?.active&&offer.accept_partial)
   assert.equal(offer.url,'')
   assert.equal(offer.kind,'internship')
   assert.equal(offer.deadline,deadline)
   assert.equal(offer.description,revision.draft.description)
   assert.deepEqual(offer.skills,revision.draft.skills)

   // Seed a signed plan and a consented, pending application in the same disposable tenant.
   const plan=await api('plan',null,{minor:false,answers:[{id:'interest',text:'Анализ данных и SQL'}]})
   const selected=plan.tracks[0].id
   const journey={plan,selected,started:[selected],done:{},played:{}}
   const {token,state}=await api('cabinet/create',null,{consent:true,minor:false,guardian:false})
   const saved=await api('cabinet/versions',token,{version:state.version,journey})
   await api('cabinet/preferences',token,{version:saved.version,share:true})
   const letter='В учебном проекте я собирал отчёты в SQL.'
   const sent=await api('cabinet/applications',token,{action:'apply',id:offer.id,letter})
   const application=sent.applications.find(row=>row.id===offer.id)
   assert.equal(application.status,'pending')
   await button('Кандидаты').click()
   await Promise.all([
     page.waitForResponse(r=>r.url().endsWith('/hr/search')&&r.request().postDataJSON().offer===offer.id),
     page.getByLabel('Подбор по позиции').selectOption(offer.id)
   ])
   await page.locator('.hrName').filter({hasText:'Профиль '+state.id.slice(0,6)}).click()
   await page.locator('.hrDecision').getByText(title,{exact:true}).waitFor()
   const contextSelect=by('hr-review-context')
   await contextSelect.selectOption('')
   const profile=await submit('hr-review-open','review')
   assert.equal(profile.application,false)
   await by('hr-review-result').getByText('Открытый профиль',{exact:true}).waitFor()
   await contextSelect.selectOption(application.submission)
   await by('hr-review-result').waitFor({state:'detached'})
   const review=await submit('hr-review-open','review')
   assert.ok(review.application&&review.filters&&review.questions.length>0)
   assert.equal(review.position,title)
   const sql=review.rows.find(row=>row.skill==='SQL')
   assert.ok(sql.required&&sql.evidence.some(line=>line.includes('в письме')))
   assert.notEqual(sql.level,'practice')
   const report=by('hr-review-result')
   await report.getByText(/Учтён открытый отклик/).waitFor()
   await report.getByText('Что спросить',{exact:true}).waitFor()
   assert.ok(!(await report.innerText()).includes(letter))
   const candidate=(await api('cabinet/hr',hr)).candidates.find(row=>row.id===state.id)
   assert.equal(candidate.applications[0].submission,application.submission)
   assert.equal(candidate.applications[0].status,'pending')
   assert.deepEqual(candidate.invites,[])
   assert.deepEqual(writes,['/api/v1/cabinet/hr/catalog'])
   // Keep this test offer out of subsequent student matching scenarios in the same disposable tenant.
   await api('cabinet/hr/catalog/visibility',hr,{id:offer.id,version:offer.version,active:false})
   await api('cabinet/preferences',token,{share:false})
   await checkResults()
   console.log('PASS HR draft, revision, explicit publish, application and private review')
 }finally{await context.close()}
}finally{await browser.close()}
