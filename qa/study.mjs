// Runs in a disposable browser context. Synthetic trials never become research data.
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {launchBrowser} from './browser.mjs'
import {url} from './checks.mjs'

const isolated=process.argv.includes('--isolated')
const address=new URL('?study=1',url)
const browser=await launchBrowser()
const context=await browser.newContext({locale:'ru-RU',reducedMotion:'reduce',serviceWorkers:'block',viewport:{width:1366,height:768}})
try {
  const errors=[]
  const unexpectedRequests=[]
  async function openStudy(){
    const page=await context.newPage()
    page.setDefaultTimeout(7500)
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(address.href)
    return page
  }
  if(isolated){
    const root=fileURLToPath(new URL('../frontend/',import.meta.url))
    const {build}=createRequire(root+'package.json')('esbuild')
    const bundle=await build({
      bundle:true,write:false,jsx:'automatic',outfile:'study.js',
      stdin:{contents:`
        import {createRoot} from 'react-dom/client'
        import UxStudy from './src/UxStudy'
        import './src/styles.css'
        createRoot(document.getElementById('root')).render(
          <UxStudy renderAssistant={finish=><button data-testid="stub" onClick={()=>finish('Аналитик данных')}>Выбрать направление</button>}/>
        )
      `,loader:'tsx',resolveDir:root}
    })
    const code=ext=>bundle.outputFiles.find(file=>file.path.endsWith(ext)).text
    await context.route('**/*',route=>{
      if(['xhr','fetch','ping'].includes(route.request().resourceType()))unexpectedRequests.push(route.request().resourceType())
      if(route.request().resourceType()!=='document')return route.abort()
      return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><style>${code('.css')}</style><div id="root"></div><script>${code('.js')}</script>`})
    })
  }else{
    const health=await context.request.get(new URL('/api/health',address).href)
    assert(['local','qwen'].includes((await health.json()).mode),'Run offline, without external services.')
  }
  let page=await openStudy()
  const by=id=>page.getByTestId(id)
  const click=async id=>by(id).first().click()
  const exact=name=>page.getByRole('button',{name,exact:true})
  const checkWidth=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))
  // Capture only the current download in memory. Never write mock protocols to disk.
  async function download(id){
    await page.evaluate(()=>{
      const make=URL.createObjectURL,activate=HTMLAnchorElement.prototype.click
      URL.createObjectURL=file=>{
        URL.createObjectURL=make
        window.qaBytes=file.text()
        return make.call(URL,file)
      }
      HTMLAnchorElement.prototype.click=function(){
        HTMLAnchorElement.prototype.click=activate
        window.qaName=this.download
      }
    })
    await click(id)
    return page.evaluate(async()=>({name:window.qaName,content:await window.qaBytes}))
  }
  const upload=content=>by('ux-backup-file').setInputFiles({name:'qa.json',mimeType:'application/json',buffer:Buffer.from(content)})
  const saved=()=>page.evaluate(()=>sessionStorage.getItem('pulse.ux.study.v1'))
  async function freshReport(){
    if(isolated)assert.equal(await page.evaluate(()=>localStorage.length),0)
    await page.close()
    page=await openStudy()
    assert.equal(await saved(),null)
    await by('ux-consent').check()
    await click('ux-report')
    assert(await by('ux-export').isDisabled())
  }
  await click('ux-report')
  assert(await by('ux-export').isDisabled())
  await exact('К началу').first().click()
  assert(await by('ux-ready').isDisabled())
  for(let n=0;n<6;n++){
    const form=[0,3,4].includes(n)
    if(n===4)await page.setViewportSize({width:360,height:800})
    if(n%2===0){
      await by('ux-consent').check()
      await click('ux-ready')
    }
    await click('ux-start')
    await checkWidth()
    if(n===4){
      await exact('Без выбора').click()
    }else if(n===5){
      await exact('Сбой').click()
    }else{
      if(form){
        for(let i=0;i<4;i++){
          await by('ux-variant').nth(i).check()
          await click('ux-next')
        }
        assert.equal(await by('ux-choose').count(),3)
        await click('ux-choose')
      }else if(isolated){
        await click('stub')
      }else{
        for(let i=0;i<12;i++){
          await page.locator('[data-testid="review"],[data-testid="example"]').first().waitFor()
          if(await by('review').isVisible())break
          const [res] = await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/interview')&&r.request().method()==='POST'),click('example')])
          assert.equal(res.status(),200)
          await page.locator('main.gMain[aria-busy="false"]').waitFor({timeout:45000})
        }
        await click('match-5')
        await click('confirm')
        await by('results').waitFor()
        assert((await by('choose').count())>=2)
        await click('choose')
      }
      await page.locator('input[name=ux-reason]').fill('Только автоматическая проверка')
      await page.locator('input[name=ux-action]').fill('Проверить выгрузку')
      await page.locator('input[name=ux-solo]').check()
      await exact('4').click()
    }
    await page.locator('textarea[name=ux-note]').fill('=QA; "кавычки"')
    await checkWidth()
    await click('ux-save')
    if(n===0){
      const backup=await download('ux-backup')
      assert.match(backup.name,/^pulse-study-.*\.json$/)
      const {format,data}=JSON.parse(backup.content)
      assert.deepEqual(data,JSON.parse(await saved()))
      await freshReport()
      const attempt=data.attempts[0]
      const edited=patch=>JSON.stringify({format,data:{...data,attempts:[{...attempt,...patch}]}})
      for(const invalid of [
        'not JSON',' '.repeat(65537),JSON.stringify({format:'other',data}),
        edited({person:1}),edited({route:'assistant'}),edited({end:'error'}),
        edited({seconds:-1}),edited({seconds:1.02}),edited({ease:6}),edited({solo:1}),
        edited({reason:'x'.repeat(241)}),edited({unrelated:'reject'}),
        JSON.stringify({format,data:{...data,attempts:Array(7).fill(attempt)}}),
        JSON.stringify({format,data:{...data,changes:[null,'','']}}),
        JSON.stringify({format,data:{...data,exclusions:['no pair','','']}})
      ]){
        await upload(invalid)
        await page.getByRole('alert').waitFor()
        assert.equal(await by('ux-restore-confirm').count(),0)
        assert.equal(await saved(),null)
      }
      const [chooser]=await Promise.all([page.waitForEvent('filechooser'),click('ux-restore')])
      await chooser.setFiles({name:'qa.json',mimeType:'application/json',buffer:Buffer.from(backup.content)})
      await exact('Отмена').click()
      assert.equal(await saved(),null)
      await upload(backup.content)
      await click('ux-restore-confirm')
      await by('ux-backup').waitFor()
      assert.equal(await by('ux-restore').count(),0)
      assert.deepEqual(JSON.parse(await saved()),data)
      await exact('К началу').first().click()
      assert(await by('ux-ready').isDisabled())
      await by('ux-consent').check()
      await click('ux-ready')
    }
  }
  await page.reload()
  await click('ux-report')
  await checkWidth()
  assert.match(await by('ux-summary').innerText(),/Полных пар — 2/)
  const exclude=page.getByLabel('Причина исключения У1')
  await exclude.fill('QA')
  assert.match(await by('ux-summary').innerText(),/Сейчас их 1/)
  await exclude.fill('')
  assert.match(await by('ux-summary').innerText(),/Полных пар — 2/)
  const {name,content}=await download('ux-export')
  assert.equal(name,'pulse-study.csv')
  assert.equal(content.split('\r\n').length,7)
  assert(content.includes("'=QA; \"\"кавычки\"\""))
  assert(content.includes('Без выбора')&&content.includes('Технический сбой'))
  await exclude.fill('QA')
  await page.getByLabel('Условия теста').fill('QA · синтетические данные')
  await page.getByLabel('Наблюдение и решение 2').fill('QA\nТолько проверка импорта')
  const complete=await download('ux-backup')
  await freshReport()
  await page.setViewportSize({width:360,height:800})
  await upload(complete.content)
  await by('ux-restore-confirm').waitFor()
  await checkWidth()
  await click('ux-restore-confirm')
  assert.match(await by('ux-summary').innerText(),/Сейчас их 1/)
  assert.equal(await page.getByLabel('Наблюдение и решение 2').inputValue(),'QA\nТолько проверка импорта')
  assert.deepEqual(JSON.parse(await saved()),JSON.parse(complete.content).data)
  assert((await download('ux-export')).content.includes("'=QA; \"\"кавычки\"\""))
  await checkWidth()
  await page.emulateMedia({media:'print'})
  assert(await by('ux-backup').isHidden())
  await page.emulateMedia({media:'screen'})
  await exact('Удалить замеры').click()
  await exact('Да, удалить').click()
  await click('ux-report')
  assert(await by('ux-export').isDisabled())
  assert.equal(await saved(),null)
  assert(await by('ux-restore').isVisible())
  assert.deepEqual(unexpectedRequests,[])
  assert.deepEqual(errors,[])
  console.log('PASS study',isolated?'isolated':'integrated','AB/BA/AB, feedback, incomplete pairs, CSV, validated JSON recovery across tabs and reset. Synthetic sessions discarded.')
}finally{
  await context.close()
  await browser.close()
}
