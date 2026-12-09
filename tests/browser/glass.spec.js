const journey=require('./journey-helpers');
const {test,expect}=require('@playwright/test');
const {decodePng,frameDifference}=require('./png-metrics');
const fs=require('node:fs');

test.beforeEach(async({page})=>{
  await page.route('**/api/catalog?year=*',route=>route.fulfill({json:{year:2024,races:[]}}));
  await page.route('**/api/replay',route=>route.fulfill({json:{kind:'unavailable',error:'Offline glass acceptance fixture',track:null,drivers:[],notes:[]}}));
});

test('glass surfaces reveal the gradient and the dark PNG has clear margins',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');await journey.stage(page,'race');
  for(const theme of ['dark']){
    const glass=await page.locator('.selection-panel').evaluate(e=>{
      const s=getComputedStyle(e),layer=document.querySelector('.ambient');
      return {alpha:Number(s.backgroundColor.match(/[\d.]+/g)[3]),blur:s.backdropFilter||s.webkitBackdropFilter,
        highlight:s.backgroundImage,shadow:s.boxShadow,hidden:layer.getAttribute('aria-hidden'),pointer:getComputedStyle(layer).pointerEvents};
    });
    expect(glass.alpha).toBeGreaterThan(0);expect(glass.alpha).toBeLessThan(.45);
    await expect(page.locator('html')).toHaveAttribute('data-glass','refractive');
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
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');await journey.stage(page,'race');
  await page.evaluate(()=>document.fonts.ready);
  fs.mkdirSync('artifacts/screenshots',{recursive:true});
  const results={};
  for(const theme of ['dark']){
    const hero=await page.locator('.hero').boundingBox(),tile=await page.locator('.selection-panel').boundingBox();
    const before=decodePng(await page.screenshot({path:`artifacts/screenshots/motion-${theme}-${info.project.name}-0.png`,scale:'css'}));
    await page.waitForTimeout(1250);
    const after=decodePng(await page.screenshot({path:`artifacts/screenshots/motion-${theme}-${info.project.name}-1.png`,scale:'css'}));
    const background=frameDifference(before,after,hero),glass=frameDifference(before,after,tile);
    const rim=frameDifference(before,after,{x:tile.x+24,y:tile.y,width:tile.width-48,height:10});
    results[theme]={background,glass,rim};
    expect(rim.mean,'painted bezel changes with the moving light').toBeGreaterThan(.8);
    expect(background.mean,`${theme} visible background color change`).toBeGreaterThan(1.5);
    expect(background.changedFraction,`${theme} moving background area`).toBeGreaterThan(.15);
    expect(glass.mean,`${theme} moving color through glass`).toBeGreaterThan(1.2);
    expect(glass.changedFraction,`${theme} translucent tile area`).toBeGreaterThan(.15);
  }
  fs.writeFileSync(`artifacts/screenshots/motion-metrics-${info.project.name}.json`,JSON.stringify(results,null,2));
});

test('background motion pauses, persists and respects a changing reduced-motion preference',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');await journey.stage(page,'race');
  const layer=page.locator('#glass-field');
  const before=await layer.getAttribute('data-time');
  await expect.poll(()=>layer.getAttribute('data-time')).not.toBe(before);
  await page.getByRole('button',{name:'Pause background motion',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion','paused');
  const paused=await layer.getAttribute('data-time');
  await page.waitForTimeout(180);expect(await layer.getAttribute('data-time')).toBe(paused);
  await page.reload();await expect(page.getByRole('button',{name:'Resume background motion',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Resume background motion',exact:true}).click();
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.getByRole('button',{name:'Background motion off: reduced motion enabled',exact:true})).toBeDisabled();
  const reduced=await layer.getAttribute('data-time');
  await page.waitForTimeout(180);expect(await layer.getAttribute('data-time')).toBe(reduced);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(page.getByRole('button',{name:'Pause background motion',exact:true})).toBeEnabled();
  await journey.stage(page,'result');await page.locator('#change').press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.718 s');
  await page.locator('#snap').click();await expect(page.locator('#checkpoint-gap')).toHaveText('−0.011 s');
});

function rimSamples(frame,box){
  const values=[];
  for(let x=Math.ceil(box.x+24);x<box.x+box.width-24;x+=3){
    for(let y=2;y<=8;y++){
      const index=(Math.floor(box.y+y)*frame.width+x)*frame.channels;
      values.push(...frame.pixels.subarray(index,index+3));
    }
  }
  return values;
}

test('the bezel relights when scrolled through a frozen environment',async({page},info)=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');await journey.stage(page,'race');
  await expect(page.locator('html')).toHaveAttribute('data-glass','refractive');
  await page.evaluate(()=>document.fonts.ready);
  await page.getByRole('button',{name:'Pause background motion',exact:true}).click();
  await page.waitForTimeout(80);
  const tile=page.locator('.selection-panel'),beforeBox=await tile.boundingBox();
  const before=decodePng(await page.screenshot({scale:'css'}));
  const time=await page.locator('#glass-field').getAttribute('data-time');
  await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';window.scrollBy(0,90);});
  await page.waitForTimeout(100);
  const afterBox=await tile.boundingBox();expect(beforeBox.y-afterBox.y).toBeGreaterThan(80);
  const after=decodePng(await page.screenshot({scale:'css'}));
  expect(await page.locator('#glass-field').getAttribute('data-time')).toBe(time);
  const a=rimSamples(before,beforeBox),b=rimSamples(after,afterBox);
  const mean=a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
  expect(mean,'edge light responds to position even when the animation clock is frozen').toBeGreaterThan(1);
  fs.writeFileSync(`artifacts/screenshots/scroll-refraction-${info.project.name}.json`,JSON.stringify({mean,time,scroll:beforeBox.y-afterBox.y}));
});

test('WebGL loss falls back safely and motion controls still work',async({page})=>{
  await page.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return this.id==='glass-field'&&type==='webgl'?null:original.call(this,type,...args);
    };
  });
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');await journey.stage(page,'race');
  await expect(page.locator('html')).toHaveAttribute('data-glass','css');
  await expect(page.locator('#glass-field')).toBeHidden();
  await page.getByRole('button',{name:'Pause background motion',exact:true}).click();
  await expect(page.getByRole('button',{name:'Resume background motion',exact:true})).toBeVisible();
  await journey.stage(page,'result');await page.locator('#change').press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.718 s');
});
