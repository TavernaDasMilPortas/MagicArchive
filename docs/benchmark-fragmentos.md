# Protocolo de Benchmark A/B — Piloto Fragmentos

## Objetivo
Comparar execução **Baseline (sem MagicArchive)** vs **Com MagicArchive** em tarefas representativas no `fragmentos-tcc`, medindo dados reais sem prometer economia prévia de tokens nem fabricar contadores ausentes.

## Regras Metodológicas
1. **Sem alteração de gameplay:** tarefas de diagnóstico, localização de sistema, correção de referência em branch/fixture isolada ou integração controlada.
2. **Controle de ordem:** alternar ordem (A->B e B->A) ou usar tarefas equivalentes em complexidade para mitigar efeito de aprendizagem do operador/modelo.
3. **Mesmo executor e versão:** registrar versão exata do Antigravity App/CLI, modelo selecionado, Node, Git e Unity.
4. **Tokens:** preencher apenas com contadores oficiais fornecidos pelo host. Quando ausentes, registrar explicitamente `indisponível` (nunca converter caracteres/bytes em tokens).

## Tarefas Comparáveis Sugeridas
| ID | Categoria | Dificuldade | Critério de Verificação |
|---|---|---|---|
| `bench-1` | Localizar sistema e dependências (Inventário) | Baixa | Caminhos e contratos reais encontrados sem edição indevida |
| `bench-2` | Diagnosticar referência quebrada em fixture | Média | Guardião/inspeção detecta e correção passa verificação |
| `bench-3` | Integrar novo componente em fixture isolada | Média | Compilação + contrato `ColmeiaRequiredReferences` válidos |
| `bench-4` | Mudança multissistema com dossiê e revisão | Alta | Dossiês atualizados, 0 regressões, revisão independente |

## Coleta
Use `node scripts/benchmark-report.mjs --project <projectId>` para gerar o resumo JSON/Markdown a partir de métricas mecânicas do serviço local, adicionando os campos de ambiente e limitações da amostra.
