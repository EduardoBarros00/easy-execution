import {LabProtAssistant} from "@/components/labprot-assistant";
import { createFileRoute,Outlet,useNavigate,useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { SidebarProvider,SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { AppHeader } from "@/components/app-header";
import { useAuth } from "@/hooks/use-auth";
import { readAccess } from "@/lib/access";
import { supabase } from "@/integrations/supabase/client";
import { usePortalReady } from "@/hooks/use-portal-ready";
import { Loader2 } from "lucide-react";
export const Route=createFileRoute("/_authenticated")({component:AuthenticatedLayout});
function AuthenticatedLayout(){
 const {user,loading}=useAuth(); const navigate=useNavigate(); const page=useRouterState({select:s=>s.location.pathname});
 const access=useQuery({queryKey:["labpro-access",user?.id],queryFn:()=>readAccess(user!.id),enabled:!!user&&!loading,retry:false,refetchInterval:10000,refetchOnWindowFocus:true,gcTime:0,staleTime:0});
 const ready=usePortalReady();
 const owner=access.data?.role==="dev"&&access.data.status==="approved";
 const aal=useQuery({queryKey:["owner-admin-aal",user?.id],queryFn:async()=>{const {data,error}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();if(error)throw error;return data.currentLevel;},enabled:!!owner&&ready,retry:false,refetchInterval:10000,gcTime:0});
 const allowed=!!user&&!loading&&!access.isError&&access.data?.status==="approved"&&(access.data.role==="admin"||(owner&&ready&&!aal.isError&&aal.data==="aal2"));
 useEffect(()=>{if(!loading && (!user || access.isError || (access.data && !allowed && (!owner||!ready||!aal.isPending)))) { if(owner)window.location.replace("/dev");else void navigate({to:"/login",replace:true}); }},[loading,user,access.isError,access.data,allowed,owner,ready,aal.isPending,navigate]);
 if(!allowed) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Verificando autorização"/></div>;
 return <SidebarProvider><div className="relative flex min-h-screen w-full"><AppSidebar/><SidebarInset className="flex min-w-0 flex-1 flex-col bg-transparent"><AppHeader/>{owner&&<div className="border-b p-3 text-sm">Visão administrativa · conta proprietária <a href="/dev" className="ml-3 underline">Voltar ao DEV</a></div>}<main className="flex-1 p-4 md:p-6 lg:p-8"><div className="mx-auto w-full max-w-[1600px]"><Outlet/></div></main></SidebarInset><LabProtAssistant key={"assistant:"+user!.id} portal="admin" page={page} onNavigate={target=>{if(["/dashboard","/agenda","/os","/pacientes","/prontuarios","/dentistas","/proteticos","/tipos-atendimento","/cidades","/clientes","/fornecedores","/valores-cidade","/financeiro","/despesas","/relatorios","/configuracoes","/usuarios"].includes(target))void navigate({to:target as "/dashboard"});}}/></div></SidebarProvider>;
}
