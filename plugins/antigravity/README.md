# MagicArchive native plugin
Manifest, observation hooks and mission skill, built to the currently documented Antigravity format. Install with the official CLI from a local checkout; validate first.
The MCP server is workspace-scoped rather than global to avoid accidentally reporting another project's work. Use scripts/install.ps1 to generate its config, then merge via the supported workspace UI or explicit -MergeWorkspaceMcp switch.
The observer only matches an exact registered workspace root; ambiguous or unknown workspaces are skipped. PreToolUse returns allow (normal host permission checks still apply). It records tool ID/name and conversation ID, never arguments or error messages. Stop is an observation, not mission completion.
No actual Antigravity session or CLI validation has been run in this environment.

## V4 persistent native MCP (candidate)

The bundled `mcp_config.json` uses the official plugin variables mechanism (https://antigravity.google/docs/build-plugins/). On the disposable pilot, opt in to persistent plugin authorization in Start-MagicArchive-Pilot or run `node scripts/pilot-app-mcp.mjs authorize-persistent RECEIPT --confirm-app`. Install/validate the plugin through the documented Antigravity UI/CLI. Set the two local paths requested by the plugin settings, not a token. The plugin is explicitly pinned to that project and accepts a **public** expectedProjectId, never a secret in the model prompt. Startup/reuse is guarded by the local Core challenge; enable workspace autostart separately if desired. Revoke with `node scripts/pilot-app-mcp.mjs revoke-persistent RECEIPT --confirm-app`.

The project credential remains in the existing per-user pilot configuration. This is not a claim of a DPAPI vault, automatic host workspace identity, automatic plugin switching, or physical host acceptance. Changing the candidate package or receipt requires local reauthorization. Do not commit local MCP paths. The V3 temporary capability gateway is a separate compatibility path.

## V5 installation correction
The bootstrap is a skill, not a plugin workflow. Validate using `agy plugin validate --strict PATH`. If global installation is denied, do not elevate or overwrite the host: use a validated workspace plugin under `.agents/plugins/magicarchive` after checking its ownership. Configure the exact receipt associated with the selected workspace, not the newest receipt globally. CLI enabled, App discovery, persistent tool invocation and UI support are separate checks. Full automated installation and host acceptance remain pending.

For a verified, authorized Windows pilot, the launcher can now generate a workspace-local plugin using `scripts/pilot-install-plugin.mjs RECEIPT AGY_EXE --confirm-local`. It validates the staged plugin strictly, binds only this receipt, and refuses a different existing plugin unless explicitly backed up with `--replace-existing`. Keep generated local plugin config and backups out of Git; no credentials included. Do not confuse successful installation with App/IDE discovery. If agy is unavailable, the original manual configuration remains available.
