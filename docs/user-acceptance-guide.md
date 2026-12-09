# LabProt — roteiro de utilização e homologação
## Funcionário
Solicitar cadastro escolhendo município existente e aguardar aprovação. Entrar pelo portal Funcionário. Pacientes: localizar/cadastrar/editar identificação e iniciar novo atendimento. Novo atendimento: preencher identificação, UBS e dentista, selecionar procedimentos, conferir e confirmar. Salvar rascunho manualmente se precisar continuar depois. Meus atendimentos: pesquisar, abrir detalhes e comprovante; corrigir/cancelar conforme as regras do registro. Produção: lista/quadro por situação, atualizar etapas e entrega. Agenda: consultar previsões. Notificações: abrir evento e marcar leitura. Suporte humano: segunda a sábado, 08:30–10:30 e 13:30–17:00; fora disso, deixar mensagem. Assistente: dúvidas operacionais, nunca dados pessoais, clínicos ou senhas. O funcionário não deve consultar preços ou finanças.
## Administração
Entrar pelo portal Administração. Aprovar funcionários e definir município e código; cadastrar municípios, catálogos e demais opções. Conferir pacientes, ordens, andamento e entregas. Consultar indicadores, financeiro, despesas e relatórios. Confirmar recebimentos somente após conferência. Exportar CSV/PDF com filtros; PDF exclui ordens canceladas e exige recorte de até 2.000 OS. Impressão completa pelo botão da página; Ctrl+P pode imprimir só a página atual. Não compartilhar exportações sem autorização.
## DEV
Entrar pelo acesso DEV com MFA. Consultar auditoria e suporte, verificar permissões e testar provedores na área de IA. Usar somente perguntas sintéticas nos testes. Não compartilhar credenciais e não usar dados reais em simulações.
## Aceitação antes da entrega (marcar após teste real)
- [ ] Build e TypeScript completos sem erro; registrar commit.
- [ ] Testar login, logout, recuperação de senha, aprovação, suspensão e troca de conta.
- [ ] Dois funcionários de municípios distintos: negar acesso cruzado a pacientes e atendimentos; mesmo município: pacientes autorizados, atendimentos próprios e chat/rascunhos privados.
- [ ] Criar atendimento fictício em ambiente isolado, verificar geração de OS, atualização de produção e entrega, notificações, recuperação de rascunho e chamado vinculado.
- [ ] Admin: conferir totais com banco, editar OS, confirmar recebimento, filtros, PDF e CSV completos (incluindo mais de 50 registros).
- [ ] DEV: MFA e acesso à administração, testar Groq/Gemini/OpenRouter individualmente e fallback sem dados sensíveis.
- [ ] Testar mobile/desktop, foco, teclado, diálogos e chat flutuante.
- [ ] Teste de carga isolado e Web Vitals; não gerar volume fictício em produção.
- [ ] Backups e restauração conforme docs/backup-recovery.md; aceite do responsável.
- [ ] Aprovação de privacidade e LGPD; treinamento e aceite do dentista; publicação.
