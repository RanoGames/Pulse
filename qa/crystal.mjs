// From Pulse, run node qa/crystal.mjs after building the standalone desktop demo.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchBrowser} from './browser.mjs'

const demo=new URL(process.env.PULSE_CRYSTAL_URL || pathToFileURL(resolve('output/Pulse-Glass.html')))
const file=demo.protocol==='file:' && !demo.host
assert.ok(file || (demo.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(demo.hostname)),
  'Use a local file or a loopback demo server only')

const browser=await launchBrowser()
try{
  for(const [width,height] of [[1280,720],[1440,900]])await check(width,height)
}finally{await browser.close()}

async function check(width,height){
  const context=await browser.newContext({
    viewport:{width,height},locale:'ru-RU',reducedMotion:'reduce',serviceWorkers:'block'
  })
  const page=await context.newPage()
  page.setDefaultTimeout(7500)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(['data:','blob:'].includes(url.protocol) ||
      (file ? url.protocol==='file:' && !url.host : url.origin===demo.origin))return route.continue()
    errors.push('External request to '+url.origin)
    return route.abort()
  })
  const by=id=>page.getByTestId(id)
  const shell=by('desktop-shell')

  async function layout(label){
    await shell.waitFor()
    const box=await shell.evaluate(async el=>{
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      await Promise.allSettled(el.getAnimations().filter(a=>a.effect.getComputedTiming().endTime<1200).map(a=>a.finished))
      const {x,y,right,bottom,width,height}=el.getBoundingClientRect()
      const root=document.documentElement
      return {x,y,right,bottom,width,height,overflow:root.scrollWidth>innerWidth+1 || root.scrollHeight>innerHeight+1}
    })
    assert.ok(!box.overflow && box.x>=-1 && box.y>=-1 && box.right<=width+1 && box.bottom<=height+1,
      label+' outside '+width+'×'+height+' '+JSON.stringify(box))
    return box
  }
  async function visit(id){
    const previous=await shell.innerText()
    await by(id).click()
    await page.waitForFunction(text=>document.querySelector('[data-testid="desktop-shell"]')?.innerText!==text,previous)
    await layout(id)
  }

  try{
    await page.goto(demo.href)
    const compact=await layout('Home')
    assert.equal(await by('zoom').getAttribute('aria-pressed'),'false')
    assert.ok(compact.width<width && compact.height<height,'The demo should start in a compact window')

    await by('topic-python').click()
    await by('answer-1').click()
    await by('lesson-success').waitFor()
    await layout('Python lesson')
    await by('home').click()

    const question='Что добавить в портфолио по Python?'
    await by('quick-question').fill(question)
    await by('quick-question').press('Enter')
    await by('chat-field').waitFor()
    await shell.getByText(question,{exact:true}).first().waitFor()
    await by('reply').last().waitFor()
    assert.ok((await by('reply').last().innerText()).trim(),'A local reply is expected')
    await layout('Quick question')

    await visit('nav-profile')
    await visit('nav-jobs')
    await visit('nav-chat')
    const draft='Помоги подготовиться к собеседованию'
    await by('chat-field').fill(draft)
    assert.equal(await by('chat-field').inputValue(),draft)

    await visit('nav-notes')
    const note='План на завтра\nРазобрать списки и циклы в Python'
    await by('notes-field').fill(note)
    await by('notes-field').blur()
    await by('zoom').click()
    assert.equal(await by('zoom').getAttribute('aria-pressed'),'true')
    const large=await layout('Expanded')
    assert.ok(large.width>compact.width || large.height>compact.height,'Zoom should enlarge the window')
    await by('home').click()
    await by('quick-question').waitFor()

    await page.reload()
    const reset=await layout('Reload')
    assert.equal(await by('zoom').getAttribute('aria-pressed'),'false')
    assert.ok(Math.abs(reset.width-compact.width)<2 && Math.abs(reset.height-compact.height)<2,
      'Reload should restore the initial compact size')
    await by('nav-notes').click()
    assert.equal(await by('notes-field').inputValue(),note,'Notes should survive a reload')
    assert.deepEqual(errors,[])
    console.log('PASS desktop glass',width+'×'+height,'lesson, chat, pages, notes, zoom and reload')
  }finally{await context.close()}
}
