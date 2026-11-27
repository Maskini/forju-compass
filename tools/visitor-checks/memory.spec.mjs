import {test,expect,chromium} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,rmSync,mkdtempSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
const dir=process.env.COMPASS_MEMORY_TEST_DIR,base='http://127.0.0.1:4199',key='forju-compass:chat:v2',now=Date.UTC(2026,10,26,12),minute=60000;
const marker=()=> 'SYN-'+randomUUID().replaceAll('-','');
const records=()=>existsSync(dir+'/boundary.jsonl')?readFileSync(dir+'/boundary.jsonl','utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
const last=()=>records().at(-1).body;
function resetQuota(){if(existsSync(dir+'/quota.sqlite')){const db=new DatabaseSync(dir+'/quota.sqlite');try{if(db.prepare("SELECT name FROM sqlite_master WHERE name='counts'").get())db.exec('DELETE FROM counts')}finally{db.close()}}}
async function privateNetwork(context){await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());}
async function open(page,time=now){await page.clock.install({time});await page.clock.setFixedTime(time);await page.goto(base+'/embed?lang=de');await expect(page.getByRole('textbox',{name:'Deine Frage',exact:true})).toBeEnabled();}
const input=p=>p.getByRole('textbox',{name:'Deine Frage',exact:true});
async function ask(panel,text){const n=await panel.locator('.answer-meta').count();await input(panel).fill(text);await input(panel).press('Enter');await expect(panel.locator('.answer-meta')).toHaveCount(n+1);return panel.locator('[role=log] article').last();}
async function fresh(page){await expect(page.locator('[role=log] article')).toHaveCount(0);await expect(page.locator('.draft-launch')).toHaveCount(0);await expect(page.getByText('Beliebte Fragen',{exact:true})).toBeVisible();}
async function reset(panel){await panel.getByRole('button',{name:'Gespräch löschen',exact:true}).click();await panel.locator('.clear-chat-dialog').getByRole('button',{name:'Gespräch löschen',exact:true}).click();await fresh(panel);}
async function at(page,time){await page.clock.setFixedTime(time);}
async function attach(info,name,value){await info.attach(name,{body:JSON.stringify(value,null,2),contentType:'application/json'});}
test.beforeEach(async({context})=>{resetQuota();rmSync(dir+'/release',{force:true});await privateNetwork(context)});

test('two isolated visitors share one backend, interleave and overlap without cross-context markers',async({browser,page},info)=>{
 const b=await browser.newContext();await privateNetwork(b);const bp=await b.newPage();await open(page);await open(bp);
 const aMarker=marker(),bMarker=marker(),seen=[];
 try{
  await fresh(page);await fresh(bp);
  await ask(page,'Mein Test-Kennwort lautet '+aMarker+'.');seen.push(last());
  await ask(bp,'Welches Test-Kennwort habe ich dir genannt?');seen.push(last());
  expect(last().input.filter(x=>['user','assistant'].includes(x.role))).toHaveLength(1);expect(JSON.stringify(last())).not.toContain(aMarker);
  await ask(bp,'Mein Test-Kennwort lautet '+bMarker+'.');seen.push(last());
  const start=records().length;
  await Promise.all([ask(page,'Welches Test-Kennwort habe ich dir genannt?'),ask(bp,'Welches Test-Kennwort habe ich dir genannt?')]);
  const overlap=records().slice(start).map(r=>r.body);expect(overlap).toHaveLength(2);seen.push(...overlap);
  for(const body of overlap){const text=JSON.stringify(body);expect(text.includes(aMarker)!==text.includes(bMarker)).toBe(true);expect(body.store).toBe(false);expect(body.conversation).toBeUndefined();expect(body.previous_response_id).toBeUndefined();expect(JSON.stringify(body.input.filter(x=>x.role==='developer'))).not.toMatch(/SYN-[a-f0-9]+/);}
  await expect(page.locator('[role=log]')).toContainText(aMarker);await expect(page.locator('[role=log]')).not.toContainText(bMarker);
  await expect(bp.locator('[role=log]')).toContainText(bMarker);await expect(bp.locator('[role=log]')).not.toContainText(aMarker);
  await attach(info,'actual-model-boundaries.json',seen);
 }finally{await b.close()}
});

test('same profile restores once in order across reload and another tab; next model request retains context',async({context,page},info)=>{
 await open(page);const m=marker();await ask(page,'Mein Test-Kennwort lautet '+m+'.');await page.reload();await expect(page.locator('.answer-meta')).toHaveCount(1);
 await ask(page,'Welches Test-Kennwort habe ich dir genannt?');expect(JSON.stringify(last())).toContain(m);
 const tab=await context.newPage();await open(tab,now+20*minute);await expect(tab.locator('.answer-meta')).toHaveCount(2);
 expect(await tab.locator('.question-bubble p').allTextContents()).toEqual(['Mein Test-Kennwort lautet '+m+'.','Welches Test-Kennwort habe ich dir genannt?']);
 await ask(tab,'Bitte bestätige das Kennwort.');await expect(page.locator('.answer-meta')).toHaveCount(3);expect(JSON.stringify(last())).toContain(m);await attach(info,'next-model-request.json',last());
});

test('normal browser restart with intact profile restores at minute 20',async({},info)=>{
 test.skip(info.project.name==='phone','Persistent desktop browser restart is tested once.');
 const profile=mkdtempSync(join(dir,'profile-'));let context;
 try{
  context=await chromium.launchPersistentContext(profile,{channel:'chrome'});await privateNetwork(context);let page=context.pages()[0];await open(page);const m=marker();await ask(page,'Mein Test-Kennwort lautet '+m+'.');await context.close();
  context=await chromium.launchPersistentContext(profile,{channel:'chrome'});await privateNetwork(context);page=context.pages()[0];await open(page,now+20*minute);await expect(page.locator('.answer-meta')).toHaveCount(1);await expect(page.locator('[role=log]')).toContainText(m);
  await ask(page,'Welches Test-Kennwort habe ich dir genannt?');expect(JSON.stringify(last())).toContain(m);await attach(info,'restart-model-context.json',last());
 }finally{await context?.close();rmSync(profile,{recursive:true,force:true})}
});

for(const [elapsed,valid] of [[29*minute+59000,true],[30*minute,true],[30*minute+1,false]])test(`independent cutoff ${elapsed}ms / resume=${valid}`,async({page},info)=>{
 await open(page);const m=marker();await ask(page,'Mein Test-Kennwort lautet '+m+'.');await at(page,now+elapsed);await page.reload();
 if(valid){await expect(page.locator('.answer-meta')).toHaveCount(1);await expect(page.locator('[role=log]')).toContainText(m)}else await fresh(page);
 await ask(page,'Welches Test-Kennwort habe ich dir genannt?');expect(JSON.stringify(last()).includes(m)).toBe(valid);
 if(!valid){expect(last().input.filter(x=>['user','assistant'].includes(x.role))).toHaveLength(1);expect(last().conversation).toBeUndefined();expect(last().previous_response_id).toBeUndefined()}
 await attach(info,'boundary.json',last());
});

test('a submission at minute 25 renews to minute 55, return at 40 retains context',async({page})=>{
 await open(page);const m=marker();await ask(page,'Mein Test-Kennwort lautet '+m+'.');await at(page,now+25*minute);await ask(page,'Bitte merk es dir für diese Unterhaltung.');
 await at(page,now+40*minute);await page.reload();await expect(page.locator('.answer-meta')).toHaveCount(2);await ask(page,'Welches Test-Kennwort habe ich dir genannt?');expect(JSON.stringify(last())).toContain(m);
});

test('refresh, reading and typing at minute 25 do not renew; minute 31 is fresh',async({page})=>{
 await open(page);const m=marker();await ask(page,'Mein Test-Kennwort lautet '+m+'.');await at(page,now+25*minute);await page.reload();await input(page).fill('Unsent private text');await page.locator('.embed-log').evaluate(e=>e.scrollTop=0);
 expect(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).lastSubmittedAt,key)).toBe(now);
 await at(page,now+31*minute);await page.reload();await fresh(page);await expect(input(page)).toHaveValue('');await ask(page,'Welches Test-Kennwort habe ich dir genannt?');expect(JSON.stringify(last())).not.toContain(m);
});

test('open idle widget expires and a late pending response cannot revive it',async({page})=>{
 await open(page);const m=marker();await input(page).fill('Langsame Antwort. Mein Test-Kennwort lautet '+m+'.');await input(page).press('Enter');await expect.poll(()=>JSON.stringify(last()??{})).toContain(m);
 await at(page,now+30*minute+1);await page.clock.runFor(30*minute+2);await fresh(page);writeFileSync(dir+'/release','yes');
 await page.waitForTimeout(1400);await fresh(page);await ask(page,'Welches Test-Kennwort habe ich dir genannt?');expect(JSON.stringify(last())).not.toContain(m);
});

test('background visibility return enforces expiry before sending, even with suspended timers',async({page})=>{
 await open(page);const m=marker();await ask(page,'Mein Test-Kennwort lautet '+m+'.');
 // Deliberately suspend the page timer to model a sleeping tab. Time is advanced
 // without ticking timers, then the actual visibility handler is invoked.
 await page.clock.pauseAt(now+1000);await at(page,now+31*minute);
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});document.dispatchEvent(new Event('visibilitychange'))});
 await fresh(page);await ask(page,'Welches Test-Kennwort habe ich dir genannt?');expect(JSON.stringify(last())).not.toContain(m);
});

test('reset in another tab invalidates a pending response and stale stored transcript',async({context,page})=>{
 await open(page);const m=marker();await ask(page,'Mein Test-Kennwort lautet '+m+'.');const tab=await context.newPage();await open(tab);await expect(tab.locator('.answer-meta')).toHaveCount(1);
 await input(page).fill('Langsame Antwort zu einer Forschungsprojektidee');await input(page).press('Enter');await expect(page.locator('[role=log] article')).toHaveCount(2);
 await reset(tab);await fresh(page);writeFileSync(dir+'/release','yes');await page.waitForTimeout(1400);await fresh(page);await tab.reload();await fresh(tab);
 await ask(tab,'Welches Test-Kennwort habe ich dir genannt?');expect(JSON.stringify(last())).not.toContain(m);await expect(page.locator('.answer-meta')).toHaveCount(1);await expect(page.locator('[role=log]')).not.toContainText(m);
});

test('legacy and timestamp-less records are rejected; unrelated preferences and accepted forms stay intact',async({page})=>{
 await page.addInitScript(({key})=>{if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');const value={question:'legacy',pending:'',turns:[],uiLanguage:'de'};sessionStorage.setItem('forju-compass:recovery:v1:embed:chat',JSON.stringify({version:1,value,expiresAt:Date.now()+1800000}));localStorage.setItem(key,JSON.stringify({version:2,id:crypto.randomUUID(),pendingId:'',value}));localStorage.setItem('theme','original');sessionStorage.setItem('forju-compass:recovery:v1:embed:project',JSON.stringify({version:1,expiresAt:Date.now()+1800000,value:{draftLang:'de',step:5,fields:['Accepted synthetic project','','','','','',''],goals:[],custom:'',seeded:false,delivery:{reply:'',key:'',receipt:{identity:'accepted-form-sentinel',state:'accepted'}}}}))},{key});
 await open(page);await fresh(page);expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBeNull();await ask(page,'Hallo');await reset(page);
 expect(await page.evaluate(()=>localStorage.getItem('theme'))).toBe('original');expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('forju-compass:recovery:v1:embed:project')).value.delivery.receipt.identity)).toBe('accepted-form-sentinel');
});

for(const embedded of [false,true])test(`original controls, conditional project action and real streaming / ${embedded?'cross-origin widget':'standalone'}`,async({context,page},info)=>{
 let panel=page;
 if(embedded){
  // Browser-visible origins differ. All responses are served locally through
  // Playwright; no request reaches the official ForJu site or a real provider.
  const app='https://compass.example.test',host='https://www.forju.at/memory-preview';
  await context.route(app+'/**',async r=>{const u=new URL(r.request().url());const response=await r.fetch({url:base+u.pathname+u.search,maxRedirects:0});await r.fulfill({response})});
  await context.route(host,r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="de"><title>Website-Vorschau · lokaler Speichertest</title><h1>Website-Vorschau</h1><p>Nur lokaler Test.</p><script defer src="${app}/compass-widget.js" data-lang="de"></script></html>`}));
  await page.goto(host);const w=page.locator('forju-compass-widget');await w.locator('.launcher').click();await w.locator('.welcome .start').click();panel=w.frameLocator('iframe');
 }else await open(page);
 await fresh(panel);expect(await panel.locator('.suggestions button span').allTextContents()).toEqual(['Welche Projekte gibt es bei ForJu?','Wie kann ich mich ehrenamtlich engagieren?','Welche Fördermöglichkeiten gibt es für Schüler:innen?','Kannst du mir bei einer Forschungsprojektidee helfen?']);
 const footer=panel.locator('form > small');await expect(footer).toHaveText('ForJu Compass kann Fehler machen. Bitte prüfe wichtige Informationen.Beta');
 const send=panel.getByRole('button',{name:'Frage senden',exact:true});expect(await send.innerText()).toBe('');
 const positions=await panel.locator('.embed-panel').evaluate(e=>{const y=s=>e.querySelector(s).getBoundingClientRect().top;return [y('aside'),y('.panel-report'),y('.composer'),y('form > small')]});expect(positions).toEqual([...positions].sort((a,b)=>a-b));
 await input(panel).fill('Welche Projekte gibt es bei ForJu?');await expect(panel.locator('.draft-launch')).toHaveCount(0);await input(panel).press('Shift+Enter');await expect(input(panel)).toHaveValue('Welche Projekte gibt es bei ForJu?\n');await expect(panel.locator('[role=log] article')).toHaveCount(0);await input(panel).fill('');
 // Standalone transport is streamed end-to-end. The cross-origin test proxy
 // buffers route.fetch(), so do not claim streaming timing from that proxy.
 if(!embedded){let finished=false;page.once('response',r=>{if(r.url().endsWith('/api/chat'))void r.finished().then(()=>{finished=true})});
  await input(panel).fill('Wie kannst du mir helfen?');await input(panel).press('Enter');const bubble=panel.locator('.response p').last();await expect(bubble.locator('.compass-reply-text')).toHaveText('Ich helfe dir gerne mit deiner Frage.');expect(finished).toBe(false);await bubble.evaluate(e=>e.dataset.streamNode='same');await expect(panel.locator('.answer-meta')).toHaveCount(1);await expect(bubble).toHaveAttribute('data-stream-node','same');await expect(bubble).toContainText('Welche weitere Information brauchst du?');await info.attach('stream-finished.png',{body:await page.screenshot(),contentType:'image/png'});
 }
 for(const starter of ['Welche Projekte gibt es bei ForJu?','Kannst du mir bei einer Forschungsprojektidee helfen?']){const n=await panel.locator('.answer-meta').count();await panel.getByRole('button',{name:starter,exact:true}).click();await expect(panel.locator('.answer-meta')).toHaveCount(n+1);await expect(panel.locator('.draft-launch')).toHaveCount(1)}
 await panel.locator('.draft-launch').click();const form=panel.locator('.project-draft dialog');await expect(form).toBeVisible();await form.getByLabel('Projekttitel',{exact:true}).fill('Synthetische Projektidee');await form.getByRole('button',{name:'← Zurück zum Chat',exact:true}).click();
 await ask(panel,'Ich möchte mir Projekte anschauen.');await expect(panel.locator('.draft-launch')).toHaveCount(1);await panel.locator('.draft-launch').click();await expect(form.getByLabel('Projekttitel',{exact:true})).toHaveValue('Synthetische Projektidee');await form.getByRole('button',{name:'← Zurück zum Chat',exact:true}).click();
 for(const q of ['Ich brauche Geld für mein Projekt','Kannst du dich kurz vorstellen?','Welche Workshops bietet ihr für Schulen an?']){await ask(panel,q);await expect(panel.locator('.draft-launch')).toHaveCount(0)}
 // Simulator mentions a project in its answer, but visitor intent is unrelated.
 await ask(panel,'Erzähle etwas über dich.');await expect(panel.locator('.response p').last()).toContainText('Projekte');await expect(panel.locator('.draft-launch')).toHaveCount(0);
 await panel.getByRole('button',{name:'Problem melden',exact:true}).click();await expect(panel.locator('.feedback-drawer')).toBeVisible();await panel.locator('.feedback-drawer').press('Escape');await expect(input(panel)).toBeVisible();
 await info.attach('controls.png',{body:await page.screenshot(),contentType:'image/png'});
});

test('failure and retry produce one completed answer and one contextual project action',async({page,context})=>{
 await open(page);let fail=true;await context.route(base+'/api/chat',r=>{if(fail){fail=false;return r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic local failure'})})}return r.continue()});
 await input(page).fill('Welche Projekte gibt es bei ForJu?');await input(page).press('Enter');await expect(page.locator('main').getByRole('alert')).toBeVisible();await expect(page.locator('.draft-launch')).toHaveCount(0);
 await page.getByRole('button',{name:'Erneut versuchen',exact:true}).click();await expect(page.locator('.answer-meta')).toHaveCount(1);await expect(page.locator('.draft-launch')).toHaveCount(1);await page.reload();await expect(page.locator('.draft-launch')).toHaveCount(1);
 await at(page,now+30*minute+1);await page.reload();await fresh(page);
});

// This widget uses the real production server with no route.fetch proxy, so
// network chunk timing is preserved all the way into the embedded iframe.
test('embedded iframe renders the first paragraph before the response completes',async({page},info)=>{
 await page.goto(base+'/preview?lang=de');const host=page.locator('forju-compass-widget');await host.locator('.launcher').click();await host.locator('.welcome .start').click();const panel=host.frameLocator('iframe');
 let finished=false;const response=page.waitForResponse(r=>r.url().endsWith('/api/chat')).then(r=>r.finished().then(()=>{finished=true}));
 await input(panel).fill('Wie kannst du mir helfen?');await input(panel).press('Enter');const bubble=panel.locator('.response p').last();await expect(bubble.locator('.compass-reply-text')).toHaveText('Ich helfe dir gerne mit deiner Frage.');expect(finished).toBe(false);await bubble.evaluate(e=>e.dataset.streamingNode='original');
 await info.attach('first-paragraph.png',{body:await page.screenshot(),contentType:'image/png'});await response;await expect(panel.locator('.answer-meta')).toHaveCount(1);await expect(bubble).toHaveAttribute('data-streaming-node','original');await expect(bubble).toContainText('Welche weitere Information brauchst du?');
 await host.locator('.close').click();await host.locator('.launcher').click();await expect(panel.locator('.answer-meta')).toHaveCount(1);
});
