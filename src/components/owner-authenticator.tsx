import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {toast} from "sonner";

export function OwnerAuthenticator({userId}:{userId:string}){
 const qc=useQueryClient();
 const key=["owner-authenticators",userId];
 const [pending,setPending]=useState<{id:string;qr:string}|null>(null);
 const [code,setCode]=useState(""),[busy,setBusy]=useState(false);
 const factors=useQuery({queryKey:key,queryFn:async()=>{
  const {data,error}=await supabase.auth.mfa.listFactors();
  if(error)throw error;
  return data.totp.filter(f=>f.status==="verified");
 },retry:false,gcTime:0});
 async function assertSession(){
  const {data:{user},error}=await supabase.auth.getUser();
  if(error||user?.id!==userId)throw new Error("Sessão inválida. Entre novamente.");
  const aal=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if(aal.error||aal.data.currentLevel!=="aal2")throw new Error("Confirme a autenticação em duas etapas.");
 }
 async function start(){
  if(busy||pending)return;
  setBusy(true);
  try{
   await assertSession();
   const {data,error}=await supabase.auth.mfa.enroll({factorType:"totp",friendlyName:"LABPRO DEV "+new Date().toISOString()});
   if(error)throw error;
   setPending({id:data.id,qr:data.totp.qr_code});setCode("");
  }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível iniciar a troca.");}
  finally{setBusy(false);}
 }
 async function verify(e:React.FormEvent){
  e.preventDefault();if(busy||!pending)return;setBusy(true);
  try{
   await assertSession();
   const {error}=await supabase.auth.mfa.challengeAndVerify({factorId:pending.id,code:code.trim()});
   if(error)throw error;
   setPending(null);setCode("");
   await qc.invalidateQueries({queryKey:key});
   await qc.invalidateQueries({queryKey:["dev-aal",userId]});
   toast.success("Novo autenticador confirmado. Agora você pode remover o antigo.");
  }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível verificar o código.");}
  finally{setBusy(false);}
 }
 async function remove(id:string){
  if(busy||pending)return;
  if(!window.confirm("Remover somente este autenticador? Mantenha o novo configurado no seu celular."))return;
  setBusy(true);
  try{
   await assertSession();
   const {data,error}=await supabase.auth.mfa.listFactors();
   if(error)throw error;
   const verified=data.totp.filter(f=>f.status==="verified");
   if(verified.length<2||!verified.some(f=>f.id===id))throw new Error("Mantenha pelo menos um outro autenticador confirmado.");
   const {error:removeError}=await supabase.auth.mfa.unenroll({factorId:id});
   if(removeError)throw removeError;
   toast.success("Autenticador removido. Confirme novamente a sessão se solicitado.");
   await qc.invalidateQueries({queryKey:key});
   await qc.invalidateQueries({queryKey:["dev-aal",userId]});
  }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível remover o autenticador.");}
  finally{setBusy(false);}
 }
 return <Card><CardHeader><CardTitle>Segurança da conta DEV</CardTitle></CardHeader><CardContent className="space-y-3">
 <p className="text-sm text-muted-foreground">Para substituir uma chave, primeiro confirme o novo autenticador. Só depois remova o anterior. Nunca envie capturas do QR ou códigos.</p>
 {factors.isError?<p role="alert">Não foi possível consultar os autenticadores.</p>:factors.isPending?<p>Carregando…</p>:factors.data?.map(f=><div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"><div><p className="font-medium">{f.friendly_name??"Autenticador"}</p><p className="text-xs text-muted-foreground">Confirmado · {new Date(f.created_at).toLocaleString("pt-BR")}</p></div><Button variant="outline" disabled={busy||!!pending||(factors.data?.length??0)<2} onClick={()=>void remove(f.id)}>Remover este autenticador</Button></div>)}
 {!pending?<Button variant="outline" disabled={busy||factors.isPending||factors.isError} onClick={()=>void start()}>Cadastrar novo autenticador</Button>:<form className="space-y-3" onSubmit={verify}><p>Escaneie o novo QR no aplicativo autenticador. Não compartilhe esta imagem.</p><img src={pending.qr} alt="QR privado de configuração do novo autenticador" className="h-40 w-40"/><Input aria-label="Código do novo autenticador" value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required/><Button disabled={busy}>Confirmar novo autenticador</Button></form>}
 </CardContent></Card>;
}
