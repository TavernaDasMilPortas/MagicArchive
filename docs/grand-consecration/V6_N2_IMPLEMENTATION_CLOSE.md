# N2 — A Casa do Arquimago: encerramento de desenvolvimento

Data: 10/12/2026. Branch: magicarchive-post-pilot-v6.
Base N1 documental: 54f94c5a2fca36d6a0bfd0d572f8d8fa957e7a70.
SHA de código N2: b812a922f53ec19e30c3c495fb8ce72c59256485. 11 commits, 32 arquivos, +815/-723 linhas na comparação antes deste relatório.

**Estado: implementation_complete / homologation_pending.** Fechamento de desenvolvimento, não aceite técnico ou homologação. O criador determinou postergar testes finais a N7. Nenhum gate normativo dispensado.

## Entregas e rastreabilidade

| Etapa | Implementação | Evidência/limitação |
|---|---|---|
| N2.1 | Tokens do protótipo e componentes React de painel, botão, status, métrica, lista, diálogo, aviso e contratos tipados em apps/dashboard/src/ui | CSS escopado; referência oficial não alterada; inspeção visual comparativa pendente |
| N2.2 | ArcaneShell compartilhado por NativeArcanePortal (MCP) e dashboard de contingência (HTTP); portal-projection.mjs comum; Vite IIFE production, CSS/atlas embutidos, CSP, verificador de sinks no código da aplicação | Renderizador React usa operações DOM internas; não se afirma ausência textual de innerHTML em dependências; o app não injeta HTML arbitrário. HTML rastreado anterior é gerado novamente pelo build/package; não editar como fonte |
| N2.3 | open_arcane_desk global; salas aux_pane; open_arcane_decision inline com missionId/taskId, sem confirmação pelo iframe; portal_list_projects lista IDs/labels já autorizados e revalidados; escolha explícita, pasta absoluta alternativa | Metadados e negociação existentes de MCP Apps; não representam prova de suporte efetivo a todas superfícies do host. App real no N7 |
| N2.4 | Quatro grupos, 14 rotas/páginas, breadcrumb, histórico voltar, menu responsivo, busca real Ctrl+K/botão, inspetor de registros, paginação e preservação do mapa pixel art | Domínios seguintes têm estado real de consulta quando disponível e aviso de escopo, sem operação fictícia |
| N2.5 | GET /api/v1/portal/desk, get_arcane_desk e portal_get_desk: projeção do Core com missão focal, pendências de todas missões da página, questões, intents, Conselho, Fundação, aprendizado, catálogo, ferramentas, Unity, guardiões; dedupe por tipo/ID, prioridade, limitação explícita, busca no índice | A página não é o acervo inteiro; fontes falhas não são vazias por inferência. Autorização real continua no broker N1; revisão/recusa/recibo pela autoridade local, sem autoaprovação |
| N2.6 | Arcano escuro, claro, host, alto contraste, reduced motion, foco visível, diálogo nativo com restauração de foco, loading/empty/error/unavailable, baseline stale, isolamento e invalidação de respostas antigas, limite de quatro chamadas MCP | WCAG, zoom, leitor de tela, resize e tema real ainda precisam de homologação |
| N2.7 | Fixtures unitárias Desk/inline, smoke Chromium com Core/MCP reais, fixture do engine legado separada, viewport 360/450/640/850/1100/1440, screenshots por CI; fallback local explícito | Não substituir resultados de teste por presunções. Testes de comportamento, captura visual e revisão final no N7 |

## Segurança e continuidade

- Nenhum token de administração no entrypoint nativo ou na URL/hash. O adaptador HTTP usa apenas origem loopback e contexto de projeto próprio; não converte pedido de autorização em confirmação. A lista de projetos só retorna IDs e nomes curtos de autorizações existentes, nunca credenciais ou caminhos. Troca de projeto limpa contexto e epochs; não se confia em metadados como prova humana.
- N1: corrigida regressão de sintaxe na tabela fechada de GETs causada por substituição incorreta em string de regex. Registry reconstituído e GET Desk registrado; rotas reais de missões/resume/diagnose/results/strategy/handoff/compensations preservadas. Isso não é auditoria comportamental integral de N1.
- Não foram substituídas as lógicas de Core, Foundation, world/camera, jobs ou broker por simulação. Não houve investimento em quota (BL03 continua fora de escopo).
- Guilda/Conselho N3, missões/guardiões N4, evolução/Academia/forja N5, Observatório e extras/transferência N6 continuam com seus gates originais. Algumas dessas páginas já apresentam projeções e inspetores, não equivalem à migração operacional integral.
- Desvios do protótipo: navegação responsiva empilhada em painel estreito e símbolos tipográficos em vez de copiar toda a iconografia SVG; inspector/engine legados reusados dentro da UI compartilhada. A lógica simulada do HTML de referência não foi empacotada.

## Evidências e falhas encontradas

- Primeiros CI falharam pela sintaxe N1; corrigida em acf56fc.
- Verificação de segurança do bundle passou a diferenciar referências internas React de injeção de HTML da aplicação; corrigidos falso positivo em comentário e inspeção de atributos HTML dentro de strings JS.
- CI 48623593597: compilação e bundle em Ubuntu passaram; testes de Chromium não inicializaram o root; Windows smoke Edge não renderizou. Configuração library mode ajustada para runtime React production sem process.env.NODE_ENV e benchmark atualizado em b812a92.
- CI final de código [48624367245](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48624367245): etapas de build e smoke passaram nos dois sistemas na última consulta; suíte completa ainda em execução. Resultado definitivo não alegado. Dependências/pacote e auditoria de vulnerabilidades no N7.
- Sem checkout local, testes manuais, instalação real ou acesso ao Antigravity do criador. Nenhuma captura visual de produção verificada nesta rodada. O pacote é produzido a partir da fonte pelo builder quando homologado.

## Gate N7

Reexecutar CI do SHA final, verificar todos os testes negativos/positivos N1 e N2, screenshots e contraste/foco/teclado, paridade HTTP/MCP, troca de projeto, indisponibilidade/concorrência, broker de decisão e App real global/aux_pane/inline em ambiente descartável. Se houver regressão, corrigir antes de aceitar CLOSE-18. Preservar 108 requisitos e demais gates. Não publicar release automaticamente.
