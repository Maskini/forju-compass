import {z} from 'zod';
import {chatRecoverySchema, type StorageLike} from './tab-recovery';
export const CHAT_MEMORY_KEY='forju-compass:chat:v2';
export const CHAT_MEMORY_TTL=30*60*1000;
export const chatMemorySchema=z.object({version:z.literal(2),id:z.uuid(),lastSubmittedAt:z.number().int().nonnegative(),pendingId:z.string().max(80),value:chatRecoverySchema});
export type ChatMemory=z.infer<typeof chatMemorySchema>;
export function readChatMemory(storage:StorageLike,now=Date.now()):ChatMemory|null {
  try {
    const raw=storage.getItem(CHAT_MEMORY_KEY);if(!raw)return null;
    if(raw.length>400_000)throw Error('Too large');
    const memory=chatMemorySchema.parse(JSON.parse(raw));
    // Inclusive at 30:00. Reads and response chunks never renew activity.
    if(memory.lastSubmittedAt>now || now-memory.lastSubmittedAt>CHAT_MEMORY_TTL)throw Error('Expired');
    return memory;
  }catch{try{storage.removeItem(CHAT_MEMORY_KEY)}catch{}return null;}
}
export function writeChatMemory(storage:StorageLike,memory:ChatMemory|null) {
  if(!memory){storage.removeItem(CHAT_MEMORY_KEY);return;}
  const raw=JSON.stringify(chatMemorySchema.parse(memory));
  if(raw.length>400_000)throw Error('Conversation too large');
  storage.setItem(CHAT_MEMORY_KEY,raw);
}
// Only submitted visitor wording qualifies. Funding keeps its existing route.
export function offersProjectAction(question:string):boolean {
  const q=question.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
  if(/\b(geld|finanz\w*|forder\w*|funding|funds|money|budget|grant\w*)\b/.test(q))return false;
  if(/\b(research (?:project )?idea|forschungsprojekt\w*|projektidee\w*|project idea\w*)\b/.test(q))return true;
  if(/\b(projekt\w*|projects?)\b/.test(q) && /\b(forju|welche|gibt|aktuell\w*|ansehen|anschauen|entdecken|browse|browsing|explore|what|which|offer\w*)\b/.test(q))return true;
  return /\b(our|my|unser\w*|mein\w*)\b.*\b(class|klasse|school|schule)\b.*\b(investigate|research|untersuchen|erforschen)\b/.test(q);
}
