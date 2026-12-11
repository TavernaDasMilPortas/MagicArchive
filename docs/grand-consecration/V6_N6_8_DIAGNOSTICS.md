# N6.8 — Diagnóstico e recuperação

Estado: implementation_complete / homologation_pending (10/12/2026).

A mesa nativa e o transporte de contingência apresentam diagnóstico de identidade, ativação, instalação/MCP, fila/hooks, consentimento, Unity, Foundation, banco e registros de recuperação. A API mantém o projeto autenticado, omite credenciais e diferencia fontes ausentes de resultados negativos. Visões parciais são explicitadas; o lock local é uma observação, não uma autorização para iniciar outra instância.

Verificações sob demanda: version/help de executáveis conhecidos, em worker com limite de tempo, e quick_check/foreign_key_check do SQLite aberto somente para leitura. O resultado do banco se refere ao banco local inteiro. Nenhuma destas verificações comprova descoberta do App, execução de agente, compilação Unity ou conformidade integral. Nenhuma foi executada durante o desenvolvimento.

Recuperação: consulta interrompida workspace.inspect com revisão exata, autorização local e descarte explícito do resultado; native.reconcile e expedition.reconcile usam os fluxos canônicos de reconhecimento de efeito incerto, sem repetir ou reverter trabalho. Cancelamento de geração Foundation somente enquanto enfileirada, pelo endpoint preexistente. Jobs de revisão, worktrees, projeções, Academy, evolução, trials e usos Forge sem ação segura direta permanecem registros consultáveis e encaminhados ao ambiente proprietário. Nenhum reparo destrutivo, descarte de journals ou retry automático. A UI de instalação/reparo offline pertence a N6.9; o fallback de diagnóstico depende de o bridge e o vínculo existente estarem disponíveis.

N7 deve verificar: projeto divergente/sem consentimento; relatório com fontes ausentes e limites; integridade/foreign keys e timeout; indisponibilidade do Core e do bridge; ação elegível e rejeição de revisão obsoleta; cancelamento em corrida; confirmação local, recibo e repetição; preservação dos arquivos e dos efeitos desconhecidos; paridade de App e contingência. Não declarar PASS antes da execução e prova local.
