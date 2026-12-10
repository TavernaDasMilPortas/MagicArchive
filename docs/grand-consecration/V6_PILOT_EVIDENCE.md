# V6_PILOT_EVIDENCE — Evidências Sanitizadas dos Pilotos V5.5 / V5.5.4

**Importante:** Este documento sintetiza apenas evidências arquiteturais e defeitos reproduzíveis para orientar a V6. Nenhum dado operacional privado, token, caminho absoluto pessoal ou banco SQLite real é publicado aqui ou usado como fixture pública.

## Síntese dos Pilotos e Implicações para V6

| ID | Evidência observada | Implicação para V6 | Fatia(s) alvo |
|---|---|---|---|
| PE-01 | Fundação materializada com especialistas/skills/dossiês/contratos; risco de dependências espúrias propagadas pela raiz `Assets` | Melhorar análise semântica, ownership e qualidade de entidades; validar relações por evidência | M1.2 |
| PE-02 | Missão 1 (`validated`, homologação humana) teve plano retrospectivo e lacuna inicial de correlação de hooks | Recuperação idempotente, plano único antes da edição, vínculo explícito de sessão e provas honestas | M0.3, M3.1 |
| PE-03 | Missão 2 teve plano pré-registrado e verificações finais, mas Core permaneceu `implemented` apesar de aceites relatados | Tornar homologação e transições transparentes; separar `run finished`, `implemented`, `validated` e `archived` | M0.4 |
| PE-04 | Contexto e retornos medidos no serviço, sem delegações nativas e sem cota/tokens observáveis no host | Telemetria passiva por fonte/escopo e atribuição honesta (`unknown` quando ausente), sem alegar ganho causal ou contrafactual | M2.4, M6.4 |
| PE-05 | Snapshots de hooks mostraram eventos não correlacionados em histórico acumulado; fila sem falhas aparentes | Preservar origem, reduzir lacunas de correlação e manter fila resiliente sem atribuir tudo a uma única missão | M3.1, M6.4 |
| PE-06 | Referências de buffer obsoletas após snapshot; preview/paste corrigidos em fluxo iterativo; dossiê citado ausente | Captura com proveniência, validação de referências de dossiê e experiência separada de entidade | M1.2, M6.2 |
| PE-07 | Skill `v1` ativada e `v2` íntegra em staging; `propose_candidate` falhou com `Invalid candidate transition` | Separar identidade de candidato e revisão versionada; permitir evolução `v1 -> v2` sem sobrescrever ativo nem perder histórico | M6.1 |
| PE-08 | Candidato inicial com hash de 63 caracteres aceito até instalação; hotfix local resolveu rejeição/reproposta, mas evolução sobre candidato já ativado exige versionamento completo | Hash calculado/validado pelo Core (CAS), identidade estável e revisões imutáveis | M0.2, M6.1 |
| PE-09 | Fundação concluída não aceitava revisão comum e evolução incremental não refinava adequadamente; proposta em conversa divergiu da persistida; skill instalada não equivale a mago executável | Unificar fluxo incremental Fundação/Academia operacionalmente, exibindo diff exato e distinguindo skill de Custom Agent executável | M1.3, M6.2 |
| PE-10 | Dashboard travou com `.join()` em campo ausente; hotfix V5.5.4 mitigou e adicionou `ErrorBoundary`, mas jornada ainda exigiu instruções externas | Central de ação única na Mesa do Arquimago, compatibilidade com schemas 39/40, erros acionáveis e testes browser E2E | M0.2, M6.3 |
| PE-11 | Contratos MCP: `expectedStrategyHash` exigido na primeira estratégia; `capture_learning_proposal` com `oneOf` ambíguo; `entityVersion` inteiro vs semver; `executionMode` inconsistente; `revise_mission_plan` vs `register_plan`; arquivamento de missão ausente/parcial | Contratos canônicos discriminados, compatibilidade legada, transições oficiais e interface vinculada ao Core | M0.3, M0.4 |
| PE-12 | Transferência entre computadores: identidade vinculada a caminho local; procedimento provisório exigia script alterando `root_path` diretamente | Exportação integral segura, import dry-run/rollback e rebind oficial com consentimento (sem SQL manual como fluxo de produto) | M0.6, M6.5 |
