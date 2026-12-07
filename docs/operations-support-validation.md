# Etapa 2 — teste obrigatório (ambiente isolado)
- Novo cadastro confirmado continua pendente e sem dados.
- Funcionário A envia PT superior e inferior em lote; município e autor são definidos pelo banco, sem preço ou custo. Outro município e colunas protegidas são rejeitados.
- Funcionário B não vê o atendimento de A; após suspensão ou transferência, A perde acesso aos registros fora de sua autorização.
- Administrador revisa e usa o fluxo de OS existente, conferindo procedimento, paciente e cidade antes de vincular. Link duplicado, OS de outra cidade/paciente e alteração de registro já revisado são rejeitados.
- Nenhuma OS financeira é criada pelo portal operacional. A conversão manual não é atômica com a criação da OS; testar e revisar eventual OS sem vínculo antes de repetir.
- DEV provisionado privadamente: único, confirmado, ativo, sem perfil admin. Exigir AAL2 no banco e no front-end. Nenhuma conta DEV criada ainda.
- Usuário vê apenas seus chamados. Admin não vê chamados de outros. DEV com AAL1 não lê nem responde. DEV AAL2 responde e encerra. Chamado fechado não recebe mensagens. Sem anexos nesta fase; não enviar dados de pacientes.
- Realtime: validar publicação e entrega de eventos com RLS; fallback consulta a cada 5s. Testar desconexão, suspensão e troca de conta.
- Validar build, árvore de rotas gerada, autenticação, permissões, regressão de agenda/prontuário/OS/PDF e backup restaurável. Não publicar antes disso.
