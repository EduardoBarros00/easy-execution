import { useEffect,useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { readAccess,type AccessRole,type AccessState } from "@/lib/access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card,CardContent,CardHeader,CardTitle,CardDescription } from "@/components/ui/card";
import { DentalMark } from "@/components/dental-mark";
import { toast } from "sonner";
import { EmployeePortal } from "@/components/employee-portal";
import { DevPortal } from "@/components/dev-portal";

const titles = {admin:"Administração",employee:"Portal do funcionário",dev:"DEV Center"};
export function AccessGateway({mode}:{mode:AccessRole}) {
  const [busy,setBusy]=useState(false), [email,setEmail]=useState(""), [password,setPassword]=useState(""), [name,setName]=useState(""), [confirm,setConfirm]=useState("");
  const [signup,setSignup]=useState(false), [access,setAccess]=useState<AccessState|null>(null), [signed,setSigned]=useState(false), [checking,setChecking]=useState(true);
  const [issue,setIssue]=useState("");
  const [userId,setUserId]=useState("");
  async function check(quiet=false){
    if(!quiet){setChecking(true); setIssue(""); setAccess(null);}
    try{
      const {data:{session},error}=await supabase.auth.getSession();
      if(error) throw error;
      setSigned(!!session); setUserId(session?.user.id??"");
      if(!session){setAccess(null);setIssue("");return;}
      const a=await readAccess(session.user.id);
      setAccess(a);setIssue("");
      if(a.role===mode && a.status==="approved" && mode==="admin") window.location.replace("/dashboard");
    }catch(e){setAccess(null);setIssue(e instanceof Error?e.message:"Falha na verificação.");}
    finally{setChecking(false);}
  }
  useEffect(()=>{void check();const interval=window.setInterval(()=>void check(true),10000);return ()=>window.clearInterval(interval);},[mode]);
  async function submit(e:React.FormEvent){
    e.preventDefault();setBusy(true);
    try{
      if(signup && mode==="employee"){
        if(password!==confirm) throw new Error("As senhas não conferem.");
        const {error}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{full_name:name.trim()},emailRedirectTo:window.location.origin+"/funcionarios"}});
        if(error) throw error;
        toast.success("Solicitação recebida. Confirme seu e-mail e aguarde a administração.");
        setSignup(false);
      }else{
        const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(error) throw error;
      }
      await check();
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível continuar.");}
    finally{setBusy(false);}
  }
  async function leave(){const {error}=await supabase.auth.signOut();if(error){toast.error(error.message);return;}window.location.replace(mode==="admin"?"/login":mode==="employee"?"/funcionarios":"/dev");}
  if(!checking&&!issue&&signed&&access?.role===mode&&access.status==="approved"&&userId&&mode!=="admin")return <div className={mode==="dev"?"dark min-h-screen bg-background text-foreground p-4 md:p-8":"min-h-screen bg-background p-4 md:p-8"}><div className="mx-auto max-w-6xl space-y-5"><header className="flex items-center justify-between"><div><h1 className="text-2xl font-bold">{titles[mode]}</h1><p className="text-sm text-muted-foreground">LABPRO 2</p></div><Button variant="outline" onClick={()=>void leave()}>Sair</Button></header>{mode==="dev"?<DevPortal userId={userId}/>:<EmployeePortal userId={userId}/>}</div></div>;
  return <div className="flex min-h-screen items-center justify-center bg-background p-5">
    <Card className="w-full max-w-md">
      <CardHeader><div className="mb-3 flex items-center gap-3"><DentalMark className="h-12 w-12"/><div className="font-bold">LabProt · LABPRO 2</div></div><CardTitle>{titles[mode]}</CardTitle><CardDescription>{mode==="dev"?"Acesso técnico exclusivo":mode==="admin"?"Acesso exclusivo da administração":"Solicite acesso ou entre na sua conta."}</CardDescription></CardHeader>
      <CardContent className="space-y-4">
      {checking?<p role="status">Verificando autorização…</p>:signed?<div className="space-y-3">
        {issue?<p role="alert">{issue} Nenhum dado foi liberado.</p>:access?.role!==mode?<p role="alert">Esta conta não possui acesso a esta área.</p>:access.status!=="approved"?<><h2 className="font-semibold">{access.status==="pending"?"Cadastro em análise":"Acesso não autorizado"}</h2><p className="text-sm text-muted-foreground">Contate a administração. Nenhuma informação do laboratório está disponível.</p></>:<p className="text-sm text-muted-foreground">{mode==="dev"?"Área técnica em preparação. A ativação exige MFA e provisionamento privado.":mode==="employee"?"Conta autorizada. O módulo de atendimentos ainda está em preparação.":"Verificando acesso…"}</p>}
        <Button variant="outline" className="w-full" onClick={()=>void check()}>Verificar situação</Button><Button className="w-full" variant="outline" onClick={()=>void leave()}>Sair</Button>
      </div>:<form onSubmit={submit} className="space-y-3">
        {issue&&<p role="alert" className="text-sm text-destructive">{issue}</p>}
        {signup&&mode==="employee"&&<div><Label htmlFor="name">Nome completo</Label><Input id="name" value={name} onChange={e=>setName(e.target.value)} required maxLength={150}/></div>}
        <div><Label htmlFor="email">E-mail</Label><Input id="email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/></div>
        <div><Label htmlFor="password">Senha</Label><Input id="password" type="password" autoComplete={signup?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} minLength={signup?8:undefined} required/></div>
        {signup&&mode==="employee"&&<div><Label htmlFor="confirm">Confirmar senha</Label><Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/></div>}
        <Button type="submit" className="w-full" disabled={busy}>{busy?"Aguarde…":signup?"Solicitar cadastro":"Entrar"}</Button>
        {mode==="employee"&&<Button type="button" variant="ghost" className="w-full" onClick={()=>{setSignup(!signup);setPassword("");setConfirm("");}}>{signup?"Já tenho conta":"Solicitar acesso"}</Button>}
      </form>}
      {mode==="admin"&&<a className="block text-center text-sm text-primary underline" href="/funcionarios">Portal dos funcionários</a>}
      {mode==="employee"&&<a className="block text-center text-sm text-primary underline" href="/login">Área administrativa</a>}
      </CardContent>
    </Card>
  </div>;
}
