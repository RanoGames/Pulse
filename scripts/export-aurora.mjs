// Run from Pulse with node scripts/export-aurora.mjs.
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'

const folder='tmp/Aurora'
await mkdir(folder,{recursive:true})
const roles=JSON.parse(await readFile('docs/aurora-missions.json','utf8'))
const catalogue=await readFile('backend/catalogue.py','utf8')
const names=new Map([...catalogue.matchAll(/Role\((\d+), "([^"]+)"/g)].map(m=>[Number(m[1]),m[2]]))
assert.equal(names.size,36)
assert.equal(roles.length,names.size)
const index=[],parts=[],tasks=new Set()
for(const [i,r] of roles.entries()){
  assert.equal(r.id,i+1)
  assert.equal(r.name,names.get(r.id))
  assert.equal(r.steps.length,10)
  assert.ok(r.story&&r.title&&r.reward)
  index.push(r.id+'. ['+r.name+'](#role-'+r.id+') — '+r.title)
  const section=['<a id="role-'+r.id+'"></a>','## '+r.id+'. '+r.name+' · '+r.title,'',r.story,'',
   '| Шаг | Задание | Что изменится в городе | Навык |','|---|---|---|---|']
  for(const [j,step] of r.steps.entries()){
    assert.equal(step.length,4)
    assert.ok(step.every(x=>typeof x==='string'&&x.trim()))
    const [label,action,effect,skill]=step.map(x=>x.replaceAll('|','&#124;'))
    assert.ok(!tasks.has(action),action)
    tasks.add(action)
    const end=/[?!]$/.test(label)?' ':'. '
    section.push('| '+(j+1)+' | **'+label+'**'+end+action+' | '+effect+' | '+skill+' |')
  }
  section.push('','**Работа для портфолио** — '+r.reward[0].toLowerCase()+r.reward.slice(1).replace(/\.$/,'')+'.','','[К списку профессий](#list)')
  parts.push(section.join('\n'))
}
const intro=['# Аврора · 36 профессий и 360 заданий','',
 'Все 36 профессий доступны в игре. В Python ты пишешь код, в остальных направлениях решаешь задачи на трёх связанных улицами площадках. Таблица описывает сюжет каждого шага. «Маршрут» показывает места на карте города. Работы для портфолио — идеи для самостоятельных проектов.','',
 'Все персонажи, числа, договоры и правила в сценариях учебные. На каждом шаге игрок выполняет действие, видит результат в городе и отрабатывает один навык.','',
 '<a id="list"></a>','## Профессии','',...index].join('\n')
await writeFile('docs/Аврора — 360 заданий.md',[intro,...parts].join('\n\n')+'\n')
// The frontend build runs in an isolated Docker context. Ship just the text
// used in the playable workshop, generated alongside the standalone guide.
const notes=roles.map(({id,name,title,reward,story,steps})=>({id,name,title,reward,story,
  steps:steps.map(([title,,effect,skill])=>({title,effect,skill}))}))
await writeFile('frontend/src/quests/Stories.ts','// Generated from docs/aurora-missions.json by scripts/export-aurora.mjs\nexport const stories='+JSON.stringify(notes,null,2)+'\n')
const bundle=await esbuild.build({
 entryPoints:['scripts/aurora-catalog.jsx'],write:false,bundle:true,platform:'browser',format:'iife',
 minify:true,jsx:'automatic',nodePaths:[resolve('frontend/node_modules')],outdir:folder,
 loader:{'.woff2':'dataurl'},define:{'process.env.NODE_ENV':'"production"'}
})
const source=ext=>bundle.outputFiles.find(f=>f.path.endsWith(ext)).text
const font=await readFile('frontend/node_modules/@fontsource-variable/onest/LICENSE','utf8')
const html='<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+
 '<title>Пульс · Аврора — 36 профессий</title><style>'+source('.css')+'</style></head>'+
 '<body><div id="root"></div><script>'+source('.js').replaceAll('</script','<\\/script')+'</script><!--\n'+font+'\n--></body></html>'
await writeFile(folder+'/Pulse-Aurora.html',html)
await writeFile(folder+'/Pulse-Living-City.html',html.replace('<body>','<body data-residents>'))
console.log(roles.length+' roles, '+tasks.size+' unique missions, '+Buffer.byteLength(html)+' bytes')
