import { createFileRoute } from "@tanstack/react-router";
import { AccessGateway } from "@/components/access-gateway";
export const Route=createFileRoute("/dev")({head:()=>({meta:[{title:"DEV — LabProt"}]}),component:()=> <AccessGateway mode="dev"/>});
