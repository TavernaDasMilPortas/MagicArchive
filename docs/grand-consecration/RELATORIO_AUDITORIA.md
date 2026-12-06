# Auditoria crítica — MagicArchive v1.0.0

Revisão 2 · 05/12/2026 (America/Sao_Paulo). Estado: auditoria concluída; implementação condicionada aos gates registrados; nenhuma implementação. Autor: Codex, nesta sessão; revisão do próprio plano anterior, sem alegação de auditor humano independente.

## Veredito

O plano anterior cobre os nomes de todos os requisitos, mas não está pronto para execução autônoma segura sem correções. Contagem de IDs não prova profundidade. Os problemas mais importantes são confiança de evidências, isolamento real, definição da fonte canônica e protocolo de atualização com writers externos. A meta completa continua válida; não há justificativa para reduzir os níveis I/II.

## Base e método

HEAD remoto reconfirmado: `4446df18c833afd8dbe9251663dbe8982e3f8dca`, v0.8.2. Especificação anexada idêntica à anterior (SHA-256 `07ea9283b7f0114f258fc804f4a2c400e70b6773b273986750cf7e6318c339fa`); plano anexado SHA-256 `1d7b2356be28284d0f07df854302830f71e090d29faf77ba47c1b07441856d82`. Foram reutilizadas cópias de 169 arquivos textuais desse mesmo SHA, com inspeção dirigida adicional; isso não significa revisão exaustiva de cada linha dos 169 arquivos.

Execução local na cópia de auditoria, Node 24.22.3: `node --test tests/domain.test.mjs tests/lifecycle.test.mjs tests/delegation.test.mjs tests/metrics.test.mjs`: 13 pass, 0 fail, 0 skip. Não substitui CI Node 22.18/Windows. Antigravity, Unity e sandbox Windows não foram executados. Nenhuma alteração no GitHub ou Fragmentos.

Duas sondagens locais, DB em memória e nenhum projeto real alterado:

1. `normalize` aceita evento `checker.completed` com `source:'agent', payload:{status:'passed'}`. `project([evento]).entityEvidence[0].independentlyValidated.count` resulta **1**, mesmo sem evidenceRefs. Isso reproduz falsa independência na projeção, não uma invasão remota.
2. `reserveTask(..., now:0, ttlMs:5000)` seguido de `recordTaskResult(...,{state:'validated',evidenceRefs:['nonexistent:evidence']},{now:6000})`, sem leaseId, resulta **validated**. Reproduz transição aceita após expiração sem recibo verificável.

## Achados e destino das correções

`Corrigido no plano` significa contrato de implementação corrigido; o código permanece inalterado. Referências abaixo são relativas ao commit auditado; navegar em https://github.com/TavernaDasMilPortas/MagicArchive/tree/4446df18c833afd8dbe9251663dbe8982e3f8dca.

| ID | Grau | Evidência / problema | Impacto | Correção no plano definitivo |
|---|---|---|---|---|
| F01 | P0 | `packages/domain/index.mjs:45`, reducer de checker.completed incrementa independência sem checar source; ingress genérico server:232 aceita agent | Métrica falsa pode alimentar promoção | §15.1: separar relato/recibo/validação; tipos privilegiados não aceitos por ingress genérico; testes T-F01 |
| F02 | P0 | `delegation/index.mjs:323` leaseId opcional e evidências apenas strings; sondagem reproduziu validated após expiração | Worker obsoleto valida trabalho e contorna aceite | §15.1/15.3: fencing obrigatório e gate único; T-F02 |
| F03 | P0 | Plano chama principal interno de independente, mas server:47 lê token no mesmo perfil do host; fila server:955 chama publish | Mesmo usuário/terminal pode alcançar dados de autoridade; assinatura com segredo acessível não protege | §15.2: fronteira OS efetiva e níveis de garantia; blocker BL01, não prometer isolamento por token |
| F04 | P0 | P10 deixava sandbox como capacidade futura sem estratégia executável | D08 poderia virar staging permanente ou execução insegura | §15.2: executor restrito com perfis Windows/Ubuntu, teste de escape e gate BL01 antes de autonomia |
| F05 | P0 | Migrações 7–13 só listavam colunas; sem catálogo referenciável global/local, autoridade de projeções ou publicação multi-arquivo | Implementações divergentes, relações inválidas e perda em crash | §6 substituída e §15.3: catálogo normalizado mínimo, transação e publisher com journal, invariantes/rollback |
| F06 | P1 | Backup atual `scripts/backup.mjs:createBackup` cobre SQLite+metadata, não arquivos aprendidos/fila/staging; restore não restaura configs secretas | Plano sugeria reaproveitamento como proteção de toda biblioteca | §15.4: snapshot coordenado do acervo completo, credenciais tratadas separadamente |
| F07 | P0 | `auto-update.mjs:startService` inicia serviço normal antes de healthcheck; futuro schema novo não tem activation epoch | Writers/fila podem produzir dados novos antes de um rollback; compatibilidade de recovery precisa prova | §15.4: protocolo de maintenance epoch, recovery compatível e startup gate; BL05 |
| F08 | P1 | Plano protege writes HTTP mas hooks enfileiram e MCP faz writes diretos `report_incident/registrar_revisao_sistema` | Upgrade/regeneração captura estados divergentes | §15.3/15.4: inventário de writers, ingress spool versionado, drenar/fixar watermark e tirar escrita direta do MCP |
| F09 | P2 | `index-cache.mjs` confirma que knowledge/scans/FTS atuais derivam de arquivos; plano estendia essa suposição a tabelas futuras/desconhecidas | Rebuild futuro pode descartar dado não derivado | §6/15.4: classificar cada tabela por propriedade, fixture e roundtrip; desconhecido preservado |
| F10 | P1 | Migração de run→mission e perguntas permanece vaga; lifecycle atual depende session/run | Retomar em outro chat pode invalidar pergunta/resposta válida | §15.5: alias imutável, binding revisado, query por missão/plano e handshake compatível |
| F11 | P1 | Fases M→E→P e AC-base dependem de avaliações com contexto/evidências ainda incompletos; grafo prende O a G inteiro | Bloqueio artificial ou circularidade | §9 corrigida: waves por dependência real, avaliação determinística inicial e prova host posterior |
| F12 | P1 | API genérica oferece transição validated e evidence register sem matriz de autoridade suficientemente detalhada | Cliente pode fabricar prova/progresso | §15.1: funções privilegiadas não expostas como assertions; schemas/erros/capabilities e testes por rota |
| F13 | P1 | Comparação skill no plano exige não regredir, sem benefício mínimo ou tratamento de múltiplas tentativas | Evolução vira renomeação e overfitting | §15.6: objetivo pré-registrado, ganho-alvo, orçamento, holdout e canário/revogação |
| F14 | P1 | Global identity e genealogy do plano usam IDs sem kind/scope/version fortes | Colisões, vazamento de proveniência e mistura de métricas | §6/15.6: EntityRef tipado, lineage de versões, export sanitizado com licença, grafo de revogação |
| F15 | P1 | Retenção/remoção do Códice conflita com eventos imutáveis contendo texto pessoal | Dado apagado reaparece no replay/backup | §15.6: payload privado separado, tombstone sem conteúdo, retenção explícita e purge de índices |
| F16 | P1 | `runner.mjs:walkFiles` limita 5000 e pode devolver passed sem relatório quantitativo do truncamento | Guardião sugere cobertura total sem examinar tudo | §15.7: scanned/discovered/excluded/truncated e status incompleto bloqueia gate global |
| F17 | P1 | `MagicArchiveBatchRunner.cs:26` não executa Test Runner; plano reconhecia mas sem separação de adapters/suites | Compile-only confundido com testes | §15.7: operações distintas, NUnit real/nonzero expected tests e smoke de falha real |
| F18 | P1 | Abrir cena fechada em `ScanClosedScenesReadOnly` pode acionar scripts Editor/ExecuteAlways | “Read-only” não significa ausência de efeitos | §15.7: classificar editorSideEffects, clone ou autorização; cenas humanas não tocadas |
| F19 | P1 | Documentação de quota TUI não confirma headless JSON; plugin/subagente/dispatch ficaram vagos | Dependência de API não comprovada ou redução silenciosa | §4/15.8: matriz por versão e prova; BL02/03; fallback depende aceite onde altera requisito |
| F20 | P1 | Idempotência de eventId não compara input; observer Stop usa Date.now e IDs sem tool podem colidir | Duplicatas/perda, aprendizagem mal atribuída | §15.3/15.8: chave estável por sequência real, hashing canônico, unknown se identidade insuficiente |
| F21 | P1 | Matriz anterior só cruza D com grupos, tarefas sem rollback individual/env | Executor precisa reconstruir dependências e interfaces | TRACEABILITY e §16: 108 fichas com paths/tests/migração/rollback/ambiente e requisitos transversais |
| F22 | P1 | Tokens de outcome são autodeclarados; opt-in default true em metrics/index; waiting durations podem contar sobreposições | Benefícios e consentimento enganadores | §15.6: observação tipada, intervalos unidos por run, desconhecido ≠ zero e migração de consentimento |
| F23 | P1 | Substituição de contrato/plano pode apagar falha ao criar versão nova | Gate vence por reescrita do problema | §15.1/15.6: requisitos estáveis, waived só usuário, baseline/trials antigos preservados e revalidação dependente |
| F24 | P2 | Plano previa muitos packages/tables/rotas de saída sem demanda de implantação distinta | Acoplamento e custo de manutenção desnecessários | §5/6: monólito modular, contratos compartilhados, sem microserviços; normalizar apenas invariantes transacionais |
| F25 | P2 | SSE seenCursors cresce sem limite em `apps/dashboard/src/api.ts`; watcher não observa dirs futuros automaticamente | Longa sessão perde desempenho e conhecimento fica obsoleto | §15.9: cursor bounded, reconciliation sob demanda/Git, deteção de novos roots e testes de longa duração |
| F26 | P2 | CI verde e contagem de arquivos confundidos com prova completa | Confiança excessiva na auditoria | §§0/3 e relatório distinguem estática, 13 testes, CI remoto e host não executado |
| F27 | P1 | `scripts/service-lock.mjs:acquireServiceLock` usa writeFileSync sem flag exclusiva; live check só PID | Dois serviços/dataDir ou PID reutilizado tornam exclusão/restore ambíguos | §15.3: aquisição exclusiva, bootId/fencing e teste T-F27 |

Todos os P0/P1 têm solução de projeto ou blocker explícito; nenhum é declarado corrigido no código. P3 não foi criado artificialmente: refinamentos estéticos do nível III seguem fora do caminho crítico.

## Resolução e limites

27 achados: 6 P0, 17 P1 e 4 P2. São prioridades desta auditoria de desenho/código, não classificação CVE. F01/F02 foram reproduzidos localmente; demais achados são inspeção e análise de risco, explicitadas nas linhas. A correção documental dos P0/P1 está no plano definitivo; BL01–BL06 retêm dependências locais, permissões e revisão. Não declarar defeitos do código corrigidos porque o plano mudou.

Validação da revisão: anexos comparados por hash; 108 IDs preservados, 17 decisões, 30 provas e 24 requisitos transversais; DAG de dependências conferido sem ciclos. Plano principal inclui a especificação integral e as fichas; os arquivos auxiliares são derivados para acompanhamento. Módulos novos são propostas, não existência alegada.

A pesquisa usou documentação primária de Antigravity, Unity CLI, Microsoft e Docker, referenciada no plano. Não foi necessário adotar Reflexion/Voyager/DSPy/GEPA como framework: o desenho usa experiência estruturada, prova reservada, comparação e seleção controlada, sem alegar ganhos publicados transferíveis ao MagicArchive. Nenhuma validação acadêmica substitui ensaio real do produto.

## Gate de entrada recomendado

A implementação pode começar por F00 e infraestrutura independente. Promoção automática permanece vedada até fechamento de F01–F05/F12 e BL01/BL06 aplicáveis. Release estável permanece bloqueada enquanto C01–C30 obrigatórios não tiverem evidência ou fallback explicitamente aceito conforme contrato.
