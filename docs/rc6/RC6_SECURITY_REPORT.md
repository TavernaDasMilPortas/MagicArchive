# Relatório de Segurança — MagicArchive RC6

Data de consolidação: `2026-12-13`  
Branch: `feat/rc6-operational-consolidation`

---

## 1. Garantias Estruturais Implementadas

1. **Autenticação Local sem Credenciais Expostas (`RC6.1`):**
   - Launch tickets single-use (`POST /api/auth/launch-ticket`) trocados via `GET /auth/exchange?ticket=...` por cookie `HttpOnly; SameSite=Strict` (`openLocalAuthSessions`).
   - Zero tokens administrativos ou de projeto em URLs de atalhos Windows (`.lnk`), launchers PowerShell, `argv`, histórico de chat ou respostas de `/api/auth/session`.
   - Bloqueio CSRF em requisições cookie-backed com cabeçalho `Sec-Fetch-Site: cross-site` (`403`).
2. **Separação entre UI e Autoridade Humana (`RC6.2`, `RC6.5`):**
   - `visibility: ["app"]` e `app.sendMessage` nunca são aceitos como prova isolada de autorização para operações `R2`/`R3`/`R4`.
   - Submissões pela UI (`mcp_app_ui`) em interações protegidas transitam para `awaiting_local_authorization`; apenas `local_user` (`local-user`) pode concluir `/api/v1/interactions/:id/authorize`.
   - `agent_direct` em operações protegidas é bloqueado com `403 POLICY_DENIED`.
3. **Integridade, Idempotência e Replay (`RC6.2`, `RC6.5`, `RC6.10`):**
   - Solicitações ligadas a `projectId`, `missionId`, `proposalRevision` e `proposalHash` com persistência SQLite (`v45_native_interactions`) e trilha encadeada (`native_interaction_audit` com redação de segredos).
   - Consumo único (`consumed`), rejeição de aprovação duplicada (`409`), expiração fail-closed (`409 INTERACTION_EXPIRED`) e detecção de divergência de revisão/hash (`409 REVISION_CONFLICT`).
4. **Isolamento de Projetos, Custom Agents e Unity (`RC6.3`, `RC6.6`, `RC6.9`):**
   - `project_agent` bloqueado (`403`) em `/api/v1/agents/reconcile`, `/api/v1/library/git-sync/{export,reconcile}`, `/api/v1/unity/authorize-operation`, `/api/v1/rc6/missions/archive` e `/api/auth/launch-ticket`.
   - Tentativas cross-project (token do Projeto B contra endpoints do Projeto A) rejeitadas com `403`.
   - Operações Unity bloqueiam alvos fora da raiz canônica com `403 UNITY_WRONG_PROJECT_BLOCKED`.
5. **Biblioteca Git Anti-Segredos (`RC6.8`):**
   - Validação por chave e conteúdo (`scanPortableContent`) bloqueando `Bearer`, PATs (`ghp_`), chaves privadas PEM, prefixos `sk-`/`AKIA`/`AIza`, cookies `ma_session=` e caminhos privados antes de gravar qualquer arquivo (`422 PORTABLE_SECRET_CONTENT_BLOCKED`).

---

## 2. Testes Negativos Executados e Resultados

Suíte dedicada principal: [rc6-11-security-regressions.test.mjs](file:///c:/Users/Rubens/Documents/GitHub/MagicArchive/tests/rc6-11-security-regressions.test.mjs), combinada às suítes negativas de `RC6.1`, `RC6.2`, `RC6.5`, `RC6.8`, `RC6.9` e `RC6.10`:

| Cenário Negativo Verificado | Resultado Esperado | Observado em Execução Real |
| --- | --- | --- |
| Token Projeto B → Projeto A (8 rotas GET/POST RC6) | `403` em todas | Passou (`tests/rc6-11-security-regressions.test.mjs`) |
| Token `project_agent` em 7 rotas exclusivas `local_user` | `403` em todas | Passou (`tests/rc6-11-security-regressions.test.mjs`) |
| Replay de launch ticket single-use | `401` | Passou (`tests/rc6-1` + `tests/rc6-11`) |
| CSRF cross-site com cookie de sessão (`Sec-Fetch-Site: cross-site`) | `403` | Passou (`tests/rc6-1` + `tests/rc6-11`) |
| Drift de `proposalRevision` / `proposalHash` em `/authorize` | `409` | Passou (`tests/rc6-2` + `tests/rc6-11`) |
| Aprovação duplicada e reuso de interação `consumed` | `409` | Passou (`tests/rc6-2` + `tests/rc6-11` + `tests/rc6-10`) |
| Interação expirada após `ttlMs` (`1000 ms`) | `409` | Passou (`tests/rc6-11-security-regressions.test.mjs`) |
| Vazamento de segredos em conteúdo portável Git | `422 PORTABLE_SECRET_CONTENT_BLOCKED` + zero arquivos gravados | Passou (`tests/rc6-8-git-library-sync.test.mjs`) |
| Autorização Unity direcionada a outro projeto | `403 UNITY_WRONG_PROJECT_BLOCKED` | Passou (`tests/rc6-9-forge-unity.test.mjs`) |
