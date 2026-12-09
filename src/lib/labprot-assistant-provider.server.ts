import process from "node:process";

// Per-instance throttle is a best-effort safeguard, NOT a global quota.
// The owner must configure hard provider-side spending/rate limits before enabling.
const recent=new Map<string,{since:number;count:number}>();
function admit(userId:string){
 const now=Date.now();
 for(const [id,x] of recent){if(now-x.since>=60000)recent.delete(id);}
 if(!recent.has(userId)&&recent.size>=1000)return false;
 const r=recent.get(userId)??{since:now,count:0};
 if(r.count>=4)return false;
 r.count++;recent.set(userId,r);return true;
}
export async function explainWithProvider(userId:string,label:string,guide:string):Promise<string|null>{
 if(process.env.LABPRO_AI_ENABLED!=="true"||!admit(userId))return null;
 const providers=[
  {url:"https://api.groq.com/openai/v1/chat/completions",key:process.env.LABPRO_GROQ_API_KEY,model:process.env.LABPRO_GROQ_MODEL},
  {url:"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",key:process.env.LABPRO_GEMINI_API_KEY,model:process.env.LABPRO_GEMINI_MODEL},
  {url:"https://openrouter.ai/api/v1/chat/completions",key:process.env.LABPRO_OPENROUTER_API_KEY,model:process.env.LABPRO_OPENROUTER_MODEL}
 ];
 for(const p of providers){
  if(!p.key||!p.model)continue;
  try{
   const res=await fetch(p.url,{method:"POST",headers:{"Authorization":"Bearer "+p.key,"Content-Type":"application/json"},signal:AbortSignal.timeout(5000),body:JSON.stringify({
    model:p.model,max_tokens:500,temperature:0.2,
    messages:[{role:"system",content:"Você é o assistente de uso do LabProt, em português brasileiro. Reformule o guia fornecido de modo claro, em passos curtos. Use exclusivamente as informações do guia, não invente recursos, dados, permissões, URLs ou ações, nem ofereça aconselhamento clínico. Não solicite dados pessoais."},{role:"user",content:label+"\n"+guide}]
   })});
   if(!res.ok)continue;
   const json=await res.json();
   const reply=json?.choices?.[0]?.message?.content;
   if(typeof reply==="string"&&reply.trim()&&reply.length<=4000)return reply.trim();
  }catch{/* No request payload, keys or provider response are logged. Try next. */}
 }
 return null;
}
