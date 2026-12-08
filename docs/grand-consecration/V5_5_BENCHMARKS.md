# MagicArchive V5.5 — Benchmarks Controlados (V5 vs V5.5)

## Protocolo e Ambiente Medido

- **Executor de medição:** `node scripts/benchmark-v55.mjs` (medido em `2026-12-07T23:56:45Z`).
- **Ambiente:** `win32` `x64`, Node.js `v24.14.0`, fixtures sintéticas determinísticas (`createLargeScaleFoundationFixture` >12 MiB + `createUnityRegressionFixture`).
- **Regra de honestidade:** consumo ou economia de tokens nunca são estimados a partir de bytes ou caracteres. Sem contador oficial do host, o campo permanece explicitamente como `unavailable (no official host token counter)`.

## Resultados Medidos (V5.5 vs Metas)

| Métrica | Meta V5.5 | Resultado V5 Baseline | Resultado V5.5 Medido | Estado |
|---|---|---|---|---|
| `get_foundation_status` (fixture >12 MiB) | ≤ 32 KiB serializados | `13,108,057` bytes (~12,50 MiB completo em `174.52 ms`) | **`1,948` bytes** (P50 `124.87 ms`, P95 `140.63 ms`, 10 repetições) | verified_local |
| Seção paginada (`getFoundationSection`, 20 itens) | ≤ 32 KiB por página | Payload monolítico único | **`5,426` bytes** (`3293.81 ms` em fixture >12 MiB) | verified_local |
| `/api/health/fast` durante Core ativo | P95 < 1.000 ms | Bloqueado/timeout sob carga | **P50 `18.81 ms` / P95 `759.28 ms`** (15 amostras) | verified_local |
| Leitura repetida de preview imutável | 0 regenerações | ~31 s / timeout | **`188.9 ms` (cold) → `39.5 ms` (warm)**; `previewHashMatch: true` (0 regenerações) | verified_local |
| Revisões não afetadas após patch de `paths` | 100% preservadas | 0% (16 invalidadas no piloto) | **100% preservadas** + objetivo/procedure mantidos (`v55-m5-audit-preservation-routing.test.mjs`) | tested_automated |
| Acurácia de roteamento pré-materialização | ≥ 90% inequívocos | Sem simulador na V5 | **`100%` (`1.0`)** na fixture Unity (3 casos + escalonamento ao Conselho) | verified_local |
| Rubrica operacional ponderada | ≥ 85/100 (0 bloqueios) | Sem peso ponderado | **`100/100`** (`rubricPassed: true`) | verified_local |
| Portal Nativo (`native-portal.html`) tamanho único | < 10 MiB CSP | HTML separado / inertes | **`723,968` bytes (~707 KiB)**, `0` `innerHTML`, atlas base64 + `drawMap` | verified_local |
| UI Portal Nativo: 20 ciclos + Edge CDP real (zoom/pan/jobs/resize) | Fluidez sem travar; ≤4 em voo | Botões silenciosamente inertes | **20 ciclos OK; Edge CDP: `60.5` FPS, gap máx `16.8 ms`, clique `0.5 ms`, `peakInFlight: 4`, `0` overflows (`1440/1024/600/390`)** | tested_automated |
| Economia de tokens (contador oficial do host) | ≥ 50% (se mensurável) | `unavailable` | `unavailable (no official host token counter)` | unavailable |
