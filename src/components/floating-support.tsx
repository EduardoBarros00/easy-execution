import {useEffect,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Headset,MessageCircle,Minus,Send} from "lucide-react";
import {SupportChat} from "@/components/support-chat";

type Props={userId:string;preview?:boolean;open:boolean;onOpenChange:(open:boolean)=>void};
export function FloatingSupport({userId,preview=false,open,onOpenChange}:Props){
 const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),opener=useRef<HTMLElement|null>(null);
 const [baseline,setBaseline]=useState<number|null>(null);
 const [demoBody,setDemoBody]=useState(""),[demoMessages,setDemoMessages]=useState<string[]>([]);
 // Existing RLS limits this count to messages in the requester's own tickets.
 // Count only incoming messages. Do not store a read receipt or message in localStorage.
 const incoming=useQuery({queryKey:["support-messages",userId,"incoming-count"],enabled:!preview,queryFn:async()=>{
  const {count,error}=await (supabase as any).from("labpro_support_messages").select("id",{count:"exact",head:true}).neq("sender_id",userId);
  if(error)throw new Error(error.message);return count??0;
 },refetchInterval:5000,retry:false,gcTime:0});
 useEffect(()=>{
  if(preview||incoming.isError||incoming.data===undefined)return;
  if(open||baseline===null||incoming.data<baseline)setBaseline(incoming.data);
 },[incoming.data,incoming.isError,baseline,open,preview]);
 const unseen=!preview&&!open&&!incoming.isError&&baseline!==null&&incoming.data!==undefined?Math.max(0,incoming.data-baseline):0;
 useEffect(()=>{
  if(open){opener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;panel.current?.focus();}
 },[open]);
 function close(){
  onOpenChange(false);
  const el=opener.current;
  if(el&&el.isConnected&&el!==document.body)el.focus();else trigger.current?.focus();
 }
 return <div className="no-print">
  <div id="employee-support-window" ref={panel} role="region" aria-label="Janela de suporte LabProt" tabIndex={-1} hidden={!open} className={"employee-support-window "+(!open?"hidden":"")} onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();close();}}}>
   {preview?<section className="flex h-full min-h-0 flex-col bg-card"><header className="flex items-center justify-between gap-2 bg-primary p-3 text-primary-foreground"><div className="flex items-center gap-2"><Headset className="h-6 w-6"/><div><strong>Suporte LabProt</strong><p className="text-xs">Simulação — sem envio real</p></div></div><Button type="button" variant="ghost" size="icon" aria-label="Minimizar suporte" onClick={close}><Minus/></Button></header><div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-muted p-3"><p className="rounded-xl border bg-card p-3 text-sm">Olá! Como podemos ajudar? Este é um chat de demonstração.</p>{demoMessages.map((m,i)=><p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-xl bg-primary p-3 text-sm text-primary-foreground">{m}</p>)}</div><form className="flex items-end gap-2 border-t p-3" onSubmit={e=>{e.preventDefault();if(demoBody.trim()){setDemoMessages(old=>[...old,demoBody.trim()]);setDemoBody("");}}}><textarea aria-label="Mensagem de demonstração" className="min-w-0 flex-1 resize-none rounded-xl border p-2 text-sm" rows={2} maxLength={4000} placeholder="Digite uma mensagem…" value={demoBody} onChange={e=>setDemoBody(e.target.value)}/><Button type="submit" aria-label="Enviar mensagem de demonstração" disabled={!demoBody.trim()} size="icon"><Send/></Button></form></section>:<SupportChat userId={userId} mode="requester" compact visible={open} onMinimize={close}/>}
  </div>
  <Button ref={trigger} type="button" aria-expanded={open} aria-controls="employee-support-window" aria-label={open?"Minimizar suporte":unseen?"Abrir suporte: "+unseen+" novas mensagens nesta sessão":"Abrir suporte técnico"} onClick={()=>open?close():onOpenChange(true)} className="employee-support-launcher h-14 gap-2 rounded-full px-5 shadow-lg">
   {open?<Minus className="h-5 w-5"/>:<MessageCircle className="h-5 w-5"/>}<span>{open?"Minimizar":"Suporte"}</span>
   {unseen>0&&<span className="absolute -right-1 -top-1 min-w-6 rounded-full border-2 border-white bg-secondary px-1 text-center text-xs font-bold leading-5 text-secondary-foreground" aria-hidden="true">{unseen>99?"99+":unseen}</span>}
  </Button>
  <span className="sr-only" role="status">{unseen>0?unseen+" novas mensagens de suporte recebidas nesta sessão.":""}</span>
 </div>;
}
