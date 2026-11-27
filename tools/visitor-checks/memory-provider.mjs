// Loaded ONLY by the local memory runner with node --import. Never imported by app code.
import {appendFileSync, existsSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const directory=process.env.COMPASS_MEMORY_TEST_DIR;
if(!directory || !directory.includes('compass-memory-'))throw Error('Isolated test directory required');
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const url=new URL(typeof input==='string'?input:input.url??input);
 if(['127.0.0.1','localhost','[::1]'].includes(url.hostname))return original(input,init);
 if(url.origin!=='https://api.openai.com'||url.pathname!=='/v1/responses')throw Error('External traffic blocked in memory suite');
 const body=JSON.parse(init.body), message=body.input.at(-1).content;
 appendFileSync(directory+'/boundary.jsonl',JSON.stringify({at:Date.now(),body})+'\n');
 if(message.includes('Satz-Streaming')){
  const en=body.instructions.includes('when unclear use en.');
  const text=en?'You can request equipment through ForJu. Availability and costs must be confirmed.':'Du kannst Messgeräte bei ForJu anfragen. Verfügbarkeit und Kosten müssen bestätigt werden.';
  const raw=JSON.stringify({language:en?'en':'de',topic:'ressourcen',paragraphs:[{kind:'fact',evidence:[{id:'ressourcen',passage:0}],text}],readMore:[{id:'ressourcen',link:'page'}]});
  const response={id:'resp_synthetic_stream',object:'response',status:'completed',service_tier:'default',output:[{id:'msg_synthetic',type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:raw,annotations:[]}]}],usage:{input_tokens:1,output_tokens:1,input_tokens_details:{cached_tokens:0}}};
  const wait=async name=>{while(!existsSync(directory+'/'+name)){if(init.signal?.aborted)throw Error('Test request aborted');await delay(20)}};
  return new Response(new ReadableStream({async start(controller){
   const emit=(type,data)=>controller.enqueue(new TextEncoder().encode('data: '+JSON.stringify({type,...data})+'\n\n'));
   try{
    await wait('stream-start');const split=raw.indexOf(text)+text.indexOf('. ')+4;
    emit('response.output_text.delta',{delta:raw.slice(0,split),output_index:0,content_index:0});
    await wait('stream-finish');emit('response.output_text.delta',{delta:raw.slice(split),output_index:0,content_index:0});
    emit('response.completed',{response});controller.close();
   }catch(error){controller.error(error)}
  }}),{headers:{'content-type':'text/event-stream'}});
 }
 const context=body.input.filter(x=>x.role==='user').map(x=>x.content).join('\n');
 const markers=[...context.matchAll(/SYN-[a-f0-9]+/g)].map(x=>x[0]);
 const answer=message==='Erzähle etwas über dich.'?'Ich kann dir auch ForJu-Projekte zeigen.':markers.length?'Dein Test-Kennwort lautet '+markers.at(-1)+'.':'Ich helfe dir gerne mit deiner Frage.';
 const value={language:'de',topic:null,paragraphs:[{text:answer,kind:'conversation',evidence:[]},{text:'Welche weitere Information brauchst du?',kind:'conversation',evidence:[]}],readMore:[]};
 const raw=JSON.stringify(value);
 const response={id:'resp_synthetic_'+crypto.randomUUID(),object:'response',status:'completed',service_tier:'default',output:[{id:'msg_synthetic',type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:raw,annotations:[]}]}],usage:{input_tokens:1,output_tokens:1,input_tokens_details:{cached_tokens:0}}};
 async function hold(){while(message.includes('Langsame Antwort')&&!existsSync(directory+'/release'))await delay(30)}
 if(!body.stream){await hold();await delay(100);return Response.json(response)}
 const encoder=new TextEncoder();
 return new Response(new ReadableStream({async start(controller){
  const emit=(type,data)=>controller.enqueue(encoder.encode('data: '+JSON.stringify({type,...data})+'\n\n'));
  try{
   await hold();
   const split=raw.indexOf('},{')+1;
   emit('response.output_text.delta',{delta:raw.slice(0,split),output_index:0,content_index:0});
   await delay(700);
   emit('response.output_text.delta',{delta:raw.slice(split),output_index:0,content_index:0});
   await delay(400);
   emit('response.completed',{response});controller.close();
  }catch(error){controller.error(error)}
 }}),{headers:{'content-type':'text/event-stream'}});
};
