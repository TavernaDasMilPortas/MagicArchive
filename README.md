# MagicArchive · Biblioteca de Magos

Camada local de organização, memória, qualidade determinística e representação para o **Antigravity** (único executor de IA). Sem executores externos, modelos próprios, APIs de inferência ou banco vetorial remoto.

## Requisitos e Execução Rápida

- **Node.js >= 22.18** (ou >= 22.13 com SQLite nativo; CI em 22.18.0) e **Git**.
- Rodar testes:
  ```powershell
  npm.cmd test
  ```
- Modo demonstração isolado (dados sintéticos, banco e porta separados):
  ```powershell
  npm.cmd run demo
  ```
- Serviço real:
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/launch.ps1
  ```
Abra o endereço completo impresso no terminal (incluindo o fragmento `#token`).

## Instalação Windows e Assistente Gráfico

- **Assistente GUI:** `powershell -ExecutionPolicy Bypass -File scripts/install-wizard.ps1`
- **Bootstrap CLI:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -ProjectRoot "C:\Projetos\fragmentos-tcc" -MergeWorkspaceMcp
  ```
  Adicione `-InstallPlugin` apenas quando o CLI `agy` estiver disponível no PATH. Sem switches, o instalador gera apenas as credenciais locais (`%LOCALAPPDATA%\MagicArchive`) e o fragmento MCP para revisão.

## Visão Geral (v0.6.0-rc.1 · Etapas 7–12)

- **Etapa 7 (Evolução do Arquimago):** catálogo normalizado com precedência e conflitos, gerador determinístico de templates, staging com hash, instalação transacional + rollback, seletor de especialistas e leases cooperativos (`max 2 trabalhadores`, `1 camada`, `<=2 correções`).
- **Etapa 8 (Conhecimento & Métricas):** watcher com debounce e reconciliação, índice incremental SQLite (+ FTS5 opcional), leitura por seção/orçamento, dossiês vivos com fingerprint/dependências, incidentes com ocorrências deduplicadas, métricas mecânicas opt-in e kit A/B para o Fragmentos.
- **Etapa 9 (Guardiões & Unity):** registro allowlisted de verificadores determinísticos (`knowledge-integrity`, `unity-duplicate-guid`, `unity-contract-json`, `unity-asmdef-dependencies`, sinais de serialização/ciclo de vida, `regression-incidents`), vinculação autenticada de checkpoints e pacote Editor UPM isolado (`integrations/unity/com.taverna.magicarchive.editor`) com bridge que reporta `not_executed` quando Unity não está disponível.
- **Etapa 10 (Interface React/TS + Mundo Modular):** dashboard compilado sem CDN, 8 câmaras navegáveis, atlas CC0 verificado (`packages/pixel-assets/verify-atlas.mjs`), replay histórico e painéis completos.
- **Etapa 11 (Comunicação Avançada):** adiamento/fechamento de perguntas, pedidos de ajuda e pareceres do Conselho, fallback copiar mensagem e recurso compacto `magicarchive://ui/compact`.
- **Etapa 12 (Produto e Operação):** migrações SQLite transacionais, backup com `manifest.json` SHA-256, restore verificado (`scripts/restore.mjs`), retenção segura (`scripts/retention.mjs`), atualizador com rollback (`scripts/update.mjs`) e release portátil (`scripts/release/build-release.mjs`).

Consulte `docs/manual.md`, `docs/compatibility.md`, `docs/architecture.md` e `docs/pilot-fragmentos.md` para detalhes e validação em host real pendente.
