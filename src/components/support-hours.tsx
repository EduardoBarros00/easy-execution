import {useEffect,useState} from "react";
export const SUPPORT_HOURS="Segunda a sábado, 08:30–10:30 e 13:30–17:00 (horário do Ceará).";
export function isSupportHours(at:Date){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Fortaleza",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(at);
 const part=(key:string)=>parts.find(p=>p.type===key)?.value;
 const minutes=Number(part("hour"))*60+Number(part("minute"));
 return part("weekday")!=="Sun"&&((minutes>=510&&minutes<630)||(minutes>=810&&minutes<1020));
}
export function SupportHours(){
 const [open,setOpen]=useState<boolean|null>(null);
 useEffect(()=>{const update=()=>setOpen(isSupportHours(new Date()));update();const timer=window.setInterval(update,15000);return()=>window.clearInterval(timer);},[]);
 return <div role="status" className="shrink-0 space-y-1 border-b bg-card px-3 py-2 text-xs text-card-foreground"><div className="flex items-center gap-2 font-semibold"><span aria-hidden="true" className={"h-2 w-2 rounded-full "+(open===true?"bg-emerald-600":"bg-slate-400")}/>{open===null?"Horário do atendimento":open?"Dentro do horário de atendimento":"Fora do horário de atendimento"}</div><p>{SUPPORT_HOURS}</p><p className="text-muted-foreground">{open===false?"Deixe sua mensagem. A equipe poderá responder no próximo período de atendimento. O assistente de IA continua disponível.":"O horário não garante que um atendente esteja conectado neste momento."}</p></div>;
}
