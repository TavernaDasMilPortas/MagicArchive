---
name: magicarchive-mission
description: Registre missões de programação, procure contexto local, acompanhe marcos e encerre tarefas com evidências no MagicArchive quando as ferramentas estiverem conectadas.
---

# Protocolo de missão

1. Consulte get_catalog e buscar_conhecimento com sistema/caminhos relevantes. Leia apenas os resultados necessários. Não presuma que uma definição esteja ativa.
2. Use start_run com IDs estáveis de sessão e execução (se o ID da conversa real não estiver disponível, use ID declarado e não alegue correlação). Registre plano ponderado com register_plan, incluindo testes/revisão/documentação.
3. Mudanças pequenas: execute diretamente. Para especialidade necessária, registre record_delegation com objetivo, motivo, escopo, aceite e limite; não inicie subagentes só para aparecer no painel. No máximo dois trabalhadores, uma camada e duas rodadas de correções. Não sobreponha escritores.
4. Use executar_verificador somente para verificações pertinentes. Resultados estáticos não são compilação ou playtest. report_checkpoint relata marco e referências; não é validação independente.
5. Bloqueios e dúvidas: open_question com contexto, impacto e opções. Não espere indefinidamente nem contorne permissões.
6. Verifique dossiês afetados, registre incidentes com estado e evidência e atualize arquivos relevantes respeitando regras do projeto. Não invente design.
7. Faça fechamento proporcional: walkthrough, GDD ou sem impacto, parecer e decisões. Quando revisão independente for necessária, declare pendência se indisponível. Use finish_run; o término é declaração, não comprovação de sucesso.
8. Se o MCP estiver indisponível, continue conforme permissões do host e declare perda de cobertura. Não instale serviços, mude permissões ou leia credenciais.

Não use nenhum executor externo. Não registre prompts completos, segredos ou código integral. O plugin observa; o Antigravity continua responsável por inferência e autorização.

## Correspondência e academia
Inclua planVersion na pergunta e taskId quando bloqueante. Consulte list_answers no próximo checkpoint e acknowledge_answer com questionId e answerEventId antes de retomar a tarefa. Se não houver canal de retomada, não alegue entrega. Propostas de agentes/feitiços exigem alternativas, ensaio e revisão separada; aprovação e ativação confirmada são decisões do usuário, nunca da mesma execução.
