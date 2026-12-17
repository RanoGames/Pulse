// Run node qa/isolated.mjs ai-allowance. No model or real visitor is contacted.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'
assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
assert.equal(url.hostname,'127.0.0.1')
const hex=()=>randomBytes(16).toString('hex')
async function post(route,body,key){
  const res=await fetch(new URL('/api/v1/'+route,url),{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body)})
  assert.equal(res.status,200)
  return res.json()
}
const {token}=await post('cabinet/register',{login:'Chat_'+hex().slice(0,8),password:hex(),consent:true,planet_seed:hex()})
const plan=await post('plan',{minor:false,answers:[{id:'interest',text:'Мне нравится Python'}]},token)
await post('cabinet/versions',{version:0,journey:{plan,selected:plan.tracks[0].id,done:{},played:{}}},token)
const browser=await launchBrowser()
try{
  for(const width of [1280,390]){
    const p=await browser.newPage({viewport:{width,height:820},reducedMotion:'reduce',serviceWorkers:'block'})
    const by=id=>p.getByTestId(id)
    p.setDefaultTimeout(13000)
    const errors=[]
    p.on('pageerror',err=>errors.push(err.message))
    await p.route('**/*',route=>{
      const req=route.request()
      const target=new URL(req.url())
      if(target.origin!==url.origin&&target.protocol!=='data:')return route.abort()
      if(target.pathname==='/api/v1/plan/ask'){
        if(req.headers().authorization!=='Bearer '+token)errors.push('Missing student auth')
        return route.fulfill({status:429,headers:{'X-Pulse-AI-Remaining':'0'},
          json:{detail:'Для этого IP-адреса использованы все 5 запросов к ИИ. Лимит не обновляется.'}})
      }
      return route.continue()
    })
    await p.goto(url.href)
    await p.evaluate(key=>sessionStorage.setItem('pulse.cabinet.session',key),token)
    await p.reload()
    await by('ask').click()
    await by('chat-allowance').filter({hasText:'5 из 5'}).waitFor()
    const field=p.getByLabel('Вопрос наставнику')
    const message='Что добавить в портфолио разработчику?'
    await field.fill(message)
    await field.press('Enter')
    await by('chat-allowance').filter({hasText:'Лимит ИИ исчерпан'}).waitFor()
    await p.getByText('Лимит не обновляется.',{exact:false}).first().waitFor()
    assert.equal(await field.inputValue(),message)
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    assert.deepEqual(errors,[])
    console.log('PASS',width,'allowance, 429 and retained message')
    await p.close()
  }
}finally{await browser.close()}
