// node qa/profile-heading.mjs — exercise the actual Cabinet header and theme
// switch locally, including desktop profiles narrower than the browser window.
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from '../frontend/node_modules/esbuild/lib/main.js'
import {launchBrowser} from './browser.mjs'

const root=fileURLToPath(new URL('../frontend/src/',import.meta.url))
const {outputFiles}=await build({
  bundle:true,write:false,outdir:'memory',format:'iife',jsx:'automatic',
  define:{'process.env.NODE_ENV':'"production"'},loader:{'.woff2':'dataurl'},
  // The contents below the heading (planet, ranking) do not affect its width.
  plugins:[{name:'header-only',setup(build){
    build.onResolve({filter:/^\.\/(StudyProfile|Leaderboard)$/},({path,importer})=>
      importer.endsWith('Cabinet.tsx')?{path,namespace:'header-only'}:null)
    build.onLoad({filter:/.*/,namespace:'header-only'},()=>({
      contents:'export default ({identity})=>identity; export const RankingWithdrawal=()=>null'
    }))
  }}],
  stdin:{resolveDir:root,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client'
    import {flushSync} from 'react-dom'
    import {useState} from 'react'
    import '@fontsource-variable/onest'
    import Cabinet from './Cabinet'
    import {StudentAppearance} from './LiquidGlass'
    import {initGuest} from './guestProfile'
    import {remember} from './cabinetClient'
    import './styles.css'
    import './gallery.css'
    import './Welcome.css'
    import './Focus.css'
    import './DirectionSky.css'
    import './PhoneNav.css'
    import './LiquidGlass.css'
    const root=createRoot(document.querySelector('#root'))
    const noop=()=>{}
    function Demo({selected,detail,width}){
      const [target,setTarget]=useState(null)
      const desktop=innerWidth>=920
      const nav=selected?(desktop?' hasDeskNav':' hasPhoneNav'):' welcome'
      const journey=selected?{plan:{tracks:[{id:'14',title:'Python'}]},selected:'14'}:undefined
      return <StudentAppearance desktop={desktop} disabled={false}>
        <div className={'shell gallery phoneProfileOpen'+nav} data-page="profile">
          <div hidden><Cabinet inNav={selected} onPending={noop} gameStatus="idle" onPlanet={noop}
            step={selected?'results':'contact'} journey={journey} still onAccess={noop}
            phoneProfile={{target,active:true,back:noop,direction:detail?'14':undefined}}/></div>
          <main className="gMain"><div ref={setTarget} className="phoneProfileTarget"
            style={{maxWidth:width,marginInline:'auto'}}/></main>
        </div>
      </StudentAppearance>
    }
    window.display=async options=>{
      remember(options.account==='legacy'?'fixture':options.account?'ps1.profile-fixture':'')
      if(!options.account)await initGuest()
      document.documentElement.toggleAttribute('data-large',!!options.large)
      flushSync(()=>root.render(<Demo key={JSON.stringify(options)} {...options}/>))
    }
  `}
})

function measure(){
  const heading=document.querySelector('.cbStudent .cbHeading')
  const title=heading.querySelector('h1,.cbBackToProfile')
  const text=[...title.childNodes].find(n=>n.nodeType===3)
  const range=new Range()
  range.selectNodeContents(text)
  const rect=heading.getBoundingClientRect()
  const bounds=[...heading.children].map(node=>node.getBoundingClientRect())
  const errors=[]
  if(range.getClientRects().length!==1)errors.push('split title')
  if(text.textContent.trim()!=='Профиль')errors.push('missing title')
  const access=heading.querySelector('[data-testid=access]')
  if(access.getAttribute('aria-label')!=='Доступность')errors.push('missing accessible name')
  const glass=heading.querySelector('.glassSwitch')?.getBoundingClientRect()
  if(glass&&glass.top>bounds[0].bottom&&Math.abs(glass.width-rect.width)>1)errors.push('partial row')
  // An old key-only profile has an extra line of small text under the name.
  // Count actual rows of controls independent of the chosen text scale.
  const rows=[]
  for(const b of bounds)if(!rows.some(a=>a.top<b.bottom&&b.top<a.bottom))rows.push(b)
  if(rows.length>2)errors.push('header needs more than two rows')
  if(heading.scrollWidth>heading.clientWidth+1)errors.push('horizontal overflow')
  if(rect.left<0||rect.right>innerWidth+.5)errors.push('heading outside viewport')
  for(const [index,b] of bounds.entries()){
    const node=heading.children[index]
    if(b.left<0||b.right>innerWidth+.5||b.top<0||b.bottom>innerHeight)errors.push('clipped '+node.className)
    if(node.scrollWidth>node.clientWidth+1)errors.push('overflow in '+node.className)
    if(node.tagName==='BUTTON'&&(b.width<43.9||b.height<43.9))errors.push('small target '+node.className)
    for(const a of bounds.slice(0,index)){
      if(Math.min(a.right,b.right)+3>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)+3>Math.max(a.top,b.top))
        errors.push('overlap '+node.className)
    }
  }
  return {errors,width:rect.width,height:rect.height}
}

const browser=await launchBrowser()
try{
  const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'})
  const origin='http://127.0.0.1:8765'
  const failures=[]
  page.on('pageerror',error=>failures.push(error.message))
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin){
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html data-still><div id="root"></div></html>'})
      if(url.pathname==='/api/v1/guest')return route.fulfill({json:{id:'0123456789abcdef'}})
      if(url.pathname==='/api/v1/cabinet/partners')return route.fulfill({json:{partners:[]}})
      if(url.pathname==='/api/v1/cabinet/conversations')return route.fulfill({json:[]})
      if(url.pathname==='/api/v1/cabinet/me')return route.fulfill({json:{id:'0123456789abcdef',
        login:route.request().headers().authorization==='Bearer fixture'?undefined:'fixture',
        versions:[],events:[],applications:[],invites:[],notes:[],offers:[],follow:[],gaps:[]}})
    }
    failures.push('Unexpected request '+url.pathname)
    return route.abort()
  })
  await page.goto(origin)
  await page.addStyleTag({content:outputFiles.find(o=>o.path.endsWith('.css')).text})
  await page.addScriptTag({content:outputFiles.find(o=>o.path.endsWith('.js')).text})
  page.setDefaultTimeout(4000)
  let count=0
  for(const [viewport,width] of [[1280,520],[280],[320],[375],[390],[520],[671],[768],[919],[920],[1280],[1366],[1920]]){
    await page.setViewportSize({width:viewport,height:840})
    for(const large of [false,true])for(const account of [false,true,'legacy'])for(const selected of [false,true]){
      for(const glass of [false,true]){
        const options={width,large,account,selected,glass}
        await page.evaluate(o=>window.display(o),options)
        const toggle=page.getByTestId('glass-toggle')
        await toggle.waitFor()
        if(await toggle.getAttribute('aria-pressed')!==String(glass))await toggle.evaluate(button=>button.click())
        await page.waitForFunction(mode=>(document.documentElement.dataset.glass||'')===mode,
          glass?viewport>=920?'desktop':'mobile':'')
        if(account)await page.locator('.cbHeading [aria-label="Обновить"]').waitFor()
        await page.evaluate(async()=>{await document.fonts.ready})
        for(const detail of selected?[false,true]:[false]){
          if(detail){
            await page.evaluate(o=>window.display({...o,detail:true}),options)
            await page.getByTestId('profile-direction-back').waitFor()
          }
          const result=await page.evaluate(measure)
          if(result.errors.length)failures.push({viewport,...options,detail,...result})
          count++
        }
      }
    }
  }
  assert.equal(failures.length,0,JSON.stringify(failures.slice(0,8)))
  console.log(count,'profile header layouts passed')
}finally{await browser.close()}
