"use client";
import {useEffect,useRef,useState} from "react";
import {MAX_HISTORY_MESSAGES,MAX_MESSAGE_LENGTH,safeSourceUrl,type ChatMessage,type Source} from "@/lib/chat";
import {recoveryKey,type ChatRecovery,type StorageLike} from './tab-recovery';
import {CHAT_MEMORY_KEY,CHAT_MEMORY_TTL,readChatMemory,writeChatMemory,offersProjectAction,type ChatMemory} from './chat-memory';
const empty=(language:'de'|'en'):ChatRecovery=>({question:'',pending:'',turns:[],uiLanguage:language});
export function useCompassChat(language:'en'|'de') {
  const [memory,render]=useState<ChatMemory|null>(null),[ready,setReady]=useState(false);
  const current=useRef<ChatMemory|null>(null),active=useRef(false),draft=useRef('');
  const [question,showQuestion]=useState(''),[streamingAnswer,showStream]=useState(''),[error,setError]=useState('');
  const [ownPending,setOwnPending]=useState(false),[clearing,setClearing]=useState(false);
  const controller=useRef<AbortController|null>(null),requestId=useRef(''),submitting=useRef(false);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const store=useRef<StorageLike>({getItem:()=>null,setItem:()=>{},removeItem:()=>{}});
  const transcript=useRef<HTMLDivElement>(null);
  const saved=memory?.value??empty(language),turns=saved.turns,loading=ownPending,turnCount=turns.length;
  function cancel(){controller.current?.abort();controller.current=null;requestId.current='';setOwnPending(false);showStream('');}
  function clearUnsentProjects(){
    for(const path of ['/','/embed'])try{
      const key=recoveryKey('project',path),raw=window.sessionStorage.getItem(key);
      if(raw && JSON.parse(raw).value?.delivery?.receipt?.state!=='accepted')window.sessionStorage.removeItem(key);
    }catch{/* Leave unrelated or unreadable storage alone. */}
  }
  function apply(next:ChatMemory|null){
    if(!active.current)return;
    if(current.current?.id && current.current.id!==next?.id)clearUnsentProjects();
    if(current.current?.id!==next?.id || (requestId.current && next?.pendingId!==requestId.current)){cancel();setError('');}
    current.current=next;render(next);draft.current=next?.value.question??'';showQuestion(draft.current);
    clearTimeout(timer.current);
    if(next)timer.current=setTimeout(refresh,Math.max(1,next.lastSubmittedAt+CHAT_MEMORY_TTL+1-Date.now()));
  }
  function refresh(){const hadStored=store.current.getItem(CHAT_MEMORY_KEY);const next=readChatMemory(store.current);if(hadStored&&!next)clearUnsentProjects();apply(next);}
  function persist(next:ChatMemory|null){writeChatMemory(store.current,next);apply(next);}
  async function locked<T>(fn:()=>T):Promise<T>{
    // Coordinate read-modify-write and resets between same-profile tabs.
    if(navigator.locks)return navigator.locks.request(CHAT_MEMORY_KEY,fn);
    return fn();
  }
  useEffect(()=>{
    active.current=true;const fallback=new Map<string,string>();
    try{const s=window.localStorage;const probe=CHAT_MEMORY_KEY+':probe';s.setItem(probe,'1');s.removeItem(probe);store.current=s;}
    catch{store.current={getItem:k=>fallback.get(k)??null,setItem:(k,v)=>{fallback.set(k,v)},removeItem:k=>{fallback.delete(k)}};}
    // Legacy timestamps included typing and replies and cannot establish activity.
    for(const path of ['/','/embed'])try{window.sessionStorage.removeItem(recoveryKey('chat',path))}catch{}
    // Hydrate browser-only storage after SSR; this is not a derived render state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();setReady(true);
    const changed=(e:StorageEvent)=>{if(e.key===CHAT_MEMORY_KEY||e.key===null)refresh();};
    const visible=()=>{if(document.visibilityState==='visible')refresh();};
    window.addEventListener('storage',changed);window.addEventListener('pageshow',refresh);document.addEventListener('visibilitychange',visible);
    return()=>{active.current=false;controller.current?.abort();clearTimeout(timer.current);window.removeEventListener('storage',changed);window.removeEventListener('pageshow',refresh);document.removeEventListener('visibilitychange',visible);};
  // The subscription belongs to this mounted chat, not its UI language.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  function setQuestion(value:string){
    draft.current=value;showQuestion(value);const id=current.current?.id;
    void locked(()=>{const latest=readChatMemory(store.current);if(latest&&latest.id===id)persist({...latest,value:{...latest.value,question:value}});else if(id)apply(latest);});
  }
  function clearConversation(){cancel();clearUnsentProjects();setError('');setClearing(true);draft.current='';showQuestion('');void locked(()=>persist(null)).finally(()=>setClearing(false));transcript.current?.scrollTo(0,0);}
  useEffect(()=>{
    const log=transcript.current;if(!log)return;
    const latest=!loading&&!error&&log.dataset.readLatest==='start'?log.querySelector('[role=log] article:last-child'):null;
    if(latest)log.scrollTop+=latest.getBoundingClientRect().top-log.getBoundingClientRect().top-12;
    else if(turnCount||loading||error)log.scrollTop=log.scrollHeight;
  },[turnCount,loading,error,streamingAnswer]);
  async function submit(value?:string,replyLanguage:'de'|'en'=language){
    const message=(value??draft.current).trim();
    if(!ready||clearing||!message||ownPending||submitting.current||message.length>MAX_MESSAGE_LENGTH)return;
    submitting.current=true;
    const id=crypto.randomUUID();
    const state=await locked(()=>{
      const latest=readChatMemory(store.current),previous=latest?.value??empty(replyLanguage);
      const next:ChatMemory={version:2,id:latest?.id??crypto.randomUUID(),lastSubmittedAt:Date.now(),pendingId:id,value:{...previous,question:'',pending:message,uiLanguage:replyLanguage,preferredLanguage:previous.uiLanguage===replyLanguage?previous.preferredLanguage:undefined}};
      persist(next);return next;
    });
    submitting.current=false;
    if(!active.current)return;
    cancel();requestId.current=id;const abort=new AbortController();controller.current=abort;setOwnPending(true);setError('');
    const update=(fn:(m:ChatMemory)=>ChatMemory)=>locked(()=>{
      if(requestId.current!==id)return false;
      const latest=readChatMemory(store.current);
      if(latest?.id!==state.id||latest.pendingId!==id){apply(latest);return false;}
      persist(fn(latest));return true;
    });
    try{
      const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','Accept-Language':replyLanguage,Accept:'application/x-ndjson'},signal:AbortSignal.any([abort.signal,AbortSignal.timeout(60000)]),body:JSON.stringify({message,topic:state.value.turns.at(-1)?.topic,preferredLanguage:state.value.preferredLanguage,visitorName:state.value.visitorName,
        history:state.value.turns.slice(-MAX_HISTORY_MESSAGES/2).flatMap((turn):ChatMessage[]=>[{role:'user',content:turn.question},{role:'assistant',content:turn.answer.slice(0,4000)}])})});
      let data;
      if(response.headers.get('content-type')?.includes('application/x-ndjson')&&response.body){
        const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
        while(true){const {value,done}=await reader.read();buffer+=decoder.decode(value,{stream:!done});let newline;
          while((newline=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,newline);buffer=buffer.slice(newline+1);if(!line.trim())continue;const event=JSON.parse(line);
            if(requestId.current!==id){await reader.cancel();return;}
            const latest=readChatMemory(store.current);
            if(latest?.id!==state.id||latest.pendingId!==id||requestId.current!==id){await reader.cancel();apply(latest);return;}
            if(event.type==='text')showStream(event.text);
            if(event.type==='done'){if(event.status>=400)throw Error(event.data.error);data=event.data;}
            if(event.type==='error')throw Error(event.message);
          }if(done)break;
        }
      }else data=await response.json();
      if(!response.ok)throw Error(data?.error||'Die Anfrage konnte nicht verarbeitet werden.');
      if(typeof data?.answer!=='string'||!data.answer.trim())throw Error('Die Antwort war leer. Bitte versuche es erneut.');
      const sources:Source[]=Array.isArray(data.sources)?data.sources.filter((s:Source)=>s&&typeof s.title==='string'&&safeSourceUrl(s.url)):[];
      await update(previous=>({...previous,pendingId:'',value:{...previous.value,pending:'',visitorName:typeof data.visitorName==='string'&&data.visitorName.length<=80?data.visitorName:previous.value.visitorName,
        preferredLanguage:['de','en'].includes(data.preferredLanguage)?data.preferredLanguage:previous.value.preferredLanguage,
        turns:[...previous.value.turns,{question:message,answer:data.answer,sources,suggestions:Array.isArray(data.suggestions)?data.suggestions.filter((s:unknown)=>typeof s==='string'&&s.length>0&&s.length<80).slice(0,4):[],limited:data.limited===true,topic:typeof data.topic==='string'?data.topic:undefined,draft:data.mode==='draft',recipient:typeof data.recipient==='string'&&/^[\w.+-]+@forju\.at$/i.test(data.recipient)?data.recipient:undefined,answeredAt:Date.now()}].slice(-30)}}));
    }catch(err){
      if(requestId.current!==id)return;
      const accepted=await update(previous=>({...previous,pendingId:'',value:{...previous.value,pending:'',question:previous.value.question||message}}));
      if(accepted)setError(err instanceof Error?err.message:'Die Anfrage konnte nicht verarbeitet werden.');
    }finally{if(requestId.current===id)cancel();}
  }
  return {ready:ready&&!clearing,question,setQuestion,submittedQuestion:saved.pending,turns,transcript,loading,error,streamingAnswer,
    latestSources:!loading&&!error?(turns.at(-1)?.sources??[]):[],submit,conversationId:memory?.id??'empty',clearConversation,
    showProjectAction:!saved.pending&&!loading&&!error&&!!turns.length&&offersProjectAction(turns.at(-1)!.question)};
}
