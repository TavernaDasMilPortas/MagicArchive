# Piloto Real de Ponta a Ponta — Fragmentos (`fragmentos-tcc`)

Este roteiro prepara a validação real no computador do usuário (Etapa 12 / Pacote M do plano). **Nenhum passo abaixo foi simulado como concluído sem execução real no host.**

## Pré-requisitos no computador do usuário
- Windows 10/11 com PowerShell
- Node.js >= 22.18 (ou >= 22.13)
- Git
- Antigravity App / IDE / CLI (`agy`) instalado
- Unity Editor (na versão do `ProjectSettings/ProjectVersion.txt` do Fragmentos, opcional para os checkers estáticos em Node e obrigatório para certificar os checkers Editor)
- Repositório `fragmentos-tcc` em **branch de teste** (não alterar gameplay)

---

## Passo 1 — Ambiente e Instalação Limpa
1. Registrar versões de Windows, Node (`node -v`), Git (`git --version`), Unity e Antigravity (`agy --version`).
2. Instalar em pasta de projeto (ou usar caminho real com espaços/acentos):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/install-wizard.ps1 -DefaultProjectRoot "C:\Caminho\Para\fragmentos-tcc"
   ```
   Ou via CLI com backup e preview:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -ProjectRoot "C:\Caminho\Para\fragmentos-tcc" -MergeWorkspaceMcp -InstallPlugin
   ```
3. Conferir `.agents/mcp_config.json` (backup `.magicarchive.bak` criado se já existia) e iniciar o serviço local:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/launch.ps1
   ```

## Passo 2 — Discovery no Antigravity e Catálogo Colmeia
1. Abrir o `fragmentos-tcc` no Antigravity.
2. Confirmar que o plugin `magicarchive` e as ferramentas MCP (`get_catalog`, `get_mission`, `register_plan`, `buscar_conhecimento`, `executar_verificador`, etc.) foram descobertos.
3. Chamar `get_catalog` e confirmar que todos os IDs da Colmeia (`abelha-rainha`, `construtora-*`, `mestra-*`, `escriva-*`, etc.) foram preservados **sem duplicar `guild.archmage`** e sem gerar agentes de narrativa.
4. Verificar no painel (`Diagnóstico`) que eventos reais de sessão e hooks (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`) chegam ao painel; eventos sem `parentRunId` permanecem `unattributed`.

## Passo 3 — Missão Curta sem Alteração de Gameplay
Use o prompt sugerido no Antigravity:

> Use o protocolo MagicArchive e os agentes existentes da Colmeia. Não altere gameplay. Registre uma missão curta de diagnóstico de integração do inventário, consulte somente os grimórios relevantes, registre o plano com pesos e critérios verificáveis, selecione um Guardião pertinente e execute verificações somente leitura. Mostre a diferença entre relato e evidência, registre uma dúvida consultiva e consulte a resposta no checkpoint. Termine com síntese, estado das validações e limitações. Não invente dados de atividade, não crie novos agentes sem necessidade e respeite os limites de delegação.

Conferir no painel:
- Marco relatado pelo agente (`coverage`) não altera `% validado` até execução real do Guardião ou validação humana (`scripts/validate-checkpoint.mjs`).
- Replanejamento (`plan.registered` v2) e reabertura de marco funcionam e atualizam projeção.

## Passo 4 — Academia em Fixture Temporária (Staging, Aprovação, Instalação e Rollback)
1. Propor uma melhoria de Guardião em fixture temporária (não alterar gameplay do Fragmentos), consultar incidentes (`search_incidents`), preparar pacote (`prepare_candidate`), revisar com revisor distinto do proponente, aprovar no painel (vinculado ao `packageHash`), instalar via `/api/academy/install` em workspace de teste e executar rollback (`/api/academy/rollback`).
2. Confirmar arquivos alheios intactos e discovery real documentado separadamente (`candidate.activated`).

## Passo 5 — Comunicação, Bloqueio e Fallback
1. Abrir uma pergunta bloqueante (`open_question`) em uma tarefa enquanto outra tarefa paralela continua sem bloqueio, e abrir um pedido de ajuda (`request_help`).
2. Responder pela aba **Inbox** do painel; conferir entrega única via `list_answers` + `acknowledge_answer` no run correto; testar tentativa de entrega atrasada/desatualizada.
3. Testar o botão **"Copiar mensagem para Antigravity"** caso retomada automática (M8) não exista na versão instalada.

## Passo 6 — Persistência, Multi-projeto, Exportação, Backup/Restore e Desinstalação
1. Reiniciar serviço, navegador e host; conferir replay histórico, fila, dossiês e estado.
2. Registrar um segundo projeto de teste e confirmar isolamento estrito.
3. Executar backup e preview de restauração:
   ```powershell
   node scripts/backup.mjs
   node scripts/restore.mjs <pasta-backup>
   ```
4. Testar desinstalação segura em ambiente de teste (`scripts/uninstall.ps1 -ProjectRoot ... -RemoveWorkspaceMcp`) preservando dados históricos e outras entradas MCP.

## Passo 7 — Benchmark A/B e Relatório Sanitizado
1. Seguir `docs/benchmark-fragmentos.md` para comparar tarefas equivalentes (Baseline vs MagicArchive).
2. Capturar screenshots reais da Biblioteca (sem tokens visíveis) e gerar o relatório sanitizado:
   ```powershell
   $env:MAGICARCHIVE_CONFIG="<caminho-do-project-config.json>"
   node scripts/collect-pilot-report.mjs --out pilot-report.json
   ```
3. Atualizar `docs/compatibility.md` e `docs/checklist.md` com os resultados observados no host real.
