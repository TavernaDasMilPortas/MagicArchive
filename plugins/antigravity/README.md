# Antigravity adapter — candidate integration
The installer emits an MCP configuration fragment, not an officially verified plugin manifest. Host versions and surfaces differ. Do not blindly merge into existing configuration.
The hook entrypoint is packages/adapter-antigravity/hook.mjs and needs MAGICARCHIVE_CONFIG plus the observed hook name. Only enable after verifying names and payloads in the installed version. It intentionally drops prompts and arguments. No shell tool is exposed via MCP.
