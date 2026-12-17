// Run with node qa/isolated.mjs course-viewport
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {launchBrowser} from './browser.mjs'
import {makeSession,url} from './checks.mjs'

assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const out=fileURLToPath(new URL('./reports/course-viewport/',import.meta.url))
await mkdir(out,{recursive:true})
const key=()=>randomBytes(16).toString('hex')
const register=await fetch(new URL('/api/v1/cabinet/register',url),{
  method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({login:'Course_'+key().slice(0,12),password:key(),consent:true,planet_seed:key()})
})
assert.equal(register.status,200)
const {token}=await register.json()
const settle=page=>page.evaluate(async()=>{
  await document.fonts.ready
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
})

// Scroll the list only. Scrolling the whole document for an option could
// inadvertently move an obscured row out from under the header.
async function target(option,keyboard=false){
  if(!keyboard)await option.evaluate(node=>{
    const list=node.closest('[role=listbox]')
    if(!['auto','scroll'].includes(getComputedStyle(list).overflowY))return
    const box=node.getBoundingClientRect(),top=list.getBoundingClientRect().top+list.clientTop
    if(box.top<top)list.scrollTop+=box.top-top-1
    else if(box.bottom>top+list.clientHeight)list.scrollTop+=box.bottom-top-list.clientHeight+1
  })
  const info=await option.evaluate(node=>{
    const box=node.getBoundingClientRect()
    const x=box.left+box.width/2,y=box.top+box.height/2
    const hit=document.elementFromPoint(x,y)
    const list=node.closest('[role=listbox]').getBoundingClientRect()
    const inside=box.top>=Math.max(0,list.top)-1&&box.bottom<=Math.min(innerHeight,list.bottom)+1
    return {x,y,inside,ok:node.contains(hit),hit:hit?.tagName+'.'+hit?.className,
      top:box.top,bottom:box.bottom,list:[list.top,list.bottom]}
  })
  assert(info.inside&&info.ok,await option.innerText()+' '+JSON.stringify(info))
  return info
}

async function layout(page){
  const clipped=await page.evaluate(()=>{
    const root=document.documentElement
    const bad=[...document.querySelectorAll('h1,button,input,[role=listbox],[role=option]')].filter(el=>{
      const r=el.getBoundingClientRect()
      return r.width&&(r.left<-1||r.right>root.clientWidth+1)
    }).map(el=>el.tagName+'.'+el.className)
    if(root.scrollWidth>root.clientWidth+1)bad.push('root')
    return bad
  })
  assert.deepEqual(clipped,[])
}

const desktop=[[1124,497],[1280,566],[1280,720],[1024,500],[1024,450],[1366,625],[1920,1080]]
const phones=[[390,650],[320,510],[844,330]]
const issues=[]
const browser=await launchBrowser()
async function check(stage,mobile){
  const sizes=mobile?phones:desktop
  const [width,height]=sizes[0]
  const {page,context,errors}=await makeSession(browser,{width,height,mobile,name:'course-viewport'})
  const labels=stage==='student'?[1,2,3,4,5,6].map(n=>n+' курс'):[5,6,7,8,9,10,11].map(n=>n+' класс')
  const combo=page.getByRole('combobox'),options=page.getByRole('option')
  const activate=el=>mobile?el.tap():el.click()
  const open=async()=>{await activate(combo);await page.getByRole('listbox').waitFor();await settle(page)}
  async function pick(i){
    const {x,y}=await target(options.nth(i))
    if(mobile)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    assert.equal(await combo.innerText(),labels[i])
    assert.equal(await combo.getAttribute('aria-expanded'),'false')
  }
  async function keyboard(){
    await combo.press('ArrowDown')
    for(const [command,i] of [['End',labels.length-1],['Home',0]]){
      await combo.press(command)
      await settle(page)
      assert.equal(await combo.getAttribute('aria-activedescendant'),await options.nth(i).getAttribute('id'))
      await target(options.nth(i),true)
    }
    await combo.press('Enter')
    assert.equal(await combo.innerText(),labels[0])
    await combo.press('ArrowDown')
    await combo.press('End')
    await combo.press('Escape')
    assert.equal(await combo.getAttribute('aria-expanded'),'false')
    assert.equal(await combo.innerText(),labels[0])
  }
  try{
    await page.addInitScript(key=>sessionStorage.setItem('pulse.cabinet.session',key),token)
    await page.goto(url.href)
    await activate(page.getByTestId('stage-'+stage))
    await combo.waitFor()
    for(const [width,height] of sizes){
      const name=stage+'-'+width+'x'+height
      try{
        await page.setViewportSize({width,height})
        await page.evaluate(()=>window.scrollTo(0,0))
        await settle(page)
        await layout(page)
        // Reproduce the reported sequence: change the third year to the first.
        for(const i of [2,0,1,3,4,5,...(stage==='school'?[6]:[])]){
          await open()
          if(i===0){
            await page.screenshot({path:join(out,name+'.png')})
            assert.deepEqual(await options.allInnerTexts(),labels)
            await layout(page)
            // The first item must be clickable immediately after the third year.
            if(!mobile)await target(options.first(),true)
          }
          await pick(i)
        }
        await keyboard()
        console.log('PASS',name,labels.length,mobile?'taps':'clicks','+ keyboard')
      }catch(error){
        issues.push(name+' '+error.message)
        await page.screenshot({path:join(out,name+'-error.png')})
        await page.keyboard.press('Escape')
      }
    }
    // A reduced height and a page scroll must keep the menu usable.
    await page.setViewportSize({width,height})
    await open()
    await page.setViewportSize({width,height:360})
    await settle(page)
    await layout(page)
    await target(options.first())
    const offset=await page.evaluate(()=>scrollY)
    if(mobile)await page.evaluate(()=>window.scrollBy(0,38))
    else{
      await page.mouse.move(8,160)
      await page.mouse.wheel(0,38)
    }
    await page.waitForFunction(y=>scrollY!==y,offset,{timeout:1500})
    await settle(page)
    await layout(page)
    await pick(0)
    assert.deepEqual(errors,[])
    console.log('PASS',stage,mobile?'touch':'mouse','resize and page scroll')
  }catch(error){issues.push(stage+' '+(mobile?'mobile':'desktop')+' '+error.message)}
  finally{await context.close()}
}

try{
  for(const mobile of [false,true])for(const stage of ['student','school'])await check(stage,mobile)
  assert.deepEqual(issues,[])
}finally{await browser.close()}
