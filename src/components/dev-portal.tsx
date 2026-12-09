import {lazy,Suspense,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";

import {usePortalReady} from "@/hooks/use-portal-ready";
import {toast} from "sonner";
const EmployeePortal=lazy(()=>import("@/components/employee-portal").then(m=>({default:m.EmployeePortal})));
const DevCommandCenter=lazy(()=>import("@/components/dev-command-center").then(m=>({default:m.DevCommandCenter})));
export function DevPortal({userId}:{userId:string}){
 const portalReady=usePortalReady();
 const [previewOnly,setPreviewOnly]=useState(false);
 const qc=useQueryClient();const [factor,setFactor]=useState(""),[secret,setSecret]=useState(""),[qr,setQr]=useState(""),[code,setCode]=useState(""),[busy,setBusy]=useState(false);
 const key=["dev-aal",userId];
 const q=useQuery({queryKey:key,queryFn:async()=>{const {data,error}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();if(error)throw error;return data.currentLevel;},refetchInterval:10000,retry:false,gcTime:0});
 async function setup(){
  setBusy(true);try{
   const {data,error}=await supabase.auth.mfa.listFactors();if(error)throw error;
   const existing=data.totp.find(f=>f.status==="verified");
   if(existing){setFactor(existing.id);return;}
   const {data:enrolled,error:enrollError}=await supabase.auth.mfa.enroll({factorType:"totp",friendlyName:"LABPRO DEV"});
   if(enrollError)throw enrollError;
   setFactor(enrolled.id);setQr(enrolled.totp.qr_code);setSecret(enrolled.totp.secret);
  }catch(e){toast.error(e instanceof Error?e.message:"Falha ao preparar MFA.");}finally{setBusy(false);}
 }
 async function verify(e:React.FormEvent){e.preventDefault();setBusy(true);try{const {error}=await supabase.auth.mfa.challengeAndVerify({factorId:factor,code:code.trim()});if(error)throw error;setCode("");setQr("");setSecret("");await qc.invalidateQueries({queryKey:key});}catch(e){toast.error(e instanceof Error?e.message:"Código inválido.");}finally{setBusy(false);}}
 if(q.isPending)return <p>Verificando autenticação adicional…</p>;
 if(q.isError)return <p role="alert">Não foi possível verificar a segurança da sessão.</p>;
 if(q.data==="aal2")return <Suspense fallback={<p role="status">Carregando painel DEV…</p>}><DevCommandCenter userId={userId} portalReady={portalReady}/></Suspense>;
 if(previewOnly)return <div className="space-y-4"><Card><CardHeader><CardTitle>Prévia de trabalho — DEV</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm">A autenticação adicional ainda não foi concluída. Esta prévia permite testar o formulário operacional com dados fictícios, sem consultas ou gravações de atendimentos reais. A gestão de usuários, o financeiro e o suporte real continuam protegidos.</p><Button variant="outline" onClick={()=>setPreviewOnly(false)}>Voltar à verificação em duas etapas</Button></CardContent></Card><Suspense fallback={<p role="status">Carregando simulação…</p>}><EmployeePortal userId="owner-preview" preview/></Suspense></div>;
 return <Card><CardHeader><CardTitle>Verificação em duas etapas</CardTitle></CardHeader><CardContent className="space-y-3"><p>O painel DEV requer um código do aplicativo autenticador.</p>{!factor?<Button disabled={busy} onClick={()=>void setup()}>Configurar / verificar autenticador</Button>:<form className="space-y-3" onSubmit={verify}>{qr&&<div><p>Escaneie o QR no seu autenticador ou use a chave abaixo. Não compartilhe esta chave.</p><img src={qr} alt="QR de configuração do autenticador" className="h-40 w-40"/><p className="break-all font-mono">{secret}</p></div>}<Input aria-label="Código de seis dígitos" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e=>setCode(e.target.value)}/><Button disabled={busy}>Verificar código</Button></form>}<Button type="button" variant="outline" onClick={()=>{setFactor("");setSecret("");setQr("");setCode("");setPreviewOnly(true);}} disabled={busy}>Testar interface agora (somente simulação)</Button></CardContent></Card>;
}
