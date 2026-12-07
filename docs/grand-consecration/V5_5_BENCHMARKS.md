# MagicArchive V5.5 — Benchmarks Controlados (V5 vs V5.5)

## Protocolo

- Todas as medições comparam V5 vs V5.5 sobre as mesmas fixtures sintéticas determinísticas (`tests/helpers/v55-fixtures.mjs`), declarando SO, CPU/Node, cold/warm, número de repetições, P50/P95 e limites.
- **Regra de honestidade:** consumo ou economia de tokens nunca são estimados a partir de bytes ou caracteres. Quando o host não fornece contador oficial verificado, o campo é reportado explicitamente como `unavailable (no official host token counter)`.

## Metas de Verificação

| Métrica | Meta V5.5 | Resultado V5 Baseline | Resultado V5.5 | Estado |
|---|---|---|---|---|
| `get_foundation_status` (fixture >12 MiB) | ≤ 32 KiB serializados | ~11,46 MiB (piloto V5) | Pendente M1/M8 | pending |
| `/api/health/fast` / status durante job ativo | P95 < 1.000 ms | Bloqueado/timeout sob carga | Pendente M1/M8 | pending |
| Enfileiramento de job (`submitJob`) | < 2.000 ms | N/A (apenas revisões) | Pendente M1/M8 | pending |
| Leitura repetida de preview imutável | 0 regenerações | ~31 s / timeout | Pendente M1/M8 | pending |
| Revisões não afetadas preservadas após edição de paths | 100% | 0% (16 invalidadas no piloto) | Pendente M5/M8 | pending |
| Redução de retrabalho na regressão equivalente | ≥ 70% | 0% | Pendente M5/M8 | pending |
| Acurácia de roteamento pré-materialização (casos inequívocos held-out) | ≥ 90% | Sem simulador na V5 | Pendente M5/M8 | pending |
| Rubrica operacional ponderada | ≥ 85/100 (0 bloqueios) | Sem peso ponderado | Pendente M5/M8 | pending |
| UI Portal Nativo: clique → feedback local | P95 ≤ 100 ms | Travamentos / inertes | Pendente M7/M8 | pending |
| UI Portal Nativo: FPS durante navegação no mapa | ≥ 30 FPS | Canvas reconstruído por clique | Pendente M7/M8 | pending |
| Economia de tokens (contador oficial do host) | ≥ 50% (se mensurável) | `unavailable` | `unavailable (sem contador oficial)` | pending |
