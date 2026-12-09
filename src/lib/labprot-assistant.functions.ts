import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { guides, matchGuide } from "./labprot-assistant-guide.server";
import { explainWithProvider } from "./labprot-assistant-provider.server";

const requestSchema=z.object({
 portal:z.enum(["employee","admin","dev"]),
 page:z.string().max(80),
 question:z.string().trim().min(2).max(500),
 external:z.boolean(),
});
export const askLabProtAssistant=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((data:unknown)=>requestSchema.parse(data))
 .handler(async({data,context})=>{
  const db=context.supabase as any;
  const [access,profile,auth]=await Promise.all([
   db.from("labpro_access").select("access_role,approval_status,city_id").eq("user_id",context.userId).maybeSingle(),
   db.from("profiles").select("active,access_expires_at").eq("id",context.userId).maybeSingle(),
   context.supabase.auth.getUser(),
  ]);
  const user=auth.data.user, a=access.data, p=profile.data;
  if(access.error||profile.error||auth.error||!user||user.id!==context.userId||!user.email_confirmed_at||
     !a||a.approval_status!=="approved"||!p?.active||
     (p.access_expires_at&&new Date(p.access_expires_at).getTime()<=Date.now()))throw new Error("Acesso não autorizado.");
  const role=a.access_role;
  if(role!=="employee"&&role!=="admin"&&role!=="dev")throw new Error("Acesso não autorizado.");
  if(role==="dev"&&context.claims.aal!=="aal2")throw new Error("Verificação em duas etapas necessária.");
  if(data.portal!==role&&!(role==="dev"&&data.portal==="admin"))throw new Error("Portal não autorizado.");
  let ready=false;
  if(role==="employee"||role==="dev"){
   const result=await db.rpc("labpro_portal_ready");
   ready=!result.error&&result.data===true;
  }
  if((data.portal==="employee"&&(!ready||!a.city_id))||(role==="dev"&&data.portal==="admin"&&!ready))throw new Error("Portal indisponível.");
  let canSeeUsers=false;
  if(data.portal==="admin"){
   const {data:has,error}=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
   canSeeUsers=!error&&has===true;
  }
  const list=guides(data.portal,ready,canSeeUsers);
  const page=list.some(x=>x.id===data.page)?data.page:"";
  // Reject common personal identifiers before doing any matching or external request.
  if(/\d{3}[.\s-]?\d{3}[.\s-]?\d{3}[-\s]?\d{2}|\d{11,}|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/i.test(data.question)){
   return {answer:"Por segurança, não envie CPF, CNS, e-mail, datas de nascimento ou outros dados pessoais. Reformule a pergunta sem identificar ninguém.",target:null,label:null,mode:"guide" as const};
  }
  const item=matchGuide(data.question,page,list);
  const answer=item?.text??("Não encontrei uma orientação específica para essa pergunta. Posso explicar: "+list.map(x=>x.label).join(", ")+". Para outras dúvidas, procure a equipe responsável.");
  // No patient records, chat history, identity or city identifiers are ever sent to providers.
  // Only a matched public operating guide is sent, NOT the user's free-text question.
  // This prevents accidental disclosure of patient names or clinical information.
  const enhanced=data.external&&item?await explainWithProvider(context.userId,item.label,item.text):null;
  return {answer:enhanced??answer,target:item?.id??null,label:item?.label??null,mode:enhanced?"ai" as const:"guide" as const};
 });
