import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {url} from './checks.mjs'

export async function glassStudent(){
  assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
  assert.equal(url.hostname,'127.0.0.1')
  const hex=()=>randomBytes(16).toString('hex')
  async function post(path,data,token){
    const r=await fetch(new URL('/api/v1/'+path,url),{method:'POST',redirect:'error',
      headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
      body:JSON.stringify(data)})
    assert.equal(r.status,200,path)
    return r.json()
  }
  const {token,state}=await post('cabinet/register',{login:'Glass'+hex().slice(0,12),password:hex(),consent:true,planet_seed:hex()})
  const plan=await post('plan',{minor:false,answers:[{id:'interest',text:'Хочу писать код на Python и создавать сервисы'}]},token)
  const track=plan.tracks.find(t=>t.id==='14')??plan.tracks[0]
  assert.ok(track?.steps.length)
  await post('cabinet/versions',{version:state.version,journey:{
    plan,selected:track.id,started:[track.id],done:{[track.id]:[track.steps[0].id]},played:{}
  }},token)
  return {token,id:state.id}
}

// Check the visible theme, including wide touch devices in landscape.
export async function checkAppearance(page,enabled,profile=false){
  const mobile=await page.evaluate(()=>matchMedia('(max-width: 919px), (hover: none) and (pointer: coarse)').matches)
  const mode=mobile?'mobile':'desktop'
  await page.locator(enabled?'html[data-glass="'+mode+'"]':'html:not([data-glass])').waitFor({state:'attached'})
  if(enabled&&!mobile){
    const ink=await page.locator('.studentTheme.windowFrame[data-clear]').evaluate(el=>
      Number(getComputedStyle(el).getPropertyValue('--panel-ink')))
    assert.equal(ink,.2,'80% transparency')
  }
  const toggle=page.getByTestId('glass-toggle')
  if(profile){
    await page.getByTestId('profile-page').getByTestId('glass-toggle').waitFor()
    assert.equal(await toggle.getAttribute('aria-pressed'),String(enabled))
  }else{
    assert.equal(await toggle.count(),0,'Glass is controlled from the main profile only')
  }
  assert.equal(await page.locator('.windowControls,#glassPrefs,[data-testid=window-frame],[data-testid=window-zoom],[data-testid=window-settings]').count(),0)
  const header=page.locator('.gallery .gHeader')
  assert.doesNotMatch(await header.evaluate(el=>getComputedStyle(el).cursor),/grab|move/,'Draggable title bar')
  const compact=await page.evaluate(()=>[...document.querySelectorAll('.windowFrame')].some(el=>{
    const r=el.getBoundingClientRect()
    return r.width>0&&(r.width<document.documentElement.clientWidth-1||r.height<innerHeight-1)
  }))
  assert.equal(compact,false,'A compact window is covering the page')
  if(!enabled){
    assert.equal(await page.locator('#glassOptics,.tide,.studentTheme.windowFrame,.studentTheme .windowSurface').count(),0,'Disabled glass still mounted')
  }
}

export async function setGlass(page,enabled){
  await checkAppearance(page,!enabled,true)
  await page.getByTestId('glass-toggle').click()
  await checkAppearance(page,enabled,true)
  assert.equal(new URL(page.url()).hash,'#profile','Changing the design must keep the profile open')
}
