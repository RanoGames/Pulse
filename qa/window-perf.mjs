// Run against scripts/preview_window.py. Compare the default theme with
// --glass, or use --ref for the archived window in tmp/window-previous-perf.html.
import {launchBrowser} from './browser.mjs'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const ref=process.argv.includes('--ref')
const glass=process.argv.includes('--glass')
const flat=process.argv.includes('--flat')
const wide=process.argv.includes('--wide')
const menu=process.argv.includes('--menu')
const origin='http://127.0.0.1:8898'
const url=origin+'/clear.html#profile'
const browser=await launchBrowser()
try{
 const page=await browser.newPage({viewport:wide?{width:1920,height:1080}:{width:1440,height:900},
   deviceScaleFactor:wide?1.25:1,locale:'ru-RU',serviceWorkers:'block',reducedMotion:'no-preference'})
 const html=ref&&await readFile(new URL('../tmp/window-previous-perf.html',import.meta.url),'utf8')
 page.setDefaultTimeout(7500)
 const errors=[]
 page.on('pageerror',err=>errors.push(err.message))
 await page.route('**/*',r=>{
   const u=new URL(r.request().url())
   if(u.origin!==origin&&u.protocol!=='data:')return r.abort()
   if(ref&&u.pathname==='/clear.html')return r.fulfill({contentType:'text/html',body:html})
   return r.continue()
 })
 if(glass&&!ref)await page.addInitScript(()=>localStorage.setItem('pulse.appearance.v1','glass'))
 await page.goto(url)
 await page.getByTestId('profile-demo').waitFor()
 if(!ref)assert.equal(await page.locator('html[data-glass]').count(),Number(glass))
 if(flat)await page.addStyleTag({content:'html body #root *:not(#nonexistent):not(#nonexistent){backdrop-filter:none!important;filter:none!important}'})
 await page.evaluate(async()=>{
    await document.fonts.ready
    window.framesMs=[];window.hits=[];window.tasks=[];window.marks=[]
    function tick(){framesMs.push(performance.now());requestAnimationFrame(tick)}
    requestAnimationFrame(tick)
    if(PerformanceObserver.supportedEntryTypes.includes('event')){
      new PerformanceObserver(list=>{for(const entry of list.getEntries())if(entry.name==='click')hits.push([entry.startTime,entry.duration])}).observe({type:'event',durationThreshold:16})
    }
    if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
      new PerformanceObserver(list=>{for(const e of list.getEntries())tasks.push([e.startTime,e.duration])}).observe({type:'longtask'})
    }
    document.addEventListener('click',e=>marks.push({time:e.timeStamp,target:e.target.closest('[data-testid]')?.dataset.testid}),true)
 })
 await page.waitForTimeout(1000)
 const ids=menu?['menu','cabinet-open','menu','tab-jobs','map-top','menu','ask','menu','tab-jobs','menu']:
   ['map-top','ask','cabinet-open','tab-jobs','menu','cabinet-open','map-top','ask','tab-jobs','cabinet-open']
 for (const id of ids){
    await page.getByTestId('desktop-nav').getByTestId(id).click()
    await page.waitForTimeout(585)
 }
 const report=await page.evaluate(()=>{
   const sorted=xs=>[...xs].sort((a,b)=>a-b)
   const med=xs=>{
     const a=sorted(xs),i=Math.floor(a.length/2)
     return a.length%2?a[i]:Math.round((a[i-1]+a[i])/2)
   }
   const rows=marks.map(({time,target})=>{
     const frames=framesMs.filter(t=>t>=time&&t<time+550)
     const gaps=frames.map((t,i)=>t-(i?frames[i-1]:time))
     return {target,click:hits.find(([t])=>Math.abs(t-time)<2)?.[1]??null,
      frames:frames.length,maxGap:Math.round(Math.max(0,...gaps)),long:tasks.filter(([s])=>s>=time&&s<time+550).length}
   })
   // Event Timing omits events below its minimum reporting threshold.
   const clicks=rows.flatMap(x=>x.click===null?[]:[x.click])
   return {medianClickMs:clicks.length===rows.length?med(clicks):null,recorded:clicks.length,medianFrames550ms:med(rows.map(x=>x.frames)),medianMaxGap:med(rows.map(x=>x.maxGap)),longTasks:rows.reduce((n,r)=>n+r.long,0),rows}
 })
 assert.deepEqual(report.rows.map(r=>r.target),ids)
 assert.deepEqual(errors,[])
 console.log(JSON.stringify({ref,glass,flat,wide,...report}))
}finally{await browser.close()}
