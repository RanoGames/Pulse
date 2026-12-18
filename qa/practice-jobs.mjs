// node qa/practice-jobs.mjs — real JobsPage and navigation in a fresh browser
// context. Every request is fulfilled in memory or rejected, including reloads.
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from '../frontend/node_modules/esbuild/lib/main.js'
import {launchBrowser} from './browser.mjs'

const {outputFiles}=await build({
  bundle:true,write:false,outdir:'memory',format:'iife',jsx:'automatic',
  define:{'process.env.NODE_ENV':'"production"'},loader:{'.woff2':'dataurl'},
  stdin:{resolveDir:fileURLToPath(new URL('../frontend/src/',import.meta.url)),loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client'
    import '@fontsource-variable/onest'
    import JobsPage from './JobsPage'
    import {PhoneNav} from './PhoneNav'
    import {initGuest} from './guestProfile'
    import {remember} from './cabinetClient'
    import {selectStudent} from './StudentStorage'
    import {practiceJobs,recruiters,practiceReply} from './practiceJobs'
    import './styles.css'
    import './gallery.css'
    import './Focus.css'
    import './PhoneNav.css'
    import './LiquidGlass.css'
    window.catalogue=practiceJobs.map(job=>({
      id:job.id,track:job.track,hr:recruiters.find(r=>r.id===job.recruiter)?.name,
      hello:practiceReply(job,'',0),schedule:practiceReply(job,'Какой график у команды?',1),
      hours:job.hours,format:job.format
    }))
    const journey={
      plan:{signature:'local-fixture',portrait:{minor:false},tracks:[
        {id:'14',title:'Разработчик Python',skills:[{name:'Python',status:'Есть пример'}],
          steps:[{id:'dev-1',skill:'Git'}],scene:[]},
        {id:'16',title:'Дизайнер интерфейсов',skills:[],steps:[],scene:[]}
      ]},
      selected:'14',started:['14','16'],done:{14:['dev-1'],16:[]},played:{}
    }
    async function start(){
      const mobile=innerWidth<920
      if(mobile)await initGuest()
      else {remember('ps1.local-fixture');selectStudent('0123456789abcdef')}
      const nav=<PhoneNav page="jobs" go={()=>{}} desktop={!mobile}/>
      createRoot(document.querySelector('#root')).render(
        <div className={'shell gallery '+(mobile?'hasPhoneNav':'hasDeskNav')} data-page="jobs">
          {!mobile&&<header className="gHeader"><span/>{nav}<span/></header>}
          <main className="gMain"><section className="gMap phoneSubpage">
            <JobsPage journey={journey} started={journey.started} openProfile={()=>{throw Error('Real profile opened')}}/>
          </section></main>
          {mobile&&nav}
        </div>)
    }
    start()
  `}
})
const origin='http://127.0.0.1:8765'
const html='<!doctype html><html lang="ru" data-still><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>'
const files=new Map(outputFiles.map(o=>[o.path.endsWith('.css')?'/fixture.css':'/fixture.js',o.text]))
const letter='В учебном проекте я автоматизировал проверку отчётов. Хочу работать с наставником.'
const question='Какой график у команды?'

async function exercise(browser,width){
  const mobile=width<920
  const context=await browser.newContext({viewport:{width,height:mobile?844:720},hasTouch:mobile,
    serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[],writes=[],requests=[]
  context.setDefaultTimeout(6000)
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)))
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    const key=req.method()+' '+path
    if(/\/(applications|versions)(\/|$)/.test(path))writes.push(key)
    if([question,letter].some(text=>req.postData()?.includes(text)))errors.push('Practice content sent to '+path)
    if(url.origin===origin){
      if(key==='GET /')return route.fulfill({contentType:'text/html',body:html})
      if(files.has(path))return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:files.get(path)})
      requests.push(key)
      if(key==='POST /api/v1/guest'&&mobile)return route.fulfill({json:{id:'fedcba9876543210'}})
      if(key==='POST /api/v1/plan/jobs')return route.fulfill({json:{offers:[]}})
      // Real applications would be allowed for this fixture. A missing
      // practice-mode guard must fail even when the real profile is shared.
      if(key==='GET /api/v1/cabinet/me'&&!mobile)return route.fulfill({
        json:{share:true,version:4,minor:false,applications:[]}
      })
    }
    errors.push('Unexpected request '+key)
    return route.abort()
  })
  try{
    const page=await context.newPage()
    const by=id=>page.getByTestId(id)
    async function press(target){
      const node=typeof target==='string'?by(target).first():target
      await node.waitFor()
      await node.evaluate(el=>{
        el.scrollIntoView({block:'center',behavior:'instant'})
        const b=el.getBoundingClientRect()
        if(el.matches(':disabled')||!el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))
          throw Error('Control is covered or unavailable: '+el.textContent)
        el.click()
      })
    }
    async function layout(stage){
      const issues=await page.evaluate(async()=>{
        await document.fonts.ready
        const out=[]
        if(document.documentElement.scrollWidth>innerWidth+1)out.push('document')
        for(const el of document.querySelectorAll('.jobsPage,dialog[open],.jobForm,.pBoard,.pGrid,.pMessages,.pComposer,[data-testid^="practice-"]')){
          const b=el.getBoundingClientRect()
          if(!b.width||!b.height)continue
          if(b.x<-.5||b.right>innerWidth+.5||el.scrollWidth>el.clientWidth+1)
            out.push(el.dataset.testid||el.className)
        }
        return out
      })
      assert.deepEqual(issues,[],width+'px '+stage+' overflows: '+issues.join(', '))
    }
    async function apply(withLetter){
      await press('practice-apply')
      await press(withLetter?'job-with-letter':'job-without-letter')
      if(withLetter){
        assert.ok(await by('job-submit').isDisabled())
        await by('job-letter').fill('student@example.invalid')
        assert.ok(await by('job-submit').isDisabled())
        await by('job-letter').fill(letter)
      }else assert.equal(await by('job-letter').count(),0)
      await layout('application')
      await press('job-submit')
      await by('practice-message').waitFor()
      assert.equal(await by('practice-reply').count(),0,'The recruiter must not reply synchronously')
      await by('practice-reply').first().waitFor()
      const reply=await by('practice-reply').first().innerText()
      assert.ok(reply.includes(withLetter?'Спасибо за отклик и сопроводительное письмо!':'Спасибо за отклик!'))
      await layout('conversation')
      return reply
    }
    await page.goto(origin)
    const catalogue=await page.evaluate(()=>window.catalogue)
    assert.deepEqual(new Set(catalogue.map(row=>row.track)),new Set(Array.from({length:36},(_,i)=>String(i+1))))
    assert.equal(new Set(catalogue.map(row=>row.id)).size,catalogue.length)
    for(const row of catalogue){
      assert.ok(row.hr&&row.hello.includes(row.hr),row.id+' missing recruiter')
      assert.ok(row.schedule.includes(row.hours)&&row.schedule.includes(row.format),row.id+' wrong schedule '+row.schedule)
    }
    await press('job-demo-start')
    await by('practice-apply').first().waitFor()
    assert.match(await page.locator('.pGrid h2').first().innerText(),/Python/)
    await layout('list')
    const greeting=await apply(true)
    await by('practice-message').fill('student@example.invalid')
    assert.ok(await by('practice-send').isDisabled())
    await by('practice-message').fill(question)
    await press('practice-send')
    await by('practice-reply').nth(1).waitFor()
    const answer=await by('practice-reply').nth(1).innerText()
    assert.match(answer,/(20|30|40) ч в неделю/)
    assert.match(answer,/четыре часа|шесть часов|восемь часов/i)
    await press('practice-back')
    await press('practice-channels')
    await layout('channels')
    await press('practice-hr')
    const sheet=page.locator('dialog[open]')
    const follow=sheet.getByTestId('practice-follow')
    await press(follow)
    assert.equal(await follow.getAttribute('aria-pressed'),'true')
    await layout('recruiter')
    await press(sheet.getByRole('button',{name:'Закрыть',exact:true}))
    await press('practice-list')
    await apply(false)
    await press('practice-back')
    await press('practice-responses')
    await layout('responses')
    await page.reload()
    await press('job-demo-start')
    await press('practice-channels')
    await press('practice-hr')
    assert.equal(await follow.getAttribute('aria-pressed'),'true','Subscription lost after reload')
    await press(sheet.getByRole('button',{name:'Закрыть',exact:true}))
    await press('practice-responses')
    const threads=by('practice-thread')
    await threads.nth(1).waitFor()
    assert.equal(await threads.count(),2)
    const title=greeting.match(/позицию «([^»]+)»/)?.[1]
    assert.ok(title)
    await press(threads.filter({hasText:title}).first())
    await by('practice-reply').nth(1).waitFor()
    assert.deepEqual(await by('practice-reply').allInnerTexts(),[greeting,answer])
    const history=await page.getByRole('log').innerText()
    assert.ok(history.includes(question)&&history.includes(letter))
    await press('practice-withdraw')
    await press('practice-confirm')
    await page.getByText('Отклик отозван',{exact:true}).first().waitFor()
    await layout('withdrawn')
    assert.equal(await threads.count(),2,'Withdrawing must retain the conversation')
    const other=await context.newPage()
    await other.goto(origin)
    await press(other.getByTestId('job-demo-start'))
    await press(other.getByTestId('practice-responses'))
    await other.getByText('Здесь появятся твои учебные отклики',{exact:true}).waitFor()
    assert.equal(await other.getByTestId('practice-thread').count(),0,'Another tab inherited the chat')
    await other.close()
    assert.ok(requests.includes('POST /api/v1/plan/jobs'))
    assert.ok(requests.includes(mobile?'POST /api/v1/guest':'GET /api/v1/cabinet/me'))
    assert.deepEqual(writes,[])
    assert.deepEqual(errors,[])
    console.log(width+'px: both practice applications, replies, follow, reload, withdrawal, no real submissions')
  }finally{await context.close()}
}
const browser=await launchBrowser()
try{for(const width of [390,1280])await exercise(browser,width)}
finally{await browser.close()}
