# Roteiro Objetivo de Homologação Humana — MagicArchive RC6.12

> **Importante:** Esta etapa é reservada exclusivamente ao **Criador** após a conclusão da RC6.11 e da CI automatizada. Nenhum passo abaixo deve ser simulado ou marcado como concluído por agentes sem evidência humana real observada no Antigravity.

---

## Pré-condições

1. Snapshot/backup externo do diretório de projeto real (ex.: *Fragmentos*) antes do teste de atualização em ambiente real.
2. Pacotes oficiais RC6 (`magicarchive-0.9.1-win-portable.zip` / `MagicArchive-Setup.exe`) conferidos contra `SHA256SUMS.txt`.
3. Antigravity instalado em ambiente Windows real com MCP `magicarchive_persistent` habilitado.

---

## Roteiro dos 13 Passos Obrigatórios

### Passo 1 — Atualização real da RC5 para RC6
- **Ação:** Executar `MagicArchive-Setup.exe` / `Update-MagicArchive.cmd` sobre a instalação RC5 existente.
- **Critério de aceite:**
  - Instalação reporta status completo (`complete`) sem falso positivo por entradas MCP legadas desabilitadas.
  - Servidores MCP de terceiros permanecem intactos no `mcp_config.json`.
  - Backup preventivo visível antes da troca.
  - Atalho `Dashboard legado (Contingência)` abre página autenticada sem exigir busca manual de token; atalho `Recuperar Autenticação MagicArchive` funciona sem reinstalação.
  - `/api/health/fast` exibe `buildIdentity.edition === "RC6"`.

### Passo 2 — Abertura do projeto *Fragmentos*
- **Ação:** Abrir o Antigravity no workspace real *Fragmentos*.
- **Critério de aceite:** Fundação existente, histórico de missões, conhecimento e dossiês permanecem intactos; zero reconstrução da Fundação.

### Passo 3 — Preparação automática pós-atualização
- **Ação:** Iniciar conversa natural com o Arquimago (ou acionar `prepare_project`).
- **Critério de aceite:** Em um fluxo único (sem sequência de múltiplos prompts de diagnóstico), o MagicArchive detecta Fundação, biblioteca, 6 artífices, capacidades do host, Git, versão Unity real e configurações ausentes.

### Passo 4 — Consentimentos nativos
- **Ação:** Confirmar apenas os consentimentos indispensáveis apresentados (ex.: projeto, migração Git se aplicável, reconciliação de agentes).
- **Critério de aceite:** Decisões sensíveis (`R2`+) não são autoaprovadas apenas por clique sem confirmação local quando exigida; fluxo claro em linguagem humana.

### Passo 5 — Painel lateral persistente (`aux_pane`)
- **Ação:** Abrir o painel principal (`open_magicarchive_panel`).
- **Critério de aceite:**
  - Abre automaticamente no painel lateral (`aux_pane`) sem duplicar painéis em atualizações subsequentes.
  - Todas as 9 abas navegam fluidamente: **Mesa do Arquimago**, **Biblioteca Arcana**, **Academia**, **Conselho**, **Forja**, **Observatório**, **Configurações** (avançadas recolhidas), **Diagnóstico** e **Recuperação**.
  - Nenhuma tela expõe visualizador de JSON cru no fluxo cotidiano.

### Passo 6 — Cartões interativos Inline Chat (`NIC-01`)
- **Ação:** Disparar aprovação/ajuste via cartão Inline Chat durante o turno do Arquimago.
- **Critério de aceite:**
  - Cartão renderiza dentro do chat e permanece visível ao fim do turno (sem colapso por chamadas posteriores).
  - Clique em **Aprovar** / **Solicitar Ajustes** / **Recusar** persiste imediatamente no Core mesmo fechando e reabrindo o chat.

### Passo 7 — Custom Agents executáveis
- **Ação:** Inspecionar e invocar os especialistas reconciliados em `.agents/agents/`.
- **Critério de aceite:** Todos os **6 artífices ativos** do *Fragmentos* são preservados sem duplicação; entradas `skill_only` ou obsoletas permanecem isoladas e não são reativadas; Arquimago permanece agente principal.

### Passo 8 — Paralelismo real no host
- **Ação:** Submeter missão de validação com 4 frentes independentes de trabalho (configuração desejada `4` workers em `Configurações`).
- **Critério de aceite:**
  - Se o host suportar execução paralela de 4 subagentes: confirmar execução simultânea real com IDs distintos e janelas temporais sobrepostas no Observatório.
  - Se o host limitar paralelismo: verificar degradação explícita e honesta (sem mascarar execução sequencial como paralela).

### Passo 9 — Execução de missão real
- **Ação:** Pedir uma alteração real natural ao Arquimago no projeto (incluindo verificação Unity se aplicável ao escopo, ou verificação de código/build).
- **Critério de aceite:** Acompanhar progresso real na Mesa do Arquimago sem repetir contexto nem usar o dashboard legado.

### Passo 10 — Homologação e solicitação de ajustes
- **Ação:** Na primeira apresentação de homologação via Inline Chat, clicar em **Solicitar Ajustes**, informar um ajuste objetivo, aguardar correção e homologar na segunda apresentação.
- **Critério de aceite:** O fluxo retoma a **mesma missão** preservando histórico e escopo até a homologação final.

### Passo 11 — Aprendizado na Biblioteca e Forja
- **Ação:** Confirmar captura de conhecimento/experiência e verificar a aba Forja/Academia no painel lateral.
- **Critério de aceite:** Conhecimentos aprovados aparecem catalogados com rastreabilidade na Biblioteca Arcana; Forja operacional reflete estado real.

### Passo 12 — Arquivamento da missão
- **Ação:** Concluir o arquivamento autenticado da missão homologada.
- **Critério de aceite:** Progresso atinge `100%`, interação de homologação é consumida (sem replay possível) e artefatos portáveis sob `docs/magicarchive/library/` são atualizados sem `git commit`/`push` silenciosos.

### Passo 13 — Continuidade Git entre dois computadores
- **Ação:** Realizar `git commit` e `git push` no Computador A usando seu fluxo Git normal; executar `git pull` no Computador B e abrir o projeto no Antigravity.
- **Critério de aceite:**
  - Computador B reconcilia e recupera os conhecimentos, agentes e definições da Biblioteca sem segredos/tokens versionados.
  - Edição divergente simulada ou real no mesmo item sinaliza conflito explícito sem sobrescrita silenciosa.
