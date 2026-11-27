import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {validatedPartialAnswer,evidencePack} from '../lib/assistant.ts';
const require=createRequire(import.meta.url);
function load(name){const mod={};new Function('require','exports',ts.transpileModule(readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(path=>path==='./tab-recovery'?load('tab-recovery'):require(path),mod);return mod;}
const {CHAT_MEMORY_KEY,CHAT_MEMORY_TTL,readChatMemory,writeChatMemory,offersProjectAction}=load('chat-memory');
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
const record={version:2,id:'38e17103-6737-474a-aa34-2fc658151dd4',lastSubmittedAt:100000,pendingId:'',value:{question:'',pending:'',turns:[],uiLanguage:'de'}};
test('chat TTL is inclusive at 30:00, independent of reads, and rejects untrustworthy dates',()=>{
 for(const [elapsed,valid] of [[1799000,true],[1800000,true],[1800001,false]]){const store=storage();writeChatMemory(store,record);assert.equal(!!readChatMemory(store,100000+elapsed),valid);}
 const store=storage();writeChatMemory(store,record);for(let n=0;n<50;n++)assert.equal(readChatMemory(store,100001).lastSubmittedAt,100000);
 const typed=structuredClone(record);typed.value.question='not submitted';writeChatMemory(store,typed);assert.equal(readChatMemory(store,100000+CHAT_MEMORY_TTL+1),null);
 for(const value of [{...record,lastSubmittedAt:undefined},{...record,lastSubmittedAt:100001},{version:1,expiresAt:100000+CHAT_MEMORY_TTL,value:record.value}]){store.setItem(CHAT_MEMORY_KEY,JSON.stringify(value));assert.equal(readChatMemory(store,100000),null);assert.equal(store.getItem(CHAT_MEMORY_KEY),null);}
});
test('project action follows submitted visitor intent, not generic mentions or funding',()=>{
 for(const q of ['Welche Projekte gibt es bei ForJu?','Kannst du mir bei einer Forschungsprojektidee helfen?','Ich möchte mir Projekte anschauen.','What projects does ForJu offer?','Can you help me develop a research idea?','Unsere Klasse möchte die Luftqualität erforschen.'])assert.equal(offersProjectAction(q),true,q);
 for(const q of ['Ich brauche Geld für mein Projekt','Kannst du dich kurz vorstellen?','Welche Workshops gibt es?','How can students find project funding?','Hallo','I need help with my account'])assert.equal(offersProjectAction(q),false,q);
});
test('streaming exposes complete validated paragraphs, never incomplete JSON or unsafe paragraphs',()=>{
 const pack=evidencePack(JSON.parse(readFileSync(new URL('../knowledge/catalog.json',import.meta.url))),'de');
 const first={text:'Hallo! Was möchtest du wissen?',kind:'conversation',evidence:[]};
 const raw=JSON.stringify({language:'de',topic:null,paragraphs:[first,{text:'Erzähl mir mehr.',kind:'conversation',evidence:[]}],readMore:[]});
 assert.equal(validatedPartialAnswer(raw.slice(0,raw.indexOf('},{')+1),pack,'de'),first.text);
 assert.equal(validatedPartialAnswer(raw.slice(0,raw.indexOf('evidence')),pack,'de'),null);
 assert.equal(validatedPartialAnswer(raw,pack,'de'),first.text+'\n\nErzähl mir mehr.');
 assert.equal(validatedPartialAnswer(raw.replace(first.text,'Ich habe deine Anfrage weitergeleitet.'),pack,'de'),null);
 assert.equal(validatedPartialAnswer(raw.replace('conversation','fact'),pack,'de'),null);
});
