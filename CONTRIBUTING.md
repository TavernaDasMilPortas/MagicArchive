# Contribuindo com o MagicArchive

## Regras Inegociáveis
1. O Antigravity é o único executor de IA. Nunca adicionar executores externos, APIs de inferência ou bancos vetoriais remotos.
2. Segredos, tokens e prompts completos nunca entram em eventos, logs, backups ou exports.
3. Regras específicas de um projeto consumidor (ex.: Fragmentos) ficam fora do núcleo genérico.
4. Nunca declarar validação de host ou Unity sem evidência real executada.

## Fluxo de Desenvolvimento
- Requisitos: Node.js >= 22.18 (ou >= 22.13 com flag apropriada para TS), Git.
- Testes automatizados: `node --test` (ou `npm.cmd test` no Windows).
- Dashboard React/TS:
  ```powershell
  Set-Location apps/dashboard
  npm.cmd install
  npm.cmd run typecheck
  npm.cmd run build
  ```
- Verificação de assets: `node packages/pixel-assets/verify-atlas.mjs`.
- Smoke test Windows: `powershell -ExecutionPolicy Bypass -File tests/install-smoke.ps1`.
