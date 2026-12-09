const {expect}=require('@playwright/test');
async function stage(page,name){
  if(await page.locator('body').getAttribute('data-stage')!==name)await page.locator('#step-'+name).click();
  await expect(page.locator('#stage-'+name)).toBeVisible();
}
async function charts(page){await stage(page,'result');if(!await page.locator('#result-charts').evaluate(e=>e.open))await page.locator('#result-charts>summary').click();}
async function challenge(page,view='assumptions'){
  await stage(page,'challenge');await page.locator('[data-review-view="'+view+'"]').click();
}
async function evidence(page){await challenge(page,'evidence');if(!await page.locator('.evidence-details').evaluate(e=>e.open))await page.locator('.evidence-details>summary').click();}
async function finish(page){await expect(page.locator('#progress')).toHaveClass(/done/);await page.locator('#continue-result').click();await expect(page.locator('#stage-result')).toBeVisible();}
async function referenceSearch(page,mode){await stage(page,'question');if(mode)await page.locator('#'+mode+'-mode').click();await page.locator('#use-reference-plan').click();await page.locator('#run').click();await finish(page);}
module.exports={stage,charts,challenge,evidence,finish,referenceSearch};
