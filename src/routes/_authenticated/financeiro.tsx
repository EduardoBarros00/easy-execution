import { createFileRoute } from "@tanstack/react-router";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { brl, fmtDate } from "@/lib/format";
import { Wallet, TrendingUp, TrendingDown, UserCog, Truck, Stethoscope } from "lucide-react";

export const Route = createFileRoute("/_authenticated/financeiro")({
  head: () => ({ meta: [{ title: "Financeiro — LabProt" }] }),
  component: Financeiro,
});

type Group={count:number;cost:number;revenue:number};
type Summary={revenue:number;cost:number;supplierExpense:number;byTech:(Group&{id:string|null;name:string})[];byContractor:(Group&{id:string|null;contractor:string;dentist:string})[];bySupplier:{name:string;count:number;total:number;avg:number}[];byStatus:(Group&{status:string})[]};
type Entry={id:string;created_at:string;description:string|null;kind:string;status:string;amount:number};
function Financeiro() {
 const qc=useQueryClient();const [saving,setSaving]=useState<string|null>(null);
 async function changePayment(id:string,paid:boolean){if(saving||!window.confirm(paid?"Confirmar recebimento deste lançamento?":"Reabrir este lançamento como pendente?"))return;setSaving(id);try{const {data,error}=await supabase.from("finance_entries").update({status:paid?"paid":"pending",paid_at:paid?new Date().toISOString().slice(0,10):null}).eq("id",id).eq("kind","income").select("id").maybeSingle();if(error||!data)throw Error("Não foi possível alterar o pagamento.");toast.success(paid?"Recebimento confirmado.":"Lançamento reaberto.");void qc.invalidateQueries({queryKey:["finance_entries"]});void qc.invalidateQueries({queryKey:["dashboard"]});void qc.invalidateQueries({queryKey:["relatorios-full"]});}catch{toast.error("Não foi possível atualizar o pagamento.");}finally{setSaving(null);}}

  const [page,setPage]=useState(0),[kind,setKind]=useState("all"),[entryStatus,setEntryStatus]=useState("all");
  const summary=useQuery({queryKey:["finance_entries","summary"],queryFn:async({signal})=>{
    const {data,error}=await (supabase as any).rpc("labpro_admin_finance_summary").abortSignal(signal);
    if(error||!data||typeof data.revenue!=="number"||!Array.isArray(data.byTech)||!Array.isArray(data.byContractor)||!Array.isArray(data.bySupplier)||!Array.isArray(data.byStatus))throw Error("Resumo indisponível");
    return data as Summary;
  },staleTime:30000,gcTime:0,retry:false});
  const list=useQuery({queryKey:["finance_entries","page",page,kind,entryStatus],queryFn:async({signal})=>{
    const {data,error}=await (supabase as any).rpc("labpro_admin_finance_page",{page_number:page,entry_kind:kind,entry_status:entryStatus}).abortSignal(signal);
    if(error||!Array.isArray(data?.rows)||typeof data.total!=="number")throw Error("Lançamentos indisponíveis");
    return data as {rows:Entry[];total:number};
  },staleTime:15000,gcTime:0,retry:false});
  const total=list.data?.total??0,last=Math.max(0,Math.ceil(total/20)-1);
  useEffect(()=>{if(list.data&&page>last)setPage(last);},[list.data,page,last]);
  const entries=list.isError?[]:list.data?.rows??[];
  if(summary.isPending)return <div role="status" className="space-y-3"><PageHeader title="Financeiro" description="Carregando indicadores…"/><div className="grid gap-3 md:grid-cols-4">{Array.from({length:4},(_,i)=><div key={i} aria-hidden="true" className="h-28 animate-pulse rounded-xl bg-muted"/>)}</div></div>;
  if(summary.isError||!summary.data)return <Card><CardContent className="space-y-3 p-5"><p role="alert">Não foi possível consultar o resumo financeiro.</p><Button variant="outline" onClick={()=>void summary.refetch()}>Tentar novamente</Button></CardContent></Card>;
  const {revenue:totalRevenue,cost:totalCost,supplierExpense,byTech,byContractor,bySupplier,byStatus}=summary.data;
  const totalProfit=totalRevenue-totalCost-supplierExpense;
  return (data ?? []) as OS[];
    },
  });

  const { data: technicians = [] } = useQuery({
    queryKey: ["technicians_fin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("technicians").select("id, full_name, commission_pct");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers_fin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("id, name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: clients = [] } = useQuery({
    queryKey: ["clients_fin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("id, contractor_name, dentist_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  // Totais globais
  const totalRevenue = orders.reduce((s, o) => s + Number(o.price ?? 0), 0);
  const totalCost = orders.reduce((s, o) => s + Number(o.cost ?? 0), 0);
  const supplierExpense = entries
    .filter((e) => e.kind === "expense")
    .reduce((s, e) => s + Number(e.amount), 0);
  const totalProfit = totalRevenue - totalCost - supplierExpense;

  // Por protético — custo é a comissão do protético (cost da OS)
  const techMap = new Map(technicians.map((t) => [t.id, t]));
  const byTech = new Map<string, { name: string; count: number; cost: number; revenue: number }>();
  orders.forEach((o) => {
    const key = o.technician_id ?? "sem";
    const t = o.technician_id ? techMap.get(o.technician_id) : null;
    const name = t?.full_name ?? "Sem protético";
    const cur = byTech.get(key) ?? { name, count: 0, cost: 0, revenue: 0 };
    cur.count += 1;
    cur.cost += Number(o.cost ?? 0);
    cur.revenue += Number(o.price ?? 0);
    byTech.set(key, cur);
  });

  // Por contratante/dentista
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const byContractor = new Map<string, { contractor: string; dentist: string; count: number; revenue: number; cost: number }>();
  orders.forEach((o) => {
    const c = o.client_id ? clientMap.get(o.client_id) : null;
    const contractor = o.contractor_name || c?.contractor_name || c?.dentist_name || "Sem contratante";
    const dentist = o.dentist_name || c?.dentist_name || "—";
    const key = (o.client_id ?? "sem") + "|" + contractor;
    const cur = byContractor.get(key) ?? { contractor, dentist, count: 0, revenue: 0, cost: 0 };
    cur.count += 1;
    cur.revenue += Number(o.price ?? 0);
    cur.cost += Number(o.cost ?? 0);
    byContractor.set(key, cur);
  });

  // Por fornecedor (expense entries) — descrição livre, agrupamos por descrição
  const bySupplier = new Map<string, { name: string; count: number; total: number; avg: number }>();
  entries
    .filter((e) => e.kind === "expense")
    .forEach((e) => {
      const name = e.description || "Despesa";
      const cur = bySupplier.get(name) ?? { name, count: 0, total: 0, avg: 0 };
      cur.count += 1;
      cur.total += Number(e.amount);
      cur.avg = cur.total / cur.count;
      bySupplier.set(name, cur);
    });

  // Por status — média da despesa (cost) por OS em cada status
  const byStatus = new Map<string, { status: string; count: number; cost: number; revenue: number }>();
  orders.forEach((o) => {
    const cur = byStatus.get(o.status) ?? { status: o.status, count: 0, cost: 0, revenue: 0 };
    cur.count += 1;
    cur.cost += Number(o.cost ?? 0);
    cur.revenue += Number(o.price ?? 0);
    byStatus.set(o.status, cur);
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Financeiro" description="Visão completa de receitas, custos e lucro" />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard label="Receita Contratantes" value={brl(totalRevenue)} icon={TrendingUp} tone="success" />
        <StatCard label="Custo Protéticos" value={brl(totalCost)} icon={UserCog} tone="warning" />
        <StatCard label="Despesa Fornecedores" value={brl(supplierExpense)} icon={Truck} tone="destructive" />
        <StatCard label="Lucro Líquido" value={brl(totalProfit)} icon={Wallet} tone={totalProfit >= 0 ? "primary" : "destructive"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><UserCog className="h-4 w-4" /> Gastos por Protético</CardTitle></CardHeader>
          <CardContent>
            {byTech.length === 0 ? <p className="text-sm text-muted-foreground">Sem dados.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Protético</TableHead><TableHead className="text-right">OS</TableHead><TableHead className="text-right">Custo</TableHead><TableHead className="text-right">Média</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[...byTech].sort((a,b)=>b.cost-a.cost).map((t) => (
                    <TableRow key={t.id??"sem"}>
                      <TableCell>{t.name}</TableCell>
                      <TableCell className="text-right">{t.count}</TableCell>
                      <TableCell className="text-right font-medium">{brl(t.cost)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{brl(t.cost / t.count)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Truck className="h-4 w-4" /> Gastos por Fornecedor</CardTitle></CardHeader>
          <CardContent>
            {bySupplier.length === 0 ? <p className="text-sm text-muted-foreground">Sem despesas registradas.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Descrição</TableHead><TableHead className="text-right">Qtd</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Média</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[...bySupplier].sort((a,b)=>b.total-a.total).map((s) => (
                    <TableRow key={s.name}>
                      <TableCell className="max-w-[220px] truncate">{s.name}</TableCell>
                      <TableCell className="text-right">{s.count}</TableCell>
                      <TableCell className="text-right font-medium">{brl(s.total)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{brl(s.avg)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="flex items-center gap-2"><Stethoscope className="h-4 w-4" /> Receita por Contratante / Dentista</CardTitle></CardHeader>
          <CardContent>
            {byContractor.length === 0 ? <p className="text-sm text-muted-foreground">Sem dados.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Contratante</TableHead><TableHead>Dentista</TableHead><TableHead className="text-right">OS</TableHead><TableHead className="text-right">Receita</TableHead><TableHead className="text-right">Custo</TableHead><TableHead className="text-right">Lucro</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[...byContractor].sort((a,b)=>b.revenue-a.revenue).map((c) => (
                    <TableRow key={JSON.stringify([c.id,c.contractor])}>
                      <TableCell className="font-medium">{c.contractor}</TableCell>
                      <TableCell className="text-muted-foreground">{c.dentist}</TableCell>
                      <TableCell className="text-right">{c.count}</TableCell>
                      <TableCell className="text-right text-success">{brl(c.revenue)}</TableCell>
                      <TableCell className="text-right text-warning">{brl(c.cost)}</TableCell>
                      <TableCell className="text-right font-semibold">{brl(c.revenue - c.cost)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Média de Despesa por Status</CardTitle></CardHeader>
          <CardContent>
            {byStatus.length === 0 ? <p className="text-sm text-muted-foreground">Sem dados.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Status</TableHead><TableHead className="text-right">OS</TableHead><TableHead className="text-right">Receita Total</TableHead><TableHead className="text-right">Custo Total</TableHead><TableHead className="text-right">Custo Médio</TableHead><TableHead className="text-right">Lucro</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[...byStatus].map((s) => (
                    <TableRow key={s.status}>
                      <TableCell><Badge variant="outline" className="capitalize">{s.status}</Badge></TableCell>
                      <TableCell className="text-right">{s.count}</TableCell>
                      <TableCell className="text-right">{brl(s.revenue)}</TableCell>
                      <TableCell className="text-right">{brl(s.cost)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{brl(s.cost / s.count)}</TableCell>
                      <TableCell className="text-right font-semibold">{brl(s.revenue - s.cost)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Lançamentos Recentes</CardTitle><p className="text-sm text-muted-foreground">Nas ordens vinculadas aos atendimentos dos funcionários, a entrega é operacional; confirme o recebimento financeiro separadamente.</p></CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap gap-2"><label className="text-sm">Tipo <select aria-label="Tipo de lançamento" className="ml-1 rounded-md border bg-background p-2" value={kind} onChange={e=>{setKind(e.target.value);setPage(0);}}><option value="all">Todos</option><option value="income">Receitas</option><option value="expense">Despesas</option></select></label><label className="text-sm">Situação <select aria-label="Situação financeira" className="ml-1 rounded-md border bg-background p-2" value={entryStatus} onChange={e=>{setEntryStatus(e.target.value);setPage(0);}}><option value="all">Todas</option><option value="pending">Pendentes</option><option value="paid">Pagos</option></select></label></div>
          {list.isPending?<p role="status">Carregando lançamentos…</p>:list.isError?<div role="alert" className="space-y-2"><p>Não foi possível consultar os lançamentos.</p><Button variant="outline" onClick={()=>void list.refetch()}>Tentar novamente</Button></div>:entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum lançamento registrado.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Valor</TableHead><TableHead>Ação administrativa</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{fmtDate(e.created_at)}</TableCell>
                    <TableCell>{e.description ?? "—"}</TableCell>
                    <TableCell>
                      <Badge variant={e.kind === "income" ? "default" : "secondary"}>
                        {e.kind === "income" ? "Receita" : "Despesa"}
                      </Badge>
                    </TableCell>
                    <TableCell>{e.status}</TableCell>
                    <TableCell className="text-right font-medium">{brl(Number(e.amount))}</TableCell><TableCell>{e.kind==="income"&&<Button size="sm" variant="outline" disabled={saving!==null} onClick={()=>void changePayment(e.id,e.status!=="paid")}>{e.status==="paid"?"Reabrir":"Confirmar recebimento"}</Button>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {!list.isError&&total>0&&<div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3"><span className="text-sm text-muted-foreground">{total} lançamento(s) · Página {page+1} de {last+1}</span><div className="flex gap-2"><Button variant="outline" disabled={page===0||list.isFetching} onClick={()=>setPage(p=>Math.max(0,p-1))}>Anterior</Button><Button variant="outline" disabled={page>=last||list.isFetching} onClick={()=>setPage(p=>p+1)}>Próxima</Button></div></div>}
        </CardContent>
      </Card>
    </div>
  );
}
