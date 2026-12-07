import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
export function usePortalReady() {
 const q=useQuery({queryKey:["labpro-portal-ready"],queryFn:async()=>{
  const {data,error}=await (supabase as any).rpc("labpro_portal_ready");
  if(error)throw error; return data===true;
 },retry:false,refetchInterval:10000,refetchOnWindowFocus:true});
 return !q.isError && q.data===true;
}
