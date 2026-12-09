const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({
  reporter:'list', testDir:'tests/browser', workers:1, fullyParallel:false, retries:0, timeout:30000,
  use:{baseURL:process.env.BASE_URL||'http://127.0.0.1:8080',trace:{mode:'retain-on-failure',screenshots:false,snapshots:true,sources:true}},
  projects:[{name:'desktop',use:{viewport:{width:1440,height:1000}}},{name:'mobile',use:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}}],
  webServer:process.env.BASE_URL?undefined:{command:'python3 scripts/browser_fixtures.py && GOOGLE_APPLICATION_CREDENTIALS=/tmp/butterfly-no-ci-credentials.json BUTTERFLY_DATA_CACHE=artifacts/test-data python3 -m app.server',url:'http://127.0.0.1:8080/health',reuseExistingServer:false}
});
