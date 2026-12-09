import { lazy,Suspense,useEffect,useRef,useState } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { usePortalReady } from "@/hooks/use-portal-ready";
import { recordLogin } from "@/lib/admin-users.functions";
import { supabase } from "@/integrations/supabase/client";
import { readAccess,type AccessRole,type AccessState } from "@/lib/access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card,CardContent,CardHeader,CardTitle,CardDescription } from "@/components/ui/card";
import { DentalMark } from "@/components/dental-mark";
import { toast } from "sonner";

type SignupMunicipality={name:string;uf:string};
const EmployeePortal=lazy(()=>import("@/components/employee-portal").then(m=>({default:m.EmployeePortal})));
const DevPortal=lazy(()=>import("@/components/dev-portal").then(m=>({default:m.DevPortal})));

// A stalled preview-auth broker or network request must not leave the UI
// waiting indefinitely. The deadline never grants access.
async function withAccessDeadline<T>(work:PromiseLike<T>):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    return await Promise.race([work,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(new Error("Tempo limite ao verificar a sessão. Tente novamente ou abra a prévia em outra aba.")),12000);
    })]);
  }finally{if(timer!==undefined)clearTimeout(timer);}
}

const titles = {admin:"Administração",employee:"Portal de Atendimento Odontológico",dev:"DEV / Owner Center"};
export function AccessGateway({mode}:{mode:AccessRole}) {
  const [busy,setBusy]=useState(false), [email,setEmail]=useState(""), [password,setPassword]=useState(""), [name,setName]=useState(""), [confirm,setConfirm]=useState("");
  const [municipality,setMunicipality]=useState("");
  const [signup,setSignup]=useState(false), [access,setAccess]=useState<AccessState|null>(null), [signed,setSigned]=useState(false), [checking,setChecking]=useState(true);
  const [issue,setIssue]=useState("");
  const [userId,setUserId]=useState("");
  const qc=useQueryClient();
  const portalReady=usePortalReady();
  const municipalities=useQuery({queryKey:["signup-municipalities"],enabled:mode==="employee"&&signup&&!signed&&!checking&&portalReady,queryFn:async({signal})=>{const {data,error}=await (supabase as any).rpc("labpro_signup_municipalities").abortSignal(signal);if(error||!Array.isArray(data)||!data.every((x:SignupMunicipality)=>typeof x?.name==="string"&&typeof x?.uf==="string"))throw Error("Lista indisponível");return data as SignupMunicipality[];},staleTime:0,gcTime:0,retry:false});
  const cityKey=(c:SignupMunicipality)=>JSON.stringify([c.name,c.uf]);
  const selectedCity=municipalities.isError?undefined:municipalities.data?.find(c=>cityKey(c)===municipality);
  const requestVersion=useRef(0), previousUser=useRef<string|null|undefined>(undefined),checkingRequest=useRef<number|null>(null);
  async function check(quiet=false){
    if(quiet&&checkingRequest.current!==null)return;
    const version=++requestVersion.current;
    checkingRequest.current=version;
    if(!quiet){setChecking(true);setIssue("");setAccess(null);}
    try{
      const {data:{session},error}=await withAccessDeadline(supabase.auth.getSession());
      if(version!==requestVersion.current)return;
      if(error)throw error;
      const next=session?.user.id??null;
      if(previousUser.current!==undefined&&previousUser.current!==next){
        qc.clear();setAccess(null);setChecking(true);
      }
      previousUser.current=next;
      setSigned(!!session);setUserId(next??"");
      if(!session){setAccess(null);setIssue("");return;}
      const a=await withAccessDeadline(readAccess(session.user.id));
      if(version!==requestVersion.current)return;
      setAccess(a);setIssue("");
      if(a.status==="approved"&&mode==="admin"){if(a.role==="admin")window.location.replace("/dashboard");else if(a.role==="dev")window.location.replace("/dev");}
    }catch(e){
      if(version===requestVersion.current){setAccess(null);setIssue(e instanceof Error?e.message:"Falha na verificação.");}
    }finally{
      if(checkingRequest.current===version)checkingRequest.current=null;
      if(version===requestVersion.current)setChecking(false);
    }
  }
  useEffect(()=>{
    void check();
    const interval=window.setInterval(()=>void check(true),10000);
    let scheduled: number|undefined;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      const next=session?.user.id??null;
      if(previousUser.current!==undefined&&previousUser.current!==next){
        ++requestVersion.current;
        previousUser.current=next;
        qc.clear();setAccess(null);setChecking(true);
        setUserId(next??"");setSigned(!!next);
        if(scheduled!==undefined)window.clearTimeout(scheduled);
        scheduled=window.setTimeout(()=>void check(),0);
      }
    });
    return ()=>{++requestVersion.current;checkingRequest.current=null;window.clearInterval(interval);if(scheduled!==undefined)window.clearTimeout(scheduled);subscription.unsubscribe();};
  },[mode,qc]);
  async function submit(e:React.FormEvent){
    e.preventDefault();if(mode==="employee"&&!portalReady){toast.info("Portal em preparação. Aguarde a liberação.");return;}setBusy(true);
    try{
      if(signup && mode==="employee"){
        if(password!==confirm) throw new Error("As senhas não conferem.");
        if(!selectedCity)throw new Error("Selecione um município cadastrado.");
        const {error}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{full_name:name.trim(),requested_municipality:selectedCity.name,requested_uf:selectedCity.uf},emailRedirectTo:window.location.origin+"/funcionarios"}});
        if(error) throw error;
        toast.success("Solicitação recebida. Confirme seu e-mail e aguarde a administração.");
        setSignup(false);
      }else{
        const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(error) throw error;
        try { await recordLogin(); } catch { /* audit is best effort; never grants access */ }
      }
      await check();
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível continuar.");}
    finally{setBusy(false);}
  }
  async function leave(){const {error}=await supabase.auth.signOut();if(error){toast.error(error.message);return;}window.location.replace(mode==="dev"?"/dev":"/");}
  if(!checking&&!issue&&signed&&access?.role===mode&&access.status==="approved"&&userId&&mode!=="admin"&&(mode==="dev"||portalReady))return <div className={mode==="dev"?"dark min-h-screen bg-background text-foreground p-4 md:p-8":"employee-clinical employee-shell employee-photo-shell min-h-screen bg-background p-4 md:p-8"}>{mode==="employee"&&<div className="employee-photo-backdrop no-print" aria-hidden="true"><img src="https://images.pexels.com/photos/5355858/pexels-photo-5355858.jpeg?auto=compress&cs=tinysrgb&w=1920" srcSet="https://images.pexels.com/photos/5355858/pexels-photo-5355858.jpeg?auto=compress&cs=tinysrgb&w=960 960w, https://images.pexels.com/photos/5355858/pexels-photo-5355858.jpeg?auto=compress&cs=tinysrgb&w=1920 1920w" sizes="100vw" alt="" referrerPolicy="no-referrer" decoding="async" fetchPriority="low" onError={e=>{e.currentTarget.hidden=true;}}/></div>}<div className="mx-auto max-w-6xl space-y-5"><header className="flex items-center justify-between"><div><h1 className="text-2xl font-bold">{titles[mode]}</h1><p className="text-sm text-muted-foreground">LabProt</p></div><Button variant="outline" onClick={()=>void leave()}>Sair</Button></header><Suspense fallback={<div role="status" className="space-y-3 rounded-xl border bg-card p-5"><p>Carregando painel autorizado…</p><div aria-hidden="true" className="h-16 animate-pulse rounded-lg bg-muted"/><div aria-hidden="true" className="h-24 animate-pulse rounded-lg bg-muted"/></div>}>{mode==="dev"?<DevPortal key={userId} userId={userId}/>:<EmployeePortal key={userId+":"+(access.cityId??"none")} userId={userId} cityId={access.cityId}/>}</Suspense></div></div>;
  return <div className={(mode==="employee"?"employee-clinical employee-shell ":"")+"flex min-h-screen items-center justify-center bg-background p-5"}>
    <Card className="w-full max-w-md">
      <CardHeader><div className="mb-3 flex items-center gap-3"><DentalMark className={mode==="employee"?"employee-brand h-12 w-12":"h-12 w-12"}/><div className="font-bold">LabProt</div></div><CardTitle>{titles[mode]}</CardTitle><CardDescription>{mode==="dev"?"Acesso técnico exclusivo":mode==="admin"?"Acesso exclusivo da administração":"Solicite acesso ou entre na sua conta."}</CardDescription></CardHeader>
      <CardContent className="space-y-4">
      {mode==="employee"&&!portalReady?<p role="status">Portal em preparação. O acesso e o cadastro serão liberados após a ativação segura.</p>:checking?<p role="status">Verificando autorização…</p>:signed?<div className="space-y-3">
        {issue?<p role="alert">{issue} Nenhum dado foi liberado.</p>:access?.role!==mode?<p role="alert">Esta conta não possui acesso a esta área.</p>:access.status!=="approved"?<><h2 className="font-semibold">{access.status==="pending"?"Cadastro em análise":"Acesso não autorizado"}</h2><p className="text-sm text-muted-foreground">Contate a administração. Nenhuma informação do laboratório está disponível.</p></>:<p className="text-sm text-muted-foreground">{mode==="dev"?"Área técnica em preparação. A ativação exige MFA e provisionamento privado.":mode==="employee"?"Conta autorizada. O módulo de atendimentos ainda está em preparação.":"Verificando acesso…"}</p>}
        <Button variant="outline" className="w-full" onClick={()=>void check()}>Verificar situação</Button><Button className="w-full" variant="outline" onClick={()=>void leave()}>Sair</Button>
      </div>:<form onSubmit={submit} className="space-y-3">
        {issue&&<div className="space-y-2"><p role="alert" className="text-sm text-destructive">{issue}</p><Button type="button" variant="outline" className="w-full" onClick={()=>void check()}>Tentar verificar sessão novamente</Button></div>}
        {signup&&mode==="employee"&&<div><Label htmlFor="name">Nome completo</Label><Input id="name" value={name} onChange={e=>setName(e.target.value)} required maxLength={150}/></div>}
        {signup&&mode==="employee"&&<div className="space-y-2"><Label htmlFor="requested-municipality">Município desejado *</Label><select id="requested-municipality" className="w-full rounded-md border bg-background p-2" value={selectedCity?municipality:""} onChange={e=>setMunicipality(e.target.value)} required disabled={busy||municipalities.isPending||municipalities.isError}><option value="" disabled>{municipalities.isPending?"Carregando municípios…":"Selecione o município"}</option>{!municipalities.isError&&municipalities.data?.map(c=><option key={cityKey(c)} value={cityKey(c)}>{c.name} — {c.uf}</option>)}</select>{municipalities.isError?<div role="alert" className="text-sm text-destructive">Não foi possível carregar os municípios. <Button type="button" size="sm" variant="outline" onClick={()=>void municipalities.refetch()}>Tentar novamente</Button></div>:municipalities.data?.length===0?<p className="text-sm text-muted-foreground">Nenhum município disponível. Procure a administração.</p>:<p className="text-xs text-muted-foreground">Não encontrou seu município? Solicite o cadastro à administração.</p>}<p className="text-xs text-muted-foreground">A escolha é apenas uma solicitação. A administração confirma o município e libera o acesso.</p></div>}
        <div><Label htmlFor="email">E-mail</Label><Input id="email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/></div>
        <div><Label htmlFor="password">Senha</Label><Input id="password" type="password" autoComplete={signup?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} minLength={signup?8:undefined} required/></div>
        {signup&&mode==="employee"&&<div><Label htmlFor="confirm">Confirmar senha</Label><Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/></div>}
        <Button type="submit" className="w-full" disabled={busy||(signup&&mode==="employee"&&!selectedCity)}>{busy?"Aguarde…":signup?"Solicitar cadastro":"Entrar"}</Button>
        {mode==="employee"&&<Button type="button" variant="ghost" className="w-full" onClick={()=>{setSignup(!signup);setMunicipality("");setPassword("");setConfirm("");}}>{signup?"Já tenho conta":"Solicitar acesso"}</Button>}
      </form>}
      <a className="block text-center text-sm text-primary underline" href="/recuperar-senha">Esqueci minha senha</a>
      {mode!=="dev"&&<a className="block rounded-md border px-3 py-2 text-center text-sm font-medium text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" href="/">← Voltar à escolha de acesso</a>}
      </CardContent>
    </Card>
  </div>;
}
