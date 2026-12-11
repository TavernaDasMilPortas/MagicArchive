# N7.A.01 — Matriz normativa de auditoria

Baseline: `52adbfd81b28b3380d29e7a42d5cbe08819da1b5`. Cruzamento dos 108 requisitos (A01–UI14), 17 D originais, 14 D-V6, 30 provas e 24 CLOSE. Todos os IDs originais foram preservados, sem duplicação. A matriz JSON contém os critérios positivos/negativos originais, dependências, evidências históricas, referências a arquivos existentes e dono técnico. **Referência existente não equivale a teste aprovado nem prova de comportamento.**

## Lacunas de rastreabilidade encontradas

- Sem referência direta de fonte existente na tabela histórica V6: A01, A02, A03, A06, M05, AC01, AC02, AC03, AC04, AC05, AC06, AC07, AC08, O11, O12.
- Sem referência direta de teste existente na tabela histórica V6: A01, A02, A03, A06, M05, AC01, AC02, AC03, AC04, AC05, AC06, AC07, AC08, O11, O12.
- As referências históricas agregadas não provam cobertura específica de cada ID, especialmente C01–30; N7.A.02 deve identificar consumidores, lacunas e testes específicos.
- CI baseline 48708287065: Windows falha smoke portal, Ubuntu falha typecheck/build, pacote skipped. Nenhum PASS atual atribuído.
- BL03: somente aquisição/atribuição de quota de provedor excluída. Não excluir limites de concorrência, risco, orçamento local, diferenciação de modelo ou provenance. C23 fora do escopo V6 por emenda; decisões/normativos originais não removidos.
- N7.B: apenas provas que exigem host/Unity/PC/aceite humano; defeitos de código e revalidação técnica permanecem responsabilidade N7.A, inclusive após feedback. Não antecipar V7/V8/V9. Não alterar main, instalação real, Fragmentos, nem publicar release.

## Estado

Inventário e cruzamento normativo completos; aceite semântico de cada requisito ainda pendente. O arquivo é a base da auditoria de implementação, não uma certificação dos 108 requisitos. X01–24, F01–27, BL01–06 e J01–19 continuam obrigatórios conforme os documentos canônicos; não se reduz escopo por omissão de linha na matriz.

## Complemento N7.A.01 (segunda rodada)
A matriz passa a conter também X01–24, F01–27 (preservando grupos de correções), BL01–06, J01–19 e R-V6-01–12. Os 15 requisitos sem referência direta histórica receberam caminhos reais de fonte e teste, com foco de evidência explícito. Isso resolve lacuna de indexação, não certifica todos os comportamentos. O teste `tests/v6-n7-a01-normative-matrix.test.mjs` compara IDs e texto normativo e exige que referências existam; futuras alterações de escopo devem ser revisadas, não ocultadas.
