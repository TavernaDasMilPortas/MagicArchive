# N1 — O Alicerce Arcano e o Portal de Autoridade
## Encerramento de implementação · 10/12/2026
**Estado: implementation_closed / homologation_pending.** O criador determinou que os testes finais sejam feitos na homologação integral da V6 (N7). Portanto, o encerramento aqui é o da rodada de implementação, não a certificação de todos os critérios de aceite ou uma declaração de segurança absoluta. Os gates CLOSE-01/02/03/05 preservam seus critérios originais e ficam sujeitos à evidência final. Não há release, merge main, instalação ativa, manipulação de biblioteca real, Fragmentos ou trabalho de quota.

Base do replanejamento: `ee816e934e49ede750e1991accc32a9a6c8fbdcf`. SHA de código entregue: `0bcbb4d9a6a264dcca0e316a22f46744ad5688f8`. Comparação GitHub: 20 commits, 37 arquivos, +1789/-117 linhas. O presente relatório é um commit documental posterior.

| Etapa | Entrega de implementação | Evidência / prova a realizar em N7 |
|---|---|---|
| N1.1 | Reconciliação do baseline e correções de regressão; inventário executável de mutações/leitura, 102 rotas fixas GET e rotas dinâmicas, 138 ferramentas MCP rastreadas. | CI do SHA final, auditoria de skips e execução dos testes de inventário. |
| N1.2 | Matriz de fronteiras HTTP/MCP/compartilhada, contexto de escopo, cache, jobs, recibos e persistência; schema 42, verificação de migrações e integridade. | [Inventário](V6_N1_AUTHORITY_INVENTORY.md), testes de schema e regressão, auditoria comportamental transversal. |
| N1.3 | Grants/revogação, replan, proteção de riscos, Fundação, materialização/regeneração, rollback, jobs com receipt de sessão/input/policy, classificação R4 das fronteiras de autoridade, identidade criptográfica do Core e recuperação segura de lock. | Negativas de replan/replay/rotas alternativas/troca de principal, autenticação, crash/rollback e prova de host. |
| N1.4 | Negociação explícita MIME/extensão MCP App, versão e classe do cliente, gate por sessão, fallback textual, nenhuma autoridade humana derivada de app-only. | Fixture protocol + App/IDE/CLI real e capabilities negociadas. |
| N1.5 | Broker durável: intenção task.authorize, hash da revisão/plano/baseline, expiração, nonce protegido, CAS, aprovação/recibo atômico e idempotência, retomada e grant histórico distinto do vigente. | Testes unitários, HTTP/MCP negativos, persistência, recovery, revogação, concorrência e lost response. |
| N1.6 | Janela WinForms do Setup, diálogo de revisão exata, confirmação explícita, nonce por stdin, verifica serviço HMAC + fingerprint, nenhum token administrativo no retorno MCP ou iframe. | Instalação isolada, interação manual WinForms/App, prova de não depender do navegador e recusa de aprovação pelo agente/CLI. |
| N1.7 | Inspeção de tarefa no portal → solicitação → GUI local → recibo, consulta/polling, recuperação por missão/plano/tarefa; contrato de request/status/erro comum HTTP/MCP; pacote gera bundle a partir da fonte. | Chromium com Core e stdio reais, canal administrativo de fixture separado, mais homologação visual e funcional no App real. |
| N1.8 | Testes novos de autoridade, negociação, migração, intenção, integridade de jobs, regressão e E2E incorporados à suíte; relatório, inventário e rastreabilidade atualizados. | Execução final em Windows/Ubuntu/package do mesmo SHA e provas N7; não marcar como aprovado antes do resultado. |

## Últimos ajustes de fechamento
- `7085aad`: preservar recuperação de lock comprovadamente órfão sem aceitar Core estrangeiro.
- `90a1e26`: autoridade de jobs protegidos persistida e conferida no worker e no commit.
- `a08a618`: receipt vinculado também ao conteúdo do job; gates de regeneração/evolução; leitura de missão compartilhada; projeção histórica e baseline.
- `f83f091`: registro fechado de GETs, correção de classificação de leitura do Observatório (sem modificar quotas), inventário das 138 ferramentas e teste de cobertura.
- `0bcbb4d`: novos módulos de autoridade e confirmação protegidos como R4; fingerprint do runtime inclui os componentes novos. Política canônica passa a versão 3. Recibos antigos permanecem históricos, não conferem nova autoridade; revogar/revisar e reemitir grants antigos onde necessário. Nenhuma migração destrutiva de dados.

## CI observado
- `7085aad`: [48616268182](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48616268182) Windows success, Ubuntu success, package success, release skipped.
- `90a1e26`: 48617261008 Ubuntu success, Windows em execução na última consulta.
- `a08a618`: 48617633705 Windows/Ubuntu em execução.
- `f83f091`: 48618064957 Windows/Ubuntu em execução.
- SHA final de código `0bcbb4d9a6a264dcca0e316a22f46744ad5688f8`: [48618385396](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48618385396) em execução na consulta. Não há aprovação final observada. Não é possível prometer que a suíte não encontrará regressões. A decisão de não aguardar o gate final nesta rodada vem da instrução expressa de reservar os testes para N7; o CI automático continua habilitado.

## Contrato, limites e continuidade
O App MCP não recebe autoridade humana pelo fato de anunciar uma extensão. A primeira operação integrada é autorização cooperativa de uma tarefa, não execução, escrita, aceitação ou aprovação generalizada. Outras operações humanas são integradas aos serviços e páginas de N3–N6 mediante o broker, não são pressupostas disponíveis no N1. O dashboard permanece fallback até paridade N6. A confirmação local utiliza o limite de confiança da conta administrativa existente; não é sandbox de SO contra um processo que controla a mesma conta. O portal não expõe nonce ou token de admin. O nonce é utilizado para uma única decisão; replay idêntico devolve o recibo e não duplica o grant. Nenhuma validação de host independente foi presumida.

O inventário estático documenta os handlers individuais, e os contratos de persistência/autorização por família. Não é auditoria formal linha por linha de todos os módulos legados nem prova comportamental exaustiva. A rastreabilidade e auditoria normativa final, revisão de domínios à medida que N3–N6 evoluem, execução de testes e comprovação real continuam obrigações N7, sem dispensa de normativo. Os efeitos de evolução e rollback completos pertencem ao N5; execução real/identidade de instância ao N3/N4. Não se deve declarar esses gates completos por conta deste relatório.

Próxima etapa de implementação: N2 — A Casa do Arquimago. A homologação N7 deve corrigir qualquer regressão descoberta antes de aceitar a V6. Nenhum teste manual solicitado durante N1.