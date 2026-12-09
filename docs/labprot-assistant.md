# Assistente LabProt — instalação e operação

Integração independente do FBarros, sem dependências novas, migrations ou alterações nos registros de negócio. O assistente é montado somente em portais autenticados; o servidor verifica usuário confirmado, perfil ativo, aprovação, cargo, validade, município quando aplicável, disponibilidade do portal e MFA do DEV.

## Modos de funcionamento
- Guia local: funciona sem chave de IA e pesquisa uma base de instruções versionada, filtrada pelo portal e permissões. A navegação usa destinos fixos.
- IA externa opcional: reformula apenas uma orientação conhecida. **A pergunta livre, o histórico, o usuário, a cidade e os registros de pacientes nunca são enviados a provedores.** Não é uma conversa generativa irrestrita. O histórico é limitado à sessão da interface, sem gravação em banco.
- Ordem de fallback: Groq, Gemini, OpenRouter, depois guia local. Cada tentativa tem limite de 5 segundos. Nenhuma ação de cadastro, alteração ou exclusão é executada pelo assistente.
- Este recurso não substitui suporte humano nem orientação clínica.

## Configurar no ambiente SERVER do LabProt
Por padrão, não há chamadas externas. Configure somente no ambiente de execução do servidor do projeto LabProt (não em variáveis VITE_, arquivos versionados ou no FBarros):
```
LABPRO_AI_ENABLED=true
LABPRO_GROQ_API_KEY=<chave própria>
LABPRO_GROQ_MODEL=<modelo disponível na sua conta>
LABPRO_GEMINI_API_KEY=<chave própria>
LABPRO_GEMINI_MODEL=<modelo disponível na sua conta>
LABPRO_OPENROUTER_API_KEY=<chave própria>
LABPRO_OPENROUTER_MODEL=<modelo disponível na sua conta>
```
Configure apenas os pares chave/modelo desejados. Antes de habilitar, confirme termos do provedor, disponibilidade dos modelos e limites rígidos de consumo na conta de cada provedor. O limite em memória do servidor é por instância e não equivale a uma cota distribuída. O usuário também precisa optar pelo uso externo na interface. Não reutilize chaves do FBarros. Os provedores podem gerar custos independentemente da Lovable.

## Validação antes de publicar
1. Executar `bun run build` e `bun run lint` no checkout.
2. Funcionário aprovado: abrir o assistente, perguntar sobre cadastro e histórico, testar botões de navegação; conferir que uma pergunta financeira não retorna dados ou links administrativos.
3. Admin aprovado: testar Pacientes, OS, Relatórios e confirmar que o item Usuários só aparece quando o papel legado do menu o permite.
4. DEV: antes do MFA o assistente não deve aparecer; após MFA, testar Diagnóstico e Simulador. A prévia fictícia do funcionário não monta outro assistente.
5. Conta suspensa, expirada, anônima ou pendente: testar chamada direta e verificar recusa.
6. Sem chaves, verificar resposta local; com chaves próprias e opt-in, testar fallback e erro de rede. Verificar que o payload externo contém somente o texto estático da documentação.
7. Verificar em celular, coexistência com suporte humano e logout/troca de usuário.
