import assert from 'node:assert/strict'

// Shared by the disposable preview and the standard app, which uses a guest
// profile. Assert the visible state rather than relying on a storage key.
export async function checkAppearance(page,enabled,profile=false){
  await page.locator(enabled?'html[data-glass=desktop]':'html:not([data-glass])').waitFor({state:'attached'})
  if(enabled){
    const ink=await page.locator('.studentTheme.windowFrame[data-clear]').evaluate(el=>
      Number(getComputedStyle(el).getPropertyValue('--panel-ink')))
    assert.equal(ink,.2,'80% transparency')
  }
  const toggle=page.getByTestId('glass-toggle')
  if(profile){
    await page.getByTestId('profile-page').getByTestId('glass-toggle').waitFor()
    assert.equal(await toggle.getAttribute('aria-pressed'),String(enabled))
  }else{
    assert.equal(await toggle.count(),0,'Glass is controlled from the main desktop profile only')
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
