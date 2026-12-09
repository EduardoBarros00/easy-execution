import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {getLabProtAIStatus,testLabProtAIProvider} from "@/lib/labprot-assistant.functions";
import {Button} from "@/components/ui/button";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
type Name="groq"|"gemini"|"openrouter";
type Result=Awaited<ReturnType<typeof testLabProtAIProvider>>;
const names={groq:"Groq",gemini:"Gemini",openrouter:"OpenRouter"};
const statusLabels:Record<string,string>={ok:"Conexão e resposta JSON confirmadas",not_configured:"Chave não configurada",auth:"Chave recusada ou acesso negado",quota:"Limite de uso ou saldo insuficiente",model:"Modelo indisponível ou não encontrado",request:"Requisição recusada; confira chave e modelo",upstream:"Provedor indisponível",timeout:"Tempo limite excedido",network:"Falha de conexão",invalid_response:"Resposta inválida ou incompleta",limited:"Limite temporário de testes atingido"};
export function LabProtAISettings(){
 const q=useQuery({queryKey:["labprot-ai-config"],queryFn:()=>getLabProtAIStatus(),retry:false,gcTime:0,staleTime:0});
 const [testing,setTesting]=useState<Name|null>(null),[results,setResults]=useState<Partial<Record<Name,Result>>>({}),[error,setError]=useState("");
 async function test(provider:Name){
  if(testing)return;setTesting(provider);setError("");
  try{const result=await testLabProtAIProvider({data:{provider}});setResults(prev=>({...prev,[provider]:result}));}
  catch{setError("Não foi possível executar o teste. Confirme sua sessão DEV.");}
  finally{setTesting(null);}
 }
 return <Card><CardHeader><CardTitle>Central de Inteligência Artificial</CardTitle></CardHeader><CardContent className="space-y-4">
 <p className="text-sm text-muted-foreground">Motor conversacional independente do LabProt. Nenhuma credencial é exibida.</p>
 {q.isPending?<p role="status">Consultando configuração…</p>:q.isError?<p role="alert">Não foi possível consultar a configuração.</p>:<>
 <div className="rounded-lg border p-3"><p>Motor generativo: <strong>{q.data.enabled?"Habilitado":"Desabilitado"}</strong></p><p className="text-sm">Provedores configurados: {q.data.providers.filter(p=>p.configured).length} de 3</p>{!q.data.enabled&&<p className="mt-2 text-sm text-amber-600">Adicione LABPRO_AI_ENABLED com valor true nos Secrets do LabProt para ativar o assistente.</p>}</div>
 <div className="grid gap-3 sm:grid-cols-3">{q.data.providers.map((p,i)=>{const result=results[p.name];return <div key={p.name} className="space-y-2 rounded-lg border p-3"><strong>{names[p.name]}</strong><p className="text-xs text-muted-foreground">Prioridade {i+1}</p><p className="break-all text-sm">{p.model}</p><p className="text-sm">{p.configured?"Chave configurada":"Chave não configurada"}</p><Button size="sm" variant="outline" disabled={!p.configured||testing!==null} onClick={()=>void test(p.name)}>{testing===p.name?"Testando…":"Testar conexão"}</Button>{result&&<div role="status" className="rounded border p-2 text-xs"><p>{statusLabels[result.status]??result.status}</p><p>{result.elapsedMs} ms{"httpStatus" in result&&result.httpStatus?" · HTTP "+result.httpStatus:""}</p></div>}</div>})}</div>
 <p className="text-xs text-muted-foreground">Cada teste envia uma pergunta fictícia e utiliza uma requisição da cota do provedor, sem dados pessoais. A configuração, sozinha, não comprova conectividade.</p></>}
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 <Button variant="outline" disabled={q.isFetching||testing!==null} onClick={()=>{setResults({});void q.refetch();}}>Atualizar configuração</Button>
 <div className="rounded-lg border p-3 text-sm space-y-2"><strong>Teste da conversa</strong><p>No Assistente, pergunte “Como funciona o simulador?” e depois “Pode explicar melhor?”. A indicação Assistente inteligente confirma geração; Orientação local indica fallback.</p></div>
 <div className="rounded-lg border p-3 text-sm space-y-2"><strong>Ativação</strong><p>Configure LABPRO_AI_ENABLED=true e pelo menos uma chave LABPRO_GROQ_API_KEY, LABPRO_GEMINI_API_KEY ou LABPRO_OPENROUTER_API_KEY no ambiente privado do servidor. Revise a privacidade e limites de consumo. Não use chaves do FBarros nem o Gateway da Lovable.</p></div>
 </CardContent></Card>;
}
