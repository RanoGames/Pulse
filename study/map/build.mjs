// Run from the Pulse repository. Inputs are headless test captures with synthetic data.
import {readFile,writeFile,mkdir,access} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {statuses,stages,rows} from './findings.mjs'
const root=dirname(fileURLToPath(import.meta.url))
const read=file=>readFile(join(root,file),'utf8')
const uri=async(file,type)=>'data:'+type+';base64,'+(await readFile(file)).toString('base64')
const [panels,extra,first,chat]=process.argv.slice(2)
if(!chat)throw Error('Provide paths to the paired, extra, welcome and interview image directories')
const fonts='frontend/node_modules/@fontsource-variable/onest'
let css=''
for(const variant of ['cyrillic','latin']){
  const file=join(fonts,'files/onest-'+variant+'-wght-normal.woff2')
  css+='@font-face{font-family:Onest;font-weight:100 900;font-display:swap;src:url('+await uri(file,'font/woff2')+') format("woff2");unicode-range:'+(variant==='latin'?'U+0000-024F,U+2000-206F,U+20AC,U+2190-21FF':'U+0400-052F,U+2116')+'}'
}
const license=await readFile(join(fonts,'LICENSE'),'utf8')
const logo=await uri('frontend/public/brand/orbit.svg','image/svg+xml')
const shots=[
 ['profile','Профиль'],['identity','Личные данные'],['paths','Мои направления'],['catalog','Каталог'],['plan','План Python'],
 ['step','Шаг обучения'],['skills','Навыки'],['practice','Практика'],['materials','Материалы'],['events','События'],
 ['sun','Сводка Солнца'],['ranking','Рейтинг'],['profile-detail','Достижения'],['chat','Новый чат'],
 ['chat-settings','Настройки ИИ'],['git','Портфолио и Git'],['jobs','Вакансии'],['responses','Отклики'],['more','Ещё']
]
const images={}
for(const [id] of shots){
  for(const mode of ['classic','glass']){
    const k=mode+'-'+id
    images[k]=await uri(join(panels,k+'.png'),'image/png')
  }
}
for(const [id,dir,file] of [['apply',extra,'glass-apply'],['welcome',first,'welcome'],['interview',chat,'interview'],['directions',chat,'directions']]){
  images[id]=await uri(join(dir,file+'.png'),'image/png')
}
for(const s of stages)if(!images[s[7]])s[7]='glass-'+s[7]
for(const s of stages)if(!images[s[7]])throw Error(s[7])
for(const row of rows)for(const path of row[4].split(' '))await access(path.replace('@','frontend/src/'))
// Observations from the December 18 local run of qa/window-perf.mjs with and without --glass.
const perf=[['Первый переход в ИИ','248 мс','232 мс'],['Повторный переход в ИИ','16 мс','24 мс'],['Медиана максимального интервала','19 мс','18 мс']]
const data=JSON.stringify({statuses,rows,stages,images,shots,perf}).replaceAll('<','\\u003c')
const js=await read('review.js')
css+=await read('review.css')
const html=(await read('review.html')).replace('LOGO',()=>logo).replace('/*STYLE*/',()=>css).replace('/*CODE*/',()=>js)
  .replace('>DATA<',()=>'>'+data+'<').replace('</head>',()=>'<!-- '+license.replaceAll('--','—')+' --></head>')
await mkdir('output',{recursive:true})
await writeFile('output/Pulse-UX-Map.html',html)
console.log(rows.length+' features, '+Object.keys(images).length+' images, '+Math.round(html.length/1024)+'KB')
