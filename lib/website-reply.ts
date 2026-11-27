// Exact published passages are the offline fallback for automatically updated
// pages. They never reuse curated prices/contacts derived from an older page.
type Page={title:string;url:string;passages:{heading:string;text:string}[];links:{label:string;url:string}[]};
type WebsiteRecord={id:string;automaticWebsite?:boolean;websiteDe?:Page;websiteEn?:Page};
export function websiteReply(record:WebsiteRecord|undefined,question:string,english:boolean){
 if(!record?.automaticWebsite)return null;
 const page=english?record.websiteEn:record.websiteDe;if(!page)return null;
 const words=[...new Set(question.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').match(/[\p{L}]{4,}/gu)||[])];
 const score=(text:string)=>{const normalized=text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'');return words.reduce((n,w)=>n+(normalized.includes(w)?1:0),0)};
 const wantsContact=/contact|anmeld|registr|book|anfragen|an wen|erreichen/i.test(question);
 const candidates=page.passages.map((p,index)=>({...p,index,score:score(p.text)+(wantsContact&&/@/.test(p.text)?4:0)})).filter(p=>p.text.length>45&&p.text!==p.heading);
 const chosen=candidates.sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,2).sort((a,b)=>a.index-b.index);
 // Preserve heading context (e.g. a historical event), and visibly quote text
 // rather than presenting automatic extracts as a personalised confirmation.
 const excerpt=chosen.map(p=>(p.heading?page.title===p.heading?'':p.heading+'\n':'')+'„'+p.text+'“').join('\n\n');
 return {mode:'library',exactExcerpt:true,topic:record.id,answer:(english?'On our page “':'Auf unserer Seite „')+page.title+(english?'” you can read:\n\n':'“ steht:\n\n')+excerpt,
  sources:[{title:page.title,url:page.url}]};
}
