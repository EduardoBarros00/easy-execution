# Executar validação local do LABPRO 2 (sem produção)

A execução inicial do GitHub Actions (47942470307) terminou em 3 segundos nos dois jobs, sem etapas registradas nem runner atribuído. Os logs não estavam disponíveis. Isso não comprova falha do código nem aprovação dos testes.

## Requisitos
Git, Bun e Docker Desktop (Linux containers) instalados. Nenhuma credencial Supabase, nenhum link com Lovable, nenhuma chave real.

No PowerShell:

```powershell
git clone --branch integracao-preservada-20261207 --single-branch https://github.com/EduardoBarros00/easy-execution.git labpro-validacao
cd labpro-validacao
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/validate-labpro.ps1
```

O script cria cópia temporária de HEAD, remove arquivos .env apenas dessa cópia, usa URL fictícia e banco PostgreSQL descartável sem porta publicada. Depois remove exclusivamente seu próprio container e diretório temporário. Para executar apenas o SQL, acrescente -SkipBuild. Não execute as propostas diretamente em produção.

## Critérios
- PASS: build and TypeScript
- PASS: synthetic database authorization tests

Mesmo se ambos passarem, ainda é necessário testar em ambiente Supabase isolado real (auth, realtime, MFA, APIs e recuperação do backup) e revisar regressões dos dados legados. Não publicar antes disso.

## Execução GitHub
https://github.com/EduardoBarros00/easy-execution/actions/runs/47942470307

Se os jobs continuarem sem runner, verificar configurações de Actions, disponibilidade de runner e eventuais avisos de cobrança/limites no GitHub. Não presumir a causa sem a anotação do GitHub.
