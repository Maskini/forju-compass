// Real production app + real HTTP stream. Only OpenAI's transport is simulated;
// the provider pauses mid-paragraph until the browser has proved it rendered it.
import {test,expect} from '@playwright/test';
import {writeFileSync,rmSync,existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const base='http://127.0.0.1:4199',dir=process.env.COMPASS_MEMORY_TEST_DIR;
const first={de:'Du kannst Messgeräte bei ForJu anfragen.',en:'You can request equipment through ForJu.'};
const final={de:first.de+' Verfügbarkeit und Kosten müssen bestätigt werden.',en:first.en+' Availability and costs must be confirmed.'};
test.beforeEach(async({context})=>{
 // Each case owns a clean LOCAL quota; production rate limits stay unchanged.
 if(existsSync(dir+'/quota.sqlite')){const db=new DatabaseSync(dir+'/quota.sqlite');try{if(db.prepare("SELECT name FROM sqlite_master WHERE name='counts'").get())db.exec('DELETE FROM counts')}finally{db.close()}}
 for(const file of ['stream-start','stream-finish'])rmSync(dir+'/'+file,{force:true});
 await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
});
async function open(page,lang,widget){
 if(!widget){await page.goto(base+'/?lang='+lang);if(lang==='en')await page.getByRole('button',{name:'EN',exact:true}).click();return page;}
 // The local preview uses the shipped widget and a direct, unbuffered iframe.
 await page.goto(base+'/preview?lang='+lang);const w=page.locator('forju-compass-widget');await w.locator('.launcher').click();await w.locator('.welcome .start').click();return w.frameLocator('iframe');
}
function field(panel,lang,widget){return panel.getByRole('textbox',{name:widget?(lang==='en'?'Your question':'Deine Frage'):(lang==='en'?'Question for ForJu Compass':'Frage an ForJu Compass'),exact:true});}
async function send(panel,lang,widget){const f=field(panel,lang,widget);await f.click();await f.fill('Satz-Streaming');await f.press('Enter');}
for(const lang of ['de','en'])for(const widget of [false,true])test(`${lang} ${widget?'embedded widget':'standalone'} shows waiting then a sentence before completion`,async({page},info)=>{
 const panel=await open(page,lang,widget);await send(panel,lang,widget);
 const bubble=panel.locator('.compass-reply').last();
 await expect(bubble).toHaveAttribute('aria-busy','true');await expect(bubble.getByRole('status')).toContainText(lang==='en'?'Compass is responding':'Compass antwortet');
 await expect(bubble.locator('.compass-typing')).toBeVisible();await bubble.evaluate(e=>e.dataset.streamingTest='original');
 writeFileSync(dir+'/stream-start','yes');
 await expect(bubble.locator('.compass-reply-text')).toHaveText(first[lang]);
 await expect(bubble).toHaveAttribute('aria-busy','true');await expect(panel.locator('.report-answer')).toHaveCount(0);
 await info.attach('sentence-before-completion.png',{body:await page.screenshot({path:`../../work/streaming/${info.project.name}-${lang}-${widget?'widget':'standalone'}.png`}),contentType:'image/png'});
 writeFileSync(dir+'/stream-finish','yes');
 await expect(bubble.locator('.compass-reply-text')).toHaveText(final[lang]);await expect(bubble).toHaveAttribute('aria-busy','false');
 await expect(bubble).toHaveAttribute('data-streaming-test','original');await expect(bubble.locator('[role=status]')).toHaveCount(0);await expect(panel.locator('.report-answer')).toHaveCount(1);
 if(widget){const w=page.locator('forju-compass-widget');await w.locator('.close').click();await w.locator('.launcher').click();await expect(bubble.locator('.compass-reply-text')).toHaveText(final[lang]);}
});
test('slow status, reduced motion, interrupted response and retry',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});const panel=await open(page,'de',true);await send(panel,'de',true);
 const bubble=panel.locator('.compass-reply').last();await expect(bubble.locator('.compass-typing')).toBeVisible();
 expect(await bubble.locator('.compass-typing > span').first().evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
 await expect(bubble.getByRole('status')).toContainText('Das dauert gerade etwas länger',{timeout:12000});
 writeFileSync(dir+'/stream-start','yes');writeFileSync(dir+'/stream-finish','yes');await expect(bubble).toHaveAttribute('aria-busy','false');
 // Deliberately interrupted downstream stream; never treat its partial text as
 // a finished answer. The visitor's question must remain available for retry.
 await page.route(base+'/api/chat',r=>r.fulfill({contentType:'application/x-ndjson',body:JSON.stringify({type:'text',text:'UNFINISHED TEST'})+'\n'+JSON.stringify({type:'error',message:'Synthetic stream failure'})+'\n'}),{times:1});
 await send(panel,'de',true);await expect(panel.locator('.embed-log [role=alert]')).toBeVisible();await expect(panel.locator('[role=log]')).not.toContainText('UNFINISHED TEST');
 await expect(field(panel,'de',true)).toHaveValue('Satz-Streaming');await expect(panel.locator('.compass-typing')).toHaveCount(0);
 await panel.getByRole('button',{name:'Erneut versuchen',exact:true}).click();await expect(panel.locator('.report-answer')).toHaveCount(2);await expect(panel.locator('.embed-log [role=alert]')).toHaveCount(0);
});
