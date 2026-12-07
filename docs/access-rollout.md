# LABPRO 2 — etapa 1: controle de acesso (preparação)
 
Base integrada: d5c5b776251bc651d2b855488d14dde1f2351869. Os dois históricos originais permanecem em branches de segurança. A cópia interna labpro_backup_20261207 contém 20 tabelas e 406 linhas, com hashes revalidados em 07/12/2026. A captura da Lovable mostra backups diários; restauração integral ainda não testada.

## Decisão técnica
- Separar identidade (auth.users) de autorização (labpro_access). Nenhuma conta ou dado histórico excluído.
- Preservar administradores atuais ativos e confirmados; conta antiga sem papel fica pendente de revisão.
- Aprovação por administrador, código interno único, cidade fixa. Uma conta DEV será provisionada fora do fluxo de aprovação, com MFA.
- Portal operacional em tabelas próprias; não liberar a tabela service_orders ou catálogo financeiro para funcionários.
- RLS restritiva em tabelas antigas e restrição de RPCs; permissões verificadas no servidor. O login administrativo atual deverá perder a seleção pública de cidade.

## Bloqueios antes da ativação
O SQL em supabase/proposals/01_access_foundation.sql é um candidato de migração, não está em supabase/migrations e NÃO deve ser executado em produção nesta fase. A CLI Supabase e um banco isolado não estão disponíveis nesta sessão. Não reexecutar migrações históricas. Gerar a migração oficial com a CLI depois de testar o candidato.
 
1. Obter backup externo/recuperável e testar restauração em ambiente independente; confirmar configuração de confirmação de e-mail.
2. Substituir login atual por login administrativo e solicitação de acesso separada.
3. Proteger todas as server functions que usam service_role, inclusive setUserRole, setUserActive, forceSignOut e listUsers; impedir gerenciamento do DEV e impedir escalada por legado.
4. Proteger endpoint PDF com autorização administrativa.
5. Testar RLS, todos os RPCs, storage e sessão expirada; usuários não autorizados não devem acessar dados antigos.
6. Criar portal operacional e suporte DEV sem misturar dados clínicos/financeiros. Só então ativar em produção de forma coordenada.
 
## Implantação
Não publicar a branch, não aplicar migração e não executar restore em produção até a validação. A cópia de código não é backup do banco; a cópia interna não substitui backup externo de autenticação e infraestrutura.
