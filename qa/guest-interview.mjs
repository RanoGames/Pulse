// node qa/guest-interview.mjs http://127.0.0.1:8783
// Only a disposable, offline-mode Pulse server. No fixtures or account credentials.
import assert from 'node:assert/strict'

const addr=process.argv[2]??(process.env.PULSE_QA_DISPOSABLE==='1'?process.env.PULSE_URL:'')
assert.ok(process.argv.length<=3&&/^http:\/\/(?:127\.0\.0\.1|localhost):[1-9]\d{0,4}\/?$/.test(addr),
  'Передай адрес локального тестового сайта вида http://127.0.0.1:8783')
const base=new URL(addr)
const health=await fetch(new URL('/api/health',base),{redirect:'error',signal:AbortSignal.timeout(6000)})
assert.equal(health.status,200)
assert.equal((await health.json()).mode,'local','Для этой проверки нужен локальный Пульс с отключёнными внешними моделями.')

const {launchBrowser}=await import('./browser.mjs')
const browser=await launchBrowser()
const answers={
  goal:'Хочу подобрать стажировку и попробовать себя в разработке сервисов.',
  interest:'Собираю ботов для телеги',
  clarify:'Мне нравится самому писать код для небольших программ, от идеи до запуска.',
  trial:'Взялся бы сделать страницу с расписанием для участников фестиваля.',
  experience:'На Python сделал бота, который напоминает нашей группе о занятиях.',
  behavior:'Когда у ребят что-то ломается, повторяю ошибку и вместе ищем решение.',
  values:'Мне важен наставник, с которым можно обсуждать мой код и учиться на ошибках.'
}
const failures=[]
const pathOf=r=>new URL(r.url()).pathname
const study=/^\/api\/(?:interview|v1\/(?:guest|interview|plan(?:\/.*)?|ai\/allowance))\/?$/
const accounts=/^\/api\/v1\/cabinet\/(?:register|login|create)\/?$/
const clickAndRead=async(page,path,locator)=>{
  const [response]=await Promise.all([
    page.waitForResponse(r=>pathOf(r)===path),
    locator.click()
  ])
  assert.equal(response.status(),200,path+' → '+response.status())
  if(path==='/api/interview'){
    const body=response.request().postDataJSON()
    assert.ok(!('minor' in body)&&!('guardian' in body),'Гость не подтверждал возраст и согласие')
  }
  return response.json()
}
const heading=page=>page.locator('.gMapTop h1')
const checkMap=async(page,title)=>{
  await page.getByTestId('map').waitFor()
  await heading(page).waitFor()
  assert.equal(await heading(page).innerText(),title)
}

try{
  const context=await browser.newContext({
    viewport:{width:1280,height:720},locale:'ru-RU',serviceWorkers:'block',reducedMotion:'reduce',permissions:[]
  })
  context.setDefaultTimeout(16000)
  context.on('page',page=>page.on('pageerror',e=>failures.push(e.message)))
  await context.routeWebSocket('**/*',socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request()
    const url=new URL(req.url())
    if(url.protocol==='data:'||url.protocol==='blob:'&&url.origin===base.origin)return route.continue()
    if(url.origin!==base.origin||url.username||url.password)return route.abort()
    if(accounts.test(url.pathname)){
      failures.push('Лишний вызов '+url.pathname)
      return route.abort()
    }
    if(study.test(url.pathname)){
      const headers=req.headers()
      if(headers['x-pulse-guest']!=='1'||'authorization' in headers)failures.push('Неверные заголовки гостя '+url.pathname)
    }
    // Never follow a redirect to a public service, even from a local route.
    const response=await route.fetch({maxRedirects:0})
    if(response.status()>=300&&response.status()<400&&response.status()!==304){
      failures.push('Неожиданный редирект '+url.pathname)
      return route.abort()
    }
    return route.fulfill({response})
  })
  context.on('response',r=>{
    const path=pathOf(r)
    if(study.test(path)&&!r.ok())failures.push(path+' → '+r.status())
  })
  const page=await context.newPage()
  const by=id=>page.getByTestId(id)
  await page.goto(base.href)
  await by('stage-student').waitFor()
  assert.equal(await by('auth-submit').count(),0)
  await by('guest-login').click()
  await by('auth-login').waitFor()
  await by('auth-switch').click()
  await page.waitForURL(u=>u.hash==='#register')
  await by('guest-return').click()
  await by('stage-student').click()
  await page.getByRole('combobox',{name:'Курс'}).click()
  await page.getByRole('option',{name:'1 курс',exact:true}).click()
  assert.equal(await page.locator('.gAge,[data-testid="adult"],[data-testid="minor"],[data-testid="guardian"]').count(),0)
  assert.doesNotMatch(await page.locator('main').innerText(),/18\s*(?:лет|\+)/i)

  const plans=[]
  page.on('response',r=>{if(pathOf(r)==='/api/v1/plan')plans.push(r)})
  const asked=new Set()
  let survey=await clickAndRead(page,'/api/interview',by('next'))
  while(survey.question){
    const {id,text}=survey.question
    assert.ok(Object.hasOwn(answers,id)&&!asked.has(id),'Неожиданный или повторный вопрос '+id)
    asked.add(id)
    assert.doesNotMatch(text,/18\s*(?:лет|\+)/i)
    await by('interview').getByRole('heading',{name:text,exact:true}).waitFor()
    await by('interview').getByRole('textbox').fill(answers[id])
    survey=await clickAndRead(page,'/api/interview',by('send'))
  }
  assert.ok(asked.has('interest')&&asked.size>=3)
  await by('review').waitFor()
  assert.equal(plans.length,1)
  const raw=plans[0].request().postDataJSON()
  assert.ok(!('minor' in raw)&&!('guardian' in raw))
  assert.equal(raw.education.year,'1')
  assert.deepEqual(raw.answers.map(a=>a.text),Array.from(asked,id=>answers[id]))
  const plan=await plans[0].json()
  assert.ok(plan.signature&&plan.tracks.length>=2)
  await by('match-5').click()
  await by('confirm').click()
  const card=by('results').locator('article.gCard').first()
  const fit=card.getByTestId('fit-badge')
  await fit.waitFor()
  const score=plan.portrait.directionFit[plan.tracks[0].id]
  assert.ok(Number.isInteger(score)&&score>=0&&score<=100)
  assert.equal(await fit.getAttribute('data-score'),String(score))
  assert.ok((await fit.innerText()).includes(score+'%'))
  const first=await card.getByRole('heading').innerText()
  await card.getByTestId('choose').click()
  await checkMap(page,first)
  await by('map').locator('.gCheck').first().click()
  await page.locator('.gCheck[aria-checked=true]').first().waitFor()

  await by('map-top').click()
  const directory=await clickAndRead(page,'/api/v1/plan/directions',by('path-add'))
  assert.ok(directory.directions.length>plan.tracks.length)
  const design=page.locator('[data-testid="path-start"][data-direction="16"]')
  const newPath=await design.count()?design:by('path-start').first()
  await newPath.waitFor()
  const id=await newPath.getAttribute('data-direction')
  assert.ok(id&&!plan.tracks.some(t=>t.id===id))
  const added=await clickAndRead(page,'/api/v1/plan/add-direction',newPath)
  const second=added.plan.tracks.find(t=>t.id===id)?.title
  assert.ok(second&&first!==second)
  await checkMap(page,second)
  assert.deepEqual(failures,[])

  // A new top-level tab shares the browser's cookie and IndexedDB, not sessionStorage.
  const reopened=await context.newPage()
  await reopened.goto(new URL('?desktop=linux',base).href)
  await checkMap(reopened,second)
  await reopened.locator('.learningPlanet .globeCanvas canvas[data-renderer="canvas"]').waitFor()
  await reopened.getByTestId('cabinet-open').click()
  await reopened.getByTestId('profile-overview').waitFor()
  await reopened.getByTestId('guest-profile').first().waitFor()
  await reopened.locator('[data-testid="guest-storage"][data-status="saved"]').first().waitFor()
  await reopened.getByTestId('glass-toggle').first().click()
  await reopened.locator('html[data-glass=desktop]').waitFor()
  const original=reopened.locator('[data-testid="profile-track"][data-direction="'+plan.tracks[0].id+'"]')
  await original.press('Enter')
  await reopened.getByTestId('profile-direction').waitFor()
  await reopened.getByTestId('profile-map').click()
  await checkMap(reopened,first)
  for(const panel of ['.learningPlanet','.planPane > .gRoad']){
    const surface=reopened.locator(panel).first()
    await surface.waitFor()
    assert.ok(await surface.evaluate(el=>{
      const style=getComputedStyle(el)
      return style.backgroundImage.includes('gradient')&&!style.backdropFilter?.includes('blur')
    }),panel+' должен сохранять прозрачную панель после перехода из профиля')
  }
  assert.ok(await reopened.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  assert.equal(await reopened.locator('.gCheck[aria-checked=true]').count(),1)
  assert.deepEqual(failures,[])
  console.log('Гостевой путь пройден. Вопросов %d, совпадение %d%%, направления «%s» и «%s», отметка сохранена.',asked.size,score,first,second)
}finally{
  await browser.close()
}
