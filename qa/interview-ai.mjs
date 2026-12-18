// Run node qa/isolated.mjs interview-ai. Only the local, disposable backend is allowed.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {launchBrowser} from './browser.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run through qa/isolated.mjs')
assert.match(process.env.PULSE_URL||'',/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/$/)
const base=new URL(process.env.PULSE_URL)
const health=await fetch(new URL('/api/health',base),{redirect:'error',signal:AbortSignal.timeout(6000)})
assert.equal(health.status,200)
assert.equal((await health.json()).mode,'local')
const texts={
  goal:'Ищу стажировку по разработке приложений.',
  interest:'Собираю ботов для телеги',
  clarify:'Мне нравится писать код для небольших программ, от идеи до запуска.',
  trial:'Сделал бы страницу с расписанием для участников фестиваля.',
  experience:'На Python сделал бота, который напоминает нашей группе о занятиях.',
  behavior:'Когда у ребят что-то ломается, повторяю ошибку и вместе ищем решение.',
  values:'Мне важен наставник, с которым можно обсуждать код и учиться на ошибках.'
}
const reason='Ты уже создаёшь программы для своей группы и находишь ошибки в коде.'
const planPath='/api/v1/plan'
const browser=await launchBrowser()
async function run(width,registered){
  const ctx=await browser.newContext({viewport:{width,height:registered?720:812},locale:'ru-RU',
    serviceWorkers:'block',reducedMotion:'reduce',permissions:[],hasTouch:!registered})
  ctx.setDefaultTimeout(16000)
  const errors=[],calls=[]
  let fixture='used',auth,release
  ctx.on('page',p=>p.on('pageerror',err=>errors.push(err.message)))
  await ctx.routeWebSocket('**/*',socket=>socket.close())
  await ctx.route('**/*',async route=>{
    const req=route.request(),target=new URL(req.url()),headers=req.headers()
    if(target.protocol==='data:'||target.protocol==='blob:'&&target.origin===base.origin)return route.continue()
    if(target.origin!==base.origin||target.username||target.password)return route.abort()
    const analysis=headers['x-pulse-interview-ai']
    const plan=target.pathname===planPath&&req.method()==='POST'
    if(analysis!==undefined&&(!plan||analysis!=='1'))errors.push('Unexpected analysis header at '+target.pathname)
    if(target.pathname==='/api/v1/plan/ask')errors.push('Chat request during interview')
    if(target.pathname==='/api/interview'||plan){
      if(registered){
        if(!headers.authorization?.startsWith('Bearer ps1.')||headers['x-pulse-guest'])errors.push('Missing student auth')
        auth={authorization:headers.authorization}
      }else{
        if(headers.authorization||headers['x-pulse-guest']!=='1')errors.push('Missing guest auth')
        auth={'X-Pulse-Guest':'1'}
      }
    }
    if(plan){
      calls.push({ai:analysis==='1',body:req.postDataJSON()})
      if(analysis&&fixture==='failure')return route.abort('failed')
    }
    // Keep requests, auth and allowance real. Simulate only the provider's result in the UI.
    const response=await route.fetch({maxRedirects:0})
    if(response.status()>=300&&response.status()<400&&response.status()!==304){
      errors.push('Redirect '+target.pathname)
      return route.abort()
    }
    if(plan&&analysis&&response.ok()){
      const data=await response.json()
      const first=data.tracks[0].id
      const score=data.portrait.directionFit[first]===99?98:99
      if(fixture==='used'){
        data.portrait.directionFit=Object.fromEntries(data.tracks.map((t,i)=>[t.id,score-i*2]))
        data.portrait.interviewAI={status:'used',reasons:{[first]:reason}}
        await new Promise(resolve=>{release=resolve})
      }else data.portrait.interviewAI={status:fixture}
      return route.fulfill({response,json:data})
    }
    return route.fulfill({response})
  })
  const p=await ctx.newPage()
  const by=id=>p.getByTestId(id)
  const toggle=by('interview-ai-toggle')
  const status=value=>p.locator('[data-testid="interview-ai-status"][data-status="'+value+'"]').waitFor()
  const noOverflow=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  const allowance=async()=>{
    const r=await ctx.request.get(new URL('/api/v1/ai/allowance',base).href,{headers:auth,maxRedirects:0})
    assert.equal(r.status(),200)
    const {remaining,limit}=await r.json()
    assert.equal(limit,5)
    return remaining
  }
  async function answer(button){
    const waiting=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/interview')
    await by(button).click()
    const response=await waiting
    assert.ok(response.ok())
    return response.json()
  }
  async function releaseAnalysis(){
    await by('interview-ai-pending').waitFor()
    const until=Date.now()+14000
    while(!release&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,25))
    assert.ok(release,'Request did not reach local backend')
    release();release=undefined
    await status('used')
    await by('interview-ai-badge').waitFor()
    const why=by('interview-ai-reason')
    assert.equal(await why.innerText(),reason)
    assert.ok(await why.getAttribute('data-direction'))
    assert.ok(['98','99'].includes(await by('review-matches').getByTestId('fit-badge').first().getAttribute('data-score')))
    assert.equal(await by('confirm').count(),0)
    await noOverflow()
  }
  async function openDialog(){
    await by('interview-ai-analyze').click()
    const dialog=p.getByRole('dialog',{name:'Разобрать ответы с GigaChat?'})
    await dialog.waitFor()
    const description=await dialog.innerText()
    for(const text of ['один раз','расшифровку речи','Аудио не отправляем','Не указывай личные данные','5 сообщений'])assert.ok(description.includes(text))
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().width<=innerWidth+1))
    for(const button of ['interview-ai-cancel','interview-ai-confirm'])await by(button).click({trial:true})
    await noOverflow()
  }
  try{
    await p.goto(new URL(registered?'#register':'#guest',base).href)
    if(registered){
      await by('auth-login').fill('Study_'+randomBytes(5).toString('hex'))
      await by('auth-password').fill(randomBytes(17).toString('hex'))
      await by('auth-consent').check()
      await by('auth-submit').click()
      await by('student-login').waitFor()
    }
    await by('stage-school').click()
    await by('next').waitFor()
    assert.equal(await toggle.count(),0)
    await p.locator('.educationTop .gBack').click()
    await by('demo').click()
    await by('own-profile').waitFor()
    assert.equal(await toggle.count(),0)
    await by('own-profile').click()
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-checked'),'false')
    await p.getByRole('combobox',{name:'Курс'}).click()
    await p.getByRole('option',{name:'1 курс',exact:true}).click()
    await toggle.click()
    assert.equal(await toggle.getAttribute('aria-checked'),'true')
    await noOverflow()
    let survey=await answer('next')
    await by('interview').waitFor()
    assert.equal(await toggle.getAttribute('aria-checked'),'true')
    if(!registered)await toggle.click()
    const before=await allowance()
    const asked=new Set()
    while(survey.question){
      const {id,text}=survey.question
      assert.ok(Object.hasOwn(texts,id)&&!asked.has(id),'Unexpected question '+id)
      asked.add(id)
      await by('interview').getByRole('heading',{name:text,exact:true}).waitFor()
      assert.equal(await toggle.getAttribute('aria-checked'),String(registered))
      await by('interview').getByRole('textbox').fill(texts[id])
      await noOverflow()
      survey=await answer('send')
    }
    if(registered){
      await releaseAnalysis()
      assert.deepEqual(calls.map(c=>c.ai),[true])
      await by('review-edit').click()
      await by('edit-answer').first().click()
      const correction='Хочу писать на Python и разрабатывать приложения для студентов.'
      await p.locator('textarea[name=correction]').fill(correction)
      await by('save-answer').click()
      await status('local')
      assert.deepEqual(calls.map(c=>c.ai),[true,false])
      assert.ok(calls[1].body.answers.some(a=>a.text===correction))
      await by('review-edit').click()
    }else{
      await status('local')
      assert.deepEqual(calls.map(c=>c.ai),[false])
    }
    assert.equal(await by('interview-ai-badge').count(),0)
    assert.equal(await by('interview-ai-reason').count(),0)
    const count=calls.length
    const matches=await by('review-matches').innerText()
    await by('match-5').click()
    await by('confirm').waitFor()
    await openDialog()
    await by('interview-ai-cancel').click()
    await p.getByRole('dialog').waitFor({state:'hidden'})
    assert.equal(calls.length,count)
    await by('confirm').waitFor()
    fixture='limit'
    await openDialog()
    await by('interview-ai-confirm').click()
    await status('limit')
    assert.match(await by('interview-ai-status').innerText(),/Лимит разборов/)
    assert.equal(await by('review-matches').innerText(),matches)
    assert.equal(calls.length,count+1)
    assert.ok(calls.at(-1).ai)
    assert.deepEqual(calls.at(-1).body.answers,calls[count-1].body.answers)
    fixture=registered?'used':'failure'
    await openDialog()
    await by('interview-ai-confirm').click()
    if(registered){
      await releaseAnalysis()
      assert.equal(await by('match-5').getAttribute('aria-pressed'),'false')
    }else{
      await status('unavailable')
      assert.equal(await by('interview-ai-badge').count(),0)
      assert.equal(await by('review-matches').innerText(),matches)
      await by('confirm').click()
      await by('results').waitFor()
      await by('results').getByTestId('choose').first().click()
      await by('map').waitFor()
    }
    assert.equal(calls.length,count+2)
    assert.ok(calls.at(-1).ai)
    assert.equal(await allowance(),before)
    assert.deepEqual(errors,[])
    console.log('PASS',width,registered?'student, analysis, edit, fresh consent':'guest, opt-out, network failure, local plan','allowance',before)
  }finally{
    release?.()
    await ctx.unrouteAll({behavior:'wait'})
    await ctx.close()
  }
}
try{
  await run(1280,true)
  await run(390,false)
}finally{await browser.close()}
