# N6.5–N6.8 — Checkpoint de desenvolvimento

10/12/2026 | branch magicarchive-post-pilot-v6 | baseline 2d6e1043a8a91194518cdb932ee4ea7106081a65

| Ordem | Marco | Entrega de implementação | Evidência de código |
|---|---|---|---|
| 1 | N6.5 | Crônica, paginação, replay de eventos, registros retidos separados | 04eebf7, 7b1d26e; [detalhes](V6_N6_5_CHRONICLE.md) |
| 2 | N6.6 | Observatório de evidências, filtros por missão, métricas e intervalos | 3b0a09f, 9bee8fc; [detalhes](V6_N6_6_OBSERVATORY.md) |
| 3 | N6.7 | Preferências por projeto, schema 44, modelo/esforço por contexto, tema, consentimentos e confirmação local | e22bb2d, 96e5947; [detalhes](V6_N6_7_SETTINGS.md) |
| 4 | N6.8 | Diagnóstico nativo e contingência, sondagens delimitadas, registros de recuperação e ações elegíveis | 025cd7b, f1d68a2; [detalhes](V6_N6_8_DIAGNOSTICS.md) |

Estado: implementação entregue, homologation_pending. 8 de 16 subetapas N6 com entrega de desenvolvimento; nenhuma etapa N6.9–16 iniciada. O avanço não equivale a aceite dos gates normativos. Testes, builds, probes reais, CI final e instalação devem ser verificados no N7, conforme decisão do criador. Cotas continuam excluídas. Os perfis são preferências que não relaxam gates; modelos são IDs declarados, aplicados à CLI gerenciada, sem descoberta certificada do catálogo do host. Replay não reconstrói bytes históricos do workspace. Métricas não inferem tokens, tempos ativos ou execução de agentes a partir de reservas. Diagnóstico não é reparo offline universal.

Dependências mantidas: N6.9 central de instalação, atualização e reparo; N6.10 deve transportar schema 44 e revisões de preferências, sem vazar configurações privadas ou substituir identidades; N6.11–12 transferência gráfica e recuperação; N6.13–16 paridade e auditoria; N7 evidências finais. Falha anterior de Chromium do N4 segue pendente de verificação. CLOSE-17/19/20/21 não aceitos. Nenhum merge main, alteração do projeto Fragmentos, release ou operação em dados reais.
