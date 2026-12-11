const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const objective={tool:'search_pit_timing',horizon:24,margin:.01,degradation:1,max_reduction:2,min_pit_lap:18,max_pit_lap:22,race:'monza-2023-v1',driver:16,rival:55};

test.beforeEach(async({page})=>{await page.route('**/api/replay',route=>route.fulfill({json:{kind:'unavailable',error:'Offline replay test fixture',track:null,drivers:[],notes:[]}}));await page.route('**/api/catalog?year=2023',route=>route.fulfill({json:{year:2023,races:[{round:14,name:'Italian Grand Prix',date:'2023-09-03',completed:true}]}}));});

test('reference, keyboard slider, linked charts and numerical evidence',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  const slider=page.getByRole('slider',{name:'Pit-lane time saved',exact:true});
  await slider.focus();await slider.press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.718 s');
  const oldPath=await page.locator('#gap-chart path[stroke="#c5f96a"]').getAttribute('d');
  await slider.press('End');await expect(page.locator('#checkpoint-gap')).toHaveText('−1.282 s');
  await expect(page.locator('#gap-chart path[stroke="#c5f96a"]')).not.toHaveAttribute('d',oldPath);
  await page.getByRole('button',{name:'Show minimum change',exact:true}).click();await expect(page.locator('#change-value')).toHaveText('0.729 s');
  await page.locator('.evidence-details summary').click();await expect(page.locator('#observation-rows tr')).toHaveCount(11);
  await expect(page.locator('#source-links a')).toHaveCount(6);
});

test('objective entry selects validated tool and executes real Python search',async({page})=>{
  // Only Vertex transport is mocked. /api/analyze and /api/explore execute the real Python engine.
  await page.route('**/api/interpret',route=>route.fulfill({json:{supported:true,objective,interpretation:'Search the smallest supported pit-lap change. Rival actions remain observed.',model:'transport-fixture'}}));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.getByLabel('What should change?',{exact:true}).fill('Find the smallest pit-lap change for Leclerc to cross ahead of Sainz at lap 24.');
  await expect(page.locator('#run')).toBeDisabled();await page.locator('#interpret').click();await expect(page.locator('#plan-bound')).toHaveText('Laps 18–22');
  await page.locator('#run').click();await expect(page.locator('#minimum')).toHaveText('1');await expect(page.locator('#checkpoint-gap')).toHaveText('−0.589 s');
  await expect(page.locator('#progress-events')).toContainText('Tested');await expect(page.locator('#progress-events')).toContainText('400 scenarios');
  await expect(page.locator('#candidate-rows tr')).toHaveCount(5);
  await expect(page.locator('#analysis-badge')).toHaveText('ANALYSIS RESULT');
  await expect(page.locator('#critic-status')).toContainText('AI review is unavailable');
  await expect(page.locator('#sensitivity-grid .fail')).toHaveCount(1);
});

test('unsupported objective cannot trigger analysis',async({page})=>{
  await page.route('**/api/interpret',route=>route.fulfill({json:{supported:false,reason:'Only Monza 2023 Leclerc relative to Sainz is supported.'}}));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.locator('#objective').fill('Make Hamilton win in 2021.');await page.locator('#interpret').click();
  await expect(page.locator('#agent-status')).toContainText('Only Monza');await expect(page.locator('#run')).toBeDisabled();
});

test('review failure disables an older plan and shows quota recovery',async({page})=>{
  await page.route('**/api/interpret',route=>route.fulfill({status:429,json:{error:'You’ve reached your AI request limit. Try again in 45 seconds. Preset analyses and sliders are still available.',code:'analysis_rate_limited',retry_after:45}}));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await expect(page.locator('#run')).toBeEnabled();await page.locator('#interpret').click();
  await expect(page.locator('#agent-status')).toContainText('45 seconds');
  await expect(page.locator('#run')).toBeDisabled();
  await expect(page.locator('#change')).toBeEnabled();
  await page.locator('#timing-mode').click();
  await expect(page.locator('#checkpoint-gap')).toHaveText('−0.589 s');
});

test('temporary analysis capacity automatically retries before running',async({page})=>{
  let attempts=0;
  await page.route('**/api/interpret',route=>++attempts===1?route.fulfill({status:429,json:{error:'Other analyses are running.',code:'analysis_busy',retry_after:1}}):route.fulfill({json:{supported:true,objective,interpretation:'Search the supported pit-lap change.'}}));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.locator('#interpret').click();
  await expect(page.locator('#agent-status')).toContainText('retry shortly');
  await expect(page.locator('#plan-bound')).toHaveText('Laps 18–22');
  await expect(page.locator('#run')).toBeEnabled();expect(attempts).toBe(2);
});

test('method dialog, validation and keyboard dismissal',async({page})=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.getByRole('button',{name:'How it works',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('#validation-metrics')).toContainText('0.333 s');await expect(page.locator('#validation-metrics')).toContainText('0.638 s');
  await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('layout has no page overflow and produces portfolio screenshot',async({page},testInfo)=>{
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.evaluate(()=>document.fonts.ready);
  const sizes=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.width+1);
  await expect(page.locator('#branch')).toBeVisible();await expect(page.locator('#threshold-chart')).toBeVisible();
  fs.mkdirSync('artifacts/screenshots',{recursive:true});
  await page.screenshot({path:`artifacts/screenshots/${testInfo.project.name}.png`,fullPage:true});
});

test('season, race, driver pair and stop load a different real Python context',async({page})=>{
  await page.route('**/api/catalog?year=2018',route=>route.fulfill({json:{year:2018,races:[{round:2,name:'Synthetic Fixture GP',date:'2018-04-01',completed:true}]}}));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.getByLabel('Season',{exact:true}).selectOption('2018');await expect(page.locator('#data-status')).toContainText('Choose a completed Grand Prix');
  await expect(page.locator('.analysis-column')).toBeHidden();await expect(page.locator('#duration-mode')).toBeDisabled();
  await page.locator('#race').selectOption('2');await expect(page.locator('#data-status')).toContainText('Choose your driver');
  await page.getByLabel('Driver to change',{exact:true}).selectOption('5');await expect(page.locator('#data-status')).toContainText('Your preview is ready.');
  await expect(page.locator('#minimum')).toHaveText('0.535');await expect(page.locator('#card-pair')).toContainText('Driver A relative to Driver B');
  await expect(page.locator('#data-report')).toContainText('Pit timing · available');await expect(page.locator('#sensitivity-grid')).toContainText('MEDIUM');await expect(page.locator('#critic-list')).not.toContainText('Leclerc');await expect(page.locator('#critic-list')).not.toContainText('Sainz');
  const saved=await page.request.post('/api/case',{data:{year:2018,round:2,driver:5,rival:44,pit_lap:17}});const view=(await saved.json()).dataset;
  await page.route('**/api/interpret',route=>route.fulfill({json:{supported:true,objective:{...view.default_objective,tool:'search_pit_timing'},data_audit:view.audit,interpretation:'Inspected the selected race. Search neighboring pit laps.'}}));
  await page.locator('#objective').fill('Find the smallest pit-lap change for Driver A.');await page.locator('#interpret').click();
  await expect(page.locator('#audit-badge')).toHaveText('DATA CHECKED');await page.locator('#run').click();
  await expect(page.locator('#minimum')).toHaveText('1');await expect(page.locator('#result-description')).toContainText('lap 16 instead of lap 17');
  await page.getByRole('slider',{name:'Modeled pit lap',exact:true}).press('ArrowRight');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.525 s');
  await page.locator('#race').selectOption('');await expect(page.locator('.analysis-column')).toBeHidden();await expect(page.locator('#run')).toBeDisabled();
});

test('neutralized race window displays reasons and blocks analysis',async({page})=>{
  await page.route('**/api/catalog?year=2021',route=>route.fulfill({json:{year:2021,races:[{round:4,name:'Neutralized Fixture GP',date:'2021-05-01',completed:true}]}}));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.locator('#season').selectOption('2021');await expect(page.locator('#data-status')).toContainText('Choose a completed Grand Prix');
  await page.locator('#race').selectOption('4');await expect(page.locator('#data-status')).toContainText('Choose your driver');
  await page.locator('#driver').selectOption('33');await expect(page.locator('#blocked-driver-list')).toContainText('safety car');
  await expect(page.locator('.analysis-column')).toBeHidden();await expect(page.locator('#interpret')).toBeDisabled();
});

test('regression comparison, chronological backtests and selected-model slider',async({page})=>{
  await page.route('**/api/catalog?year=2022',route=>route.fulfill({json:{year:2022,races:[{round:3,name:'Synthetic nonlinear fixture',date:'2022-04-01',completed:true}]}}));
  await page.goto('/?demo=1');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.locator('#season').selectOption('2022');await expect(page.locator('#data-status')).toContainText('Choose a completed Grand Prix');
  await page.locator('#race').selectOption('3');await expect(page.locator('#data-status')).toContainText('Choose your driver');
  await page.locator('#driver').selectOption('1');await expect(page.locator('#data-status')).toContainText('Your preview is ready.');
  await expect(page.locator('#model-reason')).toContainText('recorded timestamps');
  await page.locator('#timing-mode').click();await expect(page.locator('#model-rows tr')).toHaveCount(3);
  await expect(page.locator('#model-provider')).toHaveText('MODEL COMPARISON');
  await expect(page.locator('#model-choice')).toContainText('Nonlinear tyre-age ridge');
  await expect(page.locator('#model-features')).toContainText('track_temp');
  await expect(page.locator('#progress-events')).toContainText('later laps');
  const summary=page.locator('.model-details summary');await summary.focus();await summary.press('Enter');
  await expect(page.locator('#pace-chart')).toBeVisible();await expect(page.locator('#model-folds tr')).toHaveCount(3);
  await expect(page.locator('#model-interval')).toContainText('final-test coverage');
  await expect(page.locator('#model-validation-scope')).toContainText('Accuracy on other races');
  const slider=page.getByRole('slider',{name:'Modeled pit lap',exact:true});await slider.press('Home');
  await expect(page.locator('#change-value')).toHaveText('Lap 28');
  await slider.press('End');await expect(page.locator('#change-value')).toHaveText('Lap 32');
  await expect(page.locator('#model-choice')).toContainText('Nonlinear tyre-age ridge');
  const size=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));expect(size.scroll).toBeLessThanOrEqual(size.width+1);
});
