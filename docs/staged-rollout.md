# Ativação gradual LABPRO
Não execute 01_access_foundation.sql integralmente depois de 01a. Use 01a para autorização paralela e flag false. Aplicar 01b e 02b juntos em transação depois de testar login real e coordenar publicação. Não criar contas operacionais/DEV antes da ativação. Caminho gradual testado em rollback.

## Compatibilidade do editor (07/12/2026)
A coluna adicional `id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE` foi criada no banco existente. `user_id` permanece a chave primária e as políticas RLS continuam inalteradas. Os quatro registros de autorização anteriores foram conferidos por hash excluindo a nova coluna. As propostas de instalação nova já incluem essa coluna; não reaplicar a preparação em produção. A autorização inicial de proprietário permanece pendente de procedimento administrativo autorizado. A flag `labpro_portal_ready()` permanece false. Não publicar antes da validação completa.
