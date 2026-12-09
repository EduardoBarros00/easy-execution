import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ClipboardPlus, ShieldCheck, LockKeyhole } from "lucide-react";
import { DentalMark } from "@/components/dental-mark";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Acesso ao sistema — LabProt" }] }),
  component: PortalSelection,
});

// Public navigation only: the existing gateways validate credentials and roles.
// No automatic login, account switching or authorization is performed here.
function PortalSelection() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F0F8FC] px-4 py-10 text-[#183B56] sm:px-8" style={{minHeight:"100dvh",colorScheme:"light"}}>
      <div className="w-full max-w-3xl">
        <header className="mb-9 text-center">
          <DentalMark className="mx-auto mb-4 h-16 w-16 bg-[#1F5F8B] text-white"/>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#496B82]">Sistema de gestão odontológica</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">LabProt <span className="text-[#1F5F8B]">2</span></h1>
          <h2 className="mt-6 text-xl font-semibold sm:text-2xl">Bem-vindo ao LabProt</h2>
          <p className="mt-2 text-sm text-[#496B82] sm:text-base">Escolha sua área de acesso para entrar no sistema.</p>
        </header>
        <nav aria-label="Escolher área de acesso" className="grid gap-4 sm:grid-cols-2 sm:gap-5">
          <Link to="/login" className="group flex min-h-56 flex-col rounded-2xl border border-[#CFE6F3] bg-white p-6 text-[#183B56] shadow-sm transition hover:border-[#1F5F8B] hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F5F8B] focus-visible:ring-offset-4">
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-[#13486B] text-white"><ShieldCheck className="h-7 w-7" aria-hidden="true"/></div>
            <h3 className="text-xl font-bold">Administração</h3>
            <p className="mb-6 mt-2 text-sm leading-relaxed text-[#496B82]">Área de gestão e administração do laboratório.</p>
            <span className="mt-auto flex items-center justify-between gap-2 rounded-xl bg-[#13486B] px-4 py-3 text-sm font-semibold text-white group-hover:bg-[#1F5F8B]">Acessar Administração <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true"/></span>
          </Link>
          <Link to="/funcionarios" className="group flex min-h-56 flex-col rounded-2xl border border-[#CFE6F3] bg-white p-6 text-[#183B56] shadow-sm transition hover:border-[#1F5F8B] hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F5F8B] focus-visible:ring-offset-4">
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-[#DDF4FF] text-[#1F5F8B]"><ClipboardPlus className="h-7 w-7" aria-hidden="true"/></div>
            <h3 className="text-xl font-bold">Funcionário</h3>
            <p className="mb-6 mt-2 text-sm leading-relaxed text-[#496B82]">Portal de registro e acompanhamento de atendimentos odontológicos.</p>
            <span className="mt-auto flex items-center justify-between gap-2 rounded-xl bg-[#1F5F8B] px-4 py-3 text-sm font-semibold text-white group-hover:bg-[#13486B]">Acessar como Funcionário <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true"/></span>
          </Link>
        </nav>
        <footer className="mt-8 flex items-center justify-center gap-2 text-center text-xs text-[#496B82]">
          <LockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true"/>
          Acesso protegido · Permissões verificadas após o login
        </footer>
      </div>
    </main>
  );
}
