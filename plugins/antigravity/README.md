# MagicArchive native plugin — V6-RC4

The source directory is a template, not an independent installation of Core.
Use the official Setup or `scripts/companion-install.mjs` to generate a private,
content-addressed local plugin package. The installer binds MCP to the actual
absolute runtime bridge path and both data variables to the exact Core data
directory. The package does not contain SQLite, credentials, or a duplicate
runtime. Do not install the unbound template directly: its launcher fails with a
clear diagnostic. The generated local package must not be committed or shared.

The global observer uses the same binding; an invalid binding does not fall
back to unrelated host data. Only an exact registered workspace root is
observed; arguments and error contents are not collected. Telemetry consent
still applies. Workspace pilot plugins continue to use their explicit
receipt and observer binding; do not reuse one across workspaces.

`agy plugin list`, exact installed bytes, stdio handshake, real App discovery
and invocation, and host authority are separate checks. No CI fixture proves
real Antigravity host discovery. Do not replace an ambiguous plugin receipt
without explicit recovery authorization. Use the official Setup installation /
update operation for a new build; locks/integrity repair alone is not a runtime
or Companion update. Preserve all existing library data and unrelated MCP
entries. See docs/grand-consecration/V6_RC1_RUNBOOK.md and
docs/grand-consecration/V6_RC2_COMPANION_RECOVERY.md in the runtime.
