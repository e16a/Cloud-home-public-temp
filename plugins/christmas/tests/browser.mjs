/* CI browser integration, screenshots and synthetic shared-storage fixture. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
if(process.env.CI!=='true') throw new Error('Use CUA for managed local QA; this runner is for CI.');
const { chromium, webkit } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const work=await mkdtemp(path.join(tmpdir(),'christmas-browser-'));
const output=path.resolve(process.env.CHRISTMAS_QA_OUTPUT || path.join(work,'evidence'));
await mkdir(output,{recursive:true});
const clock=path.join(work,'clock'), session=randomBytes(32).toString('hex');
await writeFile(clock,'2026-12-24T12:00:00+08:00');
const server=spawn('python3',[fileURLToPath(new URL('./serve_fixture.py',import.meta.url))],{
  env:{...process.env,CHRISTMAS_TEST_SESSION:session,CHRISTMAS_TEST_CLOCK:clock},stdio:['ignore','pipe','inherit'],
});
const origin=await new Promise((resolve,reject)=>{
  let pending='';const timer=setTimeout(()=>reject(new Error('Fixture did not start')),20000);
  server.once('exit',code=>{clearTimeout(timer);reject(new Error(`Fixture exited ${code}`));});
  server.stdout.on('data',part=>{pending+=part;if(pending.includes('\n')){clearTimeout(timer);resolve(JSON.parse(pending.split('\n')[0]).origin);}});
});
let browser;
const errors=[];
const checkPage=page=>page.on('pageerror',error=>errors.push(String(error)));
const enabled=page=>page.locator('#enabled');
async function open(page){checkPage(page);await page.goto(origin);await page.locator('#enabled').waitFor();}
async function enable(page){await enabled(page).check();await page.locator('.hc-hit').first().waitFor();}
async function card(page,body='愿每个回家的人都有一盏暖灯。圣诞快乐！'){
  await page.locator('.hc-panel summary').click();
  await page.getByLabel('给礼物挂一句祝福').fill(body);
  await page.getByLabel('署名（可以留空）').fill('演示家人');
  const submit=page.getByRole('button',{name:'挂在礼物上',exact:true});
  if(page.viewportSize().width<500) await page.screenshot({path:path.join(output,'mobile-composer.png'),fullPage:true});
  try { await submit.click({timeout:10000}); }
  catch(error) {
    await page.screenshot({path:path.join(output,'failed-composer.png'),fullPage:true});
    console.log('Composer geometry',await page.evaluate(()=>({
      view:{width:innerWidth,height:innerHeight,x:scrollX,y:scrollY,scale:visualViewport?.scale,offsetTop:visualViewport?.offsetTop},
      elements:['#garden','.hc-panel','textarea','.hc-panel input','.hc-panel button'].map(selector=>{
        const el=document.querySelector(selector),r=el.getBoundingClientRect();return {selector,rect:{x:r.x,y:r.y,width:r.width,height:r.height},font:getComputedStyle(el).fontSize};
      }),
    })));
    throw error;
  }
  await page.locator('dialog[open]').waitFor();
}
try {
  browser=await chromium.launch();
  const context=await browser.newContext({viewport:{width:1440,height:1100}});
  await context.route('https://incompetech.com/**',route=>route.abort());
  const page=await context.newPage();await open(page);
  assert.equal(await page.locator('[data-hc-owned]').count(),0,'disabled mount must not change DOM');
  assert.equal(await page.evaluate(async()=> (await indexedDB.databases()).length),0,'disabled mount must not open storage');
  await enable(page);
  assert.equal(await page.locator('audio').evaluate(audio=>audio.paused&&audio.muted&&!audio.getAttribute('src')),true);
  await card(page);
  assert.equal(await page.locator('.hc-card-words').evaluate(el=>getComputedStyle(el).fontSize),'20px');
  await page.screenshot({path:path.join(output,'desktop-card.png'),fullPage:true});
  await page.getByRole('button',{name:'收好',exact:true}).click();
  await enabled(page).uncheck();
  assert.equal(await page.locator('[data-hc-owned]').count(),0);
  assert.equal(await page.locator('#garden').getAttribute('class'),null);
  await enable(page);assert.match(await page.locator('.hc-peek').innerText(),/暖灯/);
  await page.reload();await enable(page);
  assert.equal(await page.locator('audio').evaluate(audio=>audio.paused&&audio.muted&&!audio.getAttribute('src')),true,'reload must remain silent');
  await page.locator('#garden').scrollIntoViewIfNeeded();
  const mass=()=>page.evaluate(()=>{
    const saved=JSON.parse(localStorage.getItem('home-christmas:christmas-plugin-demo:snow-v1:2026')||'{}');
    return Object.values(saved).flat().reduce((a,b)=>a+b,0);
  });
  const before=await mass();
  await page.waitForTimeout(65000);
  const after=await mass();assert.ok(after>before+2,`snow must accumulate: ${before} -> ${after}`);
  await page.screenshot({path:path.join(output,'desktop-snow.png'),fullPage:true});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>document.querySelector('#garden').dataset.christmasPlaying==='false');
  const frozen=await page.locator('.hc-layer').evaluate(c=>c.toDataURL());await page.waitForTimeout(300);
  assert.equal(await page.locator('.hc-layer').evaluate(c=>c.toDataURL()),frozen);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('.hc-read-tag').click();await page.locator('dialog[open]').waitFor();
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await mobile.route('https://incompetech.com/**',route=>route.abort());
  const phone=await mobile.newPage();await open(phone);await enable(phone);
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'scene must fit before composing');
  await card(phone,'<img src=x onerror=alert(1)> 祝福会以文字安全显示。');
  assert.equal(await phone.locator('.hc-card-words img').count(),0);
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const cardBox=await phone.locator('dialog').boundingBox();assert.ok(cardBox.width<=390&&cardBox.x>=0);
  await phone.screenshot({path:path.join(output,'mobile-card.png'),fullPage:true});
  await phone.getByRole('button',{name:'收好',exact:true}).click();
  await phone.locator('.hc-panel summary').click();await phone.locator('#garden').scrollIntoViewIfNeeded();
  await phone.screenshot({path:path.join(output,'mobile-snow.png'),fullPage:true});

  // Use the real public API with two isolated browsers; no fallback to IndexedDB.
  const shared=await browser.newContext({viewport:{width:1000,height:850}});
  await shared.addCookies([{name:'christmas-fixture',value:session,url:origin}]);
  const first=await shared.newPage();await open(first);
  const mountShared=async page=>page.evaluate(async()=>{
    document.querySelector('#remove').click();
    await new Promise(resolve=>setTimeout(resolve,0));
    const {mountChristmas,createHttpStore}=await import('/web/christmas.js');
    window.fixture=mountChristmas({target:'#garden',enabled:true,namespace:'shared-ci',theme:'dark',store:createHttpStore({url:'/api/christmas'})});
    await window.fixture.ready;
  });
  await mountShared(first);await card(first,'在另一台设备也能看见的测试祝福。');
  const secondContext=await browser.newContext();
  await secondContext.addCookies([{name:'christmas-fixture',value:session,url:origin}]);
  const second=await secondContext.newPage();await open(second);await mountShared(second);
  assert.match(await second.locator('.hc-peek').innerText(),/另一台设备/);
  const guest=await browser.newContext();assert.equal((await guest.request.get(origin+'/api/christmas')).status(),401);
  assert.equal((await shared.request.post(origin+'/api/christmas/wishes',{headers:{Origin:'https://elsewhere.example','X-Home-Christmas':'1'},data:{}})).status(),403);
  // Real Canvas PNG and automatic archive before dismantling.
  const picture=await first.evaluate(async()=>{const blob=await window.fixture.snapshot();return {size:blob.size,type:blob.type};});
  assert.equal(picture.type,'image/png');assert.ok(picture.size>1000);
  await writeFile(clock,'2027-01-07T12:00:00+08:00');
  await first.getByRole('button',{name:'收好',exact:true}).click();
  await first.evaluate(()=>window.fixture.refresh());
  await first.locator('.hc-archive').waitFor();
  assert.equal(await first.locator('.hc-layer').isVisible(),false,'hide only after saved archive');
  const archived=await shared.request.get(origin+'/api/christmas/archive/2026');
  assert.equal(archived.status(),200);assert.ok((await archived.body()).length>1000);
  await second.evaluate(()=>window.fixture.refresh());await second.locator('.hc-archive').waitFor();
  await guest.close();await secondContext.close();await shared.close();

  // Actual native looping audio, generated in-memory; no recording in repository.
  await phone.evaluate(async()=>{
    document.querySelector('#remove').click();await new Promise(resolve=>setTimeout(resolve,0));
    const {mountChristmas}=await import('/web/christmas.js');
    const samples=8000,bytes=new ArrayBuffer(44+samples*2),view=new DataView(bytes);
    const word=(offset,value)=>[...value].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
    word(0,'RIFF');view.setUint32(4,36+samples*2,true);word(8,'WAVE');word(12,'fmt ');view.setUint32(16,16,true);
    view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,8000,true);view.setUint32(28,16000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);word(36,'data');view.setUint32(40,samples*2,true);
    for(let i=0;i<samples;i++)view.setInt16(44+i*2,Math.sin(i*2*Math.PI*440/8000)*800,true);
    window.fixture=mountChristmas({target:'#garden',enabled:true,namespace:'music-ci',now:()=>new Date('2026-12-24T12:00:00Z'),music:{src:URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))}});
    await window.fixture.ready;
  });
  await phone.getByRole('button',{name:'播放圣诞背景音乐',exact:true}).click();
  await phone.waitForFunction(()=>{const a=document.querySelector('audio');return !a.paused&&!a.muted&&a.currentTime>0.1;});
  await phone.waitForTimeout(1600);
  assert.equal(await phone.locator('audio').evaluate(a=>a.loop&&!a.ended&&!a.paused),true);
  await phone.getByRole('button',{name:'静音圣诞背景音乐',exact:true}).click();
  assert.equal(await phone.locator('audio').evaluate(a=>a.paused&&a.muted),true);
  await phone.evaluate(()=>window.fixture.destroy());assert.equal(await phone.locator('[data-hc-owned]').count(),0);
  // An archive failure must keep the decorations available for retry.
  await phone.evaluate(async()=>{
    const {mountChristmas,calendarAt}=await import('/web/christmas.js');
    const date=new Date('2027-01-07T12:00:00Z'),state={...calendarAt(date),active:true,packing:true};
    window.fixture=mountChristmas({target:'#garden',enabled:true,store:{scope:'device',load:async()=>state,saveWish:async()=>state,archive:async()=>{throw new Error('synthetic disk full');}},now:()=>date});
    await window.fixture.ready;
  });
  await phone.waitForFunction(()=>document.querySelector('.hc-status').textContent.includes('留影尚未保存'));
  assert.equal(await phone.locator('.hc-layer').isVisible(),true);
  await phone.evaluate(()=>window.fixture.destroy());
  // Adapter uses the public host's real image, crop algorithm and search layer.
  const adapted=await context.newPage();await open(adapted);
  await adapted.evaluate(async()=>{
    document.querySelector('#remove').click();await new Promise(resolve=>setTimeout(resolve,0));
    const host=document.querySelector('#garden');host.replaceChildren();host.style.height='360px';host.style.aspectRatio='auto';
    const art=new Image();art.className='village-illustration';art.src='/host-village.png';art.style.position='absolute';host.append(art);await art.decode();
    const copy=document.createElement('div');copy.style.cssText='position:relative;z-index:4;padding:24px;color:#433526';
    copy.textContent='原有主页入口';const search=document.createElement('input');search.placeholder='主页搜索';search.style.cssText='display:block;width:180px;max-width:90%;margin-top:10px';copy.append(search);host.append(copy);
    const crop=()=>{const width=host.clientWidth,height=host.clientHeight;const pictureWidth=width<700?Math.min(720,width*1.7):Math.min(1160,Math.max(900,width*.76));Object.assign(art.style,{width:`${pictureWidth}px`,height:`${pictureWidth/3}px`,left:`${width-pictureWidth}px`,top:`${height-pictureWidth/3}px`});};
    crop();window.addEventListener('resize',crop);
    const {mountChristmas}=await import('/web/christmas.js');const {yetiVillageV7}=await import('/web/yeti-v7.js');
    window.fixture=mountChristmas({...yetiVillageV7(host),enabled:true,namespace:'adapter-ci',theme:'light',now:()=>new Date('2026-12-24T12:00:00Z')});await window.fixture.ready;
    const credit=document.createElement('p');credit.textContent='测试底图：YETI · CC BY-NC 4.0；图像未改动。';host.after(credit);
  });
  await adapted.getByPlaceholder('主页搜索').fill('仍可使用');
  await adapted.locator('#garden').scrollIntoViewIfNeeded();
  await adapted.waitForTimeout(1000);await adapted.screenshot({path:path.join(output,'public-host-desktop.png'),fullPage:true});
  await adapted.setViewportSize({width:390,height:844});
  await adapted.getByPlaceholder('主页搜索').fill('手机也可使用');
  await adapted.waitForTimeout(500);await adapted.screenshot({path:path.join(output,'public-host-mobile.png'),fullPage:true});
  assert.equal(await adapted.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await adapted.evaluate(()=>window.fixture.destroy());
  await mobile.close();await context.close();
  assert.deepEqual(errors,[]);
  await browser.close();browser=null;
  // WebKit covers Safari's storage, dialog and canvas behavior (not a physical iOS test).
  browser=await webkit.launch();
  const safari=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  await safari.route('https://incompetech.com/**',route=>route.abort());
  const apple=await safari.newPage();await open(apple);await enable(apple);await card(apple,'WebKit 测试祝福。');
  await apple.screenshot({path:path.join(output,'webkit-mobile.png'),fullPage:true});
  await safari.close();assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,snowMassBefore:before,snowMassAfter:after,nativeLoopingAudio:true,sharedWishes:true,archive:true,browsers:['chromium','webkit']}));
} finally {
  await browser?.close();server.kill();await rm(work,{recursive:true,force:true});
}
