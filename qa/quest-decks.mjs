// Check the in-memory exercise definitions and the same grading code used in Desk.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'

const stories=JSON.parse(await readFile(new URL('../docs/aurora-missions.json',import.meta.url),'utf8'))
const built=await esbuild.build({
  stdin:{contents:"export * from './Decks'; export * from './Core'",resolveDir:fileURLToPath(new URL('../frontend/src/quests/',import.meta.url)),loader:'ts'},
  platform:'node',bundle:true,format:'esm',write:false
})
const {decks,ready,grade,shuffled,transcript}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'))
const tasks=Object.entries(decks).flatMap(([id,deck])=>deck.map((task,i)=>({name:id+'.'+(i+1),task})))
const kinds=['pick','order','match','number','write','grid','tune','slots']
const normalize=s=>s.trim().replace(/\s+/g,' ').toLowerCase().replaceAll('ё','е')
function strings(items){
  assert.ok(Array.isArray(items)&&items.length>0,'Нужен непустой список')
  for(const s of items)assert.ok(typeof s==='string'&&s.trim(),'Ожидалась непустая строка')
}
function distinct(items){
  strings(items)
  const seen=new Set()
  for(const item of items){
    const key=normalize(item)
    assert.ok(!seen.has(key),'Повтор «'+item+'»')
    seen.add(key)
  }
}
function checkEach(filter,run){
  const failures=[]
  for(const {name,task} of tasks)if(filter(task)){
    try{run(task)}
    catch(e){failures.push(name+' · '+task.kind+' · '+e.message)}
  }
  assert.equal(failures.length,0,failures.join('\n'))
}
const reject=(task,values)=>assert.ok(grade(task,values).trim(),'Принят неверный ответ '+JSON.stringify(values))
const accept=(task,values)=>{
  assert.ok(ready(task,values),'Готовый ответ нельзя отправить')
  assert.equal(grade(task,values),'')
}
const replace=(a,i,value)=>a.map((v,k)=>i===k?value:v)

test('Каталог Авроры совпадает с 35 наборами по 10 заданий, Python проверяется отдельно',()=>{
  const ids=stories.map(s=>s.id)
  assert.deepEqual([...ids].sort((a,b)=>a-b),Array.from({length:36},(_,i)=>i+1))
  assert.deepEqual(Object.keys(decks).sort(),ids.filter(id=>id!==14).map(String).sort())
  for(const s of stories)if(s.id!==14){
    assert.equal(s.steps.length,10,s.name)
    assert.equal(decks[s.id].length,s.steps.length,s.name)
  }
  assert.equal(tasks.length,350)
  assert.deepEqual(new Set(tasks.map(({task})=>task.kind)),new Set(kinds))
  distinct(tasks.map(({task})=>task.prompt))
})

test('У каждого задания есть условие, подсказка, рабочий эталон и запись решения в журнале',()=>{
  checkEach(()=>true,t=>{
    strings([t.prompt,t.hint])
    assert.ok(t.prompt.length<=180,'Длина условия '+t.prompt.length)
    strings(t.answers)
    assert.ok(t.answers.length<=36&&t.answers.join('').length<=1500,'Ответ должен умещаться в запрос проверки')
    assert.equal(ready(t,[]),false)
    reject(t,[])
    if(!['pick','grid'].includes(t.kind)){
      for(let i=0;i<t.answers.length;i++){
        const partial=replace(t.answers,i,'   ')
        assert.equal(ready(t,partial),false)
        reject(t,partial)
      }
    }
    accept(t,t.answers)
    strings([transcript(t,t.answers)])
    if(t.fields){
      distinct(t.fields)
      assert.equal(t.fields.length,t.answers.length)
      for(const field of t.fields)assert.ok(transcript(t,t.answers).includes(field))
    }
  })
})

test('Перемешивание сохраняет все фрагменты, в том числе повторяющиеся пропуски',()=>{
  checkEach(()=>true,t=>{
    const snapshot=structuredClone(t)
    const usesPool=['pick','slots','order','match'].includes(t.kind)
    if(usesPool){
      strings(t.options)
      if(t.kind!=='slots')distinct(t.options)
      for(const s of t.answers)assert.ok(t.options.includes(s),'Нет варианта «'+s+'»')
    }
    const pool=shuffled(t)
    assert.deepEqual([...pool].sort(),[...(t.options??[])].sort())
    assert.notEqual(pool,t.options)
    if(['match','order'].includes(t.kind)){
      assert.deepEqual([...pool].sort(),[...t.answers].sort())
      assert.notDeepEqual(pool,t.answers)
    }
    assert.deepEqual(t,snapshot)
  })
})

const mechanics={
  pick(t){
    const extra=t.options.find(s=>!t.answers.includes(s))
    assert.ok(extra,'Нет ошибочного варианта')
    accept(t,[...t.answers].reverse())
    reject(t,[extra])
    reject(t,[...t.answers,extra])
    reject(t,t.answers.slice(1))
  },
  order(t){
    distinct(t.answers)
    assert.ok(t.answers.length>1)
    reject(t,[...t.answers].reverse())
    assert.equal(transcript(t,t.answers),t.answers.join(' → '))
  },
  match(t){
    distinct(t.fields)
    distinct(t.answers)
    assert.ok(t.answers.length>1)
    reject(t,[...t.answers.slice(1),t.answers[0]])
    reject(t,replace(t.answers,1,t.answers[0]))
  },
  number(t){
    distinct(t.fields)
    for(const [i,s] of t.answers.entries()){
      assert.ok(s.length<=16&&Number.isFinite(Number(s)))
      accept(t,replace(t.answers,i,s.replace('.',',').replace('-','−')))
      reject(t,replace(t.answers,i,String(Number(s)+1)))
      for(const bad of ['NaN','Infinity','1,2.3',s+'x'])reject(t,replace(t.answers,i,bad))
    }
  },
  write(t){
    assert.equal(t.answers.length,1)
    const [example]=t.answers
    assert.ok(example.length<=700)
    assert.ok(t.groups.length>0)
    for(const terms of t.groups){
      strings(terms)
      assert.ok(terms.some(s=>normalize(example).includes(normalize(s))),'В примере пропущено '+terms.join('/'))
    }
    accept(t,['  '+example.toUpperCase().replaceAll('Ё','Е').replaceAll(' ','  ')+'  '])
    reject(t,[example,'лишний ответ'])
    reject(t,[example.padEnd(701)])
    reject(t,['…'])
    assert.equal(transcript(t,t.answers),example)
  },
  grid(t){
    strings(t.pattern)
    const w=t.pattern[0].length
    assert.ok(w<=8&&t.pattern.length<=8)
    const expected=[]
    for(const [y,row] of t.pattern.entries()){
      assert.equal(row.length,w)
      assert.match(row,/^[01]+$/)
      for(let x=0;x<w;x++)if(row[x]==='1')expected.push(String(y*w+x))
    }
    assert.deepEqual(t.answers,expected)
    accept(t,[...expected].reverse())
    reject(t,expected.slice(1))
    const empty=t.pattern.join('').indexOf('0')
    if(empty>=0)reject(t,[...expected,String(empty)])
    assert.equal(transcript(t,expected),t.pattern.map(row=>[...row].map(c=>c==='1'?'■':'□').join(' ')).join('\n'))
  },
  tune(t){
    assert.equal(t.bounds.length,2)
    assert.equal(t.answers.length,1)
    distinct(t.fields)
    const [lo,hi]=t.bounds,value=Number(t.answers[0])
    assert.ok([lo,hi,value].every(Number.isInteger))
    assert.ok(lo<hi&&value>=lo&&value<=hi,'Ответ вне границ шкалы')
    for(const candidate of [lo-1,lo,hi,hi+1,value+.5])if(candidate!==value)reject(t,[String(candidate)])
  },
  slots(t){
    assert.equal(t.template.split('___').length-1,t.answers.length,'Число пропусков не совпало')
    // The UI consumes one button for each occurrence, including repeated identifiers.
    const available=[...t.options]
    for(const answer of t.answers){
      const index=available.indexOf(answer)
      assert.ok(index>=0,'Не хватает кнопок «'+answer+'»')
      available.splice(index,1)
    }
    const other=t.options.find(s=>s!==t.answers[0])
    assert.ok(other,'Пропуск допускает только один вариант')
    reject(t,replace(t.answers,0,other))
    const output=transcript(t,t.answers)
    assert.ok(!output.includes('___'))
    for(const answer of t.answers)assert.ok(output.includes(answer))
  },
}
for(const kind of kinds)test('Верные и неверные решения · '+kind,()=>checkEach(t=>t.kind===kind,mechanics[kind]))
