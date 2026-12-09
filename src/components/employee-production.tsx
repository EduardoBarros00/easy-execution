import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {supabase} from "@/integrations/supabase/client";
import {toast} from "sonner";
export type Production={id:string;code:string;status:"pending"|"in_progress"|"delivered"|"cancelled";updated_at?:string;sent_at:string|null;expected_at:string|null;delivered_at:string|null;molding_date:string|null;wax_plan_date:string|null;teeth_setup_date:string|null;acrylization_date:string|null};
export const productionLabel={pending:"Aguardando produção",in_progress:"Em produção",delivered:"Entregue",cancelled:"Cancelada"};
const dateFields=[["molding_date","Moldagem"],["wax_plan_date","Plano de cera"],["teeth_setup_date","Montagem dos dentes"],["acrylization_date","Acrilização"],["expected_at","Previsão de entrega"],["delivered_at","Entrega realizada"]] as const;
const fmt=(s:string)=>s.split("-").reverse().join("/");
export function ProductionProgress({item,preview=false,onSaved}:{item:Production;preview?:boolean;onSaved:()=>void}){
 const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[draft,setDraft]=useState(item),[error,setError]=useState("");
 const change=(key:(typeof dateFields)[number][0],value:string)=>setDraft(old=>({...old,[key]:value||null}));
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  if(draft.status==="delivered"&&!draft.delivered_at){setError("Informe a data real da entrega.");return;}
  if(draft.status==="delivered"&&!window.confirm("Confirmar a entrega? A ordem será encerrada. Isso não confirma pagamento."))return;
  setBusy(true);setError("");
  try{
   if(preview){toast.info("Simulação: nenhuma alteração real.");setEditing(false);return;}
   if(!draft.updated_at)throw new Error("Atualize a página para consultar a versão da ordem.");
   const {error}=await (supabase as any).rpc("labpro_employee_update_production",{target_intake:draft.id,expected_version:draft.updated_at,next_status:draft.status,next_expected:draft.expected_at,next_molding:draft.molding_date,next_wax:draft.wax_plan_date,next_teeth:draft.teeth_setup_date,next_acryl:draft.acrylization_date,next_delivered:draft.status==="delivered"?draft.delivered_at:null});
   if(error)throw new Error("Não foi possível salvar. Confira as datas e atualize a ordem antes de tentar novamente.");
   toast.success("Produção atualizada.");setEditing(false);onSaved();
  }catch(e){setError(e instanceof Error?e.message:"Falha na atualização.");onSaved();}finally{setBusy(false);}
 }
 return <div className="mt-2 w-full rounded-xl border bg-secondary/20 p-3 text-sm">
  <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-primary">OS {item.code} · {productionLabel[item.status]}</strong>{!editing&&item.status!=="delivered"&&item.status!=="cancelled"&&<Button type="button" size="sm" variant="outline" onClick={()=>{setDraft(item);setError("");setEditing(true);}}>Atualizar produção</Button>}</div>
  {!editing?<><div className="mt-3 grid gap-2 sm:grid-cols-2">{dateFields.map(([key,label])=><div key={key} className="flex justify-between gap-2 rounded-md bg-card px-2 py-1.5 text-xs"><span>{label}</span><span className="font-medium">{item[key]?fmt(item[key]!):"Sem data"}</span></div>)}</div><p className="mt-2 text-xs text-muted-foreground">Datas operacionais registradas; nem todos os procedimentos exigem todas as etapas.</p></>:<form className="mt-3 space-y-3" onSubmit={save}>
   <fieldset disabled={busy} className="space-y-3"><Label htmlFor={"production-status-"+item.id}>Situação</Label><select id={"production-status-"+item.id} value={draft.status} className="h-10 w-full rounded-md border bg-card p-2" onChange={e=>setDraft(old=>({...old,status:e.target.value as Production["status"],delivered_at:e.target.value==="delivered"?old.delivered_at:null}))}><option value="pending">Aguardando produção</option><option value="in_progress">Em produção</option><option value="delivered">Entregue</option></select>
   <div className="grid gap-3 sm:grid-cols-2">{dateFields.filter(([key])=>key!=="delivered_at"||draft.status==="delivered").map(([key,label])=><div key={key}><Label htmlFor={item.id+"-"+key}>{label}{key==="delivered_at"?" *":""}</Label><Input id={item.id+"-"+key} type="date" value={draft[key]??""} required={key==="delivered_at"} onChange={e=>change(key,e.target.value)}/></div>)}</div></fieldset>
   {error&&<p role="alert" className="text-destructive">{error}</p>}
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy?"Salvando…":"Salvar atualização"}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(false)}>Voltar</Button></div>
  </form>}
 </div>;
}
