import { useState } from "react";
import { usePortalReady } from "@/hooks/use-portal-ready";
import { useAuth } from "@/hooks/use-auth";
import { SupportChat } from "@/components/support-chat";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Moon, Sun, LogOut, Activity } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useTheme } from "@/hooks/use-theme";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export function AppHeader({ title }: { title?: string }) {
  const { dark, toggle } = useTheme();
  const portalReady=usePortalReady();
  const { user }=useAuth(); const [support,setSupport]=useState(false);
  const signOut = async () => {
    const {error}=await supabase.auth.signOut();
    if(error){toast.error(error.message);return;}
    window.location.replace("/login");
  };
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border/65 bg-background/82 px-3 backdrop-blur-xl md:px-6">
      <SidebarTrigger className="rounded-xl" />
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {title && <h1 className="truncate text-sm font-semibold md:text-base">{title}</h1>}
        <div className="hidden items-center gap-1.5 rounded-full border border-primary/15 bg-primary/7 px-2.5 py-1 text-[11px] font-medium text-primary md:flex">
          <Activity className="h-3.5 w-3.5" />
          Gestão odontológica
        </div>
      </div>
      {portalReady&&<Button variant="outline" size="sm" onClick={()=>setSupport(true)}>Suporte técnico</Button>}
      <Dialog open={portalReady&&support} onOpenChange={setSupport}><DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Suporte técnico</DialogTitle></DialogHeader>{support&&user&&<SupportChat userId={user.id} mode="requester"/>}</DialogContent></Dialog>
      <Button variant="ghost" size="icon" className="rounded-xl" onClick={toggle} aria-label="Alternar tema">
        {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </Button>
      <Button variant="ghost" size="icon" className="rounded-xl text-muted-foreground hover:text-destructive" onClick={signOut} aria-label="Sair">
        <LogOut className="h-4 w-4" />
      </Button>
    </header>
  );
}
