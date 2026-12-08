import {useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {ClipboardPlus,History,MessageCircle,Search,RefreshCw,ChevronRight,ArrowLeft} from "lucide-react";
import {toast} from "sonner";
import {SupportChat} from "@/components/support-chat";
const demoProcedures=[{name:"PT superior",label:"Prótese total superior"},{name:"PT inferior",label:"Prótese total inferior"},{name:"PPR superior",label:"Prótese parcial removível superior"},{name:"PPR inferior",label:"Prótese parcial removível inferior"},{name:"Reembasamento",label:"Ajuste da base da prótese"},{name:"Conserto de prótese",label:"Reparo"},{name:"Acrilização",label:"Acrilização"},{name:"Outro",label:"Descrever nas observações"}];
type MunicipalOptions={city_id:string;city_name:string;uf:string;dentists:string[];units:string[];procedures:string[]};
type Status="submitted"|"converted"|"rejected";
type Intake={id:string;batch_id:string;patient_name:string;health_unit:string;dentist_name:string;procedure_name:string;attendance_date:string;notes:string;status:Status;created_at:string};
type Draft={patient_name:string;health_unit:string;dentist_name:string;attendance_date:string;notes:string};
type Payload=Draft&{batch_id:string;procedure_name:string};
const fields="id,batch_id,patient_name,health_unit,dentist_name,procedure_name,attendance_date,notes,status,created_at";
const statusLabel:Record<Status,string>={submitted:"Aguardando revisão",converted:"Encaminhado à produção",rejected:"Recusado"};
const statusStyle:Record<Status,string>={submitted:"border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",converted:"border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",rejected:"border-destructive/30 bg-destructive/10 text-destructive"};
function today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
function empty():Draft{return {patient_name:"",health_unit:"",dentist_name:"",attendance_date:today(),notes:""};}
function dateText(d:string){return d.split("-").reverse().join("/");}
function normalized(s:string){return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
const sample:Intake={id:"sample",batch_id:"sample",patient_name:"Paciente fictício",health_unit:"UBS de exemplo",dentist_name:"Dentista de exemplo",attendance_date:"2026-12-07",procedure_name:"PT superior",notes:"",status:"submitted",created_at:"2026-12-07T12:00:00Z"};
export function EmployeePortal({userId,cityId,preview=false}:{userId:string;cityId?:string|null;preview?:boolean}){
 const db=supabase as any,qc=useQueryClient();
 const [tab,setTab]=useState<"new"|"history"|"support">("new");
 const [draft,setDraft]=useState<Draft>(empty),[selected,setSelected]=useState<string[]>([]);
 const [review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [pending,setPending]=useState<Payload[]|null>(null);
 const lock=useRef(false);
 const [demo,setDemo]=useState<Intake[]>([sample]);
 const [limit,setLimit]=useState(100),[search,setSearch]=useState(""),[filter,setFilter]=useState<"all"|Status>("all");
 const [detail,setDetail]=useState<string|null>(null);
 const catalog=useQuery({queryKey:["employee-options",userId,cityId],enabled:!preview&&!!cityId,queryFn:async()=>{
  const {data,error}=await db.rpc("labpro_employee_options");
  if(error)throw new Error(error.message);
  const options=data as MunicipalOptions;
  if(!options||options.city_id!==cityId||!Array.isArray(options.units)||!Array.isArray(options.dentists)||!Array.isArray(options.procedures))throw new Error("Município não confirmado. Atualize a sessão.");
  return options;
 },retry:false,refetchInterval:10000,gcTime:0});
 const catalogReady=preview||!!cityId&&!catalog.isError&&catalog.data?.city_id===cityId;
 const procedures=preview?demoProcedures:(catalogReady?catalog.data?.procedures??[]:[]).map(name=>({name,label:demoProcedures.find(p=>p.name===name)?.label??"Procedimento cadastrado no município"}));
 const q=useQuery({queryKey:["my-intakes",userId,cityId,limit],enabled:!preview&&!!cityId,queryFn:async()=>{
  const {data,error}=await db.from("labpro_intakes").select(fields).eq("submitted_by",userId).eq("city_id",cityId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit);
  if(error)throw new Error(error.message);return data as Intake[];
 },refetchInterval:10000,retry:false,gcTime:0});
 const rows=preview?demo:(!cityId?[]:(q.data??[]));
 const groups=new Map<string,Intake[]>();for(const r of rows){const key=r.batch_id??r.id;groups.set(key,[...(groups.get(key)??[]),r]);}
 const suggestions=(field:"health_unit"|"dentist_name"):string[]=>preview?(field==="health_unit"?["UBS de exemplo"]:["Dentista de exemplo"]):catalogReady?(field==="health_unit"?catalog.data?.units??[]:catalog.data?.dentists??[]):[];
 const visible=Array.from(groups.entries()).filter(([,items])=>(filter==="all"||items.some(r=>r.status===filter))&&items.some(r=>normalized([r.patient_name,r.health_unit,r.dentist_name,r.procedure_name,dateText(r.attendance_date)].join(" ")).includes(normalized(search.trim()))));
 const counts={submitted:rows.filter(r=>r.status==="submitted").length,converted:rows.filter(r=>r.status==="converted").length,rejected:rows.filter(r=>r.status==="rejected").length};
 function change(k:keyof Draft,v:string){setDraft(old=>({...old,[k]:v}));setError("");}
 function validate(){
  if(!catalogReady)return "Não foi possível confirmar o catálogo do seu município.";
  if(!draft.patient_name.trim()||!draft.health_unit.trim()||!draft.dentist_name.trim()||!draft.attendance_date)return "Preencha paciente, unidade, dentista e data.";
  if(!selected.length)return "Selecione ao menos um procedimento.";
  if(selected.some(p=>!procedures.some(o=>o.name===p)))return "Um procedimento não está mais disponível neste município. Revise a seleção.";
  if(suggestions("health_unit").length&&!suggestions("health_unit").includes(draft.health_unit.trim()))return "Selecione uma unidade cadastrada no município.";
  if(suggestions("dentist_name").length&&!suggestions("dentist_name").includes(draft.dentist_name.trim()))return "Selecione um dentista cadastrado no município.";
  if(selected.includes("Outro")&&!draft.notes.trim())return "Descreva o outro procedimento nas observações.";
  return "";
 }
 function prepare(e:React.FormEvent){e.preventDefault();const message=validate();setError(message);if(!message)setReview(true);}
 function finish(){setPending(null);setDraft(empty());setSelected([]);setReview(false);setError("");setTab("history");void qc.invalidateQueries({queryKey:["my-intakes",userId]});}
 async function send(){
  if(lock.current)return;const message=validate();if(message){setError(message);setReview(false);return;}
  lock.current=true;setBusy(true);setError("");
  const batchId=pending?.[0]?.batch_id??crypto.randomUUID();
  const payload=pending??selected.map(procedure_name=>({batch_id:batchId,patient_name:draft.patient_name.trim(),health_unit:draft.health_unit.trim(),dentist_name:draft.dentist_name.trim(),attendance_date:draft.attendance_date,notes:draft.notes.trim(),procedure_name}));
  try{
   if(preview){setDemo(old=>[...payload.map(r=>({...r,id:crypto.randomUUID(),status:"submitted" as const,created_at:new Date().toISOString()})),...old]);toast.info("Simulação concluída. Nenhum dado real foi gravado.");finish();return;}
   setPending(payload);
   // If a prior request lost its response, reuse the same batch and verify it
   // before any retry. The existing unique constraint prevents duplicate procedures.
   const readBatch=async()=>{const {data,error}=await db.from("labpro_intakes").select(fields).eq("submitted_by",userId).eq("city_id",cityId).eq("batch_id",batchId);if(error)throw new Error(error.message);return data as Intake[];};
   const matches=(found:Intake[])=>found.length===payload.length&&payload.every(p=>found.some(r=>r.procedure_name===p.procedure_name&&r.patient_name===p.patient_name&&r.health_unit===p.health_unit&&r.dentist_name===p.dentist_name&&r.attendance_date===p.attendance_date&&r.notes===p.notes));
   if(pending){const found=await readBatch();if(matches(found)){toast.success("Atendimento já registrado.");finish();return;}if(found.length)throw new Error("Há registros parciais neste envio. Consulte o histórico e fale com o suporte.");}
   const result=await db.from("labpro_intakes").insert(payload.map(row=>({...row,city_id:cityId})));
   if(result.error){const found=await readBatch();if(!matches(found))throw new Error(result.error.message);}
   toast.success("Atendimento enviado para revisão.");finish();
  }catch(e){setError("Não foi possível confirmar o envio. Tente novamente com os mesmos dados ou consulte o histórico. "+(e instanceof Error?e.message:""));void qc.invalidateQueries({queryKey:["my-intakes",userId]});}
  finally{lock.current=false;setBusy(false);}
 }
 function reuse(items:Intake[]){if(busy||pending)return;if((draft.patient_name||draft.health_unit||draft.dentist_name||draft.notes||selected.length)&&!window.confirm("Substituir o preenchimento atual por um novo atendimento?"))return;const r=items[0];setDraft({...empty(),health_unit:suggestions("health_unit").includes(r.health_unit)?r.health_unit:"",dentist_name:suggestions("dentist_name").includes(r.dentist_name)?r.dentist_name:""});setSelected([]);setReview(false);setError("");setTab("new");}
 const nav=[{id:"new" as const,label:"Novo atendimento",icon:ClipboardPlus},{id:"history" as const,label:"Meus registros",icon:History},{id:"support" as const,label:"Suporte",icon:MessageCircle}];
 return <div className="space-y-5">
 <section className="rounded-2xl border bg-card p-5 sm:p-7"><p className="text-xs font-semibold uppercase tracking-wider text-primary">Área operacional</p><h2 className="mt-1 text-2xl font-bold">Seus atendimentos</h2><p className="mt-1 text-sm text-muted-foreground">Registre os procedimentos e acompanhe o andamento. Seu município é definido pela administração.</p><div className="mt-3 inline-flex rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-medium">Município autorizado: {preview?"Município fictício":catalogReady?catalog.data?.city_name+" / "+catalog.data?.uf:"Aguardando confirmação"}</div>{preview&&<p className="mt-3 rounded-md border p-2 text-sm">Simulação com dados fictícios. Nada será gravado no sistema.</p>}</section>
 <nav aria-label="Áreas do funcionário" className="grid grid-cols-3 gap-2">{nav.map(({id,label,icon:Icon})=><Button key={id} type="button" aria-pressed={tab===id} variant={tab===id?"default":"outline"} className="h-auto min-h-14 flex-col gap-1 whitespace-normal px-2 py-3 sm:flex-row sm:gap-2" onClick={()=>setTab(id)}><Icon className="h-5 w-5 shrink-0"/>{label}</Button>)}</nav>
 <div className="grid grid-cols-3 gap-2 sm:gap-4">{(["submitted","converted","rejected"] as Status[]).map(s=><button type="button" key={s} onClick={()=>{setFilter(s);setTab("history");}} className="rounded-xl border bg-card p-3 text-left hover:border-primary focus-visible:ring-2 focus-visible:ring-primary"><span className="block text-2xl font-bold">{!preview&&(q.isPending||q.isError)?"—":counts[s]}</span><span className="text-xs text-muted-foreground">{statusLabel[s]}</span></button>)}</div>
 <p className="text-xs text-muted-foreground">Indicadores de procedimentos nos registros carregados.</p>
 {tab==="new"&&!catalogReady&&<Card><CardHeader><CardTitle>Catálogo municipal</CardTitle></CardHeader><CardContent className="space-y-3"><p role="status">{catalog.isPending&&cityId?"Carregando opções do seu município…":"Não foi possível confirmar seu município ou carregar as opções. Nenhum cadastro de outra cidade será exibido."}</p>{!!cityId&&<Button variant="outline" disabled={catalog.isFetching} onClick={()=>void catalog.refetch()}>Tentar novamente</Button>}</CardContent></Card>}
 {tab==="new"&&catalogReady&&<Card><CardHeader><CardTitle className="flex items-center gap-2"><ClipboardPlus className="h-5 w-5 text-primary"/>{review?"Confira antes de enviar":"Novo atendimento"}</CardTitle><p className="text-sm text-muted-foreground">{review?"Etapa 2 de 2 · Revisão":"Etapa 1 de 2 · Preenchimento"}</p></CardHeader><CardContent className="space-y-5">
 {error&&<p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
 {review?<div className="space-y-4"><dl className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">{([["Paciente",draft.patient_name],["Unidade de saúde",draft.health_unit],["Dentista",draft.dentist_name],["Data",dateText(draft.attendance_date)]]).map(([k,v])=><div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}<div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Procedimentos ({selected.length})</dt><dd className="flex flex-wrap gap-2 pt-2">{selected.map(p=><span key={p} className="rounded-md border px-2 py-1 text-sm">{p}</span>)}</dd></div>{draft.notes.trim()&&<div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Observações</dt><dd className="whitespace-pre-wrap break-words">{draft.notes}</dd></div>}</dl><p className="text-sm text-muted-foreground">Após o envio, a administração revisará os procedimentos. Nenhuma ordem de serviço é criada automaticamente.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy||!!pending} onClick={()=>setReview(false)}><ArrowLeft className="mr-1 h-4 w-4"/>Voltar e corrigir</Button><Button type="button" disabled={busy} onClick={()=>void send()}>{busy?"Confirmando…":pending?"Verificar / tentar novamente":"Confirmar e enviar"}</Button></div></div>:<form className="space-y-5" onSubmit={prepare}>
 <fieldset disabled={busy||!!pending} className="space-y-4"><legend className="mb-3 font-semibold">1. Dados do atendimento</legend><div className="space-y-1"><Label htmlFor="emp-patient">Nome completo do paciente *</Label><Input id="emp-patient" required maxLength={150} value={draft.patient_name} onChange={e=>change("patient_name",e.target.value)} autoComplete="off" placeholder="Digite o nome do paciente"/></div>
 <div className="grid gap-4 sm:grid-cols-2">{([{key:"health_unit",label:"Unidade Básica de Saúde",placeholder:"Digite ou escolha a unidade"},{key:"dentist_name",label:"Dentista responsável",placeholder:"Digite ou escolha o profissional"}] as const).map(f=><div key={f.key} className="space-y-1"><Label htmlFor={"emp-"+f.key}>{f.label} *</Label>{suggestions(f.key).length>0?<select id={"emp-"+f.key} required className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={draft[f.key]} onChange={e=>change(f.key,e.target.value)}><option value="">Selecione no cadastro do município</option>{suggestions(f.key).map(v=><option key={v} value={v}>{v}</option>)}</select>:<><Input id={"emp-"+f.key} required maxLength={150} value={draft[f.key]} onChange={e=>change(f.key,e.target.value)} placeholder={f.placeholder} autoComplete="off"/><p className="text-xs text-muted-foreground">Sem opções cadastradas nesta cidade. Informe manualmente somente dados deste município.</p></>}</div>)}</div>
 <div className="max-w-xs space-y-1"><Label htmlFor="emp-date">Data do atendimento *</Label><Input id="emp-date" type="date" required value={draft.attendance_date} onChange={e=>change("attendance_date",e.target.value)}/><Button type="button" variant="ghost" size="sm" onClick={()=>change("attendance_date",today())}>Usar data de hoje</Button></div></fieldset>
 <fieldset disabled={busy||!!pending}><legend className="mb-2 font-semibold">2. Procedimentos ({selected.length} selecionados)</legend><p className="mb-3 text-sm text-muted-foreground">Marque os procedimentos disponíveis no cadastro deste município.</p>{procedures.length===0&&<p role="status" className="rounded-lg border p-3 text-sm">Nenhum procedimento operacional cadastrado neste município. Solicite a atualização do catálogo à administração.</p>}<div className="grid gap-2 sm:grid-cols-2">{procedures.map(p=><label key={p.name} className={"flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border p-3 "+(selected.includes(p.name)?"border-primary bg-primary/10":"hover:border-primary/50")}><input type="checkbox" className="h-5 w-5 shrink-0 accent-primary" checked={selected.includes(p.name)} onChange={e=>{setSelected(old=>e.target.checked?[...old,p.name]:old.filter(x=>x!==p.name));setError("");}}/><span><span className="block text-sm font-medium">{p.name}</span><span className="block text-xs text-muted-foreground">{p.label}</span></span></label>)}</div></fieldset>
 <div className="space-y-1"><Label htmlFor="emp-notes">Observações {selected.includes("Outro")?"*":"(opcional)"}</Label><textarea id="emp-notes" className="w-full rounded-md border bg-background p-3" maxLength={2000} rows={3} required={selected.includes("Outro")} value={draft.notes} onChange={e=>change("notes",e.target.value)}/><p className="text-xs text-muted-foreground">{draft.notes.length}/2000</p></div>
 <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><Button type="button" variant="outline" onClick={()=>{if(window.confirm("Limpar o formulário atual?")){setDraft(empty());setSelected([]);setError("");}}}>Limpar formulário</Button><Button type="submit" disabled={!procedures.length}>Revisar atendimento<ChevronRight className="ml-1 h-4 w-4"/></Button></div></form>}
 </CardContent></Card>}
 {tab==="history"&&<Card><CardHeader><CardTitle>Meus registros</CardTitle><p className="text-sm text-muted-foreground">Consulte seus atendimentos, agrupados por envio. Os registros enviados não podem ser alterados por aqui.</p></CardHeader><CardContent className="space-y-4">
 <div className="grid gap-3 sm:grid-cols-[1fr_200px_auto]"><div className="space-y-1"><Label htmlFor="emp-search">Buscar registro</Label><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input id="emp-search" className="pl-9" placeholder="Paciente, UBS, dentista..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div><div className="space-y-1"><Label htmlFor="emp-filter">Situação</Label><select id="emp-filter" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">Todas</option>{(["submitted","converted","rejected"] as Status[]).map(s=><option key={s} value={s}>{statusLabel[s]}</option>)}</select></div><Button type="button" variant="outline" className="self-end" disabled={preview||q.isFetching} onClick={()=>void q.refetch()}><RefreshCw className="mr-1 h-4 w-4"/>Atualizar</Button></div>
 {!preview&&q.isError?<p role="alert">Não foi possível consultar os registros. Use Atualizar para tentar novamente.</p>:!preview&&q.isPending?<p role="status">Carregando registros…</p>:visible.length===0?<div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum registro encontrado. {rows.length>0?"Altere os filtros.":"Comece pelo novo atendimento."}</div>:visible.map(([id,items])=>{const r=items[0];return <article key={id} className="rounded-xl border p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="break-words font-semibold">{r.patient_name}</h3><p className="text-sm text-muted-foreground">{dateText(r.attendance_date)} · {items.length} procedimento(s) · {r.health_unit}</p></div><Button type="button" size="sm" variant="outline" aria-expanded={detail===id} onClick={()=>setDetail(detail===id?null:id)}>{detail===id?"Ocultar detalhes":"Ver detalhes"}</Button></div><div className="mt-3 space-y-2">{items.map(x=><div key={x.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"><span>{x.procedure_name}</span><span className={"rounded-full border px-2 py-1 text-xs "+statusStyle[x.status]}>{statusLabel[x.status]}</span></div>)}</div>{detail===id&&<div className="mt-3 space-y-2 rounded-lg bg-muted/50 p-3 text-sm"><p><strong>Dentista:</strong> {r.dentist_name}</p>{items.filter(x=>x.notes.trim()).map(x=><p key={x.id} className="whitespace-pre-wrap break-words"><strong>Observações ({x.procedure_name}):</strong> {x.notes}</p>)}<Button type="button" size="sm" variant="outline" disabled={busy||!!pending} onClick={()=>reuse(items)}>Novo atendimento nesta UBS</Button><p className="text-xs text-muted-foreground">Reutiliza unidade e dentista somente se ainda constarem no catálogo deste município; não copia paciente ou procedimentos.</p></div>}</article>;})}
 {!preview&&rows.length>=limit&&limit<1000&&<Button type="button" variant="outline" disabled={q.isFetching} onClick={()=>setLimit(n=>Math.min(n+100,1000))}>Carregar mais registros</Button>}
 <p className="text-xs text-muted-foreground">{rows.length} procedimento(s) carregado(s). A busca e os filtros se aplicam a esses registros.{limit>=1000?" Limite de consulta: 1.000 procedimentos.":""}</p>
 </CardContent></Card>}
 {tab==="support"&&(preview?<Card><CardHeader><CardTitle>Suporte técnico (simulação)</CardTitle></CardHeader><CardContent>O funcionário pode abrir chamados privados. Nenhuma mensagem real é enviada nesta prévia.</CardContent></Card>:<SupportChat userId={userId} mode="requester"/>)}
 </div>;
}
