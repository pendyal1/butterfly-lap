const {test,expect}=require('@playwright/test');
const journey=require('./journey-helpers');
const fs=require('node:fs');

test.beforeEach(async({page})=>{
  await page.route('**/api/catalog?year=*',route=>route.fulfill({json:{races:[{round:2,name:'Synthetic Fixture GP',date:'2018-04-01',completed:true}]}}));
  await page.route('**/api/replay',route=>route.fulfill({json:{kind:'unavailable',error:'Offline journey acceptance fixture',track:null,drivers:[],notes:[]}}));
});
async function choose(page){
  await page.goto('/');await page.locator('#season').selectOption('2018');await expect(page.locator('#race')).toContainText('Synthetic Fixture GP');
  await page.locator('#race').selectOption('2');await expect(page.locator('#driver')).toBeVisible();await page.locator('#driver').selectOption('5');
  await expect(page.locator('#continue-question')).toBeEnabled();
}
async function onlyStage(page,name){
  await expect(page.locator('#stage-'+name)).toBeVisible();
  const visible=await page.locator('.journey-stage[data-stage]').evaluateAll(es=>es.filter(e=>e.checkVisibility()).map(e=>e.dataset.stage));
  expect(visible).toEqual([name]);await expect(page.locator('#step-'+name)).toHaveAttribute('aria-current','step');
}

test('opening reveals only race inputs and progressively adds the driver and rival',async({page},info)=>{
  await page.goto('/');await onlyStage(page,'race');
  for(const id of ['field-driver','field-pit-stop','field-rival','replay-preview','objective','plan','minimum','success','trace-button','export-evidence'])await expect(page.locator('#'+id)).toBeHidden();
  for(const step of ['question','review','search','result','challenge'])await expect(page.locator('#step-'+step)).toBeDisabled();
  await expect(page.locator('#continue-question')).toBeDisabled();
  await page.locator('#season').selectOption('2018');await expect(page.locator('#race')).toContainText('Synthetic Fixture GP');
  await page.locator('#race').selectOption('2');await expect(page.locator('#field-driver')).toBeVisible();await expect(page.locator('#field-pit-stop')).toBeHidden();
  await page.locator('#driver').selectOption('5');await expect(page.locator('#continue-question')).toBeEnabled();
  await expect(page.locator('#field-pit-stop')).toBeVisible();await expect(page.locator('#field-rival')).toBeVisible();
  await onlyStage(page,'race');await expect(page.locator('#minimum')).toBeHidden();
  fs.mkdirSync('artifacts/screenshots',{recursive:true});await page.screenshot({path:`artifacts/screenshots/journey-race-${info.project.name}.png`,fullPage:true});
});

test('question, explicit approval, search, result and challenge remain separate',async({page},info)=>{
  await choose(page);await page.locator('#continue-question').click();await onlyStage(page,'question');
  const response=await page.request.post('/api/case',{data:{year:2018,round:2,driver:5,rival:44,pit_lap:17}}),view=(await response.json()).dataset;
  await page.route('**/api/interpret',route=>route.fulfill({json:{supported:true,objective:view.default_objective,data_audit:view.audit,interpretation:'Reduce Driver A’s pit-lane duration within the inspected bounds; keep Driver B observed.'}}));
  let calls=0,release;const gate=new Promise(resolve=>release=resolve);
  await page.route('**/api/analyze',async route=>{calls++;await gate;await route.continue();});
  await page.locator('#objective').fill('Find the smallest pit-lane saving for Driver A to cross ahead.');await page.locator('#interpret').click();
  await onlyStage(page,'review');expect(calls).toBe(0);await expect(page.locator('#objective')).toBeHidden();await expect(page.locator('#minimum')).toBeHidden();
  await expect(page.locator('#run')).toHaveText('Approve plan & start search');await expect(page.locator('#journey-title')).toBeFocused();
  await page.screenshot({path:`artifacts/screenshots/journey-review-${info.project.name}.png`,fullPage:true});
  await page.locator('#run').click();await onlyStage(page,'search');
  await expect(page.locator('#continue-result')).toBeDisabled();await expect(page.locator('#step-race')).toBeDisabled();await expect(page.locator('#minimum')).toBeHidden();
  release();await expect(page.locator('#progress')).toHaveClass(/done/);await onlyStage(page,'search');
  await expect(page.locator('#continue-result')).toBeEnabled();await journey.finish(page);expect(calls).toBe(1);await onlyStage(page,'result');
  await expect(page.locator('#minimum')).toHaveText('0.535');await expect(page.locator('#success')).toBeHidden();await expect(page.locator('#threshold-chart')).toBeHidden();
  await page.locator('#change').press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.525 s');
  await page.getByRole('button',{name:'Test the assumptions',exact:true}).click();await onlyStage(page,'challenge');
  await expect(page.locator('.robust-panel')).toBeVisible();await expect(page.locator('.result-panel')).toBeHidden();
  await page.locator('[data-review-view=model]').click();await expect(page.locator('#model-panel')).toBeVisible();await expect(page.locator('.robust-panel')).toBeHidden();
  await journey.evidence(page);await expect(page.locator('#observation-rows tr')).not.toHaveCount(0);
  await page.getByRole('button',{name:'Back to the result',exact:true}).click();await expect(page.locator('#change')).toHaveValue('0');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.525 s');
});

test('unsupported planning and failed searches keep later stages locked and allow recovery',async({page})=>{
  await choose(page);await page.locator('#continue-question').click();
  await page.route('**/api/interpret',route=>route.fulfill({json:{supported:false,reason:'This objective is outside the supported pit window.'}}));
  await page.locator('#objective').fill('Change the race winner.');await page.locator('#interpret').click();
  await onlyStage(page,'question');await expect(page.locator('#agent-status')).toContainText('outside the supported');await expect(page.locator('#step-review')).toBeDisabled();
  await page.locator('#use-reference-plan').click();await onlyStage(page,'review');
  await page.route('**/api/analyze',route=>route.fulfill({status:503,json:{error:'Temporary search outage.'}}));
  await page.locator('#run').click();await expect(page.locator('#progress-title')).toHaveText('Analysis could not complete');await expect(page.locator('#search-error')).toHaveText('Temporary search outage.');await onlyStage(page,'search');
  await expect(page.locator('#continue-result')).toBeDisabled();await expect(page.locator('#step-result')).toBeDisabled();await expect(page.locator('#export-evidence')).toBeHidden();
  await page.locator('#search-back').click();await page.unroute('**/api/analyze');await page.locator('#run').click();await journey.finish(page);await onlyStage(page,'result');
});

test('editing a completed question or changing race invalidates the affected stages',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');await onlyStage(page,'result');
  await journey.stage(page,'question');await page.locator('#objective').fill('A different objective that needs a new interpretation.');
  for(const name of ['review','search','result','challenge'])await expect(page.locator('#step-'+name)).toBeDisabled();
  await expect(page.locator('#export-evidence')).toBeHidden();await expect(page.locator('#minimum')).toBeHidden();
  await journey.stage(page,'race');await page.locator('#season').selectOption('2018');
  await expect(page.locator('#step-question')).toBeDisabled();await expect(page.locator('#continue-question')).toBeDisabled();await expect(page.locator('#objective')).toBeDisabled();
  await onlyStage(page,'race');
});
