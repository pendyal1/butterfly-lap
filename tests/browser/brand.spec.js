const journey=require('./journey-helpers');
const {test,expect}=require('@playwright/test');

test.beforeEach(async({page})=>{
  await page.route('**/api/catalog?year=*',route=>route.fulfill({json:{year:2024,races:[]}}));
  await page.route('**/api/replay',route=>route.fulfill({json:{kind:'unavailable',error:'Offline brand acceptance fixture',track:null,drivers:[],notes:[]}}));
});

test('brand artwork loads and authored copy uses the approved identity',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await expect(page).toHaveTitle('What if? | Find the smallest change');
  const home=page.getByRole('link',{name:'What if? home',exact:true});await expect(home).toBeVisible();
  await expect(home.locator('img:visible')).toHaveAttribute('alt','What if?');
  await expect.poll(()=>home.locator('img:visible').evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);
  expect(await page.locator('body').innerText()).not.toContain('BUTTERFLY');
  expect(await page.locator('body').innerText()).not.toContain('—');
  await expect(page.locator('.button-spark,.critic-mark')).toHaveCount(0);
  await expect(page.locator('.objective-panel')).not.toContainText('GEMINI + PYTHON');
  const icon=await page.request.get('/mark.svg');expect(icon.ok()).toBe(true);const iconText=await icon.text();expect(iconText).toContain('data-glyph="i"');expect(iconText).toContain('data-glyph="f"');expect(iconText).not.toContain('data-glyph="question"');
  await home.click();await expect(page.locator('#race')).toBeVisible();
});

test('controls retain 44px targets and readable states across narrow and wide layouts',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.evaluate(()=>document.fonts.ready);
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

test('the supplied fonts load locally with the intended roles and angular vector lettering',async({page})=>{
  const fontFailures=[];
  page.on('requestfailed',r=>{if(r.url().includes('/fonts/'))fontFailures.push(r.url());});
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  const fonts=await page.evaluate(async()=>{
    await Promise.all(['400 20px "Russo One"','600 20px "Orbitron"','400 16px "Titillium Web"','600 16px "Titillium Web"','700 16px "Titillium Web"'].map(font=>document.fonts.load(font)));
    await document.fonts.ready;
    return {faces:[...document.fonts].map(f=>({family:f.family,status:f.status})),
      families:['h1','.chart-heading h3','#minimum','#change-value','#replay-clock','body','select','textarea'].map(s=>({selector:s,family:getComputedStyle(document.querySelector(s)).fontFamily})),
      sources:performance.getEntriesByType('resource').filter(r=>r.initiatorType==='css'||r.name.includes('/fonts/')).map(r=>r.name)};
  });
  expect(fonts.faces).toHaveLength(5);expect(fonts.faces.every(f=>f.status==='loaded')).toBe(true);
  for(const f of fonts.families){expect(f.family).toContain(['h1','.chart-heading h3'].includes(f.selector)?'Russo One':['#minimum','#change-value','#replay-clock'].includes(f.selector)?'Orbitron':'Titillium Web');}
  expect(fonts.sources.filter(url=>url.includes('/fonts/')).length).toBeGreaterThanOrEqual(5);
  expect(fonts.sources.every(url=>new URL(url).origin===new URL(page.url()).origin)).toBe(true);
  const icon=await (await page.request.get('/mark.svg')).text();expect(icon).toContain('data-glyph="i"');expect(icon).toContain('data-glyph="f"');expect(icon).not.toContain('<text');
  expect(fontFailures).toEqual([]);
});

test('review controls, suggestions, evidence export and error feedback work',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  for(const id of ['method-button','method-inline']){
    if(id==='method-inline')await journey.evidence(page);
    await page.locator('#'+id).click();await expect(page.getByRole('dialog')).toBeVisible();
    if(id==='method-button')await page.locator('#close-method').click();else await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).not.toBeVisible();await expect(page.locator('#'+id)).toBeFocused();
  }
  const download=page.waitForEvent('download');await page.locator('#download').click();expect((await download).suggestedFilename()).toBe('what-if-analysis.json');
  await journey.stage(page,'question');for(const mode of ['timing-mode','duration-mode']){await page.locator('#'+mode).click();await expect(page.locator('#'+mode)).toHaveAttribute('aria-pressed','true');}
  for(const kind of ['duration','timing','robustness']){await page.locator('[data-prompt="'+kind+'"]').click();await expect(page.locator('#objective')).not.toHaveValue('');await expect(page.locator('#run')).toBeDisabled();}
  await page.route('**/api/interpret',route=>route.fulfill({status:503,json:{error:'Analysis temporarily unavailable. Please try again.'}}));
  await page.locator('#interpret').click();await expect(page.locator('#agent-status')).toContainText('temporarily unavailable');await expect(page.locator('#interpret')).toBeEnabled();
  await page.locator('#objective').fill('Test another supported pit objective.');await expect(page.locator('#run')).toBeDisabled();
  expect(errors).toEqual([]);
});
