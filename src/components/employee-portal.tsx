import {useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {toast} from "sonner";
import {SupportChat} from "@/components/support-chat";
const procedures=["PT superior","PT inferior","PPR superior","PPR inferior","Reembasamento","Conserto de prótese","Acrilização","Outro"];
type Intake={id:string;patient_name:string;procedure_name:string;attendance_date:string;status:"submitted"|"converted"|"rejected"};
export function EmployeePortal({userId,preview=false}:{userId:string;preview?:boolean}){
 const db=supabase as any;const qc=useQueryClient();
 const [patient,setPatient]=useState(""),[unit,setUnit]=useState(""),[dentist,setDentist]=useState(""),[date,setDate]=useState(""),[notes,setNotes]=useState(""),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false);
 const batch=useRef<string|null>(null);
 const [demo,setDemo]=useState<Intake[]>([{id:"demo",patient_name:"Paciente fictício",procedure_name:"PT superior",attendance_date:"2026-12-07",status:"submitted"}]);
 const q=useQuery({queryKey:["my-intakes",userId],enabled:!preview,queryFn:async()=>{const {data,error}=await db.from("labpro_intakes").select("id,patient_name,procedure_name,attendance_date,status").order("created_at",{ascending:false}).limit(100);if(error)throw error;return data as Intake[];},refetchInterval:10000,retry:false});
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy||!selected.length)return;
  if(selected.includes("Outro")&&!notes.trim()){toast.error("Descreva o procedimento em observações.");return;}
  if(preview){setDemo(old=>[...selected.map(procedure_name=>({id:crypto.randomUUID(),patient_name:patient,procedure_name,attendance_date:date,status:"submitted" as const})),...old]);setPatient("");setUnit("");setDentist("");setDate("");setNotes("");setSelected([]);toast.info("Simulação local. Nada foi gravado.");return;}
  setBusy(true);batch.current??=crypto.randomUUID();
  try{
   const {error}=await db.from("labpro_intakes").insert(selected.map(procedure_name=>({batch_id:batch.current,patient_name:patient.trim(),health_unit:unit.trim(),dentist_name:dentist.trim(),attendance_date:date,procedure_name,notes:notes.trim()})));
   if(error)throw new Error(error.message);
   toast.success("Atendimento enviado para revisão.");setPatient("");setUnit("");setDentist("");setDate("");setNotes("");setSelected([]);batch.current=null;void qc.invalidateQueries({queryKey:["my-intakes",userId]});
  }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível enviar.");void qc.invalidateQueries({queryKey:["my-intakes",userId]});}finally{setBusy(false);}
 }
 const rows=preview?demo:q.data;
 return <div className="grid gap-4 lg:grid-cols-2">
 <Card><CardHeader><CardTitle>Novo atendimento</CardTitle></CardHeader><CardContent>
 <p className="mb-3 text-sm text-muted-foreground">O município é definido pela administração. Selecione os procedimentos solicitados.</p>
 <form className="space-y-3" onSubmit={submit}><fieldset disabled={busy} className="space-y-3">
 <div><Label htmlFor="patient">Paciente</Label><Input id="patient" required maxLength={150} value={patient} onChange={e=>setPatient(e.target.value)}/></div>
 <div><Label htmlFor="unit">Unidade Básica de Saúde</Label><Input id="unit" required maxLength={150} value={unit} onChange={e=>setUnit(e.target.value)}/></div>
 <div><Label htmlFor="dentist">Dentista responsável</Label><Input id="dentist" required maxLength={150} value={dentist} onChange={e=>setDentist(e.target.value)}/></div>
 <div><Label htmlFor="date">Data do atendimento</Label><Input id="date" required type="date" value={date} onChange={e=>setDate(e.target.value)}/></div>
 <fieldset className="space-y-2 rounded-lg border p-3"><legend className="text-sm font-medium">Procedimentos</legend>{procedures.map(p=><label key={p} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(p)} onChange={e=>setSelected(old=>e.target.checked?[...old,p]:old.filter(x=>x!==p))}/>{p}</label>)}</fieldset>
 <div><Label htmlFor="notes">Observações</Label><textarea id="notes" className="w-full rounded-md border bg-background p-2" maxLength={2000} rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></div>
 <Button type="submit" disabled={busy||!selected.length} className="w-full">{busy?"Enviando…":"Enviar atendimento"}</Button></fieldset></form>
 </CardContent></Card>
 <Card><CardHeader><CardTitle>Meus atendimentos</CardTitle></CardHeader><CardContent className="space-y-2">{!preview&&q.isError?<p role="alert">Não foi possível consultar os registros.</p>:!preview&&q.isPending?<p>Carregando…</p>:!rows?.length?<p>Nenhum atendimento registrado.</p>:rows.map(a=><div key={a.id} className="rounded-lg border p-3"><strong>{a.patient_name}</strong><p>{a.procedure_name} · {a.attendance_date}</p><p className="text-sm text-muted-foreground">{{submitted:"Aguardando revisão",converted:"Encaminhado à produção",rejected:"Recusado"}[a.status]??a.status}</p></div>)}</CardContent></Card>
 <div className="lg:col-span-2">{preview?<Card><CardHeader><CardTitle>Suporte técnico (simulação)</CardTitle></CardHeader><CardContent>O funcionário pode abrir chamados privados. Nenhuma mensagem real é enviada nesta prévia.</CardContent></Card>:<SupportChat userId={userId} mode="requester"/>}</div>
 </div>;
}
