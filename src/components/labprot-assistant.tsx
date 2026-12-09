import { useEffect,useRef,useState } from "react";
import { createPortal } from "react-dom";
import { Bot,Send,X,Trash2,ArrowRight } from "lucide-react";
import { askLabProtAssistant } from "@/lib/labprot-assistant.functions";
type Portal="employee"|"admin"|"dev";
type Reply={answer:string;target:string|null;label:string|null;mode:"guide"|"ai"};
type Message={role:"user";text:string}|{role:"assistant";reply:Reply};
const suggestions:Record<Portal,string[]>={
 employee:["Como registrar um atendimento?","Como acompanhar meus atendimentos?","Como corrigir um registro?"],
 admin:["Como cadastrar um paciente?","Como criar uma OS?","Como usar os relatórios?"],
 dev:["Como usar o simulador?","Como consultar a auditoria?","Como funciona o diagnóstico?"]
};
export function LabProtAssistant({portal,page,onNavigate}:{portal:Portal;page:string;onNavigate:(target:string)=>void}){
 const [mounted,setMounted]=useState(false),[open,setOpen]=useState(false),[question,setQuestion]=useState(""),[history,setHistory]=useState<Message[]>([]),[busy,setBusy]=useState(false),[external,setExternal]=useState(false);
 const lock=useRef(false),end=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{setMounted(true);},[]);
 useEffect(()=>{if(open)input.current?.focus();},[open]);
 useEffect(()=>{if(open)end.current?.scrollIntoView({block:"nearest"});},[history,busy,open]);
 async function send(raw:string){
  const q=raw.trim();if(q.length<2||q.length>500||lock.current)return;
  lock.current=true;setBusy(true);setQuestion("");
  setHistory(h=>[...h,{role:"user" as const,text:q}].slice(-20));
  try{
   const reply=await askLabProtAssistant({data:{portal,page,question:q,external}});
   setHistory(h=>[...h,{role:"assistant" as const,reply}].slice(-20));
  }catch{
   setHistory(h=>[...h,{role:"assistant" as const,reply:{answer:"Não foi possível verificar sua autorização ou responder agora. Atualize a página e tente novamente. Se persistir, procure a equipe responsável.",target:null,label:null,mode:"guide" as const}}].slice(-20));
  }finally{lock.current=false;setBusy(false);}
 }
 function close(){setOpen(false);trigger.current?.focus();}
 if(!mounted)return null;
 return createPortal(<div className="no-print" style={{position:"fixed",zIndex:1090,bottom:"max(16px, env(safe-area-inset-bottom))",left:portal==="employee"?"max(12px, env(safe-area-inset-left))":undefined,right:portal!=="employee"?"max(12px, env(safe-area-inset-right))":undefined,colorScheme:"light",color:"#183B56"}}>
  {open&&<section role="region" aria-label="Assistente LabProt" className="mb-3 flex flex-col overflow-hidden rounded-2xl border border-[#CFE6F3] bg-white shadow-2xl" style={{width:"min(400px, calc(100vw - 24px))",height:"min(590px, calc(100dvh - 100px))"}} onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();close();}}}>
   <header className="flex items-center gap-2 bg-[#1F5F8B] p-3 text-white"><Bot className="h-6 w-6 shrink-0"/><div className="flex-1"><strong>Assistente LabProt</strong><p className="text-xs">Orientação e ajuda do sistema</p></div><button type="button" title="Limpar conversa" aria-label="Limpar conversa" disabled={busy} onClick={()=>setHistory([])} className="rounded p-2 hover:bg-white/20 disabled:opacity-50"><Trash2 className="h-4 w-4"/></button><button type="button" aria-label="Fechar assistente" onClick={close} className="rounded p-2 hover:bg-white/20"><X className="h-5 w-5"/></button></header>
   <div role="log" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#F7FCFF] p-3 text-sm">
    <p className="rounded-xl border border-[#CFE6F3] bg-white p-3">Olá! Posso ensinar você a usar o LabProt. Pergunte sobre menus, procedimentos de cadastro ou funcionalidades. Não realizo alterações e não consulte dados de pacientes por aqui.</p>
    {history.length===0&&<div className="space-y-2">{[...suggestions[portal],"Como funciona esta tela?"].map(s=><button type="button" key={s} disabled={busy} className="block w-full rounded-lg border border-[#CFE6F3] bg-white p-2 text-left text-[#1F5F8B] hover:bg-[#DDF4FF]" onClick={()=>void send(s)}>{s}</button>)}</div>}
    {history.map((m,i)=>m.role==="user"?<p key={i} className="ml-auto w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-xl bg-[#1F5F8B] p-3 text-white">{m.text}</p>:<article key={i} className="space-y-2 rounded-xl border border-[#CFE6F3] bg-white p-3"><p className="whitespace-pre-wrap break-words">{m.reply.answer}</p><p className="text-[11px] text-[#496B82]">{m.reply.mode==="ai"?"IA · guia verificado como referência":"Guia do sistema"}</p>{m.reply.target&&<button type="button" onClick={()=>{onNavigate(m.reply.target!);close();}} className="flex items-center gap-1 rounded-md border border-[#CFE6F3] px-2 py-1 text-[#1F5F8B] hover:bg-[#DDF4FF]">Abrir {m.reply.label}<ArrowRight className="h-4 w-4"/></button>}</article>)}
    {busy&&<p role="status" className="text-[#496B82]">Consultando a orientação…</p>}<div ref={end}/>
   </div>
   <form className="space-y-2 border-t border-[#CFE6F3] bg-white p-3" onSubmit={e=>{e.preventDefault();void send(question);}}>
    <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={external} onChange={e=>setExternal(e.target.checked)}/><span>Usar IA externa, se configurada (envia somente o texto do guia, nunca sua pergunta ou seus dados).</span></label>
    <p className="text-[11px] text-[#496B82]">Não digite nomes, documentos, senhas ou informações clínicas. A conversa fica apenas nesta sessão.</p>
    <div className="flex gap-2"><textarea ref={input} aria-label="Pergunta ao assistente" value={question} onChange={e=>setQuestion(e.target.value)} maxLength={500} rows={2} placeholder="Como posso ajudar?" className="min-w-0 flex-1 resize-none rounded-lg border border-[#9CBFD5] bg-white p-2 text-sm" onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send(question);}}}/><button type="submit" aria-label="Enviar pergunta" disabled={busy||question.trim().length<2} className="rounded-lg bg-[#1F5F8B] px-3 text-white disabled:opacity-50"><Send className="h-5 w-5"/></button></div>
   </form>
  </section>}
  <button ref={trigger} type="button" aria-label={open?"Fechar assistente inteligente":"Abrir assistente inteligente"} aria-expanded={open} onClick={()=>open?close():setOpen(true)} className="flex h-12 items-center gap-2 rounded-full border border-[#CFE6F3] bg-[#1F5F8B] px-4 font-semibold text-white shadow-lg hover:bg-[#13486B]"><Bot className="h-5 w-5"/>Assistente</button>
 </div>,document.body);
}
