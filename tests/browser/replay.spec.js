const journey=require('./journey-helpers');
const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const replay=JSON.parse(fs.readFileSync('artifacts/test-data/replay-fixture.json','utf8'));
async function selectRace(page,query=''){
  await page.route('**/api/catalog?year=*',route=>{const year=Number(new URL(route.request().url()).searchParams.get('year'));return route.fulfill({json:{year,races:[{round:2,name:'Synthetic Fixture GP',date:'2018-04-01',completed:true}]}});});
  await page.route('**/api/replay',route=>route.fulfill({json:replay}));
  await page.goto('/'+query);await page.locator('#season').selectOption('2018');await expect(page.locator('#race')).toContainText('Synthetic Fixture GP');
  await page.locator('#race').selectOption('2');await expect(page.locator('#driver')).toBeEnabled();await page.locator('#driver').selectOption('5');
  await expect(page.locator('#minimum')).toHaveText('0.535');await expect(page.locator('#replay-coverage')).toContainText('2 cars');await expect(page.locator('#replay-preview')).toHaveAttribute('open','');await expect(page.locator('.track-stage')).toBeVisible();
}
test('automatic race flow, eligible rival and detailed team-colored 3D cars',async({page},info)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/WebGL|shader|THREE/i.test(m.text()))errors.push(m.text());});
  await selectRace(page);await expect(page.locator('#rival option')).toHaveCount(1);await expect(page.locator('#rival')).toHaveValue('44');
  await expect(page.locator('[data-rival="44"]')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#leaderboard-rows tr')).toHaveCount(2);
  await expect(page.locator('#leaderboard-rows tr').first()).toContainText('BBB');await expect(page.locator('#scene-host')).toHaveAttribute('data-renderer','webgl');
  await expect(page.locator('#car-status')).toContainText('F1 models across the field',{timeout:15000});
  await expect(page.locator('#scene-host')).toHaveAttribute('data-pit-route','recorded');await expect(page.locator('#scene-host')).toHaveAttribute('data-underpass','true');await expect(page.locator('#scene-host')).toHaveAttribute('data-focus-scale','1.2');await expect(page.locator('#scene-host')).toHaveAttribute('data-field-scale','0.65');
  await page.getByRole('button',{name:'View pit lane',exact:true}).click();await expect(page.getByRole('button',{name:'View pit lane',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.locator('#pit-route-status')).toContainText('Tunnel depth is schematic');
  await page.getByRole('button',{name:'Jump to pit entry',exact:true}).click();await expect(page.locator('#pit-state')).toHaveText('IN THE PIT LANE');
  await page.getByRole('button',{name:'Jump to pit exit',exact:true}).click();await expect(page.locator('#leaderboard-rows tr').first()).toContainText('AAA');
  await page.getByRole('button',{name:'Top view',exact:true}).click();await expect(page.getByRole('button',{name:'Top view',exact:true})).toHaveAttribute('aria-pressed','true');
  const slider=page.getByRole('slider',{name:'Recorded replay time',exact:true});await slider.press('Home');await expect(page.locator('#replay-clock')).toHaveText('01:40.0');await expect(page.locator('#leaderboard-rows tr').first()).toContainText('BBB');
  await slider.press('End');await expect(page.locator('#replay-clock')).toHaveText('02:40.0');await expect(page.locator('#pit-state')).toHaveText('BACK ON TRACK');
  await page.locator('#jump-entry').click();await page.locator('#replay-play').click();await expect(page.locator('#replay-play')).toHaveText('Pause');await page.locator('#replay-play').click();
  await expect(page.locator('#replay-play')).toHaveText('Play');
  let releasePlan;const planGate=new Promise(resolve=>releasePlan=resolve);
  await page.route('**/api/interpret',async route=>{await planGate;await route.fulfill({json:{supported:false,reason:'Transport fixture completed.'}});});
  await journey.stage(page,'question');await page.locator('#interpret').click();await expect(page.locator('[data-rival="44"]')).toBeDisabled();await expect(page.locator('#driver')).toBeDisabled();
  releasePlan();await expect(page.locator('[data-rival="44"]')).toBeEnabled();await journey.stage(page,'race');

  const width=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));expect(width.scroll).toBeLessThanOrEqual(width.client+1);
  await page.getByRole('button',{name:'Follow driver',exact:true}).click();
  const label=page.locator('.car-label.selected');await expect(label).toBeVisible();
  expect(errors).toEqual([]);fs.mkdirSync('artifacts/screenshots',{recursive:true});await page.locator('#replay-section').screenshot({path:`artifacts/screenshots/replay-${info.project.name}.png`});
});
test('accessible map fallback keeps replay and historical classification interactive',async({page})=>{
  await selectRace(page,'?map=1');await expect(page.locator('#scene-host')).toHaveAttribute('data-renderer','map');await expect(page.locator('#track-map circle')).toHaveCount(2);await expect(page.locator('#track-map [data-pit-zone]')).toHaveCount(3);await expect(page.locator('#track-map')).toContainText('PIT EXIT TUNNEL');
  await page.locator('#replay-time').press('End');await expect(page.locator('#leaderboard-rows tr').first()).toContainText('AAA');
  await page.locator('#replay-time').press('Home');await expect(page.locator('#leaderboard-rows tr').first()).toContainText('BBB');
  await page.locator('#race').selectOption('');await expect(page.locator('#interpret')).toBeDisabled();await expect(page.locator('#replay-time')).toBeDisabled();
});
test('late responses from an old selection cannot restore its result',async({page})=>{
  await page.route('**/api/catalog?year=*',route=>route.fulfill({json:{races:[{round:2,name:'Fixture',date:'2018-04-01',completed:true}]}}));
  let release;const gate=new Promise(resolve=>release=resolve);
  await page.route('**/api/session',async route=>{await gate;await route.fulfill({json:{year:2018,round:2,name:'Old race',drivers:[{number:5,name:'Old driver',code:'OLD',stops:[17]}]}});});
  await page.goto('/');await page.locator('#season').selectOption('2018');await page.locator('#race').selectOption('2');await page.locator('#season').selectOption('2021');release();
  await expect(page.locator('#race')).toHaveValue('');await expect(page.locator('#driver')).toBeDisabled();await expect(page.locator('#driver')).not.toContainText('Old driver');await expect(page.locator('.analysis-column')).toBeHidden();
});

test('recorded movement heading survives pit stops and turns without bridging missing coordinates',async({page})=>{
  await selectRace(page,'?map=1');
  const result=await page.evaluate(()=>{
    const rows=[[0,0,0],[1,10,0],[2,10,0],[3,10,0],[4,10,5]];
    return {moving:Replay.location(rows,.5),stopped:Replay.location(rows,2.5),turning:Replay.location(rows,3.5),missing:Replay.location([[0,0,0],[10,20,20]],5)};
  });
  expect(result.moving.heading).toEqual([10,0]);expect(result.stopped.heading).toEqual([10,0]);expect(result.turning.heading).toEqual([0,5]);expect(result.missing).toBeNull();
});

test('pit-exit tunnel is identified on the replay clock with keyboard seeking',async({page})=>{
  await selectRace(page);const i=replay.pit_route.heights.indexOf(Math.min(...replay.pit_route.heights)),time=replay.pit_route.times[i];
  await page.locator('#replay-time').fill(String(time));await expect(page.locator('#pit-state')).toHaveText('IN THE PIT EXIT TUNNEL');
  await page.locator('#replay-time').press('Home');await expect(page.locator('#pit-state')).toHaveText('APPROACHING PIT ENTRY');
});
