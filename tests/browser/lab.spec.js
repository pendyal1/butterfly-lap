const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const objective={tool:'search_pit_timing',horizon:24,margin:.01,degradation:1,max_reduction:2,min_pit_lap:18,max_pit_lap:22,race:'monza-2023-v1',driver:16,rival:55};

test('reference, keyboard slider, linked charts and numerical evidence',async({page})=>{
  await page.goto('/');await expect(page.locator('#minimum')).toHaveText('0.729');
  const slider=page.getByRole('slider',{name:'Pit-lane time saved',exact:true});
  await slider.focus();await slider.press('Home');await expect(page.locator('#checkpoint-gap')).toHaveText('+0.718 s');
  const oldPath=await page.locator('#gap-chart path[stroke="#c5f96a"]').getAttribute('d');
  await slider.press('End');await expect(page.locator('#checkpoint-gap')).toHaveText('−1.282 s');
  await expect(page.locator('#gap-chart path[stroke="#c5f96a"]')).not.toHaveAttribute('d',oldPath);
  await page.getByRole('button',{name:'Snap to minimum',exact:true}).click();await expect(page.locator('#change-value')).toHaveText('0.729 s');
  await page.locator('.evidence-details summary').click();await expect(page.locator('#observation-rows tr')).toHaveCount(11);
  await expect(page.locator('#source-links a')).toHaveCount(6);
});

test('objective entry selects validated tool and executes real Python search',async({page})=>{
  // Only Vertex transport is mocked. /api/analyze and /api/explore execute the real Python engine.
  await page.route('**/api/interpret',route=>route.fulfill({json:{supported:true,objective,interpretation:'Search the smallest supported pit-lap change. Rival actions remain observed.',model:'transport-fixture'}}));
  await page.goto('/');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.getByLabel('What should change?',{exact:true}).fill('Find the smallest pit-lap change for Leclerc to cross ahead of Sainz at lap 24.');
  await expect(page.locator('#run')).toBeDisabled();await page.locator('#interpret').click();await expect(page.locator('#plan-bound')).toHaveText('Laps 18–22');
  await page.locator('#run').click();await expect(page.locator('#minimum')).toHaveText('1');await expect(page.locator('#checkpoint-gap')).toHaveText('−0.589 s');
  await expect(page.locator('#progress-events')).toContainText('search_pit_timing');await expect(page.locator('#progress-events')).toContainText('400 seeded scenarios');
  await expect(page.locator('#candidate-rows tr')).toHaveCount(5);
  await expect(page.locator('#analysis-badge')).toHaveText('AGENT TOOL RESULT');
  await expect(page.locator('#critic-status')).toContainText('Gemini critic unavailable');
  await expect(page.locator('#sensitivity-grid .fail')).toHaveCount(1);
});

test('unsupported objective cannot trigger analysis',async({page})=>{
  await page.route('**/api/interpret',route=>route.fulfill({json:{supported:false,reason:'Only Monza 2023 Leclerc relative to Sainz is supported.'}}));
  await page.goto('/');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.locator('#objective').fill('Make Hamilton win in 2021.');await page.locator('#interpret').click();
  await expect(page.locator('#agent-status')).toContainText('Only Monza');await expect(page.locator('#run')).toBeDisabled();
});

test('method dialog, validation and keyboard dismissal',async({page})=>{
  await page.goto('/');await expect(page.locator('#minimum')).toHaveText('0.729');
  await page.getByRole('button',{name:'Model & evidence',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('#validation-metrics')).toContainText('0.333 s');await expect(page.locator('#validation-metrics')).toContainText('0.638 s');
  await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('layout has no page overflow and produces portfolio screenshot',async({page},testInfo)=>{
  await page.goto('/');await expect(page.locator('#minimum')).toHaveText('0.729');
  const sizes=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.width+1);
  await expect(page.locator('#branch')).toBeVisible();await expect(page.locator('#threshold-chart')).toBeVisible();
  fs.mkdirSync('artifacts/screenshots',{recursive:true});
  await page.screenshot({path:`artifacts/screenshots/${testInfo.project.name}.png`,fullPage:true});
});
