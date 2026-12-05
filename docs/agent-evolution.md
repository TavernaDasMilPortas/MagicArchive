# Academia — evolução orientada por evidências (v0.8.1)

## Base de pesquisa
- [Reflexion (NeurIPS 2023)](https://papers.neurips.cc/paper_files/paper/2023/hash/1b44b878bb782e6954cd888628510e90-Abstract-Conference.html): reflexão textual a partir de feedback e memória episódica; adaptar a incidentes reproduzidos e lições com escopo.
- [Voyager (2023)](https://arxiv.org/abs/2305.16291): biblioteca de habilidades reutilizáveis com feedback de execução; adaptar ao catálogo e à Academia, não importar a arquitetura de jogo.
- [DSPy (ICLR 2024)](https://proceedings.iclr.cc/paper_files/paper/2024/hash/f1cf02ce09757f57c3b93c0db83181e0-Abstract-Conference.html): otimizar componentes de programas de linguagem com métricas; comparar skill baseline e candidata.
- [GEPA (ICLR 2026)](https://arxiv.org/abs/2507.19457): reflexão sobre trajetórias, seleção de candidatos por avaliações; adotar o princípio, não executar o otimizador externo.
- [Anthropic — Building effective agents](https://www.anthropic.com/research/building-effective-agents): começar com fluxos simples, avaliação/otimização apenas quando justificável.
- [OpenAI — Testing Agent Skills Systematically with Evals](https://developers.openai.com/blog/eval-skills) e [Evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices): avaliar trajetórias e resultados, cobrir casos negativos e ampliar testes de regressão.

## Ciclo local
1. Selecionar incidentes repetidos e lacunas com evidência, não criar magos por quantidade.
2. Definir tarefa reproduzível, baseline, critérios de aceite, arquivos permitidos e verificadores. Separar casos de desenvolvimento dos casos reservados.
3. Executar a versão baseline no Antigravity em fixture isolada. Registrar resultados reais e custos observáveis; não supor tokens.
4. Refletir sobre a falha e propor alteração mínima da skill com rastreabilidade. Consultar a Academia antes de duplicar.
5. Executar candidata com o mesmo ambiente/revisão e critérios. Não revelar casos reservados durante a elaboração. Incluir casos negativos, falhas de integração e tarefas que não devem disparar a skill.
6. Comparar com `npm run eval:compare -- baseline.json candidate.json`. O comparador verifica pares por ID e não certifica origem ou execução das medições; revisão humana e evidências independentes continuam necessárias.
7. Promover só via Academia e aprovação humana, com pacote hash/versão, rollback e retenção da baseline. Não aceitar regressões críticas ou ganho apenas em casos de desenvolvimento.
8. Reavaliar após mudança de código ou dependência relevante. Registrar lições em dossiês/incident logs e consultar seletivamente.

## Formato do comparador
Cada arquivo JSON: { "entityId":"artifice-example", "entityHash":"<sha256>", "environment":"fixture-revision+host", "cases":[{"id":"case-1","split":"heldout","passed":true,"critical":true,"evidenceRefs":["checker-execution-id"],"contextBytes":1200}] }. Use pelo menos um caso reservado. Contexto é bytes observados, não tokens. A comparação é uma medida experimental, não validação automática da Academia.
