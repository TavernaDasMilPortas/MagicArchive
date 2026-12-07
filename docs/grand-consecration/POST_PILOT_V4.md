# V4 — checkpoint de implementação

Base confirmada: `magicarchive-post-pilot-v3` em `9c2645d`; a `main` em `4446df1` é ancestral. Branch de trabalho: `magicarchive-post-pilot-v4`. Este documento não representa piloto executado nem aceite da V4.

## Implementado neste checkpoint

- M5, fatia de referências tipadas: revisão semântica rejeita IDs de checker desconhecidos no campo `requiredVerifications`; propostas legadas com decreto nesse campo recebem finding bloqueante na avaliação determinística. O registro existente de checkers é a fonte de IDs, sem fingir que um decreto executa código.
- Testes novos `v4-verification-types.test.mjs` cobrem ID válido, decreto, ID inexistente e gate de proposta legada. O teste integrado existente `boundary-contracts.test.mjs` também passou.
- M0/M9, rastreabilidade individual em `V4_DISTANCE_TO_CONSECRATION.md`, sem certificar nenhum dos 108 requisitos.

## Não executado / bloqueios

- M1–M4 e M6–M9 não estão integralmente implementados; M8 físico, Antigravity App, Unity, dois PCs Windows, transporte TLS, pareamento e migração V3 real não foram exercitados. Não chamar esta branch de `V4_BUILD_READY` ou `V4_PILOT_ACCEPTED`.
- Sem instalação, pacote candidato V4, CI no SHA ou teste de host real. BL01–BL06 permanecem abertos. Não iniciar V5 por inferência a partir destes testes.

## Próximas fatias e dependências

1. M1: instância, broker de credencial seguro por OS e binding inequívoco de workspace; prova host App/IDE/CLI separada.
2. M2: manifesto UUID, Core único e transporte TLS auditado antes de habilitar escrita entre PCs; cenário offline limitado e fencing.
3. M3–M4: ledger cumulativo de evidência e plano de guilda com owner dos sistemas críticos antes de compor.
4. M5–M7: contracts, reviews seletivos, preview por snapshot e UI com aprovação local transacional.
5. M8 preparação/M9 pacote e CI, depois PP4-01–PP4-10 nas cópias descartáveis. Reavaliar os 108 IDs e provas C somente com recibos específicos.

## Roteiro do quarto piloto, após pacote pronto

Usar o protocolo PP4-01–PP4-10 do Plano de Execução V4 Revisão 2: fixar SHA/hashes e cópias A limpa/B migração; testar instalação/reinícios/revogação; Fundação guiada; cobertura e cinco skills por Q1–Q6; fronteiras e negativos; preview/materialização com workspace dirty; diagnóstico read-only; retomada e conflitos em dois PCs; migração; UI/recuperação. Registrar para cada prova ambiente, baseline, resultado, hashes, intervenções, chamadas, tempo e limitações. Não alterar Celestial Cross oficial nem sincronizar SQLite em uso.

## Continuação — cobertura derivada e revisão seletiva (M3/M4/M6)

- Métricas de leitura distinguem observações únicas, completas, parciais e não lidas, operações/bytes e cobertura por sistema. Não implementa ainda investigação cumulativa.
- Omissões projetadas refletem atribuição builder explícita e escopo; histórico preserva omissões retiradas. Não é planejamento prévio de guilda nem aumento automático de permissão.
- Registros de revisão recebem fingerprint canônico de alvo, escopo e dependências; revisões não afetadas permanecem intactas, mudanças desconhecidas são conservadoras; recibo relata retidos, invalidados, removidos e revisados. Gate continua validando evidências no disco. Testes específicos adicionados; CI do novo SHA pendente.
- M1/M2/M3 cumulativo/M4 planejamento/M5 profundidade/M6 preview/filas adicionais/M7/M8/M9 permanecem pendentes. Sem validação local ou declaração BUILD_READY.

## M1 — seleção inicial de porta

- Launcher consulta bind real loopback via Node, escolhe porta alternativa do SO quando a padrão não está disponível e o usuário não fixou -Port; mensagens mostram código de socket e porta. Porta explícita e retomada de recibo não mudam silenciosamente. Segunda checagem continua fail-closed; corrida entre probe e bind final ainda possível e não permite alterar recibo. Nenhum processo estrangeiro é encerrado. Testes reais de socket e falhas injetadas; CI pendente. Broker, renovação sem prompt, instâncias existentes e host ainda pendentes.

## M4 — planejamento anterior à composição

- Guidance V4 opt-in `requireGuildPlan:true`, prepare/submit persistidos com CAS, digest de observações e hashes de evidência. Cada sistema significativo exige responsável e fonte observada. Composição agrega sistemas explicitamente atribuídos, preserva dossiês, recusa colisões de IDs existentes e mudanças na descoberta; V3 legado continua compatível. Skill instrui o plano. Teste fixture de 28 módulos. UI, reuso explícito de entidades existentes, investigação cumulativa, filas de composição e prova host ainda pendentes; CI pendente. Não tratar como M4 integralmente aceito.

## Continuação da V4 — integração incremental

- `174a575`: métricas de cobertura, omissões derivadas e invalidação seletiva; CI 47716841131 aprovado.
- `fbef7ae`: porta alternativa segura para o piloto; CI 47717424390 aprovado.
- `8036b00`: planejamento de responsabilidades com evidências anterior à composição; CI 47717564783 aprovado.
- `79046d5` + `5138958`: painel passa a solicitar planejamento da guilda e teste Chromium percorre as novas etapas; identidade UUID portátil com adoção local explícita e migração aditiva 33. UUID não autentica, não cria autoridade compartilhada. CI inicial detectou limite LATEST_SCHEMA_VERSION antigo; corrigido para 33 e reteste pendente.
- Cobertura agora separa leituras fora do universo elegível, e agrupa contagens por raiz sem varrer o universo para cada sistema. A leitura continua limitada a uma rodada (M3 cumulativo pendente).

Estado: V4 em implementação, **não V4_BUILD_READY nem V4_PILOT_ACCEPTED**. Transporte autenticado entre PCs, broker sem segredo no chat, investigação cumulativa, melhorias de contratos e skills, cache seguro de preview e evidências físicas permanecem em aberto. Não distribuir os commits intermediários como candidata final. Não houve instalação real, alteração em projeto oficial, merge, tag ou release.

### Portal local: ativação por autorização explícita

O launcher permite autorizar o início automático do Core pelo MCP de workspace do piloto descartável. O grant fica fora do Git e vincula recibo, configuração, porta, raiz, commit e fingerprint da credencial. O cliente não envia bearer a um listener desconhecido durante a verificação de retomada: valida um desafio HMAC com nonce e identidade do lock. Não encerra processos externos, não cria binding global e não prova descoberta do host. Revogação local desabilita autostart futuro; não revoga o token de projeto já emitido. Autostart usa a credencial privada já existente do piloto, não implementa cofre DPAPI nem renovação automática de autorização do gateway global. Sem grant, fluxo legado manual preservado. Testes de prova positiva/negativa; validação física e CI pendentes.

A retomada autorizada é reavaliada a cada chamada (sem memorizar indefinidamente a saúde do processo); uma porta ocupada é recusada antes do spawn. Validação do host e cobertura de revogação de acesso MCP continuam pendentes. O grant autoriza apenas startup. O listener administrativo continua loopback.

### M3 — ledger cumulativo de fontes

Novo MCP `advance_foundation_investigation` persiste rodadas com CAS, sem armazenar texto fonte: caminhos, tamanho, hash do prefixo e completude; até oito rodadas e 16 MiB. Cada rodada amostra fontes ainda não observadas; prepare/compose revalidam bytes e tamanho dos prefixos antes de usar evidência. Mudança exige replanejamento. Métricas distinguem rodadas, bytes acumulados e cobertura; arquivos grandes continuam parciais, não há leitura por offsets nem prova de conteúdo fora do prefixo. A revalidação pode ler novamente bytes e não é economia de tokens comprovada. CI pendente.

### M4/M5 — reprojeção de responsabilidades e gate de cobertura

Skills multissistema listam dossiês de todos os membros. Mudança de escopo reprojeta símbolos, dependências e referências derivadas; instruções semânticas antigas ficam em histórico e não são reaplicadas cegamente. Edições explícitas no mesmo lote podem substituí-las. Checkers obrigatórios não são apagados por override. Proposta V4 com sistema significativo omitido recebe gate bloqueante; aprovação parcial não pode remover seu responsável nem seu dossiê. Não ampliar paths implicitamente. CI pendente; reuse explícito anterior à composição ainda pendente.

### M1 — plugin nativo persistente, sem token no chat

Manifesto MCP do plugin usa variáveis oficiais para caminhos locais. Grant explícito vinculado ao projeto/recibo/versão/fingerprint; bridge exige seletor público `expectedProjectId`, recusa projeto divergente ou revogado, exige desafio do Core antes de enviar credencial; autostart depende de grant próprio. Configuração inicial via UI/CLI ainda necessária; não supõe identidade do workspace do App. Sem prova física de plugin, DPAPI ou troca automática de projeto. CI pendente.

### Fechamento desta rodada — implementação e limites

- CI 47718452263, 47718789009, 47718845180, 47719084918 e 47719413074 concluídos com sucesso para autostart, investigação cumulativa, reprojeção e plugin persistente.
- M2: commits ead206f e 21fdded implementam autoridade HTTPS separada, identidade portátil, autorização/revogação por dispositivo, segredo armazenado por hash, TLS pinning, pareamento local com DPAPI no Windows e painel de diagnóstico. Coordenação remota usa CAS/idempotência do mesmo banco e mantém actorRef por dispositivo. CI 47719934708 passou. Ainda não habilita execução/aceite remoto, offline, transferência automática de autoridade ou projeção operacional completa no dashboard B. Não sincronizar SQLite. Cópia de segurança histórica pode restaurar grants revogados: revogar e reprovisionar antes de reabrir listener.
- M5/M6/M7: e678db4 apresenta indícios de fronteiras com fontes observadas, estado explícito de hipótese, painel de cobertura cumulativa e cache limitado apenas de renderização determinística. Hashes-base, merge de catálogo e fingerprints continuam vivos. Sem benchmark controlado concluído.
- M8/M9: roteiro V4_PILOT_CHECKLIST.md com rubrica, instalação, negativos, pareamento e coleta. Não houve piloto real, release, tag ou merge.

**Estado:** implementação V4 avançada, ainda não declarar V4_BUILD_READY ou V4_PILOT_ACCEPTED. Bloqueios: execução cruzada com autoridade e verificação da cópia correta; offline/recuperação e revogação após restauração; descoberta e invocação nativas reais, reuso explícito pré-composição de entidades existentes, revisão qualitativa Celestial Cross e benchmark. Não iniciar V5.

### Preparação da candidata de teste

Reuso explícito por `reuseExisting:true` e `existingCandidates` exige escopo declarado, definição e skill legíveis; preserva o ID e a skill sem ampliação automática de autoridade. Revalida a entrada existente e a skill antes da aprovação. Restauração histórica do events.sqlite passa a rotacionar um fence fora do banco, recusando credenciais de dispositivos anteriores à restauração, mesmo se o swap falhar. Repareamento é necessário. O fence não é um mecanismo de replicação ou autorização de execução remota. A execução do piloto físico permanece pendente. CI final exigido antes de recomendar este SHA.
