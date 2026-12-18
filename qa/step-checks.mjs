import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {url} from './checks.mjs'

// Only the disposable QA runner can access the local bank. The deployed page
// receives plain prompts and shuffled options, with no correct-answer metadata.
const banks=new WeakMap()
function answersFor(track,step,questions){
  assert.equal(process.env.PULSE_QA_DISPOSABLE,'1')
  assert.equal(url.hostname,'127.0.0.1')
  if(!banks.has(track))banks.set(track,JSON.parse(execFileSync(process.env.PULSE_TEST_PYTHON,['-B','-X','utf8','-c',[
    'import json,sys',
    'from step_checks import question_bank',
    'track = json.load(sys.stdin)',
    'print(json.dumps({s["id"]: {q: opts[0] for q, opts in question_bank(track, s)} for s in track["steps"]}))'
  ].join('\n')],{input:JSON.stringify(track),cwd:fileURLToPath(new URL('../backend/',import.meta.url)),
    windowsHide:true,encoding:'utf8'})))
  const bank=banks.get(track)[step.id]
  assert.ok(questions.length>=2)
  return questions.map(question=>{
    assert.deepEqual(Object.keys(question).sort(),['options','prompt'])
    const index=question.options.indexOf(bank[question.prompt])
    assert.ok(index>=0)
    return index
  })
}

export async function passStep(page,track,step=track.steps[0],pass=true){
  const row=page.locator('.gStep').filter({has:page.getByTestId('step-open').filter({hasText:step.title})})
  const by=id=>row.getByTestId(id)
  const started=page.waitForResponse(r=>r.url().endsWith('/cabinet/step-checks/start'))
  await by('step-test-start').click()
  const {questions}=await (await started).json()
  const answers=answersFor(track,step,questions)
  if(!pass)answers[0]=(answers[0]+1)%questions[0].options.length
  const response=page.waitForResponse(r=>r.url().endsWith('/cabinet/step-checks/answer'))
  for(const [index,question] of questions.entries()){
    const quiz=by('step-test')
    const next=by('step-test-next')
    await quiz.locator('legend').filter({hasText:question.prompt}).waitFor()
    assert.equal(await next.isDisabled(),true)
    assert.ok(await quiz.evaluate(el=>{
      const box=el.getBoundingClientRect()
      return box.left>=-1&&box.right<=document.documentElement.clientWidth+1&&el.scrollWidth<=el.clientWidth+1
    }),'Test must fit the viewport')
    await quiz.getByRole('radio').nth(answers[index]).check()
    await next.click()
  }
  const result=await response
  assert.equal(result.status(),200)
  assert.deepEqual(result.request().postDataJSON().answers,answers)
  assert.equal((await result.json()).passed,pass)
  await by(pass?'step-verified':'step-test-feedback').waitFor()
}

export async function verifyStep(post,token,plan,track,step){
  const body={track:track.id,step:step.id,signature:plan.signature}
  const {challenge,questions}=await post('cabinet/step-checks/start',body,token)
  const answers=answersFor(track,step,questions)
  const result=await post('cabinet/step-checks/answer',{...body,challenge,answers},token)
  assert.equal(result.passed,true)
}
