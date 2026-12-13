# Evidências das Interações Realizadas

## 1. Inline Chat (`show_inline_approval` -> `submit_approval_decision` -> `get_approval_status`)

- **Notificação automática recebida via `app.sendMessage`:**
  `[MCP App PoC] Cliquei em "Aprovar" na solicitação req-inline-final-turn.`
- **Registro persistido no servidor (`get_approval_status`):**
  ```json
  {
    "found": true,
    "record": {
      "requestId": "req-inline-final-turn",
      "status": "approved",
      "createdAt": "2026-12-13T18:40:21.127Z",
      "decision": "approved",
      "note": "",
      "decidedAt": "2026-12-13T18:40:33.993Z",
      "hostCapabilities": {
        "openLinks": {},
        "serverTools": {},
        "updateModelContext": { "text": {}, "resourceLink": {} },
        "message": { "text": {} }
      },
      "hostContext": {
        "theme": "dark",
        "platform": "web",
        "displayMode": "inline",
        "locale": "pt-BR",
        "timeZone": "America/Sao_Paulo",
        "containerDimensions": { "maxHeight": 800 }
      }
    }
  }
  ```

## 2. Side Panel `aux_pane` (`open_archmage_desk` -> `desk_action` -> `get_desk_status`)

- **Registro persistido no servidor (`get_desk_status`, nome de projeto sanitizado):**
  ```json
  {
    "projectName": "DemoProject",
    "missionId": "poc-mission-01",
    "missionState": "Etapa aprovada pelo usuário",
    "stepId": "etapa-01",
    "stepDecision": "approved",
    "stepDecidedAt": "2026-12-13T18:45:01.674Z",
    "progress": 85,
    "revision": 4,
    "history": [
      { "action": "approve", "at": "2026-12-13T18:45:01.674Z" },
      { "action": "refresh", "at": "2026-12-13T18:45:03.795Z" },
      { "action": "refresh", "at": "2026-12-13T18:45:37.697Z" }
    ]
  }
  ```
- **Atualização sem duplicar painel:** nova chamada `open_archmage_desk({ missionState: "Atualizada pelo agente sem duplicar painel", progress: 95 })` elevou a revisão para `5` no mesmo painel lateral, mantendo o painel aberto mesmo com outras tool calls no turno.

## 3. Superfície Global (`get_library_settings`)

- `savedAt: null`, `lastHostCapabilities: null`, `lastHostContext: null` — nenhuma interação confirmada na sessão.

## 4. MCP Elicitation (`get_host_mcp_capabilities` e `test_mcp_elicitation`)

- `get_host_mcp_capabilities` retornou `"supportsElicitation": true` (`"elicitation": { "form": {}, "url": {} }`).
- `test_mcp_elicitation` (`server.elicitInput`) retornou imediatamente em ~2s:
  ```json
  {
    "elicitationResult": {
      "action": "cancel"
    }
  }
  ```
