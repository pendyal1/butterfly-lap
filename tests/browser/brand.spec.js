const {test,expect}=require('@playwright/test');

test.beforeEach(async({page})=>{
  await page.route('**/api/catalog?year=*',route=>route.fulfill({json:{year:2024,races:[]}}));
  await page.route('**/api/replay',route=>route.fulfill({json:{kind:'unavailable',error:'Offline brand acceptance fixture',track:null,drivers:[],notes:[]}}));
});

test('brand artwork loads and authored copy uses the approved identity',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await expect(page).toHaveTitle('iF-1? | Find the smallest change');
  const home=page.getByRole('link',{name:'iF-1? home',exact:true});await expect(home).toBeVisible();
  await expect(home.locator('img')).toHaveAttribute('alt','iF-1?');
  await expect.poll(()=>home.locator('img').evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);
  expect(await page.locator('body').innerText()).not.toContain('BUTTERFLY');
  expect(await page.locator('body').innerText()).not.toContain('—');
  await expect(page.locator('.button-spark,.critic-mark')).toHaveCount(0);
  await expect(page.locator('.objective-panel')).not.toContainText('GEMINI + PYTHON');
  const icon=await page.request.get('/mark.svg');expect(icon.ok()).toBe(true);expect(await icon.text()).toContain('viewBox="0 0 1600 400"');
  await home.click();await expect(page.locator('#race')).toBeVisible();
});

test('controls retain 44px targets and readable states across narrow and wide layouts',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  for(const width of [320,390,1440]){
    await page.setViewportSize({width,height:900});
    const measured=await page.evaluate(()=>{
      const controls=[...document.querySelectorAll('a[href],button,summary,select,input[type=range]')]
        .filter(e=>e.checkVisibility()&&e.getBoundingClientRect().width>0);
      return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
        undersized:controls.filter(e=>{const b=e.getBoundingClientRect();return b.height<43.9||b.width<43.9;}).map(e=>({id:e.id,text:e.textContent.trim().slice(0,35),h:e.getBoundingClientRect().height,w:e.getBoundingClientRect().width})),
        wrongCursor:controls.filter(e=>!e.disabled&&getComputedStyle(e).cursor!=='pointer').map(e=>e.id||e.textContent.trim().slice(0,30))};
    });
    expect(measured.scroll).toBeLessThanOrEqual(measured.width+1);expect(measured.undersized).toEqual([]);expect(measured.wrongCursor).toEqual([]);
  }
  await page.locator('#change').focus();await expect(page.locator('#change')).toBeFocused();
  const focus=await page.locator('#change').evaluate(e=>({style:getComputedStyle(e).outlineStyle,width:parseFloat(getComputedStyle(e).outlineWidth)}));
  expect(focus.style).not.toBe('none');expect(focus.width).toBeGreaterThanOrEqual(2);
  await page.locator('#change').press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.718 s');
  await page.locator('#snap').click();await expect(page.locator('#change-value')).toHaveText('0.729 s');
});

test('review controls, suggestions, evidence export and error feedback work',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  for(const id of ['method-button','method-inline']){
    if(id==='method-inline')await page.locator('.evidence-details summary').click();
    await page.locator('#'+id).click();await expect(page.getByRole('dialog')).toBeVisible();
    if(id==='method-button')await page.locator('#close-method').click();else await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).not.toBeVisible();await expect(page.locator('#'+id)).toBeFocused();
  }
  const download=page.waitForEvent('download');await page.locator('#download').click();expect((await download).suggestedFilename()).toBe('if1-analysis.json');
  for(const mode of ['timing-mode','duration-mode']){await page.locator('#'+mode).click();await expect(page.locator('#'+mode)).toHaveAttribute('aria-pressed','true');}
  for(const kind of ['duration','timing','robustness']){await page.locator('[data-prompt="'+kind+'"]').click();await expect(page.locator('#objective')).not.toHaveValue('');await expect(page.locator('#run')).toBeDisabled();}
  await page.route('**/api/interpret',route=>route.fulfill({status:503,json:{error:'Analysis temporarily unavailable. Please try again.'}}));
  await page.locator('#interpret').click();await expect(page.locator('#agent-status')).toContainText('temporarily unavailable');await expect(page.locator('#interpret')).toBeEnabled();
  await page.locator('#objective').fill('Test another supported pit objective.');await expect(page.locator('#run')).toBeDisabled();
  expect(errors).toEqual([]);
});
