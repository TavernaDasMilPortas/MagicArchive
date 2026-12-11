# MagicArchive · Biblioteca de Magos

> **V6-RC1 (candidato, não release):** use somente o artifact da CI completa aprovada no SHA exato e siga [o runbook de homologação N7.B](docs/grand-consecration/V6_RC1_RUNBOOK.md). Não instale sobre produção nem confunda CI com aceite humano/host. Os detalhes históricos abaixo continuam como referência.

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

## Visão Geral (v0.8.0 · Fundação Semântica, Qualidade & Evolução)

- **Motor de Evidências & Modelo Unificado (S1–S2):** Adaptadores estruturais locais (`C#/Unity`, `JS/TS`, genérico) com cache incremental, resolução de símbolos sem namespaces, 8 tipos de relações arquitetônicas, estados de investigação explícitos (`complete`, `partial`, `not_analyzed`, `no_relations_in_scope`) e revisão semântica ampliada (`revise_foundation_proposal`).
- **Entidades Contextualizadas & Quality Gates (S3–S4):** Skills com 12 seções acionáveis (sem duplicar dossiês nem usar boilerplate genérico), dossiês arquitetônicos, decretos adaptados às capacidades do host, propostas de contrato vinculadas a evidências e 15 verificadores determinísticos de qualidade (`quality-gates.mjs`).
- **Guardiões Unity & Regeneração Controlada (S5–S7):** Schema canônico v2 para `MagicArchiveRequiredReferences.json` / `ColmeiaRequiredReferences.json` (`contracts[]` + `rules[]`), resolução por `IsAssignableFrom` e cobertura explícita no pacote UPM, regeneração controlada preservando personalizações (`regeneration.mjs`) e rastreamento de 7 estados de ciclo de vida (`entityEvidence`).
- **Base Contínua (v0.6.0–v0.7.2):** Catálogo com precedência e conflitos, staging/instalação transacional + rollback, leases cooperativos (`max 2 trabalhadores`, `1 camada`, `<=2 correções`), UI Biblioteca Arcana em React/TS/Canvas, backups/restore/release e compatibilidade Antigravity sem executores externos.

Consulte `docs/manual.md`, `docs/compatibility.md`, `docs/architecture.md`, `docs/foundation-ritual.md` e `docs/magicarchive-v0.8.0-semantic-foundation-report.md` para detalhes e validação em host real pendente.

## Instalação rápida e atualização revisada
No Windows, abra `Install-MagicArchive.cmd` e selecione a pasta do projeto. Requer Node >=22.13 e bundle compilado; o plugin nativo é opcional (`scripts/quick-install.ps1 -InstallPlugin`). Execute `/magicarchive-bootstrap` no Antigravity. Para atualizar a distribuição portátil, abra `Update-MagicArchive.cmd` para inspecionar ZIP, SHA-256 e versão; depois feche o serviço e execute `Update-MagicArchive.cmd -Apply` (selecione o mesmo ZIP). Use um SHA-256 obtido de fonte confiável; o hash não é assinatura. Não aplique ZIP sobre checkout Git de desenvolvimento. Na Fundação, escolha Planejar Regeneração, revise cada arquivo e aplique a seleção. Consulte [evolução da Academia](docs/agent-evolution.md).

## Atualizações na Biblioteca Viva
A instalação portátil Windows pode consultar GitHub Releases no botão **Edições**. O repositório é privado: instale GitHub CLI, autentique com `gh auth login` e confirme acesso. Nenhum token é enviado ao navegador. Escolha Estável ou Experimental; a verificação periódica é opcional e a instalação sempre exige clique. O serviço encerra somente quando não há missões declaradas ativas, baixa/verifica antes de parar, cria backup SQLite, instala e reinicia na mesma porta. A página recarrega após confirmar a nova versão. Em erro, mantenha o diretório `MagicArchive/updates` para diagnóstico; não apague o lock de recuperação sem inspeção. Atualização por ZIP não funciona em checkout Git. A instalação nativa do Antigravity pode exigir nova instalação/validação pelo CLI; não há confirmação automática. A Fundação tem operação separada de regeneração com inventário, reconciliação e arquivo histórico de aprendizados.
