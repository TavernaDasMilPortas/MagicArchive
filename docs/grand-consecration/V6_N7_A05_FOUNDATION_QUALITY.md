# N7.A.05 — Fundação e qualidade das entidades

- Revisão da descoberta, proposta e gates de qualidade (determinísticos, semânticos, cobertura, ownership, contratos de fronteira e revisão histórica). Aprovação mantém CAS de proposta/versão/preview e cobertura da seleção; não promove preenchimento formal a avaliação intelectual.
- Caminhos de especialistas, referências a skills/dossiês e hashes de arquivos materializados passam pelo resolvedor seguro. Referência que escaparia do workspace ou por link é bloqueante, sem leitura externa. IDs duplicados na mesma classe são bloqueantes inclusive por caixa; especialista/skill associados podem compartilhar ID.
- Ativação exige observação completa e única dos hashes; declaração humana de skill não pode confirmar subagente. Recibo identifica autoridade humana e execução do host não verificada.
- Regressões estendidas nas suítes v080-semantic-foundation e v072-foundation-hardening. Qualidade real de especialistas, skills, dossiês e contratos em projeto real permanece N7.B, bem como descoberta e execução de Custom Agents. Fundação materializa skills e mantém projeção de agentes separada; não confundir as duas entregas.
- CI final e eventuais defeitos continuam pendentes de verificação. Não declarar homologação.

## Gate de avanço confirmado — 11/12/2026

SHA de código `178f93b1818645dfc49e11458b5dde87ba44e5ca`, [CI 48811801464](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/48811801464): Windows 473 PASS/0 FAIL/1 SKIP (estudo de caso real Fragmentos), Ubuntu 472 PASS/0 FAIL/2 SKIP (mesmo estudo e Setup Windows), package success, release skipped. Documentação subsequente não altera código. A.01–05 liberados para avanço de implementação: inventário e revisão crítica consolidados, defeitos reproduzidos corrigidos e regressões verificadas nos dois SO. Não implica certificação semântica linha a linha nem aceite de requisitos compartilhados com A.06–14; todos os gates restantes, rastreabilidade A.14 e provas de host B permanecem obrigatórios. Próxima etapa A.06, em ordem. Sem release ou instalação real.
