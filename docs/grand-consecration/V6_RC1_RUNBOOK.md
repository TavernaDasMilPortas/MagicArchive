# MagicArchive V6-RC3 — roteiro de homologação N7.B

**RC3 substitui RC2 (falha B.01/B.04 de negociação MCP). RC2 corrigiu o empacotamento de RC1.** Preserve o backup offline da biblioteca schema 44; atualize runtime e Companion pelo Setup, não reimporte nem recrie a Fundação. O nome histórico deste arquivo permanece para links existentes.

**Este é o candidato técnico, não a V6 homologada nem a release 1.0.0.** Versão nominal Core/Companion/UPM 0.9.1, storage 44; confirmar os números do manifesto, não inferir compatibilidade pelo número nominal. Nenhum uso da biblioteca/Fragmentos oficiais antes de autorização. O RC3 é identificado pelo SHA completo e hashes dos arquivos, não pela tag. Este documento não registra resultados de host.

## 1. Obter e verificar o candidato

1. Abra [Core checks da branch V6](https://github.com/TavernaDasMilPortas/MagicArchive/actions/workflows/ci.yml?query=branch%3Amagicarchive-post-pilot-v6). Selecione a execução **completa** do commit RC3, com Windows, Ubuntu, Chromium, performance, rastreabilidade e package aprovados; targeted não produz candidato. Confira release skipped e artifact MagicArchive-Windows-portable. Não use pacote de outro SHA, execução parcial ou artifact expirado. Se não houver execução aprovada, a fase A ainda está aberta.
2. Extraia o artifact em pasta privada nova. Confira RELEASE_MANIFEST.json (candidateTrack V6-RC3, publication.state blocked, sourceCommit), CANDIDATE_RECEIPT.json (ci_candidate_verified, mesmo SHA/run), RC1_CI_EVIDENCE.json (dois SO, mesmo SHA/run). Compare SHA256SUMS.txt com hashes do ZIP e Setup EXE; compare os hashes do manifesto e RC1_CI_EVIDENCE com o recibo. Hash não é assinatura; obter artifact diretamente da execução confiável. PowerShell opcional para verificação, não para jornada normal:

```powershell
Get-FileHash .\magicarchive-0.9.1-win-portable.zip, .\MagicArchive-Setup.exe, .\RELEASE_MANIFEST.json, .\RC1_CI_EVIDENCE.json -Algorithm SHA256
```

3. Use Windows x64 descartável (VM/conta de testes separada), Node 22.18+ recomendado (mínimo 22.13), Git, Antigravity e agy oficiais quando disponíveis. Unity real só em cópia de teste, versão registrada. Garanta espaço para ZIP, runtime, DB, backup, clone e worktrees. Guarde distribuição anterior, backup e estado Git; não instale sobre checkout Git ou pasta de produção. Não use credenciais de produção nem dados de terceiros.
4. Para B.01 Setup EXE: abra **MagicArchive-Setup.exe** na conta descartável; selecione runtime/dados separados e confirme somente as alterações mostradas. Valide instalação/reinstalação e diagnóstico; consentimento e discovery do host são gates distintos. Se já existir instalação desconhecida, não substitua.
5. Para piloto isolado: extraia ZIP para pasta nova, sem acrescentar arquivos ao diretório verificado; abra Start-MagicArchive-Pilot.cmd e selecione clone descartável com commit inicial. Autorize autostart, plugin persistente do workspace ou gateway App separadamente conforme o caso. Preferir plugin persistente com recibo exato; gateway temporário é contingência explícita. Não cole tokens, prompts privados, arquivos de configuração ou caminhos pessoais em relatórios. Reabra Antigravity e confirme a descoberta na interface real. Use comando /magicarchive apenas quando disponível. Se host não oferece recurso, registre blocked/not_executed; copiar prompt não é executar. Não force abertura do dashboard.

## 2. Jornada de homologação em ordem

Cada linha é uma etapa B, não um substituto dos procedimentos positivos/negativos C originais. Use [CONSECRATION_CHECKLIST.md](CONSECRATION_CHECKLIST.md) e [V6_RC1_B_EVIDENCE_TEMPLATE.json](V6_RC1_B_EVIDENCE_TEMPLATE.json). J01–19 e BL continuam obrigatórios no escopo. Pare antes de efeitos irreversíveis ou estado incerto; gates locais/revisão humana não são negociáveis.

| Marco | Ação concreta e evidência esperada |
|---|---|
| B.01 Instalação | Instalação e reinstalação em conta limpa, preservação de config alheia e dados, diagnóstico de versões; desligar/reabrir; registrar recebos e C01/C02. Update real autorizado C04 é gate separado, não simular release. |
| B.02 Visual | Percorrer Mesa, Missões, Guilda, Conselho, Fundação, Academia/Forja, Crônica, Observatório, Extras, Diagnóstico, Configurações e Atlas; vazio, erro, offline, reload, teclado/foco e telas estreitas; sem botão inerte. Registrar evidência C30 e feedback de clareza. |
| B.03 Fundação | Projeto sem GDD; revisar inventário, separação autoral/externo, escopo, dossiês, contratos, skills/guardiões, qualidade e exemplos; verificar preview exato e CAS após edição; nenhuma materialização sem decisão. C03/C05/C09. |
| B.04 Agentes | Confirmar plugin e MCP descobertos no App/IDE/CLI onde realmente suportados, mago/skill/instância, modelo observado, bind exato; desativar plugin e verificar fallback; falso receipt e sessão alheia negados. C02/C06/C22. |
| B.05 Missão | Planejar antes de escrever; três sistemas, tarefa direta quando suficiente, paralelismo só quando observado, dependência/falha injetada, replan, lease expirado, worktree e integração autorizada; suspender/retomar noutro chat. C07/C08/C10/C28. |
| B.06 Conselho | Pergunta real com alternativas, recomendação e notas; responder pela UI, receipt e ack no host, versão antiga negada; conflito alto risco exige decisão e revisão independente quando obrigatória. C29/C28. |
| B.07 Unity | Cópia com erro C#, correção, EditMode/PlayMode e XML com baseline; cena suja protegida, prefab/refs/GUID/homônimo e cobertura real; capture/profiler somente capability comprovada e autorização. C11–14/C28. |
| B.08 Aprendizagem | Incidente reproduzível → hipótese/fato → curadoria → caso reservado e avaliação controlada → promoção v2; v1 preservada até gate; rejeitar regressão e restaurar; testar merge/split/genealogia, busca histórica e evolução incremental. C05/C16–19/C21. |
| B.09 Arsenal/Forja | Candidata em staging, gates externos, sandbox adversarial comprovada, dois usos em missões distintas, quarentena/rollback. Windows probe em docs/forge-sandbox.md não é executor. Sem sandbox adequada, registrar BL01 bloqueado e não rodar código candidato. C15/C27. |
| B.10 Observatório | Métricas com fonte/amostra/consentimento, desconhecido distinto de zero; hooks sem identidade não atribuídos, preferência explícita e hipótese de pesquisa separadas, licença/versão e orçamento local. C22/C24/C25; C23/BL03 somente quota de provedor excluída, limites próprios mantidos. |
| B.11 Continuidade | Backup verificável, alterações humanas e personalizações, falha controlada/recovery offline, reapertura, comparação hashes, rollback seletivo, global/local; update real com release privada autorizada separadamente. C04/C05/C19/C20/C26–28. Não apagar lock ambíguo. |
| B.12 Dois PCs | Core e demo parados; janela gráfica Transferência offline, export para pasta inexistente, outro PC/dados vazios/clones mapeados, preview/hash, importar, comparar inventário e IDs, reconciliar diferenças sem sobrescrever clone, provar origem intacta e segredos não transferidos. J19/C20/C26/C28. |
| B.13 Sem browser | Repetir jornada instalar→Fundação→missão→Conselho→evidências→homologação→arquivo→nova missão usando UI nativa/decisão local; observar que nenhum navegador foi necessário. C02/C06–10/C29/C30. |
| B.14 Aceite | Revisão humana de qualidade/game feel, UX, segurança e independência; revisar todos C e BL, evidências hashes/versões/limitações. Só aceitar quando não restarem requisitos críticos blocked/fail. Nenhum merge/release automático. |

## 3. Evidência, interrupções e recuperação

- Copie o template para fora da distribuição e preencha SHA/ZIP/EXE/CI, versões reais, alias não identificável do projeto, executor/verificador, procedimento, status pass/fail/blocked/not_executed, resultado, baseline, repetição, limitações e hashes dos artefatos sanitizados. C23 mantém exceção restrita. Não converter mock, relato, presença de arquivo ou UI em prova nativa. Não marcar C inteiro como pass se apenas uma parte foi observada.
- Antes de mutações, salve checkpoint/commit local e guarde preview/hash, leia a decisão e confirme no broker local. Em falha, preserve journal, logs privados e original. Feche serviço normalmente, confira diagnóstico e lock; não mate processos alheios. A janela de manutenção/transferência tem recovery guiado com prévia, hash e confirmação. Backup coordenado exige serviço parado e origem consistente; backup individual não equivale a snapshot global.
- Para manter continuidade entre versões, guarde recibo e distribuição antiga, não aponte o Core antigo diretamente ao DB migrado. Se piloto antigo é verificável, o launcher oferece substituição/transferência explícitas, preservando dados anteriores e backup de config. A restauração deve usar recibo exato, locks verificados e procedimento documentado em PILOT_RUNBOOK.md; não sobrescrever arquivos alterados nem fazer SQL manual. Se operação incerta, interrompa e reporte. Voltar ao pacote antigo somente com os dados compatíveis do backup original; não forçar downgrade de schema.
- BL01 sandbox e BL06 revisão humana independente não são encerrados por CI ou por decisão do agente. BL02/04 exigem capabilities reais; fallback honesto não certifica operação ausente. BL05 requer autorização real de release quando necessária, sem publicação implícita. Falha de implementação retorna à fase A, correção e novo SHA/RC revalidado antes de retomar B. Não fazer benchmark contrafactual em missão real.

## 4. Critérios de encerramento

Fase A: CI completa no SHA RC3, ambos SO, relatório de rastreabilidade, performance, Chromium real, package verificado com ZIP/EXE idênticos em conteúdo embutido e recibos. B: provas de host/revisão humana e todos os gates obrigatórios conforme matriz. A aceitação final é decisão separada do criador; publicação continua bloqueada. Se algum teste falhar, não usar o candidato. O nome RC3 não garante aprovação.
