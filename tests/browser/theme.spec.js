const {test,expect}=require('@playwright/test');
const fs=require('node:fs');

test.beforeEach(async({page})=>{
  await page.route('**/api/catalog?year=*',route=>route.fulfill({json:{year:2024,races:[]}}));
  await page.route('**/api/replay',route=>route.fulfill({json:{kind:'unavailable',error:'Offline theme acceptance fixture',track:null,drivers:[],notes:[]}}));
});

test('theme choice swaps the approved PNGs, persists and keeps the numerical state',async({page},info)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('.header .logo-dark')).toBeVisible();await expect(page.locator('.header .logo-light')).toBeHidden();
  await page.getByRole('button',{name:'Switch to light mode',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('.header .logo-light')).toBeVisible();await expect(page.locator('.header .logo-dark')).toBeHidden();
  await expect.poll(()=>page.locator('.header .logo-light').evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);
  await page.locator('#change').press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.718 s');
  await page.locator('#snap').click();await expect(page.locator('#change-value')).toHaveText('0.729 s');
  await page.reload();await expect(page.locator('#minimum')).toHaveText('0.729');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.evaluate(()=>document.fonts.ready);
  await expect(page.locator('#minimum')).toBeVisible();
  const metric=await page.locator('#minimum').boundingBox(),panel=await page.locator('.result-panel').boundingBox();
  expect(metric.x).toBeGreaterThanOrEqual(panel.x);expect(metric.y).toBeGreaterThanOrEqual(panel.y);
  expect(metric.y+metric.height).toBeLessThanOrEqual(panel.y+panel.height);
  expect(await page.locator('#minimum').evaluate(e=>getComputedStyle(e).color)).toBe('rgb(255, 255, 255)');
  fs.mkdirSync('artifacts/screenshots',{recursive:true});
  await page.locator('.result-panel').screenshot({path:`artifacts/screenshots/light-result-${info.project.name}.png`});
  await page.screenshot({path:`artifacts/screenshots/light-${info.project.name}.png`,fullPage:true});
  await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('#minimum')).toHaveText('0.729');expect(errors).toEqual([]);
});

test('both themes retain targets, contrast, chart meaning and narrow layouts',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.evaluate(()=>document.fonts.ready);
  for(const theme of ['dark','light']){
    if(theme==='light')await page.locator('#theme-toggle').click();
    for(const width of [320,390,1440]){
      await page.setViewportSize({width,height:900});
      const measured=await page.evaluate(()=>{
        const visible=[...document.querySelectorAll('a[href],button,summary,select,input[type=range]')].filter(e=>e.checkVisibility()&&e.getBoundingClientRect().width>0);
        const rgba=c=>{const v=c.startsWith('#')?c.slice(1).match(/../g).map(x=>parseInt(x,16)):c.match(/[\d.]+/g).map(Number);return [v[0],v[1],v[2],v[3]===undefined?1:c.startsWith('#')?v[3]/255:v[3]];};
        const over=(fg,bg)=>{const a=fg[3];return [...fg.slice(0,3).map((v,i)=>a*v+(1-a)*bg[i]),1];};
        const channels=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
        const luminance=c=>{const [r,g,b]=channels(c);return .2126*r+.7152*g+.0722*b;};
        const ratio=(fg,bg)=>{const a=luminance(fg),b=luminance(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
        const muted=getComputedStyle(document.querySelector('.hero-description')),body=getComputedStyle(document.body),result=getComputedStyle(document.querySelector('.result-panel')),root=getComputedStyle(document.documentElement);
        const base=rgba(body.backgroundColor),brightest=['--ambient-blue','--ambient-teal','--ambient-warm'].reduce((bg,key)=>over(rgba(root.getPropertyValue(key).trim()),bg),base);
        const backgrounds=[base,brightest];
        return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
          small:visible.filter(e=>{const b=e.getBoundingClientRect();return b.width<43.9||b.height<43.9;}).map(e=>e.id||e.textContent.trim().slice(0,30)),
          mutedContrast:Math.min(...backgrounds.map(bg=>ratio(rgba(muted.color),bg))),
          resultContrast:Math.min(...backgrounds.map(bg=>ratio(rgba(result.color),over([255,255,255,16/255],over(rgba(result.backgroundColor),bg))))),
          chartColor:getComputedStyle(document.querySelector('#gap-chart path[stroke="#c5f96a"]')).stroke};
      });
      expect(measured.scroll,`${theme} ${width}`).toBeLessThanOrEqual(measured.width+1);expect(measured.small,`${theme} ${width}`).toEqual([]);
      expect(measured.mutedContrast).toBeGreaterThanOrEqual(4.5);expect(measured.resultContrast).toBeGreaterThanOrEqual(4.5);
      expect(measured.chartColor).not.toBe('rgb(255, 255, 255)');
      if(width===1440){
        const result=await page.locator('.result-panel').boundingBox(),robust=await page.locator('.robust-panel').boundingBox();
        expect(Math.abs(result.y-robust.y),`${theme}: result and robustness share a row`).toBeLessThan(2);
        expect(robust.x).toBeGreaterThan(result.x+result.width);
      }
    }
  }
});

test('search navigation is honest and header export contains the explored evidence',async({page})=>{
  await page.goto('/');await page.locator('#trace-button').click();await expect(page.locator('#toast')).toContainText('eligible driver pair');
  await expect(page.locator('#export-evidence')).toBeDisabled();
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.locator('#trace-button').click();await expect(page.locator('#progress-title')).toBeFocused();await expect(page.locator('#progress-title')).toContainText('No agent search has run');
  await page.locator('#change').press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.718 s');
  await page.setViewportSize({width:1440,height:1000});
  const download=page.waitForEvent('download');await page.locator('#export-evidence').click();const file=await download;
  expect(file.suggestedFilename()).toBe('what-if-analysis.json');
  const result=JSON.parse(fs.readFileSync(await file.path(),'utf8'));
  expect(result.explored_change).toBe(0);expect(result.explored_trajectory.at(-1).modeled_gap).toBeCloseTo(.718,6);expect(result.sources.length).toBeGreaterThan(0);
});
