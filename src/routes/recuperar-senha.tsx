import {createFileRoute} from "@tanstack/react-router";
import {useEffect,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Card,CardHeader,CardTitle,CardContent,CardDescription} from "@/components/ui/card";
import {toast} from "sonner";
export const Route=createFileRoute("/recuperar-senha")({head:()=>({meta:[{title:"Recuperar senha — LabProt"}]}),component:PasswordRecovery});
function PasswordRecovery(){
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[confirm,setConfirm]=useState(""),[account,setAccount]=useState<{id:string;email:string}|null>(null),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[checking,setChecking]=useState(true);
 useEffect(()=>{
  let live=true;
  let request=0;
  let timer:number|undefined;
  async function check(){
   const version=++request;
   try{
    const {data,error}=await supabase.auth.getUser();
    if(live&&version===request)setAccount(!error&&data.user?.email?{id:data.user.id,email:data.user.email}:null);
   }catch{if(live&&version===request)setAccount(null);}
   finally{if(live&&version===request)setChecking(false);}
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
   if(event==="PASSWORD_RECOVERY"||event==="SIGNED_IN"||event==="SIGNED_OUT"){
    if(timer!==undefined)window.clearTimeout(timer);
    timer=window.setTimeout(()=>void check(),0);
   }
  });
  void check();
  return ()=>{live=false;subscription.unsubscribe();if(timer!==undefined)window.clearTimeout(timer);};
 },[]);
 async function requestReset(e:React.FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);
  try{
   const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:window.location.origin+"/recuperar-senha"});
   if(error)throw error;
   setSent(true);
  }catch{toast.error("Não foi possível solicitar a recuperação. Confira a conexão e tente novamente.");}
  finally{setBusy(false);}
 }
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy||!account)return;
  if(password.length<12||password!==confirm){toast.error("Use pelo menos 12 caracteres e confirme a senha.");return;}
  setBusy(true);
  try{
   const {data,error}=await supabase.auth.getUser();
   if(error||data.user?.id!==account.id)throw new Error("Sessão inválida. Solicite outro link.");
   const result=await supabase.auth.updateUser({password});
   if(result.error)throw result.error;
   setPassword("");setConfirm("");
   const signOut=await supabase.auth.signOut({scope:"global"});
   if(signOut.error){toast.warning("Senha atualizada. Encerre sua sessão antes de continuar.");return;}
   toast.success("Senha atualizada. Entre novamente.");
   window.location.replace("/login");
  }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível atualizar a senha.");}
  finally{setBusy(false);}
 }
 return <main className="flex min-h-screen items-center justify-center bg-background p-5"><Card className="w-full max-w-md"><CardHeader><CardTitle>Recuperação de senha</CardTitle><CardDescription>LABPRO 2 · Acesso seguro</CardDescription></CardHeader><CardContent className="space-y-4">
 {checking?<p role="status">Verificando sessão…</p>:account?<form className="space-y-3" onSubmit={save}>
 <p className="text-sm">Alterar a senha da conta autenticada: <strong>{account.email}</strong>. Confira o endereço antes de continuar.</p>
 <div><Label htmlFor="new-password">Nova senha</Label><Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength={12} required/></div>
 <div><Label htmlFor="confirm-password">Confirmar nova senha</Label><Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} minLength={12} required/></div>
 <Button type="submit" disabled={busy} className="w-full">Salvar nova senha</Button>
 <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={async()=>{const {error}=await supabase.auth.signOut({scope:"local"});if(error){toast.error("Não foi possível sair.");return;}setAccount(null);setPassword("");setConfirm("");}}>Usar outra conta</Button>
 </form>:<form className="space-y-3" onSubmit={requestReset}>
 <Label htmlFor="recovery-email">E-mail da conta</Label><Input id="recovery-email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/>
 <Button type="submit" disabled={busy} className="w-full">Enviar link de recuperação</Button>
 {sent&&<p role="status" className="text-sm">Se o endereço estiver cadastrado, você receberá um link. Verifique também a caixa de spam.</p>}
 </form>}
 <div className="flex flex-wrap justify-center gap-3 text-sm"><a className="underline" href="/login">Administração</a><a className="underline" href="/funcionarios">Funcionários</a><a className="underline" href="/dev">DEV</a></div>
 </CardContent></Card></main>;
}
