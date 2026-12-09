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
 {name:"groq",url:"https://api.groq.com/openai/v1/chat/completions",key:process.env.LABPRO_GROQ_API_KEY?.trim(),model:process.env.LABPRO_GROQ_MODEL||"openai/gpt-oss-20b"},
 {name:"gemini",url:"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",key:process.env.LABPRO_GEMINI_API_KEY?.trim(),model:process.env.LABPRO_GEMINI_MODEL?.trim()||"gemini-3.5-flash-lite"},
 {name:"openrouter",url:"https://openrouter.ai/api/v1/chat/completions",key:process.env.LABPRO_OPENROUTER_API_KEY?.trim(),model:process.env.LABPRO_OPENROUTER_MODEL||"openrouter/free"}
 ];
}
export function providerConfiguration(){
 return {enabled:process.env.LABPRO_AI_ENABLED==="true",providers:providers().map(p=>({name:p.name,model:p.model,configured:!!p.key}))};
}
type Failure="not_configured"|"auth"|"quota"|"model"|"request"|"upstream"|"timeout"|"network"|"invalid_response"|"limited";
type Attempt={status:"ok";reply:{answer:string;target:string|null};provider:string;model:string;elapsedMs:number}|{status:Failure;provider:string;model:string;elapsedMs:number;httpStatus?:number};
export function classifyHttp(code:number):Failure {
 if(code===401||code===403)return "auth";
 if(code===402||code===429)return "quota";
 if(code===404)return "model";
 if(code===400||code===422)return "request";
 return "upstream";
}
async function callProvider(p:Provider,system:string,turns:Turn[],timeout:number):Promise<Attempt>{
 const start=Date.now();
 const base=()=>({provider:p.name,model:p.model,elapsedMs:Date.now()-start});
 if(!p.key)return {status:"not_configured",...base()};
 const signal=AbortSignal.timeout(timeout);
 let response:Response;
 try{
  response=await fetch(p.url,{method:"POST",headers:{Authorization:"Bearer "+p.key,"Content-Type":"application/json"},signal,body:JSON.stringify({
   model:p.model,temperature:0.3,
   ...(p.name==="groq"?{max_completion_tokens:2000}:{max_tokens:2000}),
   messages:[{role:"system",content:system},...turns],
   ...(p.name==="groq"&&p.model.startsWith("openai/gpt-oss-")?{reasoning_effort:"low",response_format:{type:"json_object"}}:{}),
   ...(p.name==="gemini"&&p.model.startsWith("gemini-3")?{reasoning_effort:"low",response_format:{type:"json_object"}}:{}),
   ...(p.name==="openrouter"?{provider:{data_collection:"deny"}}:{})
  })});
 }catch{return {status:signal.aborted?"timeout":"network",...base()};}
 if(!response.ok)return {status:classifyHttp(response.status),httpStatus:response.status,...base()};
 try{
  const json=await response.json();
  if(json?.error||json?.choices?.[0]?.finish_reason==="length")return {status:"invalid_response",...base()};
  const reply=json?.choices?.[0]?.message?.content;
  if(typeof reply!=="string"||!reply.trim()||reply.length>12000)return {status:"invalid_response",...base()};
  const raw=reply.replace(/^\s*```(?:json)?\s*/i,"").replace(/\s*```\s*$/,"");
  const parsed=z.object({answer:z.string().trim().min(1).max(4000),target:z.string().max(80).nullable()}).parse(JSON.parse(raw));
  if(containsSensitiveText(parsed.answer))return {status:"invalid_response",...base()};
  return {status:"ok",reply:parsed,...base()};
 }catch{return {status:signal.aborted?"timeout":"invalid_response",...base()};}
}
export async function converse(userId:string,system:string,turns:Turn[]){
 const config=providerConfiguration();
 if(!config.enabled||!config.providers.some(p=>p.configured))return {status:"unconfigured" as const};
 if(!admit(userId))return {status:"limited" as const};
 const deadline=Date.now()+30000;
 for(const p of providers()){
  if(!p.key)continue;
  const timeout=Math.min(12000,deadline-Date.now());if(timeout<=0)break;
  const result=await callProvider(p,system,turns,timeout);
  if(result.status==="ok")return result;
 }
 return {status:"unavailable" as const};
}
// Explicit DEV-only test; never sends free text or patient data, never returns credentials.
export async function testProvider(userId:string,name:Provider["name"]){
 const p=providers().find(item=>item.name===name)!;
 if(!admit(userId))return {status:"limited" as const,provider:p.name,model:p.model,elapsedMs:0};
 const result=await callProvider(p,'Responda somente um JSON válido, com answer igual a "Conexão confirmada" e target igual a null.',[{role:"user",content:"Teste técnico fictício de conectividade."}],12000);
 if(result.status==="ok"){
  const {reply,...meta}=result;
  return reply.target===null&&reply.answer.length>0?meta:{...meta,status:"invalid_response" as const};
 }
 return result;
}
