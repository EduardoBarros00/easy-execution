import { createFileRoute } from "@tanstack/react-router";
import { AccessGateway } from "@/components/access-gateway";
export const Route=createFileRoute("/login")({head:()=>({meta:[{title:"Administração — LabProt"}]}),component:()=> <AccessGateway mode="admin"/>});
