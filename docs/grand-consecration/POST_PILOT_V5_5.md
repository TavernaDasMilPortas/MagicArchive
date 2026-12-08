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

| Controle | Tipo / Ação | Handler / Transporte | Evidência Automatizada |
|---|---|---|---|
| `#rooms button[data-surface]` (5 salas) | Navegação Mapa / Fundação / Missões & Conselho / Academia & Genealogia / Forja | `openSurface()` via `McpAppTransport` (`tools/call`, ≤4 em voo) + feedback se sem projeto | `v55-m7-native-portal-harness.test.mjs`, `v5-native-portal-rooms.test.mjs` |
| `#refresh` | Recarrega superfície atual | `openSurface(activeSurface, selectedMissionId)` | `v55-m7-native-portal-harness.test.mjs` |
| `#toggle-theme` | Alternância reversível Tema Arcano / Host (`data-theme`) | Atualiza `data-theme` (`arcane` ↔ `host`) | `v55-m7-native-portal-harness.test.mjs` |
| `#toggle-drawer` | Recolhe / expande painel contextual lateral | Alterna `drawer.hidden` e rótulo | `v55-m7-native-portal-harness.test.mjs` |
| `#request-consent` | Solicita autorização local sem autoaprovação | `portal_request_local_consent` / orientação `--consent` | `v55-m7-native-portal-harness.test.mjs` |
| `#open-dashboard` | Abre URL loopback `127.0.0.1` local sem token | `transport.openLink(url)` (`ui/open-link`) | `v5-native-portal.test.mjs` |
| `#zoom-in`, `#zoom-out`, `#zoom-reset` | Zoom da câmera e reajuste do viewport | `zoomAtScreenPoint()` / `createInitialCamera()` | `v55-m7-native-portal-harness.test.mjs` |
| `#pan-left`, `#pan-right`, `#pan-up`, `#pan-down` | Movimentação da câmera no mapa procedural | `panCameraByScreenDelta()` + `clampCameraToLayout()` | `v55-m7-native-portal-harness.test.mjs` |
| `#map` (Canvas), `#map-object`, `#map-inspect` | Seleção e inspeção de sala/mago/posto | `hitTestWorld()` + `describeWorldObject()` | `v55-m7-native-portal-harness.test.mjs` |
| `#section-select`, `#load-section`, `#section-prev`, `#section-next` | Paginação na origem por seção | `portal_get_room_data` (`cursor`, `limit`) | `v55-m7-native-portal-harness.test.mjs` |
| `#load-preview`, `#artifact-select`, `#read-artifact`, `#artifact-start`, `#artifact-next` | Lista e paginação de artefatos por hash de preview | `get_foundation_preview` + `read_foundation_preview_artifact` | `v55-m7-native-portal-harness.test.mjs`, `v5-native-portal.test.mjs` |

> **Nota (P49):** Zero controles inertes verificados em simulação multi-ciclo e smoke DOM. Homologação interativa no host desktop Antigravity real permanece `pending_user` para M9.

---

## 4. Comparativo V5 vs V5.5 e Melhorias do Arquimago

Medições comparáveis reproduzidas por `node scripts/benchmark-v55.mjs` e suítes `tests/v55-m*.test.mjs`:

| Dimensão | V5 Baseline (`9b11b48`) | V5.5 (`0.9.0`, candidata M9) |
|---|---|---|
| Status da Fundação (fixture >12 MiB) | `13,108,057` bytes integrais | **`1,948` bytes** compactos em SQLite JSON1 (P95 `140.63 ms`) + paginação por seção (`5,426` bytes/página) |
| Responsividade do Core (`/api/health/fast`) | Sujeito a bloqueios sob carga | **P50 `18.81 ms`, P95 `759.28 ms`** + bridge stdio assíncrona sem `spawnSync` |
| Cache de Preview Imutável | Regeneração repetida por leitura | `188.9 ms` (cold) → **`39.5 ms` (warm)** com `0` regenerações |
| Precisão do Arquimago & Cartografia | Falsos positivos `+=`, catch-all `.`, invalidação global por `skillScopeHistory` | Parser estrito de eventos (`P28`), desambiguação `.asmdef`/`using` (`P29`), `Editor/` separado (`P39`), `OwnershipScope` sem `.`, 9 fases resumíveis, preservação 100% de revisões não afetadas (`P22`/`P38`) |
| Governança & Roteamento | Rubrica binária simples, sem simulador | Rubrica ponderada `100/100` (`>=85` + eliminatórios), simulador pré-materialização (`100%` na fixture Unity) + Conselho e `RiskRegistry` persistente |
| Portal Nativo (`native-portal.html`) & Chromium real | Botões inertes, sem inspeção | Bundle **`724,005` bytes (~707 KiB)** CSP; **Edge CDP `60.5` FPS (`16.8 ms` máx frame, `0.5 ms` latência clique sob carga)**; `exerciseNativePortal` Playwright restaurado + inspeção de missões + tema IDE reversível (`workbench.colorCustomizations` + `editor.fontFamily`, com limitação documentada para Antigravity 2.0 desktop) |
| Experiência Nativa & Instalador Autocontido | Travamentos, variáveis manuais MCP | **`MagicArchive-Setup.exe` autocontido** (payload ZIP + SHA-256 embutidos, rollback transacional, `--repair` seguro com `processFingerprint`, `--consent` GUI interativo bloqueando bypass, registro MCP global, Core `/api/health/fast`, atalhos `.lnk`) + `/magicarchive` clean bootstrap HMAC (`migration-v39`) |
| Auditoria Intelectual & Simulador de Roteamento | Rubrica estrutural, prompts com paths | Separação `structuralQuality` / `intellectualAssessment` / `behavioralQuality` (detecta boilerplate/incoerência `<85`) + simulador com prompts naturais sem paths, colaboração cross-domain, ambíguos e fora de escopo exigindo `escalationAccuracy >= 0.9` |
| Tokens do Host | `unavailable` | `unavailable (no official host token counter)` |
