import {useQuery} from "@tanstack/react-query";
import {getLabProtAIStatus} from "@/lib/labprot-assistant.functions";
import {Button} from "@/components/ui/button";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
export function LabProtAISettings(){
 const q=useQuery({queryKey:["labprot-ai-config"],queryFn:()=>getLabProtAIStatus(),retry:false,gcTime:0,staleTime:0});
 return <Card><CardHeader><CardTitle>Central de Inteligência Artificial</CardTitle></CardHeader><CardContent className="space-y-4">
 <p className="text-sm text-muted-foreground">Configuração do motor conversacional independente do LabProt. As chaves ficam exclusivamente no servidor.</p>
 {q.isPending?<p role="status">Consultando configuração…</p>:q.isError?<p role="alert">Não foi possível consultar a configuração.</p>:<>
 <p>Motor generativo: <strong>{q.data.enabled?"Habilitado":"Desabilitado"}</strong></p>
 <div className="grid gap-2 sm:grid-cols-3">{q.data.providers.map((p,i)=><div key={p.name} className="rounded-lg border p-3"><strong>{p.name==="groq"?"Groq":p.name==="gemini"?"Gemini":"OpenRouter"}</strong><p className="text-xs text-muted-foreground">Prioridade {i+1}</p><p className="break-all text-sm">{p.model}</p><p className="text-sm">{p.configured?"Chave configurada":"Chave não configurada"}</p></div>)}</div>
 <p className="text-xs text-muted-foreground">Configuração não comprova conectividade, créditos ou validade da chave. Nenhuma chave é exibida.</p></>}
 <Button variant="outline" disabled={q.isFetching} onClick={()=>void q.refetch()}>Atualizar configuração</Button>
 <div className="rounded-lg border p-3 text-sm space-y-2"><strong>Teste operacional</strong><p>Abra o Assistente e pergunte: “Como funciona o simulador?”. Em seguida, diga: “Pode explicar melhor?”. A indicação Assistente inteligente confirma uma resposta generativa aceita; Orientação local indica fallback.</p></div>
 <div className="rounded-lg border p-3 text-sm space-y-2"><strong>Ativação</strong><p>Configure LABPRO_AI_ENABLED=true e pelo menos uma chave LABPRO_GROQ_API_KEY, LABPRO_GEMINI_API_KEY ou LABPRO_OPENROUTER_API_KEY no ambiente privado do servidor. Configure limites de consumo e revise a privacidade antes da ativação.</p><p>Não reutilize credenciais do FBarros nem registre chaves no GitHub.</p></div>
 </CardContent></Card>;
}
