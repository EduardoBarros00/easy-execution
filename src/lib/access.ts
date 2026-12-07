import { supabase } from "@/integrations/supabase/client";
export type AccessRole = "admin" | "employee" | "dev";
export type AccessState = { role: AccessRole; status: "pending" | "approved" | "rejected" | "suspended"; cityId: string | null };
export async function readAccess(userId: string): Promise<AccessState> {
  // Temporary bridge until generated database types include the new table.
  const db = supabase as any;
  const [{data:a,error:ae},{data:p,error:pe}] = await Promise.all([
    db.from("labpro_access").select("access_role,approval_status,city_id").eq("user_id",userId).maybeSingle(),
    db.from("profiles").select("active,access_expires_at").eq("id",userId).maybeSingle(),
  ]);
  if(ae || pe || !a || !p) throw new Error("Não foi possível verificar sua autorização.");
  const {data:{user},error} = await supabase.auth.getUser();
  if(error || !user || user.id!==userId) throw new Error("Sessão inválida.");
  let status = a.approval_status as AccessState["status"];
  if(status==="approved" && (!p.active || !user.email_confirmed_at || (p.access_expires_at && new Date(p.access_expires_at).getTime()<=Date.now()))) status="suspended";
  return {role:a.access_role,status,cityId:a.city_id};
}
