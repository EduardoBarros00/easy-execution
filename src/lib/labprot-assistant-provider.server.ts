import process from "node:process";
import { z } from "zod";
import { containsSensitiveText } from "./labprot-assistant-privacy";
type Turn={role:"user"|"assistant";content:string};
type Provider={name:"groq"|"gemini"|"openrouter";key:string|undefined;model:string;url:string};
const recent=new Map<string,{since:number;count:number}>();
let globalWindow={since:0,count:0};
function admit(id:string){
 const now=Date.now();
 for(const [key,x] of recent){if(now-x.since>=60000)recent.delete(key);}
 if(now-globalWindow.since>=60000)globalWindow={since:now,count:0};
 if(globalWindow.count>=60||(!recent.has(id)&&recent.size>=1000))return false;
 const r=recent.get(id)??{since:now,count:0};
 if(r.count>=6)return false;
 r.count++;globalWindow.count++;recent.set(id,r);return true;
}
function providers():Provider[]{
 return [
 {name:"groq",url:"https://api.groq.com/openai/v1/chat/completions",key:process.env.LABPRO_GROQ_API_KEY,model:process.env.LABPRO_GROQ_MODEL||"openai/gpt-oss-20b"},
 {name:"gemini",url:"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",key:process.env.LABPRO_GEMINI_API_KEY,model:process.env.LABPRO_GEMINI_MODEL||"gemini-2.5-flash"},
 {name:"openrouter",url:"https://openrouter.ai/api/v1/chat/completions",key:process.env.LABPRO_OPENROUTER_API_KEY,model:process.env.LABPRO_OPENROUTER_MODEL||"openrouter/free"}
 ];
}
export function providerConfiguration(){
 return {enabled:process.env.LABPRO_AI_ENABLED==="true",providers:providers().map(p=>({name:p.name,model:p.model,configured:!!p.key}))};
}
export async function converse(userId:string,system:string,turns:Turn[]){
 const config=providerConfiguration();
 if(!config.enabled||!config.providers.some(p=>p.configured))return {status:"unconfigured" as const};
 if(!admit(userId))return {status:"limited" as const};
 const deadline=Date.now()+24000;
 for(const p of providers()){
  if(!p.key)continue;
  const timeout=Math.min(8000,deadline-Date.now());if(timeout<=0)break;
  try{
   const res=await fetch(p.url,{method:"POST",headers:{Authorization:"Bearer "+p.key,"Content-Type":"application/json"},signal:AbortSignal.timeout(timeout),body:JSON.stringify({
    model:p.model,temperature:0.3,max_tokens:1000,
    messages:[{role:"system",content:system},...turns],
    ...(p.name==="openrouter"?{provider:{data_collection:"deny"}}:{})
   })});
   if(!res.ok)continue;
   const json=await res.json();
   const reply=json?.choices?.[0]?.message?.content;
   if(typeof reply!=="string"||!reply.trim()||reply.length>12000)continue;
   const raw=reply.replace(/^\s*```(?:json)?\s*/i,"").replace(/\s*```\s*$/,"");
   const parsed=z.object({answer:z.string().trim().min(1).max(4000),target:z.string().max(80).nullable()}).parse(JSON.parse(raw));
   if(containsSensitiveText(parsed.answer))continue;
   return {status:"ok" as const,reply:parsed,provider:p.name,model:p.model};
  }catch{/* Never log prompts, secrets, or provider payloads. */}
 }
 return {status:"unavailable" as const};
}
