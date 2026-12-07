import {useEffect,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {toast} from "sonner";
type Ticket={id:string;requester_id:string;subject:string;status:string;created_at:string};
type Message={id:string;sender_id:string;body:string;created_at:string};
export function SupportChat({userId,mode}:{userId:string;mode:"dev"|"requester"}){
 const db=supabase as any,qc=useQueryClient();
 const [subject,setSubject]=useState(""),[body,setBody]=useState(""),[ticket,setTicket]=useState(""),[busy,setBusy]=useState(false);
 const tk=["support-tickets",userId,mode],mk=["support-messages",userId,ticket];
 const tickets=useQuery({queryKey:tk,queryFn:async()=>{const {data,error}=await db.from("labpro_support_tickets").select("id,requester_id,subject,status,created_at").order("created_at",{ascending:false}).limit(100);if(error)throw error;return data as Ticket[];},refetchInterval:5000,retry:false});
 const messages=useQuery({queryKey:mk,enabled:!!ticket,queryFn:async()=>{const {data,error}=await db.from("labpro_support_messages").select("id,sender_id,body,created_at").eq("ticket_id",ticket).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100);if(error)throw error;return (data as Message[]).reverse();},refetchInterval:5000,retry:false});
 useEffect(()=>{
  const channel=supabase.channel("labpro-support-"+userId+"-"+mode).on("postgres_changes",{event:"INSERT",schema:"public",table:"labpro_support_tickets"},()=>void qc.invalidateQueries({queryKey:["support-tickets",userId,mode]})).on("postgres_changes",{event:"UPDATE",schema:"public",table:"labpro_support_tickets"},()=>void qc.invalidateQueries({queryKey:["support-tickets",userId,mode]})).on("postgres_changes",{event:"INSERT",schema:"public",table:"labpro_support_messages"},()=>void qc.invalidateQueries({queryKey:["support-messages",userId]})).subscribe();
  return ()=>{void supabase.removeChannel(channel);};
 },[userId,mode,qc]);
 const current=tickets.data?.find(t=>t.id===ticket);
 async function act(action:"create"|"send"|"close"){
  if(busy)return;setBusy(true);
  try{
   if(action==="create"){const {data,error}=await db.from("labpro_support_tickets").insert({subject:subject.trim()}).select("id").single();if(error)throw new Error(error.message);setTicket(data.id);setSubject("");}
   if(action==="send"){const {error}=await db.from("labpro_support_messages").insert({ticket_id:ticket,body:body.trim()});if(error)throw new Error(error.message);setBody("");}
   if(action==="close"){const {data,error}=await db.from("labpro_support_tickets").update({status:"closed"}).eq("id",ticket).select("id").single();if(error||!data)throw new Error(error?.message??"Chamado não encontrado.");}
   void qc.invalidateQueries({queryKey:tk});void qc.invalidateQueries({queryKey:mk});
  }catch(e){toast.error(e instanceof Error?e.message:"Operação não concluída.");}finally{setBusy(false);}
 }
 return <Card><CardHeader><CardTitle>{mode==="dev"?"Central de suporte DEV":"Suporte técnico"}</CardTitle></CardHeader><CardContent className="space-y-4">
 <p className="text-sm text-muted-foreground">Conversa privada com o suporte. Não envie senhas, documentos, nomes de pacientes ou dados de saúde.</p>
 {mode==="requester"&&<form className="flex gap-2" onSubmit={e=>{e.preventDefault();void act("create");}}><Input aria-label="Assunto do chamado" placeholder="Assunto do chamado" maxLength={150} value={subject} onChange={e=>setSubject(e.target.value)}/><Button disabled={busy||!subject.trim()}>Abrir chamado</Button></form>}
 <div className="grid gap-3 md:grid-cols-[minmax(170px,1fr)_2fr]"><div className="space-y-2">{tickets.isError?<p>Falha ao carregar chamados.</p>:tickets.isPending?<p>Carregando…</p>:!tickets.data?.length?<p>Nenhum chamado.</p>:tickets.data.map(t=><button type="button" key={t.id} onClick={()=>{setTicket(t.id);setBody("");}} className={"w-full rounded-lg border p-3 text-left "+(ticket===t.id?"border-primary":"")}><strong>{t.subject}</strong><p className="text-xs">{t.status==="open"?"Aberto":"Resolvido"} · {new Date(t.created_at).toLocaleDateString("pt-BR")}</p>{mode==="dev"&&<p className="break-all text-xs text-muted-foreground">Usuário: {t.requester_id}</p>}</button>)}</div>
 <div className="space-y-3 rounded-lg border p-3">{!current?<p>Selecione um chamado.</p>:<><div className="flex items-center justify-between gap-2"><strong>{current.subject}</strong>{mode==="dev"&&current.status==="open"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void act("close")}>Resolver</Button>}</div><div className="max-h-[420px] min-h-[160px] space-y-2 overflow-y-auto">{messages.isError?<p>Falha ao carregar mensagens.</p>:messages.isPending?<p>Carregando…</p>:messages.data?.map(m=><div key={m.id} className={"max-w-[85%] whitespace-pre-wrap break-words rounded-xl p-3 text-sm "+(m.sender_id===userId?"ml-auto bg-primary text-primary-foreground":"bg-muted")}><p>{m.body}</p><p className="mt-1 text-xs opacity-70">{new Date(m.created_at).toLocaleString("pt-BR")}</p></div>)}</div>{current.status==="open"?<form className="space-y-2" onSubmit={e=>{e.preventDefault();void act("send");}}><textarea aria-label="Mensagem" className="w-full rounded-md border bg-background p-2" rows={3} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)}/><Button disabled={busy||!body.trim()}>Enviar mensagem</Button></form>:<p>Chamado resolvido.</p>}</>}</div></div>
 </CardContent></Card>;
}
