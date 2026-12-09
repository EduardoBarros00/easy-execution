# Assistente inteligente LabProt — v2

O motor conversacional foi reconstruído a partir do padrão arquitetural do DR.Sistem: mensagem, histórico recente, contexto de página, instruções de sistema e fallback Groq → Gemini → OpenRouter. O FBarros não foi alterado nem fornece dados, chaves ou infraestrutura.

## Ativação independente
Configure no ambiente privado do servidor LabProt:
- LABPRO_AI_ENABLED=true (somente após revisão de privacidade e limites de consumo)
- LABPRO_GROQ_API_KEY; LABPRO_GROQ_MODEL (padrão openai/gpt-oss-20b)
- LABPRO_GEMINI_API_KEY; LABPRO_GEMINI_MODEL (padrão gemini-3.5-flash-lite)
- LABPRO_OPENROUTER_API_KEY; LABPRO_OPENROUTER_MODEL (padrão openrouter/free)

Basta um provedor configurado. Confirme disponibilidade do modelo e condições de tratamento de dados na conta contratada. Não há dependência de créditos Lovable. Provedores podem cobrar. A ativação é automática para usuários autenticados quando habilitada pelo servidor. Nenhuma chave em VITE_, no navegador ou no GitHub.

## Privacidade e autorização
O servidor valida autenticação, aprovação, perfil ativo, expiração, cargo, município quando necessário e MFA do DEV. A base de conhecimento e os destinos são filtrados pelo cargo. O assistente não consulta pacientes, prontuários, valores reais ou registros de negócio; não tem ferramentas de escrita nem execução de ações. Os dados de contexto são ids de tela permitidos, não conteúdo de formulários. Mensagem livre e até oito turnos recentes podem ser enviados aos provedores. Há aviso permanente e filtro de identificadores comuns, mas filtro heurístico NÃO garante anonimização. Não use com dados pessoais ou clínicos; antes de habilitar, o controlador deve avaliar LGPD, contratos de tratamento, retenção, transferência internacional e limites de consumo. OpenRouter solicita exclusão de provedores que coletam dados. Histórico apenas em memória do componente durante a sessão; sem persistência em banco. Respostas são renderizadas como texto e destinos validados no servidor.

## Limites
Limite em memória por instância (6 turnos por minuto por usuário, 60 globais), não é quota distribuída; configure limites rígidos nos provedores. Timeout de até 12 s por provedor, orçamento total de 30 s. Fallback local sinaliza explicitamente que a geração não está disponível. Configuração no DEV não comprova disponibilidade ou saldo. Nenhum indicador fictício. Não existe nesta versão editor de base de conhecimento ou métricas persistentes.

## Testes antes da publicação
- Executar build e lint; verificar prévia autenticada nos três portais.
- Sem chaves: testar saudação, guia local e indicação de indisponibilidade.
- Com chave própria: testar “oi”, “to tentando cadastrar paciente mas n consigo”, “não aparece dentista”, “explica melhor”; conferir contexto e indicação de resposta inteligente.
- Simular chave inválida e confirmar troca para segundo provedor, depois fallback.
- Testar tentativa de acesso financeiro por funcionário, alteração de cargo, link arbitrário e acesso anônimo/pendente/suspenso/expirado; verificar MFA DEV.
- Testar filtro de CPF, e-mail e senha usando somente dados fictícios. Não inserir dados clínicos.
- Verificar novo atendimento em cada etapa, botões de navegação, suporte humano, expansão, cópia e limpeza de conversa. Verificar logout/troca de usuário.

## Diagnóstico individual
No DEV > Inteligência Artificial, use Testar conexão em cada provedor configurado. O teste utiliza uma solicitação sintética e a mesma validação de resposta do motor conversacional; mostra categoria de erro, HTTP quando disponível e latência, sem expor a chave ou o payload. A habilitação global permanece explícita. Um teste bem-sucedido não garante disponibilidade futura.
