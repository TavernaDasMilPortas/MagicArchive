# N5 — A Biblioteca que Aprende: encerramento de desenvolvimento

Data: 10/12/2026. Branch: `magicarchive-post-pilot-v6`. Estado: **implementation_delivered / homologation_pending**. O criador definiu que os testes serão realizados somente após a implementação da V6. Este checkpoint não declara PASS, validação do host, lançamento, nem encerramento dos gates CLOSE-14/15/16.

## Escopo entregue
- N5.1–4: inventário, experiências, curadoria versionada e candidaturas sucessoras. Ver V6_N5_1_4_IMPLEMENTATION_CLOSE.md.
- N5.5–8: avaliação, graduação, instalação/rollback, Fundação nativa e evolução seletiva. Ver V6_N5_5_8_IMPLEMENTATION_CHECKPOINT.md.
- N5.9–10 (`b0537bd`): busca lexical por finalidade, revisão do reuso, catálogo de versões imutáveis; quarentena/retirada; gate de promoção real por dois usos em missões distintas e nova observação do sandbox; aprovação humana e recibos não concedem execução automática.
- N5.11 (`06b96c8`, `4622149`, `d4bb144`): workbench Academy/Arsenal/Forja no portal nativo; decisões protegidas via broker e confirmação gráfica local; casos reservados entram pela janela local, não pelo payload público; genealogia, comparação, conflitos, aprovação, ativação/rollback e recibos.
- N5.12 (`765549a` e este checkpoint): schema 43 com migração aditiva e verificação estrutural; registro de revisão do reuso; ordenação de promovidas antes da paginação; journal de sondagem e exclusão mútua de execução; interrupções visíveis sem retry automático; integração Minha atenção; ajustes de apresentação da Fundação, alternativas, diffs e controles de descoberta.

## Autoridade e decisões
O Core continua dono dos hashes, revisão, escopo e gates. O App solicita; o usuário local confirma. O staging não instala. A promoção ao Arsenal não concede execução. A Forja só admite a execução elegível pure JSON Node/R0 sem rede ou filesystem do projeto, em sandbox suportado. Quarentena/retirada torna a versão indisponível; mudança de política/configuração ou evidência invalida a confiança anterior. Sem prova de isolamento, não executar. Não há uso de APIs externas, modelos adicionais ou gestão de cotas nesta etapa.
Mantidas rotas legadas por compatibilidade: staging legado sem recibo aparece explicitamente como tal; fluxo novo exige revisão de busca. Skills de missão orientam Arsenal-first. Busca lexical não certifica equivalência semântica. Campos avançados permanecem estruturados em JSON (especificações, protocolos, casos privados). Nenhuma certificação de revisor independente ou invocação nativa é inferida de relato humano. A migração 43 preserva registros; integração do transporte/exportação portátil de novos journals e recibos é parte da N6 e precisa de revisão antes da distribuição. A recuperação de sondagem incerta permanece bloqueada até investigação; não há limpeza automática de efeitos desconhecidos.

## Roteiro de aceite para N7 (não executado)
| Gate | Cenário positivo | Negativos / continuidade |
|---|---|---|
| CLOSE-14 | Experiência real, curadoria, sucessora, ensaios reservados comparáveis, avaliação comportamental independente, instalação e descoberta no host, rollback com bytes originais | revisões/hash incorretos, heldout indisponível ao agente, tentativa de autoaprovação, identidade/revisor falso, alteração concorrente, rollback conflitante |
| CLOSE-15 | Fundação pelo App desde inventário; decisão local; materialização; descoberta; sinal de missão gera proposta seletiva; aplica e reverte preservando entidades alheias | proposta/previa obsoleta, sobreposição, dossiê ausente, falha parcial e reinício, mudança posterior de arquivo, caminho fora do escopo |
| CLOSE-16 | Busca/recibo, staging, suíte privada, ensaio isolado, duas missões distintas, promoção explícita, uso único revisado | ausência de sandbox, isolamento sem prova, dois usos na mesma missão, duplicação de casos, licença/entrada/hash alterado, reuso de autorização, quarentena, concorrência e recuperação incerta |
| UI / schema | Todos os fluxos no Antigravity; estados, decisões, recibos, navegação, Minha atenção, responsividade e migração 42→43 | API indisponível, paginação, erro de conflito, cancelamento, reinício, bloqueio sem host; inspeção do conteúdo reservado e recuperação de journals |

## Pendências conhecidas
- Não executados testes, build, instalação, validação visual no host, sondagem real ou homologação neste checkpoint. CI pode disparar automaticamente por push; nenhum resultado consultado aqui.
- Falha de Chromium herdada de N4 e correções N5.8 aguardam verificação. BL01 (isolamento real) e BL06 (independência) seguem condicionais, nunca simulados.
- Não marcar CLOSE-14/15/16 como aprovados. A implementação N5 está publicada para avanço à N6; eventual regressão e lacunas de aceite devem ser corrigidas no fechamento de V6. Não há alteração de instalação ativa, projeto Fragmentos, main ou release.
