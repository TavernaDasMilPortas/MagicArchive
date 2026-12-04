# Manual Operacional — MagicArchive

## 1. Instalação Rápida (Windows)
- **Assistente gráfico:** `powershell -ExecutionPolicy Bypass -File scripts/install-wizard.ps1`
- **Linha de comando:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -ProjectRoot "C:\Caminho\Para\Projeto" -MergeWorkspaceMcp
  ```
- Para instalar o plugin nativo no Antigravity (quando `agy` estiver disponível): adicione `-InstallPlugin`.
- **Execução segura:** inicie o serviço com `powershell -ExecutionPolicy Bypass -File scripts/launch.ps1` (ou `node apps/local-service/server.mjs`) e abra o endereço com token exibido no terminal.

## 2. Backup, Restauração e Retenção
- **Backup consistente:** `node scripts/backup.mjs` (gera `manifest.json` com SHA-256, bancos SQLite via `VACUUM INTO` e metadados sem tokens).
- **Prévia de restauração:** `node scripts/restore.mjs <pasta-backup>`
- **Restauração efetiva:** `node scripts/restore.mjs <pasta-backup> --confirm` (pare o serviço antes; cria backup pré-restauração automaticamente).
- **Retenção com exportação garantida:** `node scripts/retention.mjs --days 90 --export-dir <pasta> --apply`

## 3. Atualização e Rollback
- Gere um pacote portátil com `node scripts/release/build-release.mjs`.
- Aplique uma release local verificando SHA-256 e health-check: `node scripts/update.mjs <zip> --target <pasta-instalacao>`. Em falha de health check, o script restaura a versão anterior automaticamente.

## 4. Troubleshooting e FAQ
- **Porta 47831 ocupada:** não encerre processos alheios; passe `-Port 47835` no `install.ps1` / `launch.ps1` ou defina `MAGICARCHIVE_PORT`.
- **ExecutionPolicy bloqueia `npm`:** use `npm.cmd` no PowerShell ou execute `node` diretamente via `scripts/launch.ps1`.
- **Unity Editor aberto (`Temp/UnityLockfile`):** checkers Editor retornam `not_executed` intencionalmente para evitar corrupção. Feche o Editor ou execute inspeção na cópia autorizada.
- **Discovery do plugin/MCP no Antigravity:** confira `node scripts/diagnose.mjs` com `MAGICARCHIVE_CONFIG` definido e siga `docs/pilot-fragmentos.md`.
- **Desinstalação segura:** `powershell -ExecutionPolicy Bypass -File scripts/uninstall.ps1 -ProjectRoot "..." -RemoveWorkspaceMcp` preserva dados históricos e outras entradas MCP.
