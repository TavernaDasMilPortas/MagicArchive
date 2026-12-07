# V5 — fechamento e protocolo de aceite do piloto persistente
Este é o roteiro para os oito marcos de fechamento, não um certificado de conclusão. V6 é posterior às duas missões reais. Nenhuma autorização de materialização, publicação, execução de candidato ou operação sobre produção é inferida.

| Marco | Evidência exigida | Estado deste checkpoint |
|---|---|---|
| M1 Continuidade | Upgrade V4 → V5 e V5 → próximo pacote: preservar identidades, eventos, curadoria, relações, arquivos, versões, backup e rollback. Testar falha e data root antigo. | Transferência local opt-in conhecida implementada; desconhecidos, caminhos históricos, concorrência externa e recuperação real pendentes. |
| M2 Instalação | Instalação limpa, reabertura, upgrade, revogação, stop/restart e CLI estrito; nenhum token em chat. | Launcher e Core já integrados; correção de stdout e CI novo pendente; App real pendente. |
| M3 Fundação intelectual | Rubrica V5, revisão completa de entidades com evidência e cenários representativos, roteamento sem edição; rejeitar boilerplate e falsa invariante. | Melhorias estruturais e nova composição obrigatória; qualidade humana e descoberta semântica aprofundada pendentes. |
| M4 Portal | Superfícies oficiais, dados reais, artefatos completos, ações humanas autenticadas, zoom/teclado, isolamento, reconexão. | Leitura nativa e fallback local; paridade visual/operacional e host real pendentes. |
| M5 Biblioteca Viva | Curadoria, versão exata, avaliação, autorização independente, provas da reutilização e rollback. | Curadoria, genealogia, vínculos e consulta implementados; promoção/execução continua limitada pelos gates. |
| M6 Auditoria | Revalidar D01–D17, 108 IDs, casos positivos/negativos e C01–C30 com SHA. | Rastreabilidade incremental atualizada; auditoria normativa integral pendente. |
| M7 Candidata | CI Windows/Linux/package verde e artefato do SHA exato, manifesto e checksum. | Aguardar CI do HEAD; nenhuma release estável. |
| M8 Piloto | Host Windows real e revisão humana; materializar apenas após aceite explícito. | Roteiro disponível; execução local necessária. |

## Instalação e retomada
1. Obtenha o ZIP do job package do SHA aprovado, extraia em pasta nova. Não sobrescreva a distribuição anterior.
2. Feche Antigravity e encerre o Core antigo de modo cooperativo. Não mate processos desconhecidos. Verifique fila e jobs; preserve o diretório antigo. Execute Start-MagicArchive-Pilot.cmd da nova distribuição.
3. Selecione o mesmo workspace de teste persistente, nunca produção. Confirme substituição do registro verificado. Escolha explicitamente transferir o acervo ou criar um piloto vazio mantendo a origem. Transferência exige events.sqlite íntegro, nenhuma operação ativa/ambígua, aprovação não resolvida, fila pendente ou autoridade compartilhada. Leia continuity-report.json e exclusões; não trate a transferência como integral.
4. Autorize novamente o plugin local, valide agy.exe, abra o App e confirme skills, tools, hooks e MCP Apps separadamente. Abra dashboard pelo launcher autenticado. Se necessário use o fallback; não coloque tokens em chat.
5. Caso falhe antes da troca, a configuração antiga deve permanecer. Após troca, encerre o novo Core e utilize a restauração explícita do registro de workspace (scripts/pilot-workspace-restore.mjs) após revisar o recibo; o plugin local pode exigir restauração/reconfiguração separada. Não misture os bancos; histórico criado após a troca não retorna automaticamente para o banco antigo.

## Fundação
Inicie nova Fundação guiada com requireGuildPlan:true e requireQualityRubric:true. Se uma proposta V4 foi transferida, preserve-a como evidência e refaça a composição antes de aprovar. Reabra decisão de rejeição/adiamento localmente quando necessário. Use V5_FOUNDATION_ACCEPTANCE.md integralmente. Inspecione artefatos completos, compare com o mesmo baseline V4. Registre SHA/versão/hash de proposta/preview, arquivos investigados, cobertura por domínio, casos representativos, gaps e exemplos específicos. Não aprovar automaticamente; se falhar, solicitar revisão e manter zero materializações.

## Após o aceite
Materialização humana separada, descoberta real de entidades e verificadores. Execute V5_TWO_TOOL_MISSIONS.md somente após o aceite para experimento, com duas necessidades reais e critérios pré-registrados. Use as evidências para V6. Não inferir economia, competência, promoção ou execução a partir de um vínculo, tela ou teste sintético.

## Incremento de fechamento após CI verde 47756592426
- Continuidade: verificação de escopo de todas as tabelas com project_id/origin_project_id, bloqueios para missões em curso, worktrees ainda vinculadas e execuções Forge incertas; hashes por provedor conhecido comparados antes/depois da migração e nova leitura da fonte. E2E de reinstalação com acervo e restauração de binding (fixtures). Não migra uma worktree viva nem concede autorização remota.
- Fundação: riscos de segurança exigem registro reviewed com hashes dos dois endpoints, não mera revisão limited. Repetição de ações entre cenários produz aviso de especificidade. Isso não substitui avaliação independente, não certifica segurança nem exige runtime para leitura estática.
- Portal: zoom e seleção por teclado para o mapa persistido; fallback sem autorização humana nativa permanece deliberado.

### Caminho de proposta V4 revisada, mas nunca materializada
Use o botão local **Recompor Fundação V5**, após reabrir eventual decisão de adiamento/rejeição. A nova delimitação fica vinculada ao hash da sessão anterior; a composição arquiva a proposta histórica e publica uma candidata V5 sem aprovação em uma transação SQLite. Repetir a requisição antiga ou alterar a sessão durante a delimitação não autoriza descarte. Uma biblioteca materializada continua usando regeneração com continuidade; a regeneração não reduz o perfil de qualidade V5.

### Recibo V5 e integração nativa
No painel Diagnóstico, gere o **Recibo do piloto V5** antes da aprovação e novamente após materialização e as duas missões. Selecione ambas as missões somente na comparação real. O Core projeta hashes, estados, resultados do plano vigente, vínculos de curadoria e usos observados; limitações e paginação incompleta ficam explícitas. O recibo não certifica discovery, comportamento, ganho causal ou promoção. Não inclui prompts/código/credenciais, mas é metadado privado. O teste Chromium exercita as superfícies MCP Apps em iframe com host simulado, usando Core/MCP real de fixture; não homologa o Antigravity. O fallback terminal inclui investigação cumulativa, planejamento, leitura de preview e acervo.

## Fechamento adicional — promoção e Portal
A Academia ganhou um fluxo de avaliação comportamental restrito a skills de um arquivo: gate estático, pré-registro de casos críticos e ambiente, comparação em duas worktrees dedicadas do mesmo commit/plano, observação humana de cada caso, revisão separada, instalação transacional com revalidação do pacote e dos hashes dos ambientes. A comparação não executa código candidato no Core e não certifica identidade do avaliador ou invocação do host. Skills sucessoras registradas e curadorias vinculadas não podem usar a rota legada de instalação sem gate. Decretos/regras e outros tipos permanecem bloqueados nessa política até avaliação de segurança específica. Nenhuma promoção automática. As worktrees são isolamento cooperativo, não sandbox OS. O portal oferece mais detalhes de entidades, planos, Conselho, genealogia e um pedido de abertura do dashboard via MCP Apps sem token. A disponibilidade real de ui/open-link é testada no host; falha indica launcher local.

## Auditoria e recuperação portátil
A matriz [V5_REQUIREMENT_AUDIT.md](V5_REQUIREMENT_AUDIT.md) relaciona os 108 requisitos com testes e lacunas individuais; não declara Consagração. A restauração da Academia resolve snapshots pelo projeto/operação no data root atual e verifica os bytes antes de restaurar; nunca segue o caminho histórico da origem. Recovery pendente rejeita alteração externa. A promoção ganhou preparação automática das duas worktrees e teste real de instalação/rollback em fixture. O fluxo completo exige aprovação local explícita e testes reais do host no piloto.
