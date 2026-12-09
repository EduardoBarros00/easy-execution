import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Headset,MessageCircle,Send,Search,ArrowLeft,Plus,Check,LockKeyhole,RefreshCw,UserRound,Minus} from "lucide-react";
import {toast} from "sonner";
import {SupportHours} from "@/components/support-hours";

type Ticket={id:string;requester_id:string;subject:string;status:string;created_at:string;intake_batch_id:string|null};
type Message={id:string;sender_id:string;body:string;created_at:string};
type Account={user_id:string;full_name:string|null;email:string};
const date=(v:string)=>new Date(v).toLocaleDateString("pt-BR");
const time=(v:string)=>new Date(v).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
const norm=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
export function SupportChat({userId,mode,compact=false,visible=true,onMinimize,requestedTicket}:{userId:string;mode:"dev"|"requester";compact?:boolean;visible?:boolean;onMinimize?:()=>void;requestedTicket?:{id:string;request:number}|null}){
 const db=supabase as any,qc=useQueryClient();
 const [ticket,setTicket]=useState(""),[newChat,setNewChat]=useState(false),[mobileChat,setMobileChat]=useState(mode==="requester");
 const [drafts,setDrafts]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[search,setSearch]=useState(""),[status,setStatus]=useState<"all"|"open"|"closed">("all");
 const [limit,setLimit]=useState(100),[ticketLimit,setTicketLimit]=useState(100),[connection,setConnection]=useState("connecting"),[failure,setFailure]=useState("");
 const lock=useRef(false),scroll=useRef<HTMLDivElement>(null),nearBottom=useRef(true),lastTicket=useRef("");
 const tk=["support-tickets",userId,mode],mk=["support-messages",userId,ticket];
 const requestedId=mode==="requester"?requestedTicket?.id??"":"";
 const ticketKey=[...tk,ticketLimit,requestedId];
 const handled=useRef(0);
 const tickets=useQuery({queryKey:ticketKey,enabled:visible,queryFn:async({signal})=>{
  let query=db.from("labpro_support_tickets").select("id,requester_id,subject,status,created_at,intake_batch_id");
  if(mode==="requester")query=query.eq("requester_id",userId);
  const {data,error}=await query.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(ticketLimit).abortSignal(signal);
  if(error)throw new Error(error.message);const list=(data??[]) as Ticket[];
  if(requestedId&&!list.some(t=>t.id===requestedId)){const {data:extra,error:extraError}=await db.from("labpro_support_tickets").select("id,requester_id,subject,status,created_at,intake_batch_id").eq("requester_id",userId).eq("id",requestedId).maybeSingle().abortSignal(signal);if(extraError)throw Error("Chamado indisponível");if(extra)list.unshift(extra as Ticket);}
  return list;
 },refetchInterval:visible?(connection==="live"?60000:15000):false,staleTime:0,retry:false,gcTime:0});
 const rows=tickets.isError?[]:tickets.data??[];
 const accounts=useQuery({queryKey:["support-owner-accounts",userId],enabled:mode==="dev"&&visible,queryFn:async()=>{
  const {data,error}=await db.rpc("labpro_owner_accounts");if(error)throw new Error(error.message);return data as Account[];
 },retry:false,gcTime:0});
 const nameFor=(t:Ticket)=>mode==="requester"?"Suporte LabProt":accounts.data?.find(a=>a.user_id===t.requester_id)?.full_name||"Usuário "+t.requester_id.slice(0,8);
 const current=rows.find(t=>t.id===ticket);
 const messages=useQuery({queryKey:[...mk,limit],enabled:visible&&!!ticket&&!!current,queryFn:async({signal})=>{
  const {data,error}=await db.from("labpro_support_messages").select("id,sender_id,body,created_at").eq("ticket_id",ticket).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit).abortSignal(signal);
  if(error)throw new Error(error.message);return (data as Message[]).reverse();
 },refetchInterval:visible?(connection==="live"?60000:15000):false,staleTime:0,retry:false,gcTime:0});
 const thread=messages.isError?[]:messages.data??[];
 const draftKey=ticket||"new",body=drafts[draftKey]??"";
 const updateBody=(v:string)=>setDrafts(old=>({...old,[draftKey]:v}));
 useEffect(()=>{if(mode!=="requester"||!requestedTicket||handled.current===requestedTicket.request||busy||lock.current)return;handled.current=requestedTicket.request;setTicket(requestedTicket.id);setNewChat(false);setMobileChat(true);setLimit(100);setFailure("");nearBottom.current=true;void qc.invalidateQueries({queryKey:["support-tickets",userId,mode]});},[mode,requestedTicket,busy,qc,userId]);
 useEffect(()=>{
  if(mode!=="requester"||requestedTicket||ticket||newChat||tickets.isPending||tickets.isError||!tickets.data)return;
  const latest=tickets.data.find(t=>t.status==="open")??tickets.data[0];
  if(latest)setTicket(latest.id);
  else setNewChat(true);
 },[mode,ticket,newChat,tickets.data,tickets.isPending,tickets.isError,requestedTicket]);
 useEffect(()=>{
  if(!visible){setConnection("connecting");return;}
  const channel=supabase.channel("labpro-support-"+userId+"-"+mode)
   .on("postgres_changes",{event:"INSERT",schema:"public",table:"labpro_support_tickets"},()=>void qc.invalidateQueries({queryKey:["support-tickets",userId,mode]}))
   .on("postgres_changes",{event:"UPDATE",schema:"public",table:"labpro_support_tickets"},()=>void qc.invalidateQueries({queryKey:["support-tickets",userId,mode]}))
   .on("postgres_changes",{event:"INSERT",schema:"public",table:"labpro_support_messages"},()=>void qc.invalidateQueries({queryKey:["support-messages",userId]}))
   .subscribe(s=>{setConnection(s==="SUBSCRIBED"?"live":"poll");if(s==="SUBSCRIBED"){void qc.invalidateQueries({queryKey:["support-tickets",userId,mode]});void qc.invalidateQueries({queryKey:["support-messages",userId]});}});
  return ()=>{void supabase.removeChannel(channel);};
 },[userId,mode,qc,visible]);
 const acknowledged=useRef("");
 const incomingIds=thread.filter(m=>m.sender_id!==userId).map(m=>m.id);
 const signature=ticket+":"+incomingIds.join(",");
 useEffect(()=>{
  if(mode!=="requester"||!visible||!mobileChat||!ticket||messages.isError||messages.isPending||!incomingIds.length||acknowledged.current===signature)return;
  let active=true;
  void db.rpc("labpro_support_mark_seen",{target_ticket:ticket,message_ids:incomingIds}).then(({error}:{error:unknown})=>{if(!error&&active){acknowledged.current=signature;void qc.invalidateQueries({queryKey:["support-unread",userId]});}}).catch(()=>{});
  return ()=>{active=false;};
 },[mode,visible,mobileChat,ticket,signature,messages.data,messages.isError,messages.isPending,userId,qc]);
 const lastMessage=thread[thread.length-1]?.id;
 useEffect(()=>{
  const node=scroll.current;if(!node||!visible)return;
  if(lastTicket.current!==ticket){lastTicket.current=ticket;nearBottom.current=true;}
  if(nearBottom.current)node.scrollTop=node.scrollHeight;
 },[ticket,lastMessage,mobileChat,messages.isPending,visible]);
 function select(t:Ticket){if(lock.current)return;setTicket(t.id);setNewChat(false);setLimit(100);setMobileChat(true);setFailure("");nearBottom.current=true;}
 function start(){
  if(lock.current||tickets.isError||tickets.isPending)return;
  const open=rows.find(t=>t.status==="open"&&!t.intake_batch_id);
  if(open){select(open);return;}
  setTicket("");setNewChat(true);setMobileChat(true);setFailure("");setLimit(100);nearBottom.current=true;
 }
 async function refresh(){await qc.invalidateQueries({queryKey:tk});await qc.invalidateQueries({queryKey:["support-messages",userId]});}
 async function send(){
  const content=body.trim();
  if(lock.current||!content||content.length>4000||tickets.isError||tickets.isPending)return;
  if(ticket&&(!current||current.status!=="open"))return;
  if(!ticket&&(mode!=="requester"||!newChat))return;
  lock.current=true;setBusy(true);setFailure("");
  let target=ticket;
  try{
   if(!target){
    // Recheck open threads before creating a new one. A failed first message
    // remains in the composer of the newly created thread.
    const {data:existing,error:lookupError}=await db.from("labpro_support_tickets").select("id,requester_id,subject,status,created_at,intake_batch_id").eq("requester_id",userId).eq("status","open").is("intake_batch_id",null).order("created_at",{ascending:false}).limit(1);
    if(lookupError)throw new Error(lookupError.message);
    let opened:Ticket=existing?.[0];
    if(!opened){
     const {data,error}=await db.from("labpro_support_tickets").insert({subject:"Conversa com o suporte"}).select("id,requester_id,subject,status,created_at,intake_batch_id").single();
     if(error)throw new Error(error.message);opened=data as Ticket;
    }
    target=opened.id;
    qc.setQueryData<Ticket[]>(ticketKey,old=>[opened,...(old??[]).filter(t=>t.id!==opened.id)]);
    setTicket(target);setNewChat(false);
    const id=target;setDrafts(old=>({...old,new:"",[id]:content}));
   }
   const {data,error}=await db.from("labpro_support_messages").insert({ticket_id:target,body:content}).select("id,sender_id,body,created_at").single();
   if(error||!data)throw new Error(error?.message??"Envio não confirmado");
   const id=target;
   qc.setQueryData<Message[]>(["support-messages",userId,id,limit],old=>[...(old??[]).filter(m=>m.id!==data.id),data as Message]);
   setDrafts(old=>({...old,[id]:""}));nearBottom.current=true;
   await refresh();
  }catch(e){setFailure("Não foi possível confirmar o envio. Confira a conversa antes de tentar novamente.");await refresh();}
  finally{lock.current=false;setBusy(false);}
 }
 async function close(){
  if(lock.current||mode!=="dev"||!current||current.status!=="open"||!window.confirm("Encerrar esta conversa? O histórico será preservado."))return;
  lock.current=true;setBusy(true);setFailure("");
  try{const {data,error}=await db.from("labpro_support_tickets").update({status:"closed"}).eq("id",current.id).select("id").single();if(error||!data)throw new Error(error?.message??"Chamado não encontrado.");toast.success("Conversa encerrada.");await refresh();}
  catch(e){setFailure("Não foi possível encerrar a conversa.");await refresh();}
  finally{lock.current=false;setBusy(false);}
 }
 const visibleTickets=rows.filter(t=>(status==="all"||t.status===status)&&norm(nameFor(t)+" "+t.subject+" "+t.requester_id).includes(norm(search.trim())));
 const ready=!tickets.isPending&&!tickets.isError;
 const composing=ready&&(current?.status==="open"||(!ticket&&newChat&&mode==="requester"));
 return <section className={(compact?"support-chat-compact flex h-full min-h-0 flex-col overflow-hidden bg-card text-card-foreground":"overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm")} aria-label="Mensagens de suporte">
  <div className={"flex shrink-0 items-center justify-between gap-2 border-b bg-primary text-primary-foreground "+(compact?"px-3 py-3":"flex-wrap px-4 py-4 sm:px-5")}>
   <div className="flex min-w-0 items-center gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-current/25 bg-white/10"><Headset className="h-6 w-6"/></div><div><h2 className="text-lg font-semibold">{mode==="dev"?"Central de mensagens":"Suporte LabProt"}</h2><p className="text-xs opacity-90">{mode==="dev"?"Converse com os usuários do sistema":"Converse diretamente com o suporte técnico"}</p></div></div>
   {compact?<Button type="button" variant="ghost" size="icon" className="shrink-0 text-primary-foreground hover:bg-white/20 hover:text-primary-foreground" aria-label="Minimizar suporte" onClick={onMinimize}><Minus className="h-5 w-5"/></Button>:<div className="flex items-center gap-2 text-xs"><LockKeyhole className="h-4 w-4"/>Conversa privada</div>}
  </div>
  {mode==="requester"&&<SupportHours/>}
  <div className={compact?"flex min-h-0 flex-1 flex-col":"grid min-h-[480px] md:grid-cols-[minmax(230px,1fr)_2fr]"}>
   <aside className={(mobileChat?(compact?"hidden":"hidden md:flex"):"flex")+" min-w-0 flex-col bg-card "+(compact?"min-h-0 flex-1":"border-r")}>
    <div className="space-y-3 border-b p-3"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Conversas</h3>{mode==="requester"&&<Button type="button" size="sm" variant="outline" onClick={start} disabled={busy||!ready}><Plus className="h-4 w-4"/>Conversar</Button>}</div><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input aria-label="Buscar conversa" className="pl-9" placeholder="Buscar conversa" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="flex flex-wrap gap-1">{(["all","open","closed"] as const).map(s=><Button key={s} type="button" size="sm" variant={status===s?"secondary":"ghost"} aria-pressed={status===s} onClick={()=>setStatus(s)}>{s==="all"?"Todas":s==="open"?"Abertas":"Encerradas"}</Button>)}</div></div>
    <div className={(compact?"min-h-0":"max-h-[500px]")+" flex-1 overflow-y-auto p-2"}>
     {tickets.isError?<div className="p-3 text-sm"><p role="alert">Não foi possível carregar as conversas.</p><Button variant="outline" size="sm" onClick={()=>void tickets.refetch()}>Tentar novamente</Button></div>:tickets.isPending?<p className="p-3 text-sm text-muted-foreground">Carregando conversas…</p>:!visibleTickets.length?<p className="p-3 text-sm text-muted-foreground">{rows.length?"Nenhuma conversa corresponde à busca.":"Nenhuma conversa ainda."}</p>:visibleTickets.map(t=><button key={t.id} type="button" disabled={busy} aria-pressed={ticket===t.id} onClick={()=>select(t)} className={"mb-1 flex w-full items-start gap-3 rounded-xl border p-3 text-left "+(ticket===t.id?"border-primary/40 bg-secondary":"border-transparent hover:bg-muted")}><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{mode==="dev"?<UserRound className="h-5 w-5"/>:<Headset className="h-5 w-5"/>}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{nameFor(t)}</span><span className="block truncate text-xs text-muted-foreground">{t.subject}</span><span className="mt-1 block text-xs">{t.status==="open"?"Aberta":"Encerrada"} · {date(t.created_at)}</span></span></button>)}
     {rows.length>=ticketLimit&&ticketLimit<1000&&<Button className="w-full" variant="ghost" size="sm" onClick={()=>setTicketLimit(n=>Math.min(1000,n+100))}>Carregar mais conversas</Button>}
    </div>
   </aside>
   <div className={(mobileChat?"flex":compact?"hidden":"hidden md:flex")+" min-w-0 flex-col bg-muted/30 "+(compact?"min-h-0 flex-1":"")}>
    <div className="flex min-h-16 shrink-0 items-center gap-2 border-b bg-card p-3"><Button className={compact?"":"md:hidden"} variant="ghost" size="icon" aria-label="Histórico de conversas" onClick={()=>setMobileChat(false)} disabled={busy}><ArrowLeft className="h-5 w-5"/></Button><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">{mode==="dev"?<UserRound className="h-5 w-5"/>:<Headset className="h-5 w-5"/>}</div><div className="min-w-0 flex-1"><p className="truncate font-semibold">{current?nameFor(current):mode==="requester"?"Suporte técnico":"Selecione uma conversa"}</p><p className="text-xs text-muted-foreground">{current?current.status==="open"?"Conversa aberta":"Conversa encerrada":mode==="requester"?"Envie sua mensagem para começar":"Escolha um usuário na lista"}</p></div>{mode==="dev"&&current?.status==="open"&&<Button size="sm" variant="outline" onClick={()=>void close()} disabled={busy}>Encerrar</Button>}<Button variant="ghost" size="icon" aria-label="Atualizar mensagens" disabled={busy} onClick={()=>void refresh()}><RefreshCw className="h-4 w-4"/></Button></div>
    {current?.intake_batch_id&&<div className="shrink-0 border-b bg-secondary/40 px-3 py-2 text-xs"><strong>Atendimento vinculado</strong><p className="break-all font-mono">{current.intake_batch_id}</p><Button size="sm" variant="ghost" onClick={()=>void navigator.clipboard.writeText(current.intake_batch_id!).then(()=>toast.success("Protocolo copiado")).catch(()=>toast.error("Não foi possível copiar"))}>Copiar protocolo</Button><p className="text-muted-foreground">Não envie nomes, documentos ou informações clínicas pelo chat.</p></div>}
    <div ref={scroll} onScroll={e=>{const n=e.currentTarget;nearBottom.current=n.scrollHeight-n.scrollTop-n.clientHeight<80;}} className={(compact?"min-h-0 p-3":"min-h-[260px] p-3 sm:p-5")+" flex-1 space-y-3 overflow-y-auto"} style={compact?undefined:{height:"min(52vh,480px)"}} role="region" aria-label="Histórico da conversa" tabIndex={0}>
     {!ready?<p className="text-center text-sm text-muted-foreground">{tickets.isError?"Não foi possível carregar o suporte. Atualize para tentar novamente.":"Conectando ao suporte…"}</p>:!current?<div className="mx-auto flex max-w-sm flex-col items-center gap-3 py-10 text-center"><div className="rounded-full bg-secondary p-4 text-primary"><MessageCircle className="h-8 w-8"/></div><h3 className="font-semibold">{mode==="requester"?"Como podemos ajudar?":"Suas conversas de suporte"}</h3><p className="text-sm text-muted-foreground">{mode==="requester"?"Escreva sua dúvida abaixo. Sua mensagem será enviada ao suporte técnico.":"Selecione uma conversa para ler e responder às mensagens."}</p></div>:messages.isError?<p role="alert" className="text-sm text-muted-foreground">Falha ao carregar mensagens. Atualize a conversa.</p>:messages.isPending?<p className="text-sm text-muted-foreground">Carregando mensagens…</p>:<>
      {thread.length>=limit&&limit<1000&&<div className="text-center"><Button size="sm" variant="outline" onClick={()=>{nearBottom.current=false;setLimit(n=>Math.min(1000,n+100));}}>Ver mensagens anteriores</Button></div>}
      {!thread.length&&<p className="py-8 text-center text-sm text-muted-foreground">A conversa ainda não tem mensagens.</p>}
      {thread.map((m,i)=>{const mine=m.sender_id===userId;return <div key={m.id}>{(i===0||date(thread[i-1].created_at)!==date(m.created_at))&&<div className="my-3 text-center"><span className="rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">{date(m.created_at)}</span></div>}<div className={"flex "+(mine?"justify-end":"justify-start")}><div className={"max-w-[86%] rounded-2xl px-3 py-2 text-sm shadow-sm sm:max-w-[75%] "+(mine?"rounded-br-sm bg-primary text-primary-foreground":"rounded-bl-sm border bg-card text-card-foreground")}><p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{m.body}</p><div className="mt-1 flex items-center justify-end gap-1 text-[11px] opacity-75">{time(m.created_at)}{mine&&<Check aria-label="Mensagem registrada" className="h-3 w-3"/>}</div></div></div></div>;})}
     </>}
    </div>
    <div className="shrink-0 border-t bg-card p-3">
     {failure&&<p role="alert" className="mb-2 text-sm text-destructive">{failure}</p>}
     {composing?<form onSubmit={e=>{e.preventDefault();void send();}}><div className="flex items-end gap-2"><textarea aria-label="Digite sua mensagem" className="min-h-12 max-h-32 flex-1 resize-y rounded-xl border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" rows={2} maxLength={4000} value={body} disabled={busy} placeholder="Digite sua mensagem…" onChange={e=>updateBody(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/><Button type="submit" aria-label="Enviar mensagem" className="h-12 w-12 shrink-0 rounded-full p-0" disabled={busy||!body.trim()}><Send className="h-5 w-5"/></Button></div><div className="mt-2 flex flex-wrap justify-between gap-1 text-[11px] text-muted-foreground"><span>Não envie senhas ou informações de pacientes.</span><span>{busy?"Enviando…":body.length+"/4000"}</span></div></form>:current?.status==="closed"&&mode==="requester"?<div className="flex flex-wrap items-center justify-between gap-2 text-sm"><p>Esta conversa foi encerrada.</p><Button onClick={start} disabled={busy||!ready}>Conversar novamente</Button></div>:<p className="text-sm text-muted-foreground">{current?.status==="closed"?"Conversa encerrada. Histórico preservado.":"Selecione uma conversa para continuar."}</p>}
     <p className="mt-2 text-[11px] text-muted-foreground">{connection==="live"?"Atualização em tempo real conectada":"Atualização automática a cada 15 segundos"}{compact?"":" · Não indica que o suporte está online."}</p>
    </div>
   </div>
  </div>
 </section>;
}
