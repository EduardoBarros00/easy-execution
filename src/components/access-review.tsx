import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {toast} from "sonner";
import {requestedLabel,suggestedCity,type RequestedCity} from "@/lib/requested-city";
type Employee=RequestedCity&{user_id:string;approval_status:string;city_id:string|null;employee_code:string|null};
type City={id:string;name:string;uf:string};
export function AccessReview(){
 const db=supabase as any; const qc=useQueryClient();
 const q=useQuery({queryKey:["access-review"],queryFn:async()=>{
  const [a,p,c]=await Promise.all([db.from("labpro_access").select("user_id,approval_status,city_id,employee_code,requested_municipality,requested_uf").eq("access_role","employee").order("requested_at",{ascending:false}),db.from("profiles").select("id,full_name"),db.from("cities").select("id,name,uf").order("name")]);
  if(a.error||p.error||c.error)throw new Error("Falha ao carregar solicitações.");
  const {data:{user},error:userError}=await supabase.auth.getUser();
  if(userError||!user)throw new Error("Sessão inválida.");
  const {data:own,error:ownError}=await db.from("labpro_access").select("access_role,approval_status").eq("user_id",user.id).single();
  if(ownError||!own||own.approval_status!=="approved")throw new Error("Acesso não autorizado.");
  const profiles=p.data as {id:string;full_name:string}[];
  const employees=a.data as Employee[];
  const cities=c.data as City[];
  if(own.access_role==="dev")return {employees,profiles,cities};
  if(own.access_role!=="admin")throw new Error("Acesso não autorizado.");
  const {data:profile,error:profileError}=await db.from("profiles").select("city_id").eq("id",user.id).single();
  if(profileError||!profile?.city_id)throw new Error("Administrador sem município vinculado.");
  return {employees:employees.filter(e=>!e.city_id||e.city_id===profile.city_id),profiles,cities:cities.filter(c=>c.id===profile.city_id)};
 }});
 return <Card><CardHeader><CardTitle>Solicitações de acesso</CardTitle></CardHeader><CardContent className="space-y-4">{q.isPending?<p>Carregando…</p>:q.isError?<p role="alert">Não foi possível consultar as solicitações.</p>:q.data?.employees.length===0?<p>Nenhuma solicitação.</p>:q.data?.employees.map(e=><EmployeeReview key={e.user_id+"-"+e.approval_status+"-"+e.city_id} employee={e} name={q.data?.profiles.find(p=>p.id===e.user_id)?.full_name??"Solicitante"} cities={q.data?.cities??[]} refresh={()=>{void qc.invalidateQueries({queryKey:["access-review"]});void qc.invalidateQueries({queryKey:["admin-users"]});}}/>)}</CardContent></Card>;
}
function EmployeeReview({employee,name,cities,refresh}:{employee:Employee;name:string;cities:City[];refresh:()=>void}){
 const [city,setCity]=useState(employee.city_id??(employee.requested_municipality?suggestedCity(employee,cities):(cities.length===1?cities[0].id:""))), [code,setCode]=useState(employee.employee_code??""),[busy,setBusy]=useState(false);
 async function decide(decision:string){
  setBusy(true);try{
   const {error}=await (supabase as any).rpc("labpro_review_employee",{target:employee.user_id,decision,assigned_city:decision==="approved"?city:null,staff_code:decision==="approved"?code.trim():null});
   if(error)throw new Error(error.message);toast.success("Solicitação atualizada.");refresh();
  }catch(e){const message=e instanceof Error?e.message:"Não foi possível atualizar a solicitação.";
   const friendly:Record<string,string>={"Employee outside administrator city":"O município não pertence à sua autorização. Para outro município, solicite ao DEV / Owner.","Email not confirmed":"O funcionário precisa confirmar o e-mail.","Invalid city":"Selecione um município autorizado.","Employee identifier required":"Informe uma identificação interna válida.","Invalid employee":"Esta conta não pode ser alterada nesta área.","Forbidden":"Sua sessão não tem autorização para esta operação."};
   toast.error(friendly[message]??(/duplicate key|unique constraint/i.test(message)?"Esta identificação interna já está em uso.":message));}finally{setBusy(false);}
 }
 return <div className="rounded-lg border p-3 space-y-2"><div className="font-semibold">{name}</div><p className="text-sm text-muted-foreground">Situação: {({pending:"Pendente",approved:"Aprovado",rejected:"Recusado",suspended:"Suspenso"} as Record<string,string>)[employee.approval_status]}</p><div className="rounded-md border bg-muted/30 p-2 text-sm"><strong>Município solicitado:</strong> {requestedLabel(employee)}{employee.requested_municipality&&!suggestedCity(employee,cities)&&<p className="text-xs text-muted-foreground">Sem correspondência única entre seus municípios autorizados. Encaminhe ao DEV ou confirme com o solicitante antes de definir outro vínculo.</p>}</div><Label>Município autorizado</Label><p className="text-xs text-muted-foreground">Apenas municípios permitidos para esta conta. Outros vínculos devem ser definidos pelo DEV / Owner.</p><select className="w-full rounded-md border bg-background p-2" value={city} onChange={e=>setCity(e.target.value)}><option value="">Selecione</option>{cities.map(c=><option key={c.id} value={c.id}>{c.name} / {c.uf}</option>)}</select><Label>Identificação interna única</Label><Input value={code} maxLength={80} onChange={e=>setCode(e.target.value)}/><div className="flex flex-wrap gap-2"><Button disabled={busy||!city||!code.trim()} onClick={()=>void decide("approved")}>Aprovar / atualizar vínculo</Button><Button variant="outline" disabled={busy} onClick={()=>void decide("rejected")}>Recusar</Button><Button variant="outline" disabled={busy} onClick={()=>void decide("suspended")}>Suspender</Button></div></div>;
}
