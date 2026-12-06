# Correções pós-piloto V2 — registro de execução

Base: `0daca123c3b4555dd095b284eafd58fc8027fd9c`, branch de trabalho `magicarchive-post-pilot-v2`. Data: 06/12/2026. Sem release, tag, merge main ou alterações em projetos reais. D01–D17, C01–C30 e BL01–BL06 permanecem vigentes; estes incrementos não são aceite integral da Grande Consagração.

## Evidências e causas

Plano V2 fornecido pelo usuário, incluindo a transcrição consolidada do relatório do primeiro piloto. Nenhum JSON bruto das tentativas R1–R6 ou fonte proprietária foi recebido/inspecionado. Inspeção do HEAD confirmou: operações de sistemas desconhecidas ignoradas; ausência de inclusão de sistemas; schemas genéricos; prontidão baseada apenas em gate estrutural; orçamento de inventário consumido por binários/meta. Os testes anteriores não bloqueavam aprovação sem revisão semântica.

## Incrementos implementados

- M1: `pilot-diagnose.mjs`: initialize, tools/list e três consultas Core reais via stdio; erros sanitizados; launcher Windows executa probe antes de abrir dashboard. `pilot-registration.mjs`: registro global de diagnóstico explicitamente opt-in (15 minutos, máximo 60), três leituras permitidas, backup e restauração CAS, preservação de outros servidores. Piloto fora do cwd vinculado não oferece mutações. Host real continua not_tested.
- M2: inventário de metadados limitado a 100.000 entradas, seleção separada (4.000), binários/meta fora do orçamento de leitura, amostragem entre sistemas. Classificação heurística explícita; licença + manifesto aninhado corroboram hint de dependência, sem alegar autoria comprovada. Roots não analisadas bloqueiam aprovação integral.
- M3: schema compartilhado MCP/Core, campos internos e erros localizados; inclusão observada, atualização, remoção/ignore, externalização, divisão com partição exata e atribuição explícita das relações, fusão com propagação. Recibo de operações/no-change, modelo/preview hashes, dry-run, escrita condicional CAS. Proposta legada sem modelo exige regeneração segura. Operações inválidas não publicam parte do lote.
- M4: dependência corroborada e exemplos não geram automaticamente especialistas; dossiê de sistema incluído usa o gerador contextual existente; referências de especialistas/contratos verificadas.
- M5: elegibilidade para aprovação separada de materialização; revisão obrigatória nos caminhos diretos e regeneração; bypassQualityGates não contorna gate. Testes antigos de lifecycle agora fornecem revisões explicitamente sintéticas, sem fingir validação do host.
- M6: painel distingue validação estrutural de revisão e aprovação, bloqueia botão quando inelegível e explica próximo passo.
- M7: fixtures R1–R6, 4.200 fontes vendor + 4.200 meta, três raízes autorais, dry-run/reload/CAS, divisão/fusão e diagnóstico. Suíte integrada inicial: 178 pass, 0 fail, 1 skip (projeto real opcional), Node 24.22.3 Linux. Testes adicionados posteriormente são registrados no relatório final.

## Limites ainda em investigação

Este documento é checkpoint, não declaração de conclusão dos sete marcos. Faltam auditoria final, comparação quantitativa ampliada, validação browser atualizada, pacote do SHA final e revisão de capacidades host/Windows. Classificação é heurística e pode requerer correção humana. Nenhum ganho de tokens foi medido. As provas Antigravity, Unity e isolamento Windows não foram executadas localmente.

## Contrato de revisão

`packages/project-kit/foundation/revision-schema.mjs` é a fonte do schema anunciado por tools/list e validado no Core. Formato canônico de revisão: `entityId`, `status: reviewed|limited`, `summary`, `scenarios`, `evidenceRefs` para reviewed, `gaps` para limited. Aliases rationale/evidence/explicitGaps e upsert aninhado são rejeitados. Verificador sem action preserva compatibilidade com adição legada. No-change não incrementa versão. `dryRun:true` devolve preview e recibo sem alterar sessão.

## Referência de host

Consulta oficial em 06/12/2026: https://antigravity.google/docs/mcp e https://antigravity.google/docs/cli/mcp/ descrevem configurações global e workspace e o formato mcpServers. Isso não comprova descoberta na versão instalada do usuário. O cache de schemas do App não é modificado. Registro global temporário é diagnóstico, não instalação funcional permanente.

## Auditoria integrada — segunda fatia

A suíte completa passou com 183 testes, 0 falhas, 1 skip em Node 24.22.3 Linux. O Chromium real executou Core/MCP/Git, navegação dos painéis, proposta incompleta bloqueada, erro de schema por HTTP, dry-run sem persistência e revisão válida. Capturas locais foram inspecionadas em 1440×900 e 800×700; isso não certifica acessibilidade integral.

Correções adicionais: raízes genéricas/backend agora produzem sistemas; evidências reviewed recebem SHA-256 e alterações bloqueiam aprovação; registros preservados não recebem hashes novos silenciosamente; descoberta focalizada aceita até 32 caminhos seguros; painel mostra nome configurado ou pasta explicitamente marcada, ID técnico, contagens sem decoração e distingue Core conectado de host. Skills derivadas são atualizadas após alterações em sistemas/relações/contratos, preservando overrides explícitos.

Comparação reproduzível (`node scripts/measure-post-pilot.mjs CAMINHO_DO_DISCOVERY`), mesma fixture sintética e limite 4.000 arquivos / 512.000 bytes:

| Métrica | Base 0daca12 | Correção |
|---|---:|---:|
| Raízes autorais com evidência | 2/3 | 3/3 |
| Raízes autorais representadas como sistemas | 0/3 | 3/3 |
| Bytes de fontes autorais lidos | 148 | 222 |
| Bytes totais lidos | 512.000 | 512.000 |
| Sistemas totais | 1 | 4 |
| Inventário parcial declarado | sim | sim |

O relatório do primeiro piloto real documentou 12 sistemas de terceiros e nenhum dos dez sistemas relatados no preview. Não existe segunda execução no projeto real nesta sessão; a tabela compara somente a fixture controlada. Não há estimativa de economia de tokens.

## Continuação após limite do Work

CI 47653372580 (0b925ca) confirmou Windows, Ubuntu e pacote extraído. Esta fatia restringe sessões globais/não vinculadas a três consultas sanitizadas (sem IDs, catálogo autoral ou proposta), anuncia somente essas ferramentas e recusa diagnóstico vencido. Fallback terminal da Fundação valida recibo/manifesto/entrada de workspace e usa stdio real; não é discovery nativo nem permite aprovação/materialização. Launcher retoma recibo do mesmo SHA, sem nova instalação, e não engole falha do diagnóstico após readiness. CI ampliado para preparar, retomar, iniciar e consultar o Core do ZIP extraído. Testes de isolamento e retomada adicionados; novo CI pendente. M1 ainda exige prova real App/CLI/IDE. Sem release ou aceite C01–C30.

- Segunda continuação: recibos sucessivos corrigidos (spread anterior podia sobrescrever o novo), dry-run sem mudança retorna preview, revisão sem mudança de modelo pode ser entregue em lotes mantendo hashes anteriores, inclusão/atualização/divisão de sistema exige arquivo real regular limitado e não sensível, hashes sem conteúdo bloqueiam evidência alterada; merge preserva provas anteriores. Fallback terminal lista os schemas permitidos via tools/list. Testes negativos adicionais; CI pendente.

- CI 47654045730: Ubuntu Node/Chromium passed; Windows 182 passed, 1 failed, 1 skip. New fixture compared the short Windows 8.3 path with the canonical long path; corrected assertion to compare realpathSync.native without weakening workspace binding. Port collision check restored before preparing a new workspace, as well as before service launch. CI re-run pending. Tracked pixel atlas JSON files are changed by the legacy asset generator test; isolated packaging job builds from clean SHA, not the test checkout.

- Terceira fatia: UI envia hash do preview exibido junto ao hash/versão da proposta; aprovação recusa preview divergente quando informado, materialização exige preview aprovado exato antes de escrita. Nova fixture compara SHA-256 dos arquivos criados e preserva código original. CI pendente.

## M1 — registro nativo App, após pedido do usuário

Documentação oficial https://antigravity.google/docs/mcp/ e https://antigravity.google/docs/customization-discovery/ confirma arquivo global ~/.gemini/config/mcp_config.json, workspace .agents/mcp_config.json, cwd, eager e instructions. Workspace agora explicita cwd; launcher GUI oferece opt-in para registrar gateway stdio global magicarchive-pilot. Não usa token/config de projeto global: capacidade temporária por chamada emitida localmente (4h por padrão, máximo 8h), hash privado, validação de recibo e pacote exato, revogação/renovação. O prompt é privado e fora do repo. Trata-se de autorização por posse de capacidade, não prova de identidade do workspace do host. Não sobrescreve entrada antiga ou servidor alheio, preserva backup e restauração condicionada. CI estendido para executar o servidor nativo pelo JSON realmente gerado no App fixture, handshake, listar schemas, negar sem binding, consultar Core com binding, revogar e restaurar. Nenhum App real executado nesta sessão. CI pendente. Sem mudança na main/release.
