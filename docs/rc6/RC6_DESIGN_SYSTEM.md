# MagicArchive RC6 — Design System da Guilda Arcana

Sistema visual oficial para interfaces nativas MCP Apps (`aux_pane` e Inline Chat NIC-01) no Antigravity.

## 1. Princípios de UX/UI
1. **Aplicação Única Persistente (`aux_pane`):** Uma única superfície com navegação interna pelas 9 áreas, eliminando proliferação de abas e dependência cotidiana do dashboard legado.
2. **Linguagem Humana em Primeiro Lugar:** Zero jargão de protocolo ou nomes internos de ferramentas na superfície primária. Detalhes técnicos (IDs, hashes, revisões) ficam recolhidos em `<details>` sob divulgação progressiva.
3. **Sem Visualizadores de JSON Cru:** Toda informação é apresentada em cartões legíveis, indicadores de prontidão, listas filtráveis e ações contextualizadas.
4. **Feedback Imediato e Honesto:** Estados claros de carregamento, estados vazios úteis com próximo passo acionável, bloqueios explicados junto à ação corretiva no Diagnóstico.
5. **Segurança Visível:** Botões respeitam autoridade (`local_user` vs UI `visibility: ["app"]`). A UI informa quando uma operação sensível requer confirmação local autenticada e nunca simula aprovação.

## 2. Tokens Visuais e Adaptação ao Host
| Token CSS | Fallback Guilda Arcana | Adaptação Host MCP Apps | Uso |
| --- | --- | --- | --- |
| `--ma-bg` | `#12101c` | `--color-background-primary` | Fundo principal da aplicação |
| `--ma-surface` | `#1a1728` | `--color-background-secondary` | Painéis, cartões e navegação |
| `--ma-surface-soft` | `#231f35` | `--color-background-tertiary` | Campos, badges e hover sutil |
| `--ma-border` | `#393052` | `--color-border-primary` | Divisórias e contornos |
| `--ma-ink` | `#f4ece0` | `--color-text-primary` | Texto principal (contraste >= 11:1) |
| `--ma-muted` | `#b8aecb` | `--color-text-secondary` | Subtítulos, metas e descrições |
| `--ma-gold` | `#dcb56b` | — | Acento principal da Guilda e foco |
| `--ma-ok` | `#4ade80` | — | Estado pronto / aprovado |
| `--ma-warn` | `#fbbf24` | — | Atenção / consentimento pendente |
| `--ma-danger` | `#fca5a5` | — | Erro / bloqueio operacional |

## 3. Tipografia, Espaçamento e Responsividade
- **Fonte UI:** `var(--font-sans, system-ui, -apple-system, "Segoe UI", sans-serif)`, base `13.5px` / linha `1.48`.
- **Títulos Arcanos:** `Georgia, "Times New Roman", serif` para cabeçalhos principais com hierarquia clara (`17px` header, `14.5px` seção).
- **Escala de espaçamento:** `4px`, `8px`, `12px`, `16px`.
- **Breakpoints:** Layout compacto vertical automático abaixo de `520px` (painel lateral estreito do Antigravity) com barra de abas rolável horizontalmente e botões acessíveis (`min-height: 34px`).

## 4. Acessibilidade
- Navegação por abas com `role="tablist"`, `role="tab"`, `aria-selected` e `role="tabpanel"`.
- Região de feedback ao vivo com `role="status"` e `aria-live="polite"`.
- Contorno `:focus-visible` de `2px solid var(--ma-gold)` em todos os controles interativos.
- Estados `disabled` explícitos durante requisições em andamento para evitar cliques duplos.
