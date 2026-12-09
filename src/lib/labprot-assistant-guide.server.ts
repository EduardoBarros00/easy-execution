// Static, versioned operating guide. Never contains patient or municipality records.
export type Portal = "employee" | "admin" | "dev";
type Guide = { id: string; label: string; words: string; text: string; ready?: boolean };
const g = (id:string,label:string,words:string,text:string,ready=false):Guide => ({id,label,words,text,ready});
const employee:Guide[] = [
 g("home","Início","painel inicio resumo periodo atualizacoes entregues","O painel de atendimentos mostra o resumo e as atualizações dos seus próprios envios. Os cartões de período abrem o histórico. O portal não mostra valores financeiros."),
 g("patients","Pacientes","paciente cadastro cadastrar editar consultar identificar cpf rg nascimento","Abra Pacientes. Busque pelo nome (mínimo três caracteres) ou documento exato. Use Novo paciente para cadastrar a identificação, Editar para corrigir nome, nascimento ou documento, e Novo atendimento para preencher um atendimento com o paciente localizado. Confirme a identidade; não altere cadastros de homônimos. A edição não altera atendimentos históricos. Apenas pacientes do município autorizado."),
 g("new","Novo atendimento","cadastro cadastrar registrar novo paciente atendimento procedimento proteses cpf cns nascimento unidade dentista","Abra Novo atendimento. Etapa 1: informe os dados do paciente solicitados. Etapa 2: selecione a unidade, o dentista e a data do atendimento. Etapa 3: selecione os procedimentos disponíveis no catálogo do seu município. Etapa 4: confira os dados e confirme o atendimento e a geração das ordens de serviço. Não envie dados de pacientes pelo chat."),
 g("history","Meus atendimentos","historico registros localizar buscar filtrar acompanhar andamento status producao entrega os","Abra Meus atendimentos. Pesquise por paciente, procedimento, protocolo, OS, UBS, dentista, data ou situação. A pesquisa consulta todo o histórico autorizado, com paginação de atendimentos completos. Cada cartão agrupa os procedimentos do mesmo envio. Use Ver detalhes para acompanhar e atualizar a produção."),
 g("history","Corrigir ou cancelar atendimento","editar corrigir correcao cancelar apagar excluir erro errado alterar registro","Abra Meus atendimentos e localize o envio. Use Ver detalhes e as opções de correção ou cancelamento que estiverem disponíveis. O atendimento original é preservado até a confirmação da correção. Ordens já geradas exigem solicitação de correção ou cancelamento à administração. Se a opção não estiver disponível devido à situação do envio, procure Suporte; não crie duplicatas."),
 g("new","Catálogo do município","catalogo municipio cidade nao aparece unidade dentista procedimento opcoes acesso","O catálogo é definido pelo município vinculado à sua conta pela administração. Se as opções não carregarem, use Tentar novamente. Se persistir, procure Suporte. O funcionário não pode escolher livremente outro município."),
 g("production","Produção","producao atualizar moldagem cera dentes acrilizacao entrega status os ordem","Abra Produção, escolha lista ou quadro por situação, localize a ordem e clique em Atualizar produção. Informe as datas das etapas aplicáveis, a previsão e a situação. Para marcar Entregue, informe a data real e confirme. Não é possível reabrir uma ordem entregue ou cancelada pelo funcionário. Se uma ordem ainda não foi gerada, vá a Meus atendimentos e use Gerar OS / iniciar produção. A entrega não confirma pagamento."),
 g("agenda","Agenda de entregas","agenda prazo previsao atraso calendario entrega","Abra Agenda para consultar ordens não entregues com previsão registrada. As previsões vencidas são destacadas. Atualize a previsão na própria ordem. A consulta busca as ordens autorizadas em todo o histórico, com paginação."),
 g("support","Suporte humano","suporte ajuda erro travou falha contato problema permissao acesso senha","Use Suporte no portal para falar com a equipe. O atendimento humano funciona de segunda a sábado, das 08:30 às 10:30 e das 13:30 às 17:00. Fora desse horário, deixe mensagem para resposta posterior. A disponibilidade do atendente não é garantida só pelo horário. Se faltar uma permissão, confirme com a administração se sua conta foi aprovada e vinculada ao município correto. Nunca compartilhe senhas ou dados identificáveis de pacientes no assistente.")
];
const admin:Guide[] = [
 g("/dashboard","Dashboard","painel resumo indicador inicio","Abra Dashboard para consultar os indicadores do laboratório. Observe o período e o escopo dos filtros disponíveis."),
 g("/agenda","Agenda","agenda calendario agendamento data","Abra Agenda no menu Operação para acompanhar os compromissos e datas cadastrados."),
 g("/os","Ordens de Serviço","ordem os producao nova ordem servico entrega protese","Abra Ordens de Serviço e clique em Nova OS. Preencha os campos solicitados, confira o município e os serviços e clique em Cadastrar. Para editar uma OS existente, localize-a e use a ação de edição disponível. Confira as etapas de produção antes de atualizar o andamento."),
 g("/pacientes","Pacientes","paciente cadastrar cadastro novo editar paciente","Abra Pacientes, clique em Novo paciente, preencha os campos obrigatórios e clique em Cadastrar. Para corrigir um cadastro, localize o paciente e use a opção de edição; confirme em Salvar."),
 g("/prontuarios","Prontuários","prontuario clinico ficha","Abra Prontuários no menu Operação. Use as opções de consulta e registro exibidas. Não insira conteúdo clínico no chat."),
 g("/dentistas","Dentistas","dentista profissional","Abra Dentistas no grupo Profissionais para consultar e gerenciar os cadastros de dentistas."),
 g("/proteticos","Protéticos","protetico profissional","Abra Protéticos no grupo Profissionais para consultar e gerenciar os cadastros de protéticos."),
 g("/tipos-atendimento","Tipos de Atendimento","tipo atendimento catalogo procedimento","Abra Tipos de Atendimento em Cadastros para consultar o catálogo de serviços. Confira se o procedimento correto está cadastrado antes de utilizá-lo."),
 g("/cidades","Cidades","cidade municipio cadastrar vinculo","Abra Cidades no grupo Cadastros para consultar e administrar os municípios. O vínculo de acesso de funcionários deve ser tratado no fluxo de aprovação, nunca alterado pelo assistente."),
 g("/clientes","Contratantes","cliente contratante cadastro","Abra Contratantes no grupo Cadastros para consultar e gerenciar as entidades contratantes."),
 g("/fornecedores","Fornecedores","fornecedor cadastro","Abra Fornecedores no grupo Cadastros para consultar e administrar os fornecedores."),
 g("/valores-cidade","Valores por Cidade","valor preco tabela precos municipio pagamento","Abra Valores por Cidade no grupo Financeiro. Confira o município e o procedimento antes de consultar ou ajustar um valor. O assistente não consulta valores reais."),
 g("/financeiro","Financeiro","financeiro receita saldo pagamento faturamento","Abra Financeiro no menu. Confira os dados e os totais exibidos. Nos lançamentos de receita, a administração pode confirmar recebimento ou reabrir a situação pendente; entrega operacional de OS vinculada a atendimento do funcionário não equivale a pagamento."),
 g("/despesas","Despesas","despesa custo gasto","Abra Despesas para consultar os lançamentos e utilizar as ações de cadastro ou edição que o painel disponibilizar."),
 g("/relatorios","Relatórios","relatorio pdf exportar imprimir boletim","Abra Relatórios. Selecione os filtros disponíveis, confira os dados exibidos e use a opção de exportação ou impressão, quando disponível."),
 g("/configuracoes","Configurações","configuracao ajustes preferencia","Abra Configurações no grupo Gestão. Alterações de configuração devem ser feitas apenas por pessoas autorizadas."),
 g("/usuarios","Usuários & Sessões","usuario aprovacao aprovar funcionario suspender acesso permissao sessao","Abra Usuários & Sessões se estiver disponível no seu menu. Use o fluxo de revisão de acesso para conferir a solicitação, o cargo e o município antes de aprovar. Não compartilhe credenciais.")
];
const dev:Guide[] = [
 g("overview","Visão geral","painel resumo indicador inicio","Visão geral reúne os indicadores do painel DEV. Use os cartões e o menu para abrir as áreas específicas."),
 g("users","Usuários","usuario conta aprovacao acesso cargo funcionario suspender","Abra Usuários para consultar as contas e os últimos acessos. Utilize somente os controles autorizados do painel. A área exige que o portal esteja liberado.",true),
 g("cities","Municípios","cidade municipio operacao","Abra Municípios e operação. Use a busca para localizar uma cidade e consultar os indicadores disponíveis."),
 g("support","Suporte","suporte conversa chamado fila prioridade","Abra Suporte para consultar a fila, filtrar conversas e responder aos chamados. A área exige que o portal esteja liberado.",true),
 g("monitor","Diagnóstico","diagnostico erro monitor banco rls status","Abra Diagnóstico para consultar as verificações de banco e RPC. Os dados são atualizados ao consultar o painel; isso não é monitoramento externo de disponibilidade."),
 g("security","Segurança","seguranca mfa autenticador login 2fa","Abra Segurança para acompanhar a autenticação e os controles disponíveis. O DEV exige autenticação em duas etapas; não compartilhe códigos ou chaves."),
 g("audit","Auditoria","auditoria log alteracao evento historico","Abra Auditoria e use os filtros de eventos. Expanda um evento para consultar os dados de auditoria disponíveis. Não há gravação de prontuários ou senhas no histórico."),
 g("releases","Versões e backups","versao backup restauracao github publicacao","Abra Versões e backups. Consulte as referências de versionamento e os indicadores de snapshot. A existência de um snapshot não comprova que a restauração foi testada; o painel não executa restauração."),
 g("ai","Inteligência Artificial","ia assistente modelo provedor groq gemini openrouter","Abra Inteligência Artificial no painel DEV para consultar a configuração dos provedores. A indicação de configuração não confirma disponibilidade ou validade de chaves. Use o teste do próprio assistente com perguntas fictícias."),
 g("simulate","Simulador","simulador simular teste ficticio testar celular","Abra Simulador para testar o atendimento em formato desktop ou celular com dados fictícios. A simulação não altera cargos nem grava atendimentos reais.")
];
export function guides(portal:Portal, ready:boolean, canSeeUsers:boolean):Guide[]{
 return (portal==="employee"?employee:portal==="admin"?admin:dev).filter(x=>(!x.ready||ready)&&(portal!=="admin"||x.id!=="/usuarios"||canSeeUsers));
}
const normalize=(s:string)=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const stop=new Set(["como","para","qual","quais","onde","faco","fazer","posso","tem","uma","meu","minha","meus","esta","esse","essa","isso","por","que","com","dos","das","nos","nas","nao","queria","quero","sistema","sobre","ajuda"]);
export function matchGuide(question:string, page:string, list:Guide[]):Guide|undefined{
 const words=normalize(question).split(/[^a-z0-9]+/).filter(x=>x.length>1&&!stop.has(x));
 const score=(x:Guide)=>{const tokens=new Set(normalize(x.label+" "+x.words).split(/[^a-z0-9]+/));return words.reduce((s,w)=>s+(tokens.has(w)?3:0),0);};
 const ranked=list.map(x=>({x,n:score(x)})).sort((a,b)=>b.n-a.n);
 if(ranked[0]?.n>0)return ranked[0].x;
 if(/esta tela|nesta tela|pagina atual|onde estou|como funciona aqui|estou perdido|o que fazer aqui/.test(normalize(question)))return list.find(x=>x.id===page);
 return undefined;
}
