// node --test qa/game-sync.mjs. No browser, real credentials or network.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {setImmediate as tick} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'

// Keep the real request, storage, session, event and scoring code. Only replace
// rendering, unrelated UI imports and the HTTP transport in this isolated test.
const bundle=await esbuild.build({
  stdin:{contents:"export * from './gameSync'; export {useSunProgress} from './SunOverview'; export {studentHeaders} from './api'",
    resolveDir:fileURLToPath(new URL('../frontend/src/',import.meta.url))},
  platform:'node',bundle:true,format:'esm',write:false,
  plugins:[{name:'headless',setup(build){
    build.onResolve({filter:/.*/},({path,importer})=>{
      if(path==='react')return {path,namespace:'hooks'}
      if(path==='./Pathways'||(importer.endsWith('SunOverview.tsx')&&
        !['./previewStudy','./gameStorage','./gameSync','./sunActivity'].includes(path)))return {path,namespace:'ui'}
    })
    build.onLoad({filter:/.*/,namespace:'ui'},()=>({contents:'module.exports={planetTone:t=>Number(t.id)}'}))
    build.onLoad({filter:/.*/,namespace:'hooks'},()=>({contents:`
      export const useState=x=>[x,()=>{}],useSyncExternalStore=(_,get)=>get(),useMemo=f=>f(),useRef=()=>{},useLayoutEffect=()=>{}
      export const createContext=x=>x,useContext=x=>x,useEffect=f=>window.cleanup.push(f())
    `}))
  }}]
})
const seed='ab'.repeat(16)
const tokenKey='pulse.cabinet.session'
const tab=new Map([[tokenKey,'ps1.first'],['pulse.planet.account.v1',seed],
  ['pulse.aurora.v1.'+seed,'10'],['pulse.demo.exercises.v1.'+seed,'{"14":["lab-5"]}']])
const requests=[],storageAccess=[]
globalThis.location=new URL('https://example.invalid/')
globalThis.window=Object.assign(new EventTarget(),{cleanup:[],setInterval,clearInterval,setTimeout,clearTimeout})
globalThis.document=new EventTarget()
globalThis.localStorage=new Proxy({},{get:(_,key)=>{storageAccess.push(key)}})
globalThis.sessionStorage={
  getItem(key){
    if(/aurora|exercises/.test(key))storageAccess.push(key)
    return tab.get(key)??null
  },
  setItem(key){storageAccess.push(key)}
}
const blank={planet_seed:seed,map_version:1,cities:{},journals:{},practice:{},scenes:{},verified:{}}
let reply=()=>Response.json(blank)
globalThis.fetch=async(path,options)=>{
  assert.equal(path,'/api/v1/cabinet/game')
  requests.push(options.body?JSON.parse(options.body):options.method)
  return reply()
}
const game=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const track={id:'14',steps:[{id:'dev-1'}],scene:[{choices:[{correct:true}]}],lab:{score:6}}
const row={track,total:1,completed:1,steps:track.steps}
const sun=()=>game.useSunProgress({played:{14:[0]},done:{14:['dev-1']}},[row,row],seed)
function close(){for(const f of window.cleanup.splice(0))f?.()}

test('Прогресс кабинета зависит только от ответа сервера',async t=>{
  t.after(close)
  game.useGameSync(seed,true)
  assert.equal(sun().xp,0)
  await tick()
  assert.deepEqual(requests,['GET'])
  assert.equal(sun().xp,0)
  const code=['print("Аврора")']
  const solve=()=>game.submitMission(seed,'14',1,code)
  await assert.rejects(game.submitMission(seed,'14',2,code))
  await assert.rejects(game.submitMission(seed,'14',1,['x'.repeat(1501)]))
  assert.equal(requests.length,1)
  for(const status of [422,503]){
    reply=()=>Response.json({detail:'Ошибка проверки'},{status})
    await assert.rejects(solve())
    assert.equal(sun().xp,0)
  }
  const pending=Promise.withResolvers()
  reply=()=>pending.promise
  const saving=solve()
  await assert.rejects(solve())
  assert.equal(sun().xp,0)
  assert.deepEqual(requests.at(-1),{planet_seed:seed,track:'14',id:1,answers:code})
  const remote={...blank,cities:{14:1},verified:{14:['dev-1']},scenes:{14:[0]},practice:{14:['quiz-0','quiz-0']}}
  pending.resolve(Response.json(remote))
  await saving
  assert.equal(sun().xp,40)
  await solve()
  assert.equal(requests.length,4,'Повтор не отправляется повторно')
  reply=()=>Response.json({...remote,planet_seed:'cd'.repeat(16),cities:{14:10}})
  window.dispatchEvent(new Event('focus'))
  await tick()
  assert.equal(sun().xp,40)
  reply=()=>Response.json({...remote,practice:{14:['quiz-0','lab-2']}})
  const refreshed=new Promise(resolve=>window.addEventListener('pulse:game-version',resolve,{once:true}))
  for(let i=0;i<3;i++)window.dispatchEvent(new Event('pulse:practice-checked'))
  await refreshed
  await tick()
  assert.equal(sun().xp,50)
  assert.deepEqual(requests.slice(4),['GET','GET'])
  reply=()=>Response.json({...remote,cities:{14:1,16:1},journals:{16:{0:'Проверенный ответ'}}})
  await game.submitMission(seed,'16',1,['4','1'])
  assert.deepEqual(game.solutionLog(seed,'16'),['Проверенный ответ'])
  const delayed=Promise.withResolvers()
  reply=()=>delayed.promise
  const old=game.submitMission(seed,'14',2,['power = 100\nprint(power)'])
  tab.set(tokenKey,'ps1.second')
  assert.equal(sun().xp,0)
  assert.deepEqual(game.solutionLog(seed,'16'),[])
  close()
  reply=()=>Response.json(blank)
  game.useGameSync(seed,true)
  delayed.resolve(Response.json({...remote,cities:{14:2}}))
  await assert.rejects(old)
  await tick()
  assert.equal(sun().xp,0)
  assert.deepEqual(storageAccess,[])
})

test('Пример отключает зачёт практики и сохраняет авторизацию',()=>{
  const headers=game.studentHeaders()
  assert.ok(headers.Authorization)
  assert.equal(headers['X-Pulse-Practice'],undefined)
  assert.deepEqual(game.studentHeaders(true),{...headers,'X-Pulse-Practice':'demo'})
})
