# MagicArchive RC6 — Plano Mestre Oficial (Grande Consolidação Operacional)

- **Repositório:** `TavernaDasMilPortas/MagicArchive`
- **Branch oficial RC6:** `feat/rc6-operational-consolidation`
- **Commit base (RC5 HEAD):** `ff2fd61` (`origin/feat/rc5-biblioteca-arcana`)
- **Baseline de runtime:** Node.js `>= 22.13` (observado na PoC: `v24.14.0`, npm `11.9.0`), CI Windows e Ubuntu
- **Regras obrigatórias:** `AGENTS.md` (sem executor externo, API de inferência externa ou banco vetorial; regras específicas do projeto fora do Core; nunca inferir atividade de agente por heartbeat ou conclusão de tool; testes com dados temporários; nunca declarar compatibilidade de host sem evidência real; sem segredos/prompts completos em eventos; execução direta preferida para mudanças pequenas, no máximo 2 workers delegados, 1 camada, 2 rodadas de correção antes de replanejar).

---

## 1. Visão e Diretriz Fundamental de Produto

A RC6 é a consolidação operacional final da V6 antes da **v1.0.0**. O critério definitivo de sucesso é que a experiência cotidiana do usuário seja:

> **Abrir o projeto → Pedir uma alteração → Acompanhar → Testar → Aprovar.**

Fluxo ponta a ponta esperado:
1. Usuário baixa a RC6 e executa Instalar / Atualizar.
2. Abre o Antigravity e abre seu projeto (ex.: Fragmentos em atualização RC5 → RC6, sem reconstruir a Fundação).
3. O MagicArchive reconhece e prepara automaticamente o projeto (reconciliando catálogo, identidade portátil, configurações ausentes, Git, Unity e especialistas ativos).
4. Apenas os consentimentos indispensáveis são apresentados em fluxo único e claro, mantendo decisões sensíveis separadas.
5. O usuário conversa naturalmente com o Arquimago, sem diagnósticos prévios manuais nem exposição de tokens ou detalhes internos.
6. O Arquimago planeja, delega a especialistas reais (Custom Agents executáveis), acompanha no painel lateral persistente (`aux_pane`) e coleta decisões pontuais via cartões Inline Chat (NIC-01).
7. O usuário homologa a entrega; o MagicArchive arquiva, aprende, atualiza a Biblioteca Arcana e prepara artefatos portáveis para sincronização Git entre máquinas.

---

## 2. Referência Experimental MCP Apps e Contratos do Host

A prova de conceito `mcp-app-poc` (incorporada de forma sanitizada em `fixtures/mcp-apps-reference/`) validou no host **Antigravity `hub-2.36.0`** (`antigravity-client v1.0.0`, Windows) as seguintes dependências e contratos:

### 2.1 Dependências Oficiais Comprovadas (`fixtures/mcp-apps-reference/plugin/package-lock.json`)
- `@modelcontextprotocol/sdk`: `1.32.2`
- `@modelcontextprotocol/ext-apps`: `2.0.4`
- `zod`: `4.6.7`
- `esbuild`: `0.25.12` (empacotamento HTML single-file IIFE compatível com CSP `default-src 'none'`)

> **Decisão arquitetural:** Substituir o cliente `postMessage` proprietário (`apps/dashboard/src/transport/index.ts`) e o servidor JSON-RPC manual (`packages/mcp-server/pilot-app-bridge.mjs`) pelo SDK oficial (`@modelcontextprotocol/sdk` + `@modelcontextprotocol/ext-apps`), preservando todas as cercas de segurança do Core.

### 2.2 Contratos de Superfície e Persistência
1. **Regra da Última Chamada (NIC-01 — Inline Chat):**
   - Toda ferramenta que renderiza apenas Inline Chat (`_meta.ui.resourceUri` sem `aux_pane`) **deve ser a última chamada de ferramenta do turno**. Chamadas posteriores no mesmo turno podem colapsar/ocultar o card inline.
   - Toda solicitação deve ser persistida no Core antes da apresentação; o turno é encerrado após apresentar o card; a retomada lê a decisão persistida no Core.
2. **Superfície Principal (`aux_pane`):**
   - Ferramentas com `_meta['com.google.antigravity/ui'].entrypoints` contendo `{ type: 'aux_pane', title }` abrem no painel lateral, atualizam *in-place* sem duplicar abas e sobrevivem a outras tool calls no turno.
   - Todos os parâmetros de entrada da ferramenta entrypoint devem ser opcionais (abertura via menu `+` envia `{}`).
3. **Superfície `global`:**
   - Anunciada no handshake, mas **não comprovada funcionalmente** na PoC. Tratada exclusivamente como melhoria opcional/experimental, nunca dependência obrigatória.
4. **MCP Elicitation:**
   - Anunciada (`elicitation: { form: {}, url: {} }`), porém **falhou na prática** (`server.elicitInput` retornou `{ action: 'cancel' }` em ~2s sem diálogo). **Proibida como dependência principal** na RC6.
5. **Ausência de `ui/resource-teardown` e Storage Efêmero:**
   - O host não envia `ui/resource-teardown` e não garante `localStorage`/cookies entre fechamentos/recarregamentos do iframe.
   - **Persistência imediata (eager persistence) e idempotência obrigatórias no Core:** cada ação do usuário persiste imediatamente via `app.callServerTool` (`visibility: ['app']`) com chave de idempotência, revisão da proposta, validade/expiração e reidratação completa ao reabrir.
6. **CSP Estrito (`default-src 'none'`) e Ordem de Registro:**
   - Bundles HTML single-file `< 10 MiB` sem scripts/CSS externos; registrar `ontoolinput`, `ontoolresult` e `onhostcontextchanged` **antes** de `await app.connect()`.
7. **Endpoints Internos não Contratuais:**
   - Endpoints internos como `RefreshMcpServers` observados no experimento não são contratos estáveis e **não** devem ser usados pelo produto RC6.

---

## 3. Arquitetura de Segurança (Não Negociável)

- **Separação Renderização × Autorização:** Capacidade de exibir UI (`_meta.ui`) e `visibility: ['app']` **não** constituem prova criptográfica ou de origem humana suficiente para operações sensíveis ou de escrita crítica.
- **Preservação de Hard Gates V6:** R3/R4, revisão independente, cercas de escopo (`OwnershipScope`), leases com fencing epoch, bloqueio de aprovação duplicada/expirada/divergente e rejeição de autoaprovação pelo agente permanecem intactos.
- **Notificação Auxiliar (`app.sendMessage`):** Usada apenas para notificar a conversa que uma ação foi submetida; **nunca** é fonte definitiva de autorização. A autorização real é verificada no estado persistido e assinado/autenticado no Core.
- **Credenciais e Atalhos:** Zero tokens em URLs persistentes, chats, logs, argumentos de processo (`argv`) ou arquivos versionados. Usar sessões/credenciais locais de curta duração, escopo restrito e vínculo centralizado de projeto/conta.
- **Confirmação Local de Mínima Fricção:** Quando o host não fornecer origem humana confiável para uma operação sensível, manter mecanismo local autenticado e integrado sem exigir busca manual de tokens nem abertura rotineira do dashboard legado.

---

## 4. Marcos Obrigatórios e Critérios de Aceite (RC6.0 → RC6.12)

| Marco | Escopo | Entregáveis Principais | Critério de Conclusão |
| --- | --- | --- | --- |
| **RC6.0** | Auditoria e referência experimental | Auditoria dos 15 defeitos da RC5, fixture sanitizada `fixtures/mcp-apps-reference/`, matriz de capacidades, plano mestre, rastreabilidade, log e testes automatizados de contrato. | Concluído nesta etapa (`docs/rc6/`, `fixtures/mcp-apps-reference/`, `tests/rc6-mcp-apps-reference.test.mjs`). |
| **RC6.1** | Instalação, atualização e autenticação | Backup preventivo, migração/recuperação segura, build ID inequívoco RC6, classificação correta de entradas MCP legadas desabilitadas preservando terceiros, atalhos autenticados, seleção centralizada de projeto/conta sem tokens expostos. | Instalador e atalhos validados por testes automatizados (limpa + upgrade RC5 → RC6 + testes negativos de auth). |
| **RC6.2** | Native Interaction System | `Interaction Manager`, `Surface Router`, `Host Capability Registry`, `UI Bundle Builder`, `Interaction Store`, `Authorization Gateway`, `Continuation Manager`, `Session Recovery`, `Notification Bridge`, `Audit Registry`, `Fallback Manager`. | Ciclo completo persistido, idempotente, expirável, com testes negativos de segurança passando. |
| **RC6.3** | Reconciliação pós-atualização | Preparação automática idempotente de projetos existentes (preservando Fundação/histórico/conhecimento), detecção de Fundação/biblioteca/magos/host/Git/Unity/configurações/permissões/bloqueios, consentimento unificado, indicador de prontidão. | Upgrade de cenário equivalente ao Fragmentos sem perda nem reconstrução da Fundação. |
| **RC6.4** | Redesign profissional de UX/UI | Design system arcano + aplicação persistente única em `aux_pane` com navegação interna (Mesa do Arquimago, Biblioteca Arcana, Academia, Conselho, Forja, Observatório, Configurações, Diagnóstico, Recuperação); dashboard legado apenas contingência autenticada. | Bundle single-file válido, responsivo, acessível, zero JSON cru no fluxo principal, zero botões mortos. |
| **RC6.5** | Inline Chat (NIC-01) | Cartões interativos para consentimentos, missão, operações críticas, homologação, ajustes, conhecimentos, magos/ascensão, contratos, Git sync e conflitos simples; contrato NIC-01 aplicado. | Cards renderizáveis via `@modelcontextprotocol/ext-apps`, estado bloqueado enquanto decisão obrigatória pendente, retomada idempotente. |
| **RC6.6** | Custom Agents | Reconciliação de especialistas ativos (preservando os 6 artífices no cenário Fragmentos), projeção oficial suportada pelo host, distinção clara catalogado × skill × materializado × descoberto × executável, ascensão e sync Git. | Descoberta e invocação testadas sem duplicidade ou reativação de obsoletos. |
| **RC6.7** | Executor e orquestração adaptativa | Execução real pelo Arquimago via mecanismos suportados pelo host, capacidade adaptativa (4 workers como alvo de teste, nunca presumido), DAG sequencial/paralela/híbrida, isolamento de worktrees, orçamento/métricas, degradação honesta. | Evidências independentes com IDs, timestamps sobrepostos em testes paralelos suportados e fallback honesto quando limitado. |
| **RC6.8** | Biblioteca Git | Artefatos canônicos versionáveis no Git (magos, custom agents, skills, dossiês, contratos, decretos, guardiões, conhecimentos, experiências, memórias), validação de conteúdo contra segredos, reconciliação pós-pull e resolução assistida de conflitos, opt-in/opt-out transparente. | Zero vazamento de credenciais/sessões, reconciliação segura sem sobrescrita silenciosa nem push automático. |
| **RC6.9** | Forja e Unity | Detecção de versão Unity e múltiplas instâncias do Editor vinculadas ao workspace, verificação UPM/CLI/ponte interna, configuração assistida nativa, autorização por projeto, EditMode/PlayMode/evidências, operação degradada quando Editor fechado, Forja operacional ponta a ponta. | Testes de vinculação multi-instância, proteção contra build/teste no projeto errado, degradação não bloqueante. |
| **RC6.10** | Integração do fluxo de missão | Fluxo natural único ao Arquimago integrando contexto, conhecimento, sistemas, especialistas, estratégia, riscos, critérios, autorizações mínimas, execução, revisão, verificação, homologação, ajustes, arquivamento e sync Git. | Ponta a ponta automatizado de missão completa + retomada após reinício/ajuste. |
| **RC6.11** | Qualidade, regressões e entrega | Bateria completa (instalação limpa, upgrade RC5→RC6, isolamento projeto/conta, testes negativos de segurança, concorrência, Unity, UX/UI, regressões V6), CI Windows/Ubuntu completo, pacotes, checksums, guia de atualização. | Zero falhas no CI Windows/Ubuntu, artefatos e checksums gerados; **não publicar v1.0.0 automaticamente**. |
| **RC6.12** | Homologação humana | Roteiro objetivo de 13 passos para validação humana pelo Criador. | **Reservado exclusivamente ao Criador após RC6.11** (não simular nem executar pelo usuário). |

---

## 5. Riscos Principais e Mitigações

| Risco | Impacto | Mitigação na RC6 |
| --- | --- | --- |
| Limitação do host para paralelismo real ou `global` / `elicitation` | Quebra de fluxo ou falsas promessas de capacidade | Matriz transparente (`Announced` vs `Proven`), degradação explícita sem simular paralelismo, `aux_pane` + Inline Chat NIC-01 sem Elicitation. |
| Perda de estado do iframe em recarregamento do Antigravity | Decisões perdidas ou reenvio duplicado | Eager persistence no Core (`Interaction Store`), `idempotencyKey`, revisão/hash da proposta e reidratação completa ao conectar. |
| Bypass de autorização via chamada direta a tool `visibility: ["app"]` | Quebra de segurança V6 | `Authorization Gateway` desacoplado da renderização; assinatura/sessão local e hard gates mantidos para ações críticas. |
| Corrupção ou reconstrução de Fundação existente (ex.: Fragmentos) | Perda dos 6 artífices e histórico | Reconciliação não-destrutiva (`RC6.3`) + backups preventivos (`RC6.1`) + proibição explícita de reconstrução automática da Fundação. |
| Vazamento de credenciais em sincronização Git ou logs | Exposição de tokens/sessões | Validador de conteúdo exportado (`RC6.8`) + política estrita de segredos fora de eventos, URLs, `argv` e repositórios. |
