# MagicArchive V5.5 — A Fundação de Precisão (`magicarchive-post-pilot-v5.5`)

**Base verificada:** `magicarchive-post-pilot-v5` @ `9b11b48c8ba352700ba6f0df1ea4b055239e542a`  
**Branch V5.5:** `magicarchive-post-pilot-v5.5`  
**Piloto alvo:** Fragmentos (Unity) — Celestial Cross mantido apenas como referência histórica de regressão via fixtures sintéticas.  
**Política de preservação:** Preserva integralmente `D01–D17`, os 108 requisitos normativos (`A01–UI14`), as 30 provas (`C01–C30`) e `BL01–BL06`.

---

## 1. Baseline M0 (Ambiente de Referência Local)

- **SO:** Windows (`win32` x64)
- **Node.js:** `v24.14.0` (`npm.cmd 11.9.0`)
- **.NET SDKs:** `8.0.422`, `10.0.302` (+ .NET Framework `v4.0.30319`)
- **Antigravity CLI (`agy.exe`):** `1.5.25`
- **Verificações V5 baseline (após build do dashboard):**
  - `node packages/pixel-assets/verify-atlas.mjs`: `ok: true`, `pages: 3`, `sprites: 890`, `animations: 224`
  - `dotnet run --project MagicArchive.Roslyn.csproj --configuration Release -- --self-test` (em `packages/portal-unity/roslyn`): `Roslyn semantic self-test passed`
  - `apps/dashboard` (`npm.cmd ci`, `typecheck`, `build`): aprovado
  - `node scripts/release/build-release.mjs --dry-run`: aprovado
  - `node --test` (V5 pré-M0): 247 testes (executado em paralelo ao build inicial; 4 falhas transitórias por `apps/dashboard/dist/index.html` ainda ausente foram reexecutadas após o build e verificadas; 2 skips: `windows-sandbox-probe` / `fragmentos` opcional).

---

## 2. Diagnóstico M7.0 — Causas Raiz dos Travamentos e Botões Inertes no Portal Nativo V5

Inspeção direta do código V5 (`packages/mcp-server/pilot-app-bridge.mjs`, `packages/mcp-server/native-portal.mjs`, `packages/mcp-server/native-portal.html`) antes da reformulação:

1. **Bloqueio por `spawnSync` no transporte stdio (`pilot-app-bridge.mjs`):**
   - Cada chamada `tools/call` em `bridgeCall()` disparava `spawnSync(process.execPath, ['packages/mcp-server/index.mjs'])`.
   - Trocar de sala no Portal Nativo acionava chamadas sequenciais via `spawnSync`, congelando o event loop do stdio JSON-RPC (impedindo inclusive respostas rápidas a `ping` e novas chamadas `tools/call` dentro do limite de 4 chamadas em voo do MCP Apps).
2. **Payloads gigantescos e sem paginação na origem (`native-portal.mjs`, `ritual.mjs`):**
   - `portalSnapshot()` invocava `get_catalog` + `get_foundation_status` completos (até ~11,46 MB no piloto V5) e `get_arcane_world_layout` com até 16.000 tiles a cada troca de superfície.
3. **Botões silenciosamente inertes e ausência de máquina de estados de sessão (`native-portal.html`):**
   - `openSurface()` saía imediatamente com `if(!ready||!pinned)return;` sem feedback visual nem estado explícito (`connecting` / `ready` / `busy` / `disconnected` / `error`). Se `ui/initialize` atrasasse, falhasse ou `pinned` ainda não tivesse chegado via `ui/notifications/tool-result`, todos os botões de sala permaneciam clicáveis mas completamente inertes (ou desabilitados sem explicação).
   - Não utilizava `@modelcontextprotocol/ext-apps` nem o engine Canvas/câmera/simulação já existente em `apps/dashboard/src/world/`.
4. **Ausência de prova em host desktop real (P49):**
   - A reprodução no harness Chromium/Node comprova os defeitos de transporte, payload e lifecycle de UI descritos acima; a verificação interativa no aplicativo Antigravity desktop real permanece explicitamente marcada como `pending_user` / `PENDING_REAL_HOST_AND_USER_ACCEPTANCE` até o piloto M9.

---

## 3. Inventário de Controles da Biblioteca Arcana (M7.3)

*(Atualizado durante M7 com todos os controles, handlers, RPCs, testes e evidências.)*

---

## 4. Comparativo V5 vs V5.5 e Melhorias do Arquimago

*(Atualizado ao longo de M1–M8 com medições reais do `scripts/benchmark-v55.mjs` e evidências por marco.)*
