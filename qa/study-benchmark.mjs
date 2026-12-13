// From the project root, after building frontend: node qa/isolated.mjs study-benchmark
// Only the two technical.* exports survive the disposable browser session.
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {launchBrowser} from './browser.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run via qa/isolated.mjs')
const address=new URL('?study=1',process.env.PULSE_URL)
assert.equal(address.hostname,'127.0.0.1')
assert.equal(address.protocol,'http:')
const health=await fetch(new URL('/api/health',address),{redirect:'error'})
assert.equal((await health.json()).mode,'local')
const browser=await launchBrowser()
const settings={locale:'ru-RU',viewport:{width:1366,height:768},reducedMotion:'reduce',serviceWorkers:'block'}
const source='AUTO', scenario='Аналитика', runs=[], errors=[]
const method={
  command:'node qa/isolated.mjs study-benchmark',
  site:'/?study=1', server:'local / sqlite / loopback', browser:browser.browserType().name(),
  version:browser.version(), node:process.version, ...settings,
  design:'Два автоматических повтора одного сценария в одной новой вкладке. A — типовая анкета проекта, B — встроенный помощник. Порядок задаёт приложение.',
  answers:'В анкете выбираются варианты 1, 1, 1, 2. В беседе каждый раз выбирается первый пример. Скрипт подтверждает профиль без правок. В обоих режимах выбирается первая карточка.',
  steps:'Один шаг на вопрос с ответом, один на экран подтверждения профиля при его наличии, один на выбор направления.',
  clicks:'Клики по элементам задания после старта, включая выбор направления. Подготовка и сохранение исключены.',
  messages:'assistant_messages — показанные вопросы беседы, user_messages — нажатые примеры ответов. Анкета и подтверждение профиля в реплики не входят.',
  choice_timer_ms:'Время приложения из sessionStorage после сохранения. От запуска задания до выбора, округлено приложением до 100 мс.',
  wall_ms:'Интервал между событиями click по кнопкам запуска и выбора в браузере (performance.now, мс). Включает ожидание интерфейса, локального API и работу Playwright. Искусственных пауз нет.',
  limits:'Добровольцев 0. Все действия выполнил Playwright. Нет измерений чтения, размышления, самостоятельности или удобства. По этим данным нельзя оценить выигрыш времени для людей.'
}
try{
  const context=await browser.newContext(settings)
  await context.route('**/*',route=>new URL(route.request().url()).origin===address.origin?route.continue():route.abort())
  const page=await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror',err=>errors.push(err.message))
  page.on('response',res=>{if(res.status()>=400)errors.push([new URL(res.url()).pathname,res.status()])})
  const by=id=>page.getByTestId(id)
  const click=id=>by(id).first().click()
  // Capture before the React handlers. Never replace the timer or seed the study store.
  await page.addInitScript(()=>{
    window.autoTrace=[]
    window.addEventListener('click',event=>{
      const now=performance.now()
      const el=event.target.closest('[data-testid]')
      const id=el?.dataset.testid
      if(id==='ux-start')window.autoTrace=[]
      else if(!window.autoTrace.length)return
      const label=el?.closest('label')??el
      const question=['ux-variant','example'].includes(id)?el.closest('section').querySelector('h1').textContent:undefined
      window.autoTrace.push({id,now,label:label?.textContent.trim(),question})
    },true)
  })
  await page.goto(address.href)
  for(const order of ['AB','BA']){
    // Test the local gate only. No human consent or feedback is recorded.
    await by('ux-consent').check()
    await click('ux-ready')
    for(const [index,letter] of [...order].entries()){
      const form=letter==='A', mode=form?'form':'assistant'
      assert.match(await page.locator('.ux-ready .ux-callout').innerText(),form?/Опросник/:/Помощник/)
      await click('ux-start')
      await page.locator('.ux-time').waitFor()
      if(form){
        for(const n of [0,0,0,1]){
          await by('ux-variant').nth(n).check()
          await click('ux-next')
        }
      }else{
        for(let turn=0;turn<12;turn++){
          await by('review').or(by('example')).first().waitFor()
          if(await by('review').isVisible())break
          const [res]=await Promise.all([
            page.waitForResponse(r=>r.url().endsWith('/api/interview')&&r.request().method()==='POST'),
            click('example')
          ])
          assert.equal(res.status(),200)
          await page.locator('main.gMain[aria-busy="false"]').waitFor({timeout:45000})
        }
        await click('match-5')
        await click('confirm')
        await by('results').waitFor()
      }
      const options=await page.locator(form?'.ux-option h2':'.gCard h2').allTextContents()
      assert(options.length>=2)
      const select=form?'ux-choose':'choose'
      await click(select)
      const choice=await page.locator('.ux-feedback h1').innerText()
      assert.equal(choice,options[0])
      const [start,...trace]=await page.evaluate(()=>window.autoTrace)
      assert.equal(start.id,'ux-start')
      assert.equal(trace.at(-1).id,select)
      const actions=trace.map(({now,...action})=>({...action,ms:Math.round(now-start.now)}))
      const wall_ms=actions.at(-1).ms
      const count=id=>actions.filter(a=>a.id===id).length
      const questions=actions.filter(a=>a.question).length
      const user_messages=count('example')
      const assistant_messages=actions.filter(a=>a.id==='example'&&a.question).length
      assert.equal(questions,form?4:user_messages)
      assert.equal(user_messages,assistant_messages)
      assert(form||user_messages>0)
      assert.equal(actions.length,form?9:user_messages+3)
      const steps=questions+count('confirm')+1
      await click('ux-save')
      await page.waitForFunction(n=>JSON.parse(sessionStorage.getItem('pulse.ux.study.v1'))?.attempts.length===n,runs.length+1)
      const trial=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('pulse.ux.study.v1')).attempts.at(-1))
      assert.equal(trial.route,mode)
      assert.equal(trial.end,'choice')
      assert.equal(trial.role,choice)
      assert.deepEqual([trial.reason,trial.action,trial.solo,trial.ease,trial.note],['','',false,0,''])
      const choice_timer_ms=Math.round(trial.seconds*1000)
      assert(choice_timer_ms>0&&Math.abs(choice_timer_ms-wall_ms)<=100,'Check timer vs. click events')
      runs.push({source,pair:'AUTO-'+(trial.person+1),order,period:index+1,mode,scenario,
        steps,clicks:actions.length,user_messages,assistant_messages,choice_timer_ms,wall_ms,
        result:trial.end,choice,options,actions})
    }
  }
  await click('ux-report')
  assert.match(await by('ux-summary').innerText(),/Сейчас их 0/)
  assert.deepEqual(errors,[])
  const observations=['Выбор завершён в 4 из 4 запусков. В среднее по самоотчётам включено 0 пар.',
    ...['AB','BA'].map(order=>{
      const pair=runs.filter(r=>r.order===order)
      const a=pair.find(r=>r.mode==='form'), b=pair.find(r=>r.mode==='assistant')
      return order+' — анкета '+a.choice_timer_ms+' мс, помощник '+b.choice_timer_ms+' мс. Разность A − B по таймеру приложения '+(a.choice_timer_ms-b.choice_timer_ms)+' мс.'
    })]
  const report={source,completed_utc:new Date().toISOString(),volunteers:0,method,observations,runs}
  const columns=Object.keys(runs[0]).filter(k=>!['options','actions'].includes(k))
  const csv=[columns,...runs.map(r=>columns.map(k=>r[k]))].map(row=>
    row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(';')).join('\r\n')
  await writeFile(new URL('../study/technical.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
  await writeFile(new URL('../study/technical.csv',import.meta.url),'\uFEFF'+csv+'\r\n')
  console.log('PASS AUTO',...observations)
}finally{
  await browser.close()
}
