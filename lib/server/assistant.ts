import "server-only";
import OpenAI from "openai";
import {mkdirSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {knowledgeCatalog} from "@/lib/knowledge";
import {assistantRequest,evidencePack,parseAssistantAnswer,validatedPartialAnswer,MODEL,type AssistantInput,type AssistantReply} from "@/lib/assistant";
import {openAssistantBudget,reservationMicros} from "./assistant-budget.mjs";
import {openPersistentBudget} from "./persistent-budget.mjs";

export type AssistantResult = {reply:AssistantReply|null;status:string};
let budget:ReturnType<typeof openAssistantBudget>|ReturnType<typeof openPersistentBudget>|undefined;
let cooldownUntil=0;
let lastResult:{status:string;at:number}|undefined;
function ledger(){
  if(!budget){
    if(process.env.COMPASS_BUDGET_STORE==='supabase'){
      budget=openPersistentBudget({url:process.env.SUPABASE_URL||'',key:process.env.SUPABASE_SECRET_KEY||''});return budget;
    }
    if(process.env.COMPASS_BUDGET_STORE && process.env.COMPASS_BUDGET_STORE!=='sqlite')throw Error('Unknown budget store');
    const path=resolve(/* turbopackIgnore: true */ process.cwd(),process.env.COMPASS_QUOTA_DB||"work/ai-quota.sqlite");
    mkdirSync(dirname(path),{recursive:true,mode:0o700});budget=openAssistantBudget(path);
  }
  return budget;
}
export function assistantAvailability(){
  const result=(state:string)=>({state,providerVerified:lastResult?.status==="openai"&&Date.now()-lastResult.at<15*60*1000});
  if(process.env.COMPASS_LOCAL_ONLY!=="false")return result("local");
  if(!process.env.OPENAI_API_KEY)return result("missing-key");
  if((process.env.OPENAI_CHAT_MODEL||MODEL)!==MODEL)return result("unpriced-model");
  const cap=Number(process.env.COMPASS_AI_DAILY_BUDGET_USD??"0.25");
  if(!Number.isFinite(cap)||cap<=0||cap>10)return result("budget-configuration");
  try{
    const body=assistantRequest({message:"Hello",history:[]},"en",evidencePack(knowledgeCatalog,"en"));
    if(!body)return result("context-limit");
    if(ledger().snapshot().usedMicros+reservationMicros(Buffer.byteLength(JSON.stringify(body)),body.max_output_tokens)>Math.floor(cap*1e6))return result("budget-limit");
  }catch{return result("budget-unavailable")}
  if(Date.now()<cooldownUntil)return result("provider-unavailable");
  if(lastResult&&lastResult.status!=="openai"&&Date.now()-lastResult.at<5*60*1000&&["provider-unavailable","invalid-evidence","incomplete","budget-unavailable"].includes(lastResult.status))return result(lastResult.status);
  return result(lastResult?.status==="openai"?"available":"not-verified");
}

export async function answerWithAssistant(input:AssistantInput,lang:"de"|"en",onText?:(text:string)=>void,signal?:AbortSignal):Promise<AssistantResult>{
  const started=Date.now();
  const finish=(status:string,reply:AssistantReply|null=null):AssistantResult=>{
    lastResult={status,at:Date.now()};
    // Operational outcome only: no content, name, IP, key or raw provider error.
    if(status!=="local")console.info("[compass-assistant]",JSON.stringify({status,ms:Date.now()-started}));
    return {reply,status};
  };
  const fallback=(status:string)=>finish(status);
  if(process.env.COMPASS_LOCAL_ONLY!=="false")return fallback("local");
  if(!process.env.OPENAI_API_KEY)return fallback("missing-key");
  if((process.env.OPENAI_CHAT_MODEL||MODEL)!==MODEL)return fallback("unpriced-model");
  if(Date.now()<cooldownUntil)return fallback("cooldown");
  const evidence=evidencePack(knowledgeCatalog,lang);
  const body=assistantRequest(input,lang,evidence);
  if(!body)return fallback("context-limit");
  let ticket:Awaited<ReturnType<ReturnType<typeof ledger>["reserve"]>>;
  try{
    const cap=Number(process.env.COMPASS_AI_DAILY_BUDGET_USD??"0.25");
    if(!Number.isFinite(cap)||cap<=0||cap>10)return fallback("budget-configuration");
    ticket=await ledger().reserve(reservationMicros(Buffer.byteLength(JSON.stringify(body)),body.max_output_tokens),Math.floor(cap*1e6));
    if(!ticket)return fallback("budget-limit");
  }catch{return fallback("budget-unavailable")}
  try{
    const client=new OpenAI({apiKey:process.env.OPENAI_API_KEY,timeout:18000,maxRetries:0});
    // Exactly one provider call. No embeddings, hosted search, tools or mail access.
    let response;
    let raw='';
    if(onText){
      const stream=await client.responses.create({...body,stream:true},{signal});let emitted='';
      for await(const event of stream){
        if(event.type==='response.output_text.delta'){
          raw+=event.delta;
          const text=validatedPartialAnswer(raw,evidence,lang);
          if(text&&text!==emitted){emitted=text;onText(text);}
        }
        if(event.type==='response.completed')response=event.response;
      }
      if(!response)return fallback('incomplete');
    }else response=await client.responses.create(body,{signal});
    // Reconcile even a rejected/incomplete answer: those tokens were processed.
    // No usable receipt or a failed settlement leaves the full hold in place.
    try{if(!response.service_tier||response.service_tier==="default")await ledger().settle(ticket,response.usage)}catch{console.warn("[compass-assistant]","usage-settlement-failed")}
    const output=raw||response.output_text;
    if(response.status!=="completed"||!output?.trim())return fallback("incomplete");
    const reply=parseAssistantAnswer(output,evidence);
    return reply?finish("openai",reply):fallback("invalid-evidence");
  }catch(error){
    const status=(error as {status?:number})?.status;
    if(status===401||status===403||status===429)cooldownUntil=Date.now()+5*60*1000;
    // Logs contain neither questions, history, source text, raw errors nor keys.
    console.warn("[compass-assistant]",status===401?"invalid-key":status===429?"provider-limit":status===403?"access-denied":"provider-unavailable");
    return fallback(status===401?"invalid-key":status===429?"provider-limit":status===403?"access-denied":"provider-unavailable");
  }
}
