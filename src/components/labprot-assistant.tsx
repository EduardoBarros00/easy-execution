import { useEffect,useRef,useState } from "react";
import { createPortal } from "react-dom";
import { Bot,Send,X,Trash2,ArrowRight,Copy,Maximize2,Minimize2,Loader2 } from "lucide-react";

import { containsSensitiveText } from "@/lib/labprot-assistant-privacy";
import { toast } from "sonner";
type Portal="employee"|"admin"|"dev";
type Reply={answer:string;target:string|null;label:string|null;mode:"guide"|"ai"};
type Message={role:"user";text:string}|{role:"assistant";reply:Reply};
const suggestions:Record<Portal,string[]>={
 employee:["Como registrar um atendimento?","Como atualizar a produção?","Como registrar uma entrega?"],
 admin:["Como cadastrar um paciente?","Como criar uma OS?","Como usar os relatórios?"],
 dev:["Como usar o simulador?","Como consultar a auditoria?","Como funciona o diagnóstico?"]
};
export function LabProtAssistant({portal,page,screen,onNavigate,peerOpen=false,onOpenChange}:{portal:Portal;page:string;screen?:string;onNavigate:(target:string)=>void;peerOpen?:boolean;onOpenChange?:(open:boolean)=>void}){
 const [mounted,setMounted]=useState(false),[open,setOpen]=useState(false),[question,setQuestion]=useState(""),[history,setHistory]=useState<Message[]>([]),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState(false);
 const lock=useRef(false),end=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{setMounted(true);},[]);
 useEffect(()=>{if(!peerOpen)return;const narrow=window.matchMedia("(max-width: 1119px)");const sync=()=>{if(narrow.matches)setOpen(false);};sync();narrow.addEventListener("change",sync);return()=>narrow.removeEventListener("change",sync);},[peerOpen]);
 useEffect(()=>{if(open)input.current?.focus();},[open]);
 useEffect(()=>{if(open)end.current?.scrollIntoView({block:"nearest"});},[history,busy,open]);
 async function send(raw:string){
  const q=raw.trim();if(!q||q.length>1000||lock.current)return;
  if(containsSensitiveText(q)){toast.error("Não envie dados pessoais, clínicos ou credenciais. Reformule a pergunta.");return;}
  const context=history.slice(-8).map(m=>({role:m.role,text:(m.role==="user"?m.text:m.reply.answer).slice(0,1500)})).filter(m=>!containsSensitiveText(m.text));
  lock.current=true;setBusy(true);setQuestion("");
  setHistory(h=>[...h,{role:"user" as const,text:q}].slice(-20));
  try{
   const {askLabProtAssistant}=await import("@/lib/labprot-assistant.functions");
   const reply=await askLabProtAssistant({data:{portal,page,screen,question:q,history:context}});
   setHistory(h=>[...h,{role:"assistant" as const,reply}].slice(-20));
  }catch{
   setHistory(h=>[...h,{role:"assistant" as const,reply:{answer:"Não foi possível verificar sua autorização ou responder agora. Atualize a página e tente novamente. Se persistir, procure a equipe responsável.",target:null,label:null,mode:"guide" as const}}].slice(-20));
  }finally{lock.current=false;setBusy(false);}
 }
 function close(){setOpen(false);onOpenChange?.(false);trigger.current?.focus();}
 function show(){onOpenChange?.(true);setOpen(true);}
 if(!mounted)return null;
 return createPortal(<div className="no-print" style={{position:"fixed",zIndex:1090,bottom:"max(16px, env(safe-area-inset-bottom))",right:"max(12px, env(safe-area-inset-right, 0px))",colorScheme:"light",color:"#183B56"}}>
  {open&&<section role="region" aria-label="Assistente LabProt" className="mb-3 flex flex-col overflow-hidden rounded-2xl border border-[#CFE6F3] bg-white shadow-2xl" style={{width:expanded?"min(680px, calc(100vw - 24px))":"min(400px, calc(100vw - 24px))",height:expanded?"min(820px, calc(100dvh - 100px))":"min(590px, calc(100dvh - 100px))"}} onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();close();}}}>
   <header className="flex items-center gap-2 bg-[#1F5F8B] p-3 text-white"><Bot className="h-6 w-6 shrink-0"/><div className="flex-1"><strong>Assistente LabProt</strong><p className="text-xs">Orientação e ajuda do sistema</p></div><button type="button" title="Nova conversa" aria-label="Nova conversa" disabled={busy} onClick={()=>setHistory([])} className="rounded p-2 hover:bg-white/20 disabled:opacity-50"><Trash2 className="h-4 w-4"/></button><button type="button" aria-label={expanded?"Reduzir assistente":"Expandir assistente"} onClick={()=>setExpanded(v=>!v)} className="rounded p-2 hover:bg-white/20">{expanded?<Minimize2 className="h-4 w-4"/>:<Maximize2 className="h-4 w-4"/>}</button><button type="button" aria-label="Fechar assistente" onClick={close} className="rounded p-2 hover:bg-white/20"><X className="h-5 w-5"/></button></header>
   <div role="log" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#F7FCFF] p-3 text-sm">
    <p className="rounded-xl border border-[#CFE6F3] bg-white p-3">Olá! Posso ensinar você a usar o LabProt. Pergunte sobre menus, procedimentos de cadastro ou funcionalidades. Não realizo alterações nem consulto dados de pacientes.</p>
    {history.length===0&&<div className="space-y-2">{[...suggestions[portal],"Como funciona esta tela?"].map(s=><button type="button" key={s} disabled={busy} className="block w-full rounded-lg border border-[#CFE6F3] bg-white p-2 text-left text-[#1F5F8B] hover:bg-[#DDF4FF]" onClick={()=>void send(s)}>{s}</button>)}</div>}
    {history.map((m,i)=>m.role==="user"?<p key={i} className="ml-auto w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-xl bg-[#1F5F8B] p-3 text-white">{m.text}</p>:<article key={i} className="space-y-2 rounded-xl border border-[#CFE6F3] bg-white p-3"><p className="whitespace-pre-wrap break-words">{m.reply.answer}</p><div className="flex items-center justify-between gap-2"><p className="text-[11px] text-[#496B82]">{m.reply.mode==="ai"?"Assistente inteligente":"Orientação local"}</p><button type="button" aria-label="Copiar resposta" className="rounded p-1 hover:bg-[#DDF4FF]" onClick={()=>void navigator.clipboard.writeText(m.reply.answer).then(()=>toast.success("Resposta copiada")).catch(()=>toast.error("Não foi possível copiar"))}><Copy className="h-4 w-4"/></button></div>{m.reply.target&&<button type="button" onClick={()=>{onNavigate(m.reply.target!);close();}} className="flex items-center gap-1 rounded-md border border-[#CFE6F3] px-2 py-1 text-[#1F5F8B] hover:bg-[#DDF4FF]">Abrir {m.reply.label}<ArrowRight className="h-4 w-4"/></button>}</article>)}
    {busy&&<p role="status" className="flex items-center gap-2 text-[#496B82]"><Loader2 className="h-4 w-4 animate-spin"/> Analisando sua pergunta…</p>}<div ref={end}/>
   </div>
   <form className="space-y-2 border-t border-[#CFE6F3] bg-white p-3" onSubmit={e=>{e.preventDefault();void send(question);}}>
    <p className="text-[11px] text-[#496B82]">As perguntas e o contexto podem ser processados por provedores de IA quando habilitados. Não informe dados de pacientes, informações clínicas ou credenciais. Histórico somente nesta sessão.</p>
    <div className="flex gap-2"><textarea ref={input} aria-label="Pergunta ao assistente" value={question} onChange={e=>setQuestion(e.target.value)} maxLength={1000} rows={2} placeholder="Como posso ajudar?" className="min-w-0 flex-1 resize-none rounded-lg border border-[#9CBFD5] bg-white p-2 text-sm" onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send(question);}}}/><button type="submit" aria-label="Enviar pergunta" disabled={busy||!question.trim()} className="rounded-lg bg-[#1F5F8B] px-3 text-white disabled:opacity-50"><Send className="h-5 w-5"/></button></div>
   </form>
  </section>}
  <button ref={trigger} type="button" aria-label={open?"Fechar assistente inteligente":"Abrir assistente inteligente"} aria-expanded={open} onClick={()=>open?close():show()} className="ml-auto flex h-14 items-center gap-2 rounded-full border border-[#CFE6F3] bg-[#1F5F8B] px-4 font-semibold text-white shadow-lg hover:bg-[#13486B]"><Bot className="h-5 w-5"/>Assistente</button>
 </div>,document.body);
}
