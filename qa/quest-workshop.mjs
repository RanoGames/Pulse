// node qa/quest-workshop.mjs
// Exercise the real Desk controls in an isolated browser. No game canvas,
// backend, production data or output files are needed.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'

const frontend = fileURLToPath(new URL('../frontend/', import.meta.url))
const {build} = createRequire(new URL('../frontend/package.json', import.meta.url))('esbuild')
const {outputFiles} = await build({
  absWorkingDir: frontend, bundle:true, write:false, outdir:'qa-memory',
  jsx:'automatic', format:'iife', define:{'process.env.NODE_ENV':'"production"'},
  stdin:{resolveDir:frontend, loader:'tsx', contents:`
    import {createRoot} from 'react-dom/client'
    import {flushSync} from 'react-dom'
    import {useState} from 'react'
    import './src/CityGame.css'
    import {Desk} from './src/quests/Desk'
    import {stories} from './src/quests/Stories'
    import {decks} from './src/quests/Decks'
    import {transcript} from './src/quests/Core'

    const root=createRoot(document.querySelector('.qHolder'))
    function Practice({story,storageKey}) {
      const [stage,setStage]=useState(0)
      const [level,setLevel]=useState(0)
      const [solved,setSolved]=useState(false)
      return <Desk key={stage} story={story} stage={stage} level={level} solved={solved}
        journalKey={storageKey} temporary
        choose={i=>{setSolved(false);setStage(i)}}
        onSolved={()=>{setLevel(n=>Math.max(n,stage+1));setSolved(true)}}/>
    }
    window.workshop={stories,decks,flushSync,transcript,
      open(story,storageKey){
        flushSync(()=>root.render(<Practice key={storageKey} story={story} storageKey={storageKey}/>))
      }
    }
  `},
})

// Executed in the page. Only public controls receive events. Answers come
// from the exercise definitions and are never assigned to React state.
function exerciseAll(){
  const {stories,decks,flushSync,transcript,open}=window.workshop
  const stats={roles:0,solved:0,kinds:{},overflow:[]}
  const one=selector=>document.querySelector(selector)
  const all=selector=>Array.from(document.querySelectorAll(selector))
  const by=id=>one('[data-testid="'+id+'"]')
  let location='workshop'
  const check=(condition,msg)=>{if(!condition)throw Error(location+' · '+msg)}
  const click=el=>{
    check(el&&!el.disabled,'Button absent or disabled: '+el?.textContent)
    flushSync(()=>el.click())
  }
  function change(el,text){
    check(el&&text.length<= (el.maxLength>0?el.maxLength:Infinity),'Field unavailable or too short')
    const native=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set
    flushSync(()=>{
      native.call(el,text)
      el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))
    })
    check(el.value===text,'Input did not retain '+text)
  }
  function layout(phase){
    for(const node of all('dialog, .lcPanel, .qControl, .qPool, .qCode, .qFields, .qGrid, .qPicks')){
      if(node.scrollWidth>node.clientWidth+1){
        stats.overflow.push([location,phase,node.className,node.clientWidth,node.scrollWidth])
        return
      }
    }
  }
  function answer(task){
    const a=task.answers
    switch(task.kind){
      case 'write':change(one('.qControl textarea'),a[0]);break
      case 'number':
      case 'match':{
        const inputs=all('.qFields input, .qFields select')
        check(inputs.length===a.length,'Wrong number of fields')
        inputs.forEach((input,i)=>change(input,a[i]))
        break
      }
      case 'tune':
        change(one('.qTune input[type=number]'),a[0])
        check(one('.qTune input[type=range]').value===a[0],'Range out of sync')
        break
      case 'grid':
        for(const cell of a)click(one('[data-cell="'+cell+'"]'))
        break
      case 'order':
      case 'slots':
      case 'pick':{
        const options=task.kind==='pick'?'.qPicks button':'.qPool button'
        for(const value of a){
          const btn=all(options).find(b=>!b.disabled&&b.textContent===value)
          check(btn,'No free button for '+value)
          click(btn)
        }
        break
      }
      default:throw Error('Unknown kind '+task.kind)
    }
  }
  const ids=Object.keys(decks).map(Number)
  check(ids.length===35&&!ids.includes(14),'Expected 35 decks excluding Python')
  for(const id of ids){
    const story=stories.find(s=>s.id===id)
    const tasks=decks[id]
    location='role '+id
    check(story?.steps.length===10&&tasks.length===10,'Expected ten story steps and tasks')
    const key='qa.workshop.'+innerWidth+'.'+id
    open(story,key)
    for(const [stage,t] of tasks.entries()){
      location='role '+id+' / step '+(stage+1)+' / '+t.kind
      check(one('.lcPanel')?.dataset.kind===t.kind,'Incorrect controls')
      check(one('.lcPanel h2')?.textContent===story.steps[stage].title,'Incorrect stage')
      check(by('quest-run')?.disabled,'Empty solution enabled')
      layout('initial')
      if(!stats.kinds[t.kind]){
        // Verify reset, then solve again using only the actual rendered controls.
        answer(t)
        click(one('.qTools>button'))
        check(by('quest-run').disabled,'Reset retained answers')
      }
      answer(t)
      layout('filled')
      click(by('quest-run'))
      check(by('quest-next'),'Not accepted: '+by('quest-error')?.textContent)
      const expected=transcript(t,t.answers)
      check(one('.qSuccess pre')?.textContent===expected,'Wrong solution preview')
      const journal=JSON.parse(sessionStorage.getItem(key)??'[]')
      check(journal.length===stage+1&&journal[stage]===expected,'Missing journal entry')
      click(one('.qSuccess summary'))
      layout('review')
      stats.solved++
      stats.kinds[t.kind]=(stats.kinds[t.kind]??0)+1
      click(by('quest-next'))
    }
    check(by('quest-complete')?.textContent.includes(story.reward),'Missing final portfolio idea')
    layout('complete')
    click(one('.lcReplay'))
    check(by('quest-run')?.disabled,'Replay did not return to first task')
    stats.roles++
  }
  return stats
}

const browser=await launchBrowser()
try{
  const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const origin='http://127.0.0.1/quest-workshop'
  await page.route('**/*',route=>{
    if(route.request().url()!==origin)return route.abort()
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!DOCTYPE html>
      <html lang="ru" data-still><meta charset="utf-8"><title>Desk QA</title>
      <style>*{box-sizing:border-box}body{margin:0;font:16px Arial,sans-serif}
      button{font:inherit;border:0;padding:0;background:none;color:inherit}</style>
      <dialog class="lcGame lcQuest" open><div class="lcWrap"><div class="lcLayout">
      <div class="lcWorld"></div><div class="qHolder"></div></div></div></dialog></html>`})
  })
  await page.goto(origin)
  await page.addStyleTag({content:outputFiles.find(f=>f.path.endsWith('.css')).text})
  await page.addScriptTag({content:outputFiles.find(f=>f.path.endsWith('.js')).text})
  const overflow=[]
  for(const width of [360,390]){
    await page.setViewportSize({width,height:824})
    const result=await page.evaluate(exerciseAll)
    console.log(width+'px',result.roles+' roles',result.solved+' solved',result.kinds)
    assert.equal(result.roles,35)
    assert.equal(result.solved,350)
    assert.equal(Object.keys(result.kinds).length,8)
    overflow.push(...result.overflow.map(row=>[width,...row]))
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(overflow.slice(0,12),[],overflow.length+' layout overflows')
}finally{await browser.close()}
