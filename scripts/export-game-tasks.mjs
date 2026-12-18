// From the Pulse root, run node scripts/export-game-tasks.mjs after changing a
// quest. The API container has no frontend sources, TypeScript or Node runtime.
import {readFile, writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import esbuild from '../frontend/node_modules/esbuild/lib/main.js'

const bundle=await esbuild.build({
  stdin:{contents:`
    export {decks} from './Decks'
    export {grade, transcript} from './Core'
  `,resolveDir:process.cwd()+'/frontend/src/quests'},
  bundle:true,format:'esm',write:false
})
const source=Buffer.from(bundle.outputFiles[0].contents).toString('base64')
const {decks,grade,transcript}=await import('data:text/javascript;base64,'+source)
assert.equal(Object.keys(decks).length,35)
const rows=[]
for(let track=1;track<=36;track++){
  if(track===14)continue  // Python uses a separate interpreter.
  const tasks=decks[track]
  assert.equal(tasks.length,10)
  const rules=tasks.map(task=>{
    const {kind,answers,groups}=task
    assert.equal(grade(task,answers),'')
    assert.ok(answers.length<=36 && answers.join('').length<=1500)
    if(kind==='write')return {kind,answers,groups}
    const note=transcript(task,answers)
    assert.ok(note.length<=900)
    return {kind,answers,note}
  })
  rows.push('  "'+track+'": [\n    '+rules.map(rule=>JSON.stringify(rule)).join(',\n    ')+'\n  ]')
}
const file='backend/data/game_tasks.json'
const content='{\n'+rows.join(',\n')+'\n}\n'
if(process.argv.includes('--check')){
  assert.ok((await readFile(file,'utf8')).replaceAll('\r\n','\n')===content,
    'Game rules changed. Run node scripts/export-game-tasks.mjs')
}else{
  await writeFile(file,content)
}
