import { createFileRoute } from "@tanstack/react-router";
import { AccessGateway } from "@/components/access-gateway";
export const Route=createFileRoute("/funcionarios")({head:()=>({meta:[{title:"Atendimento Odontológico — LabProt"}]}),component:()=> <AccessGateway mode="employee"/>});
