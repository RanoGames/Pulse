import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

// The launcher provisions one SQLite database and a temporary organizer per run.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs student-jobs')
assert.equal(url.hostname,'127.0.0.1')
const hr=process.env.PULSE_HR_TOKEN
assert.ok(hr&&process.env.PULSE_CABINET_PARTNER?.startsWith('qa-'))
async function api(path,token,data){
  const res=await fetch(new URL('/api/v1/'+path,url),{
    method:data?'POST':'GET',redirect:'error',
    headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},
    body:data?JSON.stringify(data):undefined
  })
  assert.equal(res.status,200,path+' request failed')
  return res.json()
}
const plan=await api('plan',null,{minor:false,answers:[{id:'interest',text:'Анализ данных, SQL, статистика и дизайн интерфейсов'}]})
const tracks=plan.tracks.slice(0,2)
const skills=tracks.map(t=>t.steps[0].skill)
assert.equal(new Set(skills).size,2)
const journey={
  plan,selected:tracks[0].id,started:tracks.map(t=>t.id),
  done:Object.fromEntries(tracks.map(t=>[t.id,[t.steps[0].id]])),played:{},
  job_status:'looking',job_since:'2025-01-01',experience_months:8
}
const deadline=new Date(Date.now()+7*86400000).toISOString().slice(0,10)
const publish=(title,required,partial=false)=>api('cabinet/hr/catalog',hr,{
  kind:'internship',title,description:'Проверять гипотезы и собирать отчёты по проекту.',
  deadline,url:'https://example.invalid/career',skills:required,accept_partial:partial
})
const missing=['Git','Python','Статистика'].find(s=>!skills.includes(s))
const flexible=await publish('Стажёр с наставником',[skills[0],missing],true)
await publish('Только с опытом',[missing])
const match=await publish('Стажёр продуктовой команды',skills)
const candidates=async()=>(await api('cabinet/hr',hr)).candidates
const browser=await launchBrowser()
try{
 const {page,context,capture,checkResults}=await makeSession(browser,{width:390,height:844,mobile:true,name:'student-jobs'})
 try{
   const by=id=>page.getByTestId(id)
   const matching=by('job-match').getByTestId('job-apply')
   const gate=page.getByRole('button',{name:'Открыть профиль',exact:true})
   const writes=[]
   page.on('request',req=>{
     if(new URL(req.url()).pathname==='/api/v1/cabinet/applications')writes.push(req.postDataJSON().action)
   })
   await page.goto(url.href)
   await by('stage-student').waitFor()
   await page.evaluate(journey=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
     step:'results',restored:true,person:{minor:false,year:'1'},answers:[],journey
   })),journey)
   await page.reload()
   await by('tab-jobs').tap()
   await matching.waitFor()
   assert.deepEqual(await by('jobs-page').locator('article h3').allTextContents(),[match.title,flexible.title])
   for(const skill of skills)assert.ok((await by('job-match').innerText()).includes(skill))
   assert.ok((await by('job-open').innerText()).includes(missing))
   await capture('anonymous')
   await matching.tap()
   await gate.tap()
   await by('profile-page').waitFor()
   assert.equal(await by('job-submit').count(),0)
   assert.deepEqual(writes,[])

   const {token,state}=await api('cabinet/create',null,{consent:true,minor:false,guardian:false})
   const saved=await api('cabinet/versions',token,{version:state.version,journey})
   await page.evaluate(token=>sessionStorage.setItem('pulse.cabinet.session',token),token)
   await by('tab-jobs').tap()
   await matching.tap()
   await gate.waitFor()
   assert.equal(await by('job-submit').count(),0)
   assert.equal((await candidates()).length,0)
   assert.deepEqual(writes,[])

   await api('cabinet/preferences',token,{version:saved.version,share:true})
   await page.reload()
   await matching.tap()
   await by('job-with-letter').tap()
   const letter=by('job-letter')
   await letter.fill('student@example.invalid')
   assert.equal(await by('job-submit').isDisabled(),true)
   const first='В учебном проекте я анализировал пользовательские сценарии.'
   const second='Хочу проверить продуктовые гипотезы вместе с командой.'
   await letter.fill(first)
   await letter.press('Shift+Enter')
   await letter.pressSequentially(second)
   assert.deepEqual(writes,[])
   const message=first+'\n'+second
   assert.equal(await letter.inputValue(),message)
   await capture('letter')
   await letter.press('Enter')
   await by('job-submitted').waitFor()
   assert.equal(await by('job-submitted').textContent(),'Вы откликнулись')
   assert.equal(await matching.count(),0)
   const card=(await candidates()).find(c=>c.id===state.id)
   assert.ok(card)
   assert.equal(card.job_status,'looking')
   assert.equal(card.experience_months,8)
   assert.deepEqual(card.roles.map(t=>t.id),journey.started)
   assert.deepEqual(new Set(card.completed_skills),new Set(skills))
   assert.equal(card.applications.length,1)
   const sent=card.applications[0]
   assert.equal(sent.id,match.id)
   assert.equal(sent.status,'pending')
   assert.equal(sent.letter,message)
   await page.reload()
   await by('job-submitted').waitFor()
   await by('job-responses').tap()
   await by('jobs-page').locator('summary').filter({hasText:'Сопроводительное письмо'}).tap()
   assert.equal(await by('jobs-page').locator('details[open] p').textContent(),message)
   await capture('history')
   await by('job-withdraw').tap()
   await by('job-confirm-withdraw').tap()
   await by('jobs-page').getByText('Отклик отозван',{exact:true}).waitFor()
   assert.equal((await candidates()).find(c=>c.id===state.id).applications.length,0)

   await by('jobs-page').getByRole('button',{name:'Подборка'}).tap()
   await by('job-open').getByTestId('job-apply').tap()
   await by('job-without-letter').tap()
   await by('job-submit').tap()
   await by('job-open').getByTestId('job-submitted').waitFor()
   const [plain]=(await candidates()).find(c=>c.id===state.id).applications
   assert.equal(plain.id,flexible.id)
   assert.equal(plain.letter,undefined)
   assert.deepEqual(writes,['apply','cancel','apply'])
   await checkResults()
   console.log('PASS student job matching, consent, both application flows, HR receipt and withdrawal')
 }finally{await context.close()}
}finally{await browser.close()}
