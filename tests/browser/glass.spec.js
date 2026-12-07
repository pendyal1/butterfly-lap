const {test,expect}=require('@playwright/test');
const {decodePng,frameDifference}=require('./png-metrics');
const fs=require('node:fs');

test.beforeEach(async({page})=>{
  await page.route('**/api/catalog?year=*',route=>route.fulfill({json:{year:2024,races:[]}}));
  await page.route('**/api/replay',route=>route.fulfill({json:{kind:'unavailable',error:'Offline glass acceptance fixture',track:null,drivers:[],notes:[]}}));
});

test('glass surfaces reveal the gradient and both PNG logos have clear margins',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  for(const theme of ['dark','light']){
    if(theme==='light')await page.locator('#theme-toggle').click();
    const glass=await page.locator('.selection-panel').evaluate(e=>{
      const s=getComputedStyle(e),layer=document.querySelector('.ambient');
      return {alpha:Number(s.backgroundColor.match(/[\d.]+/g)[3]),blur:s.backdropFilter||s.webkitBackdropFilter,
        highlight:s.backgroundImage,shadow:s.boxShadow,hidden:layer.getAttribute('aria-hidden'),pointer:getComputedStyle(layer).pointerEvents};
    });
    expect(glass.alpha).toBeGreaterThan(.15);expect(glass.alpha).toBeLessThan(.45);
    expect(glass.blur).toContain('blur(');expect(glass.highlight).toContain('linear-gradient');expect(glass.shadow).toContain('inset');
    expect(glass.hidden).toBe('true');expect(glass.pointer).toBe('none');
    const logo=page.locator(`.header .logo-${theme}`);
    await expect.poll(()=>logo.evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);
    const alpha=await logo.evaluate(img=>{
      const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(img,0,0);
      const {data}=context.getImageData(0,0,canvas.width,canvas.height);let clear=0,ink=0,marginInk=0,red=0,handwriting=0;
      for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
        const i=(y*canvas.width+x)*4,a=data[i+3];if(a===0)clear++;if(a>240){ink++;
          if(x<10||y<10||x>=canvas.width-10||y>=canvas.height-10)marginInk++;
          if(data[i]>170&&data[i+1]<80&&data[i+2]<80)red++;
          if(img.classList.contains('logo-dark')?data[i]>230&&data[i+1]>230&&data[i+2]>230:data[i]<40&&data[i+1]<40&&data[i+2]<40)handwriting++;
        }
      }
      return {clear:clear/(canvas.width*canvas.height),ink,marginInk,red,handwriting};
    });
    expect(alpha.clear).toBeGreaterThan(.65);expect(alpha.ink).toBeGreaterThan(50000);expect(alpha.marginInk).toBe(0);
    expect(alpha.red).toBeGreaterThan(20000);expect(alpha.handwriting).toBeGreaterThan(20000);
  }
});

test('moving light is visibly different within 1.25 seconds, including through the tiles',async({page},info)=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.evaluate(()=>document.fonts.ready);
  fs.mkdirSync('artifacts/screenshots',{recursive:true});
  const results={};
  for(const theme of ['dark','light']){
    if(theme==='light')await page.locator('#theme-toggle').click();
    const hero=await page.locator('.hero').boundingBox(),tile=await page.locator('.selection-panel').boundingBox();
    const before=decodePng(await page.screenshot({path:`artifacts/screenshots/motion-${theme}-${info.project.name}-0.png`,scale:'css'}));
    await page.waitForTimeout(1250);
    const after=decodePng(await page.screenshot({path:`artifacts/screenshots/motion-${theme}-${info.project.name}-1.png`,scale:'css'}));
    const background=frameDifference(before,after,hero),glass=frameDifference(before,after,tile);
    results[theme]={background,glass};
    expect(background.mean,`${theme} visible background color change`).toBeGreaterThan(3);
    expect(background.changedFraction,`${theme} moving background area`).toBeGreaterThan(.25);
    expect(glass.mean,`${theme} moving color through glass`).toBeGreaterThan(1.2);
    expect(glass.changedFraction,`${theme} translucent tile area`).toBeGreaterThan(.15);
  }
  fs.writeFileSync(`artifacts/screenshots/motion-metrics-${info.project.name}.json`,JSON.stringify(results,null,2));
});

test('background motion pauses, persists and respects a changing reduced-motion preference',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  const layer=page.locator('.ambient-blue');
  const before=await layer.evaluate(e=>getComputedStyle(e).transform);
  await expect.poll(()=>layer.evaluate(e=>getComputedStyle(e).transform)).not.toBe(before);
  await page.getByRole('button',{name:'Pause background motion',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion','paused');
  expect(await layer.evaluate(e=>getComputedStyle(e).animationPlayState)).toBe('paused');
  await page.reload();await expect(page.getByRole('button',{name:'Resume background motion',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Resume background motion',exact:true}).click();
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.getByRole('button',{name:'Background motion off: reduced motion enabled',exact:true})).toBeDisabled();
  expect(await layer.evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
  expect(await layer.evaluate(e=>getComputedStyle(e).willChange)).toBe('auto');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(page.getByRole('button',{name:'Pause background motion',exact:true})).toBeEnabled();
  await page.locator('#change').press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.718 s');
  await page.locator('#snap').click();await expect(page.locator('#checkpoint-gap')).toHaveText('−0.011 s');
});

test('the terrain wireframe visibly ripples in both themes and freezes when paused',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  const mesh=page.locator('#ambient-wireframe');
  await expect(mesh).toBeVisible();
  for(const theme of ['dark','light']){
    if(theme==='light')await page.locator('#theme-toggle').click();
    const painted=await mesh.evaluate(canvas=>{
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      let ink=0;for(let i=3;i<data.length;i+=4)if(data[i]>20)ink++;
      return ink/(canvas.width*canvas.height);
    });
    expect(painted,`${theme} visible wireframe coverage`).toBeGreaterThan(.015);
    const before=await mesh.evaluate(c=>c.toDataURL());
    await expect.poll(()=>mesh.evaluate(c=>c.toDataURL())).not.toBe(before);
    await page.locator('#motion-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-motion','paused');
    const paused=await mesh.evaluate(c=>c.toDataURL());
    await page.waitForTimeout(250);
    expect(await mesh.evaluate(c=>c.toDataURL())).toBe(paused);
    await page.locator('#motion-toggle').click();
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator('html')).toHaveAttribute('data-motion','paused');
  const still=await mesh.evaluate(c=>c.toDataURL());
  await page.waitForTimeout(250);
  expect(await mesh.evaluate(c=>c.toDataURL())).toBe(still);
  await page.locator('#theme-toggle').click();
  await expect.poll(()=>mesh.evaluate(c=>c.toDataURL())).not.toBe(still);
});
