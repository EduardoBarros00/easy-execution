# Ativação gradual LABPRO
Não execute 01_access_foundation.sql integralmente depois de 01a. Use 01a para autorização paralela e flag false. Aplicar 01b e 02b juntos em transação depois de testar login real e coordenar publicação. Não criar contas operacionais/DEV antes da ativação. Caminho gradual testado em rollback.

## Compatibilidade do editor (07/12/2026)
A coluna adicional `id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE` foi criada no banco existente. `user_id` permanece a chave primária e as políticas RLS continuam inalteradas. Os quatro registros de autorização anteriores foram conferidos por hash excluindo a nova coluna. As propostas de instalação nova já incluem essa coluna; não reaplicar a preparação em produção. A autorização inicial de proprietário permanece pendente de procedimento administrativo autorizado. A flag `labpro_portal_ready()` permanece false. Não publicar antes da validação completa.


## Revisão pré-ativação
A conta proprietária existente está aprovada e possui fator MFA verificado; manter AAL2 obrigatório. Como a chave de configuração foi exibida em uma captura de tela, substituí-la por um novo fator em sessão autenticada antes de liberar o acesso real. A flag de ativação ainda está false; não publicar ou executar o corte sem validação da autorização final em ambiente apropriado e plano de recuperação. A versão publicada anterior utiliza funções de seleção de cidade revogadas na proposta de corte; coordenar substituição para evitar interrupção de login. Em nova conferência, 19 tabelas coincidiram integralmente com o backup, e a tabela login_events contém todos os registros originais e três novos eventos (409 linhas no total). A tela administrativa deve ler cargos e aprovação de labpro_access, não de user_roles histórico.


## Alerta crítico: public read cities
A regra antiga permite SELECT anônimo irrestrito e expõe a tabela, inclusive owner_id. A nova versão do login não consulta cidades antes de autenticar. A proposta 01b agora remove explicitamente a política pública e conserva a barreira restritiva para anon; a política autenticada permanece sujeita à autorização. Não aplicar isoladamente antes da troca coordenada do login legado (que exige selecionar município). A verificação estrutural deve ser seguida de teste real de login e nova varredura de segurança. Não ignorar o alerta.
