import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

// Use a disposable signed plan and local answers. No provider keys or live accounts.
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Run node qa/isolated.mjs chat-threads')
assert.equal(url.hostname,'127.0.0.1')
async function post(path,data){
  const res=await fetch(new URL('/api/v1/'+path,url),{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  })
  assert.equal(res.status,200,path)
  return res.json()
}
const designer='16',python='14'
const started=[designer,python]
let plan=await post('plan',{minor:false,answers:[{id:'interest',text:'Исследования, дизайн интерфейсов и прототипирование'}]})
const track=id=>plan.tracks.find(t=>t.id===id)
for(const id of started){
  if(track(id))continue
  plan=(await post('plan/add-direction',{plan,track_id:plan.tracks[0].id,done:[],direction_id:id})).plan
}
const done=Object.fromEntries(started.map((id,i)=>[id,track(id).steps.slice(0,i+1).map(s=>s.id)]))
const journey={plan,started,selected:designer,done,played:{}}
const browser=await launchBrowser()
try{
  for(const [width,height] of [[390,844],[320,568],[1280,800]])await check(width,height)
}finally{await browser.close()}

async function check(width,height){
  const mobile=width<920
  const {context,page,capture,checkResults}=await makeSession(browser,{width,height,mobile,name:'chat-threads-'+width})
  const by=id=>page.getByTestId(id)
  const field=page.getByLabel('Вопрос наставнику')
  const solar=by('chat-solar')
  const canvas=solar.locator('canvas[data-ready=true]')
  const settings=by('chat-settings')
  const messages=page.locator('.mMessage.assistant')
  const thread=question=>by('chat-thread').filter({hasText:question.slice(0,16)})
  const scope=id=>by('chat-scope').and(page.locator('[data-direction="'+id+'"]'))
  const press=target=>mobile?target.tap():target.click()
  const requests=[]
  const isAsk=r=>new URL(r.url()).pathname==='/api/v1/plan/ask'
  page.on('request',req=>{if(isAsk(req))requests.push(req.postDataJSON())})
  async function enterChat(){
    await by('ask').waitFor()
    assert.equal((await by('ask').innerText()).trim(),'ИИ')
    if(!await field.isVisible())await press(by('ask'))
    await field.waitFor()
    await iconOnly()
  }
  async function iconOnly(){
    await settings.locator('svg').first().waitFor()
    assert.equal((await settings.innerText()).trim(),'','Settings must use only an icon, even when several sources are selected')
    assert.ok(await settings.getAttribute('aria-label'),'The settings button needs a name for screen readers')
  }
  async function selected(ids){
    await by('chat-scope').first().waitFor()
    assert.equal(await by('chat-scope').count(),started.length,'Only started paths belong in this picker')
    for(const id of started)assert.equal(await scope(id).getAttribute('aria-pressed'),String(ids.includes(id)))
  }
  async function welcome(ids){
    await canvas.waitFor()
    assert.equal(await page.locator('.aiWelcome button:not(.aiSolarPause)').count(),0,'No prompt actions in the welcome area')
    assert.equal(await by('chat-chip').count(),0,'Directions are selectable in settings only')
    assert.equal(await by('chat-scope').count(),0)
    assert.equal(await solar.getAttribute('data-count'),String(ids.length))
    assert.deepEqual((await solar.getAttribute('data-terrains')).split(',').filter(Boolean).sort(),[...ids].sort())
    await iconOnly()
  }
  async function checkPrompts(){
    const prompts=['Напиши свой вопрос','Что делать дальше?','Что добавить в портфолио?','Пройти собеседование']
    const height=await field.evaluate(el=>el.clientHeight)
    const roll=page.locator('.aiPromptRoll')
    await field.focus()
    for(let i=0;i<=prompts.length;i++){
      if(i===2)await page.emulateMedia({reducedMotion:'no-preference'})
      if(i)await page.clock.fastForward(3000)
      const expected=prompts[i%prompts.length]
      await page.getByPlaceholder(expected,{exact:true}).waitFor({timeout:1000})
      assert.equal(await field.inputValue(),'')
      assert.equal(await field.evaluate((el,h)=>el===document.activeElement&&el.clientHeight===h&&el.scrollHeight<=h+1,height),true,
        'Prompt should fit without moving the composer or losing focus: '+expected)
      assert.equal(await page.getByRole('button',{name:expected,exact:true}).count(),0)
      if(i===1){
        assert.equal(await roll.isVisible(),false,'Reduced motion uses the native placeholder')
        assert.notEqual(await field.evaluate(el=>getComputedStyle(el,'::placeholder').opacity),'0')
      }
      if(i===2){
        await roll.waitFor()
        assert.equal(await roll.getAttribute('aria-hidden'),'true')
        assert.deepEqual(await roll.locator('span').allTextContents(),[prompts[i-1],expected])
        // Sample actual animation positions independently of machine speed and the three-second clock.
        const [start,mid,end]=await roll.evaluate(el=>{
          const animations=el.getAnimations({subtree:true})
          for(const a of animations)a.pause()
          const frames=[0,.36,1].map(t=>{
            for(const a of animations)a.currentTime=a.effect.getTiming().duration*t
            return Array.from(el.children,c=>Math.round(c.getBoundingClientRect().top-el.getBoundingClientRect().top))
          })
          for(const a of animations)a.finish()
          return frames
        })
        assert.ok(start[0]===0&&mid[0]<0&&end[0]<mid[0],'Previous prompt should leave upwards')
        assert.ok(start[1]>mid[1]&&mid[1]>0&&end[1]===0,'Next prompt should enter from below')
        assert.ok(await field.evaluate(el=>{
          const r=el.getBoundingClientRect()
          return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===el
        }),'Animation must not intercept taps')
        await page.emulateMedia({reducedMotion:'reduce'})
      }
    }
    await field.press('Enter')
    assert.equal(requests.length,0,'A placeholder cannot be submitted')
    await field.fill('Мой черновик')
    assert.equal(await roll.count(),0,'Remove the decorative text as soon as typing starts')
    await page.clock.fastForward(6000)
    assert.equal(await field.inputValue(),'Мой черновик')
    await field.fill('')
    assert.equal(await field.getAttribute('placeholder'),prompts[0])
  }
  async function changeDirection(id,before,after){
    await press(settings)
    await selected(before)
    await press(scope(id))
    await selected(after)
    await press(by('chat-scope-done'))
    await welcome(after)
  }
  async function checkMotion(planets){
    if(width!==390)return
    // Sample the sun and the outer part of the orbit independently. A pulsing
    // background alone must not count as a moving planet.
    for(const enabled of [true,false]){
      await page.emulateMedia({reducedMotion:enabled?'no-preference':'reduce'})
      const {sun,orbit}=await canvas.evaluate(async el=>{
        const {width:w,height:h}=el
        const ctx=el.getContext('2d')
        const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
        await frame();await frame()
        const before=ctx.getImageData(0,0,w,h).data
        for(let i=0;i<16;i++)await frame()
        const after=ctx.getImageData(0,0,w,h).data
        let sun=0,orbit=0
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const i=4*(y*w+x)
          if(Math.abs(x-w/2)<h*.08&&Math.abs(y-h/2)<h*.08&&before[i+1]!==after[i+1])sun++
          if(Math.abs(x-w/2)>w*.22&&Math.abs(before[i+3]-after[i+3])>128)orbit++
        }
        return {sun,orbit}
      })
      assert.equal(sun>0,enabled,'Solar texture should rotate only with motion enabled')
      assert.equal(orbit>30,enabled&&planets>0,'Planet silhouettes should travel on the orbit only with motion enabled')
    }
  }
  async function submit(question,ids,history,linked=[]){
    await field.fill(question)
    const [res]=await Promise.all([page.waitForResponse(isAsk),field.press('Enter')])
    assert.equal(res.status(),200)
    const body=res.request().postDataJSON()
    assert.equal(body.message,question)
    assert.deepEqual(body.history,[...linked.slice(-2),...history],'Only this thread and the linked latest exchange may be used')
    assert.deepEqual([...body.context_tracks].sort(),[...ids].sort())
    assert.deepEqual(body.context_done,Object.fromEntries(ids.map(id=>[id,done[id]])))
    assert.deepEqual(body.done,ids.length?done[body.track_id]:[])
    if(ids.length)assert.ok(ids.includes(body.track_id))
    return res.json()
  }
  async function filtered(question,ids,history){
    const result=await submit(question,ids,history)
    assert.equal(result.status,'filtered')
    assert.equal(result.engine,'local')
    const hint=by('chat-filtered')
    await hint.waitFor()
    assert.ok((await hint.innerText()).includes(result.answer))
    assert.equal(await messages.count(),history.length/2)
    assert.equal(await page.evaluate(text=>sessionStorage.getItem('pulse.gallery.v1').includes(text),question),false,
      'A filtered question must not enter the saved conversation')
  }
  async function ask(question,ids,history,linked=[]){
    const {answer,status}=await submit(question,ids,history,linked)
    assert.notEqual(status,'filtered',question)
    assert.ok(answer.length>10)
    for(const t of plan.tracks){
      assert.equal(answer.includes(t.title),ids.includes(t.id),answer)
      if(ids.includes(t.id)){
        const row=answer.split('\n').find(line=>line.includes(t.title))
        assert.ok(row.includes(done[t.id].length+' из '+t.steps.length),row)
      }
    }
    await messages.nth(history.length/2).waitFor()
    assert.equal(await solar.count(),0,'The solar system belongs only to a new chat')
    assert.equal(await by('chat-filtered').count(),0)
    await iconOnly()
    history.push({role:'user',text:question},{role:'assistant',text:answer})
    assert.equal(await messages.count(),history.length/2)
  }
  const first='Какие направления я изучаю?'
  const second='Что мне делать дальше?'
  const other='Как выбрать профессию?'
  const history=[],separate=[]
  try{
    if(width===320)await page.clock.install()
    await page.goto(url.href)
    await by('stage-student').waitFor()
    await page.evaluate(journey=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify({
      step:'results',restored:true,person:{minor:false,year:'1'},answers:[],journey
    })),journey)
    await page.reload()
    await enterChat()
    await welcome([designer])
    if(width===320)await checkPrompts()
    await changeDirection(python,[designer],started)
    await capture('two-planets')
    await checkMotion(2)
    await field.fill(first)
    await changeDirection(designer,started,[python])
    assert.equal(await field.inputValue(),first)
    await capture('new')
    assert.equal(requests.length,0)
    await ask(first,[python],history)
    await press(by('chat-settings'))
    await selected([python])
    await press(scope(python))
    await by('chat-locked').waitFor()
    await capture('locked')
    await press(by('chat-back'))
    await selected([python])
    await press(scope(designer))
    await selected(started)
    // A misclick after a reply does not expose a new direction to the assistant.
    await press(scope(designer))
    await selected([python])
    await press(scope(designer))
    await press(by('chat-scope-done'))
    await page.reload()
    await enterChat()
    await messages.first().waitFor()
    await press(settings)
    await selected(started)
    await press(scope(designer))
    await selected([python])
    await press(scope(designer))
    await press(by('chat-scope-done'))
    // Rejected input must not consume the pending selection or enter follow-up history.
    await filtered('Напиши калькулятор на Python',started,history)
    await capture('filtered')
    await press(settings)
    await press(scope(designer))
    await selected([python])
    await press(scope(designer))
    await press(by('chat-scope-done'))
    // A failed send is not a conversation turn, either.
    await page.route('**/api/v1/plan/ask',route=>route.abort(),{times:1})
    await field.fill(second)
    await field.press('Enter')
    await page.locator('.aiPanel [role="alert"]').waitFor()
    assert.equal(await field.inputValue(),second)
    await press(settings)
    await press(scope(designer))
    await selected([python])
    await press(scope(designer))
    await press(by('chat-scope-done'))
    await ask(second,started,history)
    await capture('combined')
    await press(by('chat-settings'))
    await press(scope(designer))
    await by('chat-locked').waitFor()
    await press(by('chat-locked-new'))
    await welcome([designer])
    assert.equal(await messages.count(),0)
    await changeDirection(designer,[designer],[])
    await capture('sun')
    await checkMotion(0)
    await filtered('Расскажи историю Эйфелевой башни',[],separate)
    await welcome([])
    await press(by('chat-history'))
    await thread(first).waitFor()
    assert.equal(await by('chat-thread').count(),1,'A filtered first message cannot create a thread')
    await press(page.getByRole('button',{name:'Закрыть',exact:true}))
    await welcome([])
    await ask(other,[],separate)
    const draft='Помоги написать сопроводительное письмо'
    await field.fill(draft)
    await press(by('chat-history'))
    await thread(first).waitFor()
    assert.equal(await by('chat-thread').count(),2)
    await capture('history')
    const search=page.getByLabel('Поиск по чатам')
    await search.fill(second)
    assert.equal(await by('chat-thread').count(),1,'History should match follow-up questions as well as titles')
    await thread(first).waitFor()
    await search.fill('')
    await thread(other).waitFor()
    await press(thread(first))
    await messages.nth(1).waitFor()
    assert.equal(await field.inputValue(),'')
    assert.equal(await page.locator('.mMessage.user').filter({hasText:other}).count(),0)
    await ask(first,started,history)
    await press(by('chat-history'))
    await press(thread(other))
    assert.equal(await field.inputValue(),draft)
    await press(by('chat-new'))
    await welcome([designer])
    assert.equal(await field.inputValue(),'')
    assert.equal(await messages.count(),0)
    await page.reload()
    await enterChat()
    await press(by('chat-history'))
    await press(thread(first))
    await messages.nth(2).waitFor()
    await press(by('chat-settings'))
    await selected(started)
    await press(scope(python))
    await by('chat-locked').waitFor()
    await press(by('chat-back'))
    await press(by('chat-scope-done'))
    await press(by('chat-history'))
    await press(thread(other))
    await press(by('chat-settings'))
    const link=by('chat-link').filter({hasText:first.slice(0,16)})
    await press(link)
    assert.equal(await link.getAttribute('aria-pressed'),'true')
    await press(link)
    assert.equal(await link.getAttribute('aria-pressed'),'false')
    await press(link)
    await press(by('chat-scope-done'))
    await page.reload()
    await enterChat()
    await messages.first().waitFor()
    await press(settings)
    assert.equal(await link.getAttribute('aria-pressed'),'true')
    await press(link)
    assert.equal(await link.getAttribute('aria-pressed'),'false','Reopening a chat must not lock an unused source')
    await press(link)
    await press(by('chat-scope-done'))
    await ask('С чего начать поиск работы?',[],separate,history)
    await press(by('chat-settings'))
    await press(link)
    await by('chat-locked').waitFor()
    await press(by('chat-back'))
    assert.equal(await link.getAttribute('aria-pressed'),'true')
    await press(by('chat-scope-done'))
    await press(by('chat-history'))
    const remove=thread(first).locator('..').getByTestId('chat-delete')
    await press(remove)
    await press(page.getByRole('button',{name:'Отмена',exact:true}))
    await thread(first).waitFor()
    await press(remove)
    await press(by('chat-delete-confirm'))
    await thread(first).waitFor({state:'hidden'})
    await page.reload()
    await enterChat()
    await press(by('chat-history'))
    await thread(other).waitFor()
    assert.equal(await by('chat-thread').count(),1)
    assert.equal(await thread(first).count(),0)
    assert.equal(await page.evaluate(text=>sessionStorage.getItem('pulse.gallery.v1').includes(text),first),false,
      'A deleted thread must not survive as a stale transcript in this tab')
    await press(thread(other))
    await messages.nth(1).waitFor()
    assert.equal(await messages.count(),2)
    await ask('Что учесть при поиске работы?',[],separate)
    assert.equal(requests.length,9,'Navigation, settings and deletion must not generate extra chat requests')
    await checkResults()
  }catch(error){
    console.error(width+'px, open dialogs:',await page.locator('dialog[open]').evaluateAll(list=>list.map(x=>x.className)))
    await capture('failure').catch(()=>{})
    throw error
  }finally{await context.close()}
}
