
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fetchPage,sha} from './extract.mjs';
import {catalogHash,validateCatalog} from './catalog.mjs';

// Discovery is restricted to public offer pages linked from an approved page.
// No searches, social feeds, uploads, query parameters or external hosts.
export function discover(pages){
 return [...new Set(pages.filter(p=>p.status==='ok').flatMap(p=>(p.links||[]).map(l=>l.url)).filter(url=>/^https:\/\/forju\.at\/(de|en)\/(projects|services)\/[a-z0-9-]+$/.test(url)))].sort();
}
export function validPage(page,previous){
 if(!page||page.status!=='ok')throw Error(page?.status||'missing');
 const {url,language,title,dates,passages,forms,links}=page;
 if(!/^https:\/\/forju\.at\/(de|en)(?:[/?]|$)/.test(url)||language!==url.split('/')[3])throw Error('language/origin mismatch');
 if(page.contentHash!==sha({url,language,title,dates,passages,forms,links}))throw Error('hash mismatch');
 const body=passages.map(p=>p.text).join('\n');
 if(body.length<80||body.length>22000||passages.length>180)throw Error('unexpected body size');
 if(previous?.characters&&body.length<previous.characters*.6)throw Error('large content loss');
 if(/ignore (?:all |the |any )?(?:previous|prior|above) instructions|system prompt|developer message|ignoriere .{0,30}(?:anweisungen|instruktionen)|BEGIN (?:RSA |OPENSSH )?PRIVATE KEY/i.test(body))throw Error('instruction-like or secret content');
 return body;
}
const pair=url=>url.replace('https://forju.at/en','https://forju.at/de');
const enUrl=url=>url.replace('https://forju.at/de','https://forju.at/en');
export function synchronize(catalog,pages,previous={},reviewed={},now=new Date().toISOString()){
 const state=structuredClone(previous),next=structuredClone(catalog),updates=[],blocked=[];
 const byUrl=new Map(pages.map(p=>[p.url,p]));
 const urls=[...new Set(pages.map(p=>pair(p.url)))].sort();
 for(const url of urls){
  const variants=[url,enUrl(url)],group=next.filter(r=>r.sourceUrl===url),de=byUrl.get(url),en=byUrl.get(enUrl(url));
  try{
   for(const u of variants)validPage(byUrl.get(u),state[u]);
   const oldHashes=variants.map(u=>state[u]?.hash??reviewed[u]?.contentHash);
   const changed=!group.length||variants.some((u,i)=>oldHashes[i]&&oldHashes[i]!==byUrl.get(u).contentHash);
   // First observation establishes a baseline for already curated records; it
   // does not pretend a re-extraction is a factual change. New offers are imported.
   // Never turn privacy/legal/form pages into newly discovered service offers.
      // Keep hand-curated answers intact until a changed public source is reviewed.
      if(changed&&group.length&&group.some(record=>!record.automaticWebsite)){
           blocked.push({url,reason:'source changed; curated catalog entries require human review'});
           continue;
      }
   if(changed&&(group.length||/^https:\/\/forju\.at\/de\/(projects|services)\/[a-z0-9-]+$/.test(url))){
    const records=group.length?group:[{id:'website-'+url.split('/').slice(4).join('-'),active:true,page:0,kind:'public-website',sourceUrl:url}];
    for(const record of records){
     const content=page=>page.passages.map(p=>(p.heading&&p.heading!==p.text?p.heading+': ':'')+p.text).join('\n');
     const updated={...record,title:record.title||de.title,titleEn:record.titleEn||en.title,content:content(de),contentEn:content(en),
      keywords:record.keywords||de.title+' '+en.title,sourceTitle:de.title,sourceYear:Number(now.slice(0,4)),lastReviewedAt:now.slice(0,10),
      sourceUpdatedAt:de.dates.modified,sourcePublishedAt:de.dates.published,sourceContentHash:de.contentHash,
      automaticWebsite:true,websiteDe:de,websiteEn:en,reviewStatus:'automated-public-source-checks',contentVersion:2};
     // These are derived from the old page. Do not let them override new facts.
     for(const field of ['booking','pricing','visitorAnswers','contact','contacts','nextReviewAt'])delete updated[field];
     if(updated.requestUrl&&!de.links.some(l=>l.url===updated.requestUrl))delete updated.requestUrl;
     updated.sourceSha256=catalogHash(updated);updated.indexTitle='forju-public:'+updated.id+':'+updated.sourceSha256.slice(0,12);
     const index=next.findIndex(r=>r.id===record.id);if(index<0)next.push(updated);else next[index]=updated;
    }
    updates.push({url,ids:records.map(r=>r.id),change:group.length?'updated':'new'});
   }
   for(const u of variants){const p=byUrl.get(u);state[u]={hash:p.contentHash,characters:p.passages.map(p=>p.text).join('\n').length};}
  }catch(error){blocked.push({url,reason:error.message});}
 }
 return {catalog:validateCatalog(next),state,updates,blocked};
}
export async function run(){
 const root=resolve(import.meta.dirname,'../..'),load=p=>JSON.parse(readFileSync(resolve(root,p),'utf8'));
 const catalog=load('knowledge/catalog.json'),manifest=load('knowledge/public-sources.json');
 const state=existsSync(resolve(root,'knowledge/website-sync.json'))?load('knowledge/website-sync.json'):{};
 const pages=[];
 const fetchOne=async(url,allow)=>{try{pages.push(await fetchPage(url,allow))}catch(error){pages.push({url,status:'unavailable',error:error.message})}};
 const snapshot=process.argv.indexOf('--snapshot');
 if(snapshot>=0)pages.push(...JSON.parse(readFileSync(process.argv[snapshot+1],'utf8')).pages);
 else for(const url of manifest){await fetchOne(url,manifest);await new Promise(r=>setTimeout(r,120));}
 // Bounded, one-level discovery, including both published language versions.
 const newUrls=[...new Set(discover(pages).flatMap(u=>[pair(u),enUrl(pair(u))]))].filter(u=>!manifest.includes(u));
 if(newUrls.length>20)throw Error('More than 20 discovered pages: inspect website restructure before publishing');
 const allow=[...manifest,...newUrls];
 for(const url of newUrls)await fetchOne(url,allow);
 const result=synchronize(catalog,pages,state,load('knowledge/source-review.json'));
 const save=(name,value)=>writeFileSync(resolve(root,name),JSON.stringify(value,null,2)+'\n');
 save('knowledge/catalog.json',result.catalog);save('knowledge/website-sync.json',result.state);
 // Admit only successfully checked bilingual pages to the exact fetch manifest.
 save('knowledge/public-sources.json',[...new Set([...manifest,...newUrls.filter(u=>result.state[u])])].sort());
 const report={checkedAt:new Date().toISOString(),pages:pages.length,updates:result.updates,blocked:result.blocked};
 console.log(JSON.stringify(report,null,2));
 if(process.env.GITHUB_STEP_SUMMARY)writeFileSync(process.env.GITHUB_STEP_SUMMARY,'### Public knowledge sync\n\n```json\n'+JSON.stringify(report,null,2)+'\n```\n',{flag:'a'});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await run();
