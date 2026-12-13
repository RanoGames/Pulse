import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'

const output=new URL('../output/',import.meta.url)
await mkdir(output,{recursive:true})
const browser=await launchBrowser()
try{
 const p=await browser.newPage({locale:'ru-RU',viewport:{width:1366,height:768},reducedMotion:'reduce'})
 const errors=[]
 p.setDefaultTimeout(7500)
 p.on('pageerror',e=>errors.push(String(e)))
 const by=id=>p.getByTestId(id)
 await p.goto(url.href)
 await by('stage-school').waitFor()
 const response=await p.request.post(new URL('/api/v1/plan',url).href,{data:{
    education:{year:'10 класс'},minor:true,
    answers:[{id:'interest',text:'Мне интересно программировать на Python'},
             {id:'experience',text:'Разработал калькулятор для школьного проекта'}],
 }})
 assert.equal(response.status(),200)
 const plan=await response.json()
 const track=plan.tracks.find(t=>t.id==='14')
 assert.ok(track)
 const selected=track.id
 const session={step:'results',restored:true,person:{minor:true,stage:'school',year:'10 класс'},answers:[],
   journey:{plan,selected,done:{},played:{}}}
 const restore=async()=>{
   await p.evaluate(s=>sessionStorage.setItem('pulse.gallery.v1',JSON.stringify(s)),session)
   await p.reload()
   await by('admission').waitFor()
 }
 const state=()=>p.evaluate(()=>JSON.parse(sessionStorage.getItem('pulse.gallery.v1')).journey)
 async function scan(name){
   for(const [width,height] of [[1366,768],[934,750],[390,844],[320,640]]){
     await p.setViewportSize({width,height})
     await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
     const metrics=await p.evaluate(()=>{
       const root=document.documentElement
       const sheet=document.querySelector('dialog[open]')
       return {window:root.scrollWidth-innerWidth,dialog:sheet?sheet.scrollWidth-sheet.clientWidth:0}
     })
     assert(metrics.window<=1 && metrics.dialog<=1,JSON.stringify({name,width,metrics}))
     if([934,390].includes(width))await p.screenshot({path:fileURLToPath(new URL('admission-'+name+'-'+width+'.png',output)),animations:'disabled'})
   }
 }
 await restore()
 await scan('start')
 await by('admission').click()
 const choices=by('admission-option')
 await choices.first().waitFor()
 assert.equal(await choices.count(),3)
 await scan('programs')
 const search=by('admission-search')
 await search.fill('неттакогогорода')
 assert.equal(await choices.count(),0)
 await p.getByRole('button',{name:'Сбросить фильтры'}).click()
 await p.getByRole('button',{name:'Со Сбером'}).click()
 await choices.first().waitFor()
 await p.getByRole('button',{name:'Со Сбером'}).click()
 await search.fill('Екатеринбург')
 await choices.filter({hasText:'Программная инженерия'}).first().click()
 assert.match(await by('admission-site').getAttribute('href'),/priem-rtf\.urfu\.ru/)
 await by('admission-choose').click()
 await by('admission-apply').waitFor()
 assert.equal((await state()).admission[selected],'urfu-se')
 await scan('plan')
 await p.keyboard.press('Escape')
 await p.reload()
 await by('admission').click()
 await by('admission-apply').waitFor()
 assert.equal((await state()).admission[selected],'urfu-se')
 await by('admission-list').click()
 await choices.nth(1).click()
 await by('admission-choose').click()
 await by('admission-apply').waitFor()
 assert.notEqual((await state()).admission[selected],'urfu-se')
 await by('admission-remove').click()
 await choices.first().waitFor()
 assert.equal((await state()).admission?.[selected],undefined)
 await p.keyboard.press('Escape')
 await p.reload()
 await by('admission').click()
 await choices.first().waitFor()
 assert.equal(await by('admission-apply').count(),0)
 await p.keyboard.press('Escape')
 const schoolExample=async (interest,experience)=>{
   const response=await p.request.post(new URL('/api/v1/plan',url).href,{data:{
     education:{year:'10 класс'},minor:true,
     answers:[{id:'goal',text:'Я в 10 классе, люблю математику и веду блог'},
              {id:'interest',text:interest},
              {id:'experience',text:experience},
              {id:'behavior',text:'Объяснить задачу другу'},
              {id:'values',text:'Много практики'}],
   }})
   assert.equal(response.status(),200)
   return response.json()
 }
 session.journey.plan=await schoolExample('Сравнивать статистику просмотров','Сравнить прогнозы')
 const different=session.journey.plan.tracks
 assert.notEqual(different[0].school_area,different[1].school_area)
 session.journey.selected=different[0].id
 await restore()
 assert.equal(await by('map').locator('h1').innerText(),different[0].school_area)
 session.journey.plan=await schoolExample('Посты пишет друг, я разбираю статистику','Выяснить причину в цифрах')
 const pair=session.journey.plan.tracks
 assert.equal(pair.length,2)
 assert.equal(pair[0].school_area,pair[1].school_area)
 assert.notEqual(pair[0].title,pair[1].title)
 for(const t of pair){
   session.journey.selected=t.id
   await restore()
   assert.equal(await by('map').locator('h1').innerText(),t.title)
 }
 assert.deepEqual(errors,[])
 console.log('PASS school programs, filters, source, preparation, restore, replace and delete, school titles, 4 layouts')
} finally {await browser.close()}
