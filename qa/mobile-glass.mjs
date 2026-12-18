import assert from 'node:assert/strict'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'
import {checkAppearance,glassStudent,setGlass} from './glass-controls.mjs'

// node qa/isolated.mjs mobile-glass
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1','Use only the disposable local QA site')
assert.equal(url.hostname,'127.0.0.1')

const sizes=new Map([[320,568],[390,844],[844,390],[768,1024],[1280,720]])
const tabs=['map-top','ask','cabinet-open','tab-jobs','menu']
const routes=['paths','chat','profile','jobs','more']
const draft='Подскажи, с чего начать?'

async function settle(page){
  await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const finite=document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getComputedTiming().endTime<900)
    await Promise.allSettled(finite.map(a=>a.finished))
  })
}

async function check(browser,width,height){
  const touch=width<920
  const chromium=browser.browserType().name()==='chromium'
  const {token}=await glassStudent()
  const {context,page,checkResults}=await makeSession(browser,{width,height,mobile:touch,name:'mobile-glass-'+width})
  const by=id=>page.getByTestId(id)
  const toggle=by('profile-page').getByTestId('glass-toggle')
  const field=by('chat-page').getByLabel('Вопрос наставнику')
  const mode=touch?'mobile':'desktop'
  page.setDefaultTimeout(12000)
  await page.addInitScript(key=>sessionStorage.setItem('pulse.cabinet.session',key),token)
  const press=async target=>{
    await target.waitFor()
    if(touch)await target.tap()
    else await target.click()
  }
  async function appearance(expected){
    await page.locator(expected?'html[data-glass="'+expected+'"]':'html:not([data-glass])').waitFor({state:'attached'})
    await settle(page)
    assert.equal(await page.locator('html').getAttribute('data-glass'),expected,'Unexpected active theme')
    if(!expected)assert.equal(await page.locator('#glassOptics,.tide,.studentTheme.windowFrame').count(),0,'Disabled effects remain')
  }
  async function nav(id){
    const mobile=page.viewportSize().width<920
    const bar=by(mobile?'phone-nav':'desktop-nav')
    await bar.waitFor()
    await bar.getByTestId(id).and(page.locator('[aria-current=page]')).waitFor()
    assert.equal(await page.locator('.phoneTabs').count(),1)
    if(!mobile)await bar.scrollIntoViewIfNeeded()
    await settle(page)
    const measured=await bar.evaluate(el=>{
      const root=document.documentElement
      const buttons=[...el.querySelectorAll('button')]
      return {
        tabs:buttons.map(b=>b.dataset.testid),
        overflow:root.scrollWidth>root.clientWidth+1||Math.abs(scrollX)>1,
        blocked:buttons.filter(b=>{
          const r=b.getBoundingClientRect()
          return r.width<40||r.height<(el.dataset.testid==='phone-nav'?40:35.9)||r.left< -1||r.right>innerWidth+1||
            !b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
        }).map(b=>b.dataset.testid)
      }
    })
    assert.deepEqual(measured,{tabs,overflow:false,blocked:[]},'Navigation at '+id)
  }
  async function go(id){
    await press(by(id))
    await by(routes[tabs.indexOf(id)]+'-page').waitFor()
    assert.equal(new URL(page.url()).hash,'#'+routes[tabs.indexOf(id)])
    await nav(id)
  }
  async function profileSwitch(enabled){
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-pressed'),String(enabled))
    const clipped=await toggle.evaluate(el=>{
      const box=el.getBoundingClientRect()
      return box.left< -1||box.right>innerWidth+1||el.scrollWidth>el.clientWidth+1||
        el.offsetWidth<44||el.offsetHeight<44||document.documentElement.scrollWidth>innerWidth+1
    })
    assert.equal(clipped,false,'Liquid Glass switch must fit and remain touchable')
  }
  async function change(enabled){
    await profileSwitch(!enabled)
    await setGlass(page,enabled)
    await settle(page)
    await profileSwitch(enabled)
  }
  const skin=()=>page.evaluate(()=>['.cbPage .cbIdentity','.profileReport','.phoneTabs'].map(selector=>{
    const el=document.querySelector(selector)
    if(!el)return null
    const s=getComputedStyle(el)
    return [s.backgroundColor,s.backgroundImage,s.boxShadow,s.backdropFilter]
  }))
  async function protections(){
    await press(by('access'))
    const dialog=page.getByRole('dialog',{name:'Доступность'})
    await dialog.waitFor()
    await press(by('access-contrast'))
    await page.locator('html[data-contrast]').waitFor({state:'attached'})
    await appearance(null)
    await press(by('access-contrast'))
    await appearance(mode)
    await press(dialog.getByRole('button',{name:'Закрыть',exact:true}))
    await dialog.waitFor({state:'hidden'})
    await page.emulateMedia({forcedColors:'active'})
    await appearance(null)
    await page.emulateMedia({forcedColors:'none'})
    await appearance(mode)
    if(chromium){
      const cdp=await context.newCDPSession(page)
      try{
        const media=value=>cdp.send('Emulation.setEmulatedMedia',{features:[
          {name:'prefers-reduced-motion',value:'reduce'},
          {name:'prefers-reduced-transparency',value}
        ]})
        await media('reduce')
        assert.ok(await page.evaluate(()=>matchMedia('(prefers-reduced-transparency: reduce)').matches),
          'This Chromium build did not apply reduced-transparency emulation')
        await appearance(null)
        await media('no-preference')
        await appearance(mode)
      }finally{await cdp.detach()}
    }else console.log('SKIP reduced transparency emulation requires Chromium')
    await profileSwitch(true)
  }
  async function keyboard(){
    await field.fill(draft)
    await field.focus()
    if(touch){
      // Simulated soft keyboard. The visible page becomes shorter, with no OS input.
      const reduced=Math.max(300,Math.round(height*.57))
      await page.setViewportSize({width,height:reduced})
      await appearance(mode)
      const bounds=await by('chat-page').evaluate(el=>{
        const rect=s=>el.querySelector(s).getBoundingClientRect()
        const input=rect('.mCompose textarea'),send=rect('.mCompose .gSend'),scroll=rect('.mScroll')
        const bar=document.querySelector('[data-testid=phone-nav]')?.getBoundingClientRect()
        const limit=bar?.height?Math.min(innerHeight,bar.top):innerHeight
        const visible=r=>r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=limit+1
        return {input:visible(input),send:visible(send),readable:scroll.height>=95,
          ordered:input.top>=scroll.bottom-1,focused:document.activeElement===el.querySelector('.mCompose textarea'),
          overflow:document.documentElement.scrollWidth>innerWidth+1}
      })
      assert.deepEqual(bounds,{input:true,send:true,readable:true,ordered:true,focused:true,overflow:false},
        'Composer with keyboard, '+width+'×'+reduced)
      await page.setViewportSize({width,height})
      await settle(page)
      await field.blur()
    }
    assert.equal(await field.inputValue(),draft)
  }
  try{
    await page.goto(url.href)
    await by('ranking-open').waitFor()
    await checkAppearance(page,false)
    await nav('map-top')
    await go('ask')
    await field.fill(draft)
    await go('cabinet-open')
    const classic=await skin()
    await change(true)
    assert.notDeepEqual(await skin(),classic,'Active theme must affect visible surfaces')
    await go('ask')
    assert.equal(await field.inputValue(),draft,'Draft after enabling glass')
    await keyboard()
    await go('cabinet-open')
    await page.reload()
    await by('profile-page').waitFor()
    await appearance(mode)
    await profileSwitch(true)
    await protections()
    if(width===390||width===1280){
      const variants=width===390?[[844,390],[390,844]]:[[919,720],[920,720],[1280,720]]
      for(const [w,h] of variants){
        await page.setViewportSize({width:w,height:h})
        const expected=w>=920?'desktop':'mobile'
        await appearance(expected)
        await nav('cabinet-open')
        await profileSwitch(true)
      }
    }
    for(const id of ['tab-jobs','menu','map-top','ask']){
      await go(id)
      await checkAppearance(page,true)
    }
    await field.fill(draft)
    await go('cabinet-open')
    await change(false)
    await go('ask')
    assert.equal(await field.inputValue(),draft,'Draft after disabling glass')
    await go('cabinet-open')
    await page.reload()
    await by('profile-page').waitFor()
    await appearance(null)
    await profileSwitch(false)
    await checkResults()
  }finally{await context.close()}
}

const browser=await launchBrowser()
try{
  const failures=[]
  for(const [width,height] of sizes){
    try{await check(browser,width,height)}
    catch(error){
      console.error('FAIL',width+'×'+height,error)
      failures.push(width)
    }
  }
  assert.deepEqual(failures,[],'Some viewports failed')
}finally{await browser.close()}
