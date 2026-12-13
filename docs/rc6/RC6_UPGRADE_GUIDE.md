# Guia de Atualização — MagicArchive RC5 → RC6

Este guia descreve a atualização segura de uma instalação existente da RC5 para a **RC6 (Grande Consolidação Operacional)** no Windows e no Linux, preservando integralmente Fundação, Biblioteca Arcana, histórico de missões, banco de dados e entradas MCP de terceiros.

---

## 1. Garantias da Atualização RC6

1. **Identificação inequívoca de build RC6 (`RC6.1`):** o pacote raiz e o plugin Antigravity expõem `magicarchiveBuild` (`edition: "RC6"`, `channel: "rc6"`, `series: "v6-rc6"`) e `buildId` (`magicarchive-0.9.1-rc6-<fingerprint>`) em `/api/health/fast` e `/api/status`.
2. **Backup preventivo automático:** antes de alterar `mcp_config.json` ou registros de projeto (`projects/*.json`), `createPreventiveBackup` grava snapshot completo no diretório de backups do Core local.
3. **Classificação correta de MCP legado desabilitado:** entradas antigas marcadas com `disabled: true` ou `enabled: false` não classificam mais a instalação como `partial`; servidores MCP de outros fornecedores são preservados intactos.
4. **Atalhos autenticados sem tokens expostos:** todos os atalhos Windows (`.lnk`), launchers PowerShell (`scripts/launch.ps1`) e `scripts/open-authenticated-ui.mjs` usam `POST /api/auth/launch-ticket` → `GET /auth/exchange` com cookie `HttpOnly; SameSite=Strict` em memória (zero tokens em URLs, `argv` ou logs).
5. **Preservação da Fundação:** projetos existentes (como *Fragmentos* e seus 6 artífices ativos) nunca têm a Fundação reconstruída; a reconciliação (`RC6.3`) e a projeção de Custom Agents (`RC6.6`) atuam de forma aditiva e idempotente.

---

## 2. Procedimento de Atualização (Windows)

1. Feche eventuais janelas do Antigravity conectadas ao servidor MCP antigo (ou deixe que o encerramento cooperativo drenado pare o Core anterior).
2. Baixe e extraia o pacote oficial da RC6 (`magicarchive-0.9.1-win-portable.zip`) ou execute `MagicArchive-Setup.exe` / `Update-MagicArchive.cmd`.
3. Execute a atualização padrão (Windows: `Update-MagicArchive.cmd` ou `MagicArchive-Setup.exe`).
   - O instalador realiza backup preventivo automático antes de gravar novos binários e configura os atalhos autenticados no Menu Iniciar.
4. Reabra o Antigravity e abra o seu projeto existente.
5. Ao iniciar o primeiro turno ou abrir a Mesa do Arquimago (`open_magicarchive_panel`), execute ou aceite o fluxo único de preparação (`prepare_project` / `reconcile_safe`):
   - **Projetos existentes sem consentimento Git prévio (`migration_required`):** o sistema solicitará migração assistida antes de publicar artefatos em `docs/magicarchive/library/`, preservando a escolha explícita do usuário.
   - **Artífices / Especialistas existentes:** reconciliados para `.agents/agents/<id>.md` sem duplicar arquivos e sem reativar especialistas obsoletos.

---

## 3. Recuperação de Autenticação e Diagnóstico (Sem Reinstalar)

Caso uma atualização, troca de conta Antigravity ou rotação local invalide sessões/atalhos:

- **Menu Iniciar Windows:** execute **`Recuperar Autenticação MagicArchive`**.
- **Instalador Windows:** execute `MagicArchive-Setup.exe --recover-auth`.
- **Linha de comando Node.js:**
  ```powershell
  node scripts/open-authenticated-ui.mjs --recover-auth
  ```
- **Painel Lateral (`aux_pane`):** abra a aba **Recuperação** ou **Diagnóstico** na Mesa do Arquimago para verificar hidratação de interações e executar correções guiadas sem recorrer manualmente a scripts ou arquivos de token.
