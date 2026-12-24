// The picture a shared link shows: the app's own front door, 1200 by 630, with
// its one sentence. node scripts/make-share.cjs <served app> web/public/share.jpg
const {chromium}=require('node:module').createRequire(__dirname+'/review/package.json')('playwright');
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:1200,height:630},reducedMotion:'reduce',timezoneId:'America/Chicago'});const p=await c.newPage();
await p.addInitScript(f=>{CanvasRenderingContext2D.prototype.fillText=()=>{};const by=f-Date.now(),R=Date;globalThis.Date=class extends R{constructor(...a){if(a.length===0)super(R.now()+by);else super(...a)}static now(){return R.now()+by}};localStorage.setItem('day4-observatory.station',JSON.stringify({lat:32.65,lon:-97.38,tz:'America/Chicago',city:'Fort Worth, Texas, US'}))},Date.parse('2026-12-23T01:30:00Z'));
await p.goto(process.argv[2],{waitUntil:'networkidle'});
await p.addStyleTag({content:`#bar,#home-place,.home-word,#home-ground>*{visibility:hidden!important} #home-ground{height:96px!important;min-height:0!important;overflow:hidden!important;bottom:0!important;padding:0!important}
.home-row img{height:60px!important} .home-row{padding:22px 26px!important}
#ogt{pointer-events:none;position:fixed;z-index:99;left:64px;top:178px;width:600px;color:#F3ECDA;font:700 88px/1 var(--serif);letter-spacing:-.01em;text-shadow:0 2px 20px #0a1a38}`});
await p.evaluate(()=>{const d=document.createElement('div');d.id='ogt';d.textContent='See what is in your sky tonight';document.body.append(d);dispatchEvent(new Event('resize'))});
await p.waitForTimeout(800);await p.mouse.move(560,430);await p.mouse.down();await p.mouse.move(660,430,{steps:4});await p.mouse.move(765,430,{steps:4});await p.mouse.up();await p.waitForTimeout(1200);await p.screenshot({path:process.argv[3],type:'jpeg',quality:86});await b.close()})()
