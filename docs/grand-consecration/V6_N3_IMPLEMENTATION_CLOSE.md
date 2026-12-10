# V6 — N3: A Guilda, o Oráculo e o Conselho Supremo

## Estado em 2026-12-10

Candidato ao encerramento de implementação (implementation delivered; final CI and host homologation pending). Baseline de código desta auditoria: 9b3825a921537ca77113d2b1e40dc2003667b0c8. Comparação com 7b7e079454c1a1bcb48146d38b0a13613a10c43e: 62 commits, 18 arquivos, +599/-47 linhas. Não equivale à homologação V6, nem certifica todas as capacidades de um host que não foi executado.

## Entregas por etapa

| Etapa | Entrega de código | Gate |
|---|---|---|
| N3.1 | Catálogo, genealogia, temporários/permanentes; projeção canônica de Custom Agent, prévia, confirmação local, instalação e rollback com verificação de integridade | Descoberta real no host |
| N3.2 | Binding explícito, escopo do projeto, hooks e evidências de origem, sem promoção de observações a provas de identidade | Observações do host real |
| N3.3 | Oráculo, diferenciação de modelos e esforço; seleção explícita vinculada à reserva; descoberta de modelo no CLI, sem gestão de cotas | Compatibilidade dos modelos/effort reais |
| N3.4 | Transporte CLI documentado e execução assíncrona supervisionada no Core; contexto copiado, modo de leitura, reserva, ledger, callback, cancelamento local, reconciliação | Invocação real; API App/IDE e Swarm não presumidas |
| N3.5 | Quatro níveis do Conselho, correspondência, evidências, parecer humano atestado e callback de revisão CLI vinculado à solicitação | Identidade independente real: não aceitar ID autodeclarado |
| N3.6 | Bloqueios, dependências, replanejamento e validação de autoridade; resultado de execução não equivale a aceite | Missão prática; DAG de escrita pertence ao N4 |
| N3.7 | Guilda, Conselho, Minha atenção, operações e estados de execução/projeção com confirmação local, interface nativa e contingência HTTP | Jornada visual e funcional no Antigravity real |

## Caminho executável escolhido

O Core usa o CLI oficial agy (não bot externo) sob aprovação humana local. A execução é de leitura em contexto temporário copiado e restrito aos arquivos aprovados; isso não é sandbox de sistema operacional. A definição candidata do agente é materializada com formato documentado, sem afirmar descoberta pelo host antes de observá-la. A tentativa registra intenção durável antes de efeitos externos, impede replay na mesma reserva, valida autoridade e baseline, e distingue conclusão, aceite, cancelamento local e efeito remoto incerto. O callback do Conselho só anexa parecer compatível com a revisão e evidência atuais. Fixture não é execução real. Solicitantes que usam o mesmo token de agente de projeto não têm identidade independente provada por IDs declarados; revisão humana atestada é distinta, e revisão CLI pode comprovar distinção de solicitante humano autenticado. Não há gestão de cotas. Execução de escrita, DAG e orquestração paralela pertencem ao N4; nenhuma capacidade Swarm ou API direta de subagentes do App/IDE é declarada funcional sem evidência.

## Verificação observada

- CI 48632166726: suíte Windows passou; smoke Chromium falhou no Ubuntu; seletor corrigido em d033a8c.
- Regressões de materializador detectadas em CIs intermediárias; corrigidas em d337fe0.
- CI 48636677355: jobs de teste Ubuntu e Windows concluídos com sucesso; empacotamento ainda em andamento no momento da consulta.
- CI 48637391002 (c01d498): job Ubuntu concluído com sucesso, inclusive nova suíte de jornada N3; Windows em andamento na consulta.
- CI 48637883076 (9b3825a): ambos os jobs em andamento na consulta. Não declarar CI final verde antes do resultado.
- testes novos: tests/v6-n3-native-journey.test.mjs; cobre autorização/projeção, reserva obsoleta ou revogada, distinção de fixture, parecer humano e descoberta/modelo do driver.

## Aceite restante

1. CI verde no HEAD integrado, incluindo smoke de interface e pacote.
2. N7: descoberta/materialização real, invocação CLI e retorno, interrupção e reconciliação, identidade de revisão, modelo/effort e jornada sem dashboard obrigatório.
3. Se for exigida invocação direta pelo App/IDE ou identidade de instância via token compartilhado, há lacuna de capacidade/integração até que contrato verificável seja obtido; não declarar essa funcionalidade pronta por substituição silenciosa.
4. N4 pode iniciar sobre os contratos implementados, sem confundir progresso de desenvolvimento com certificação N3.

Não houve merge na main, release, instalação na máquina do usuário, invocação real de modelos ou modificação do projeto Fragmentos nesta rodada.
