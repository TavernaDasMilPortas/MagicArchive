# MagicArchive native plugin
Manifest, observation hooks and mission skill, built to the currently documented Antigravity format. Install with the official CLI from a local checkout; validate first.
The MCP server is workspace-scoped rather than global to avoid accidentally reporting another project's work. Use scripts/install.ps1 to generate its config, then merge via the supported workspace UI or explicit -MergeWorkspaceMcp switch.
The observer only matches an exact registered workspace root; ambiguous or unknown workspaces are skipped. PreToolUse returns allow (normal host permission checks still apply). It records tool ID/name and conversation ID, never arguments or error messages. Stop is an observation, not mission completion.
No actual Antigravity session or CLI validation has been run in this environment.
