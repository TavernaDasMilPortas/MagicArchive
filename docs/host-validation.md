# M0 / M6 acceptance
1. Record Windows, Node and Antigravity App version; verify actual plugin and MCP settings.
2. Run the Windows bootstrap, review the emitted MCP fragment; merge it through host-supported UI. Start the real service.
3. Confirm MCP tool discovery in the actual host. Call get_catalog and register_plan with project/session/run identifiers; report a checkpoint. Verify event source in dashboard.
4. Configure a supported hook only after verifying exact host name and payload; compare real event against a redacted fixture. Unknown correlation must remain unattributed.
5. Restart service and browser, verify replay, test two projects and duplicate event. Verify no synthetic demo event in real store.
6. Run a Fragmentos pilot without modifying gameplay. Inspect existing definitions before importing; preserve IDs and no duplicate archmage. Record version, tool evidence and limitations.
7. Record observed support for plugins, hooks, delegation IDs, subagents, MCP stdio, MCP Apps and elicitation. Unknown is not supported.
Uninstall: remove only the MagicArchive MCP entry that you manually merged and optionally its generated per-project JSON files. Data folder remains until explicit deletion. No automated host mutation, migration rollback or actual compatibility certification yet.

## Current documentation matrix (2026-12-04)
- Plugin manifest and agy plugin validate/install/list: documented; not tested against installed host.
- SessionStart, PreToolUse, PostToolUse and Stop: documented; contract fixtures tested in CI, real event pending. conversationId and toolCall.id are documented; no assumed parentRunId. Stop does not conclude mission.
- Workspace MCP stdio config and plugin components: documented; stdio protocol tested locally in CI; real discovery pending.
- MCP Apps, subagent correlation and elicitation: not tested; no automatic resume.
Sources: https://antigravity.google/docs/build-plugins ; https://antigravity.google/docs/hooks ; https://antigravity.google/docs/mcp
