# Piloto pré-Consagração — roteiro de operação e prova

**Não é release v1.0.0, nem autorização de atualização de produção.** Use um projeto descartável, separado do Fragmentos oficial e de seu acervo. A versão nominal permanece 0.8.2; identifique cada pacote pelo sourceCommit e SHA256 do ZIP.

## Instalar e testar

1. Abra [Core checks da branch pós-piloto V3](https://github.com/TavernaDasMilPortas/MagicArchive/actions/workflows/ci.yml?query=branch%3Amagicarchive-post-pilot-v3). Use somente artifact **MagicArchive-Windows-portable** de execução com testes e job package aprovados, incluindo verificação do ZIP extraído. O primeiro piloto e os pacotes rejeitados por trackedClean=false não são candidatos deste reteste.
2. Extraia o artifact externo. Compare `Get-FileHash .\magicarchive-0.8.2-win-portable.zip -Algorithm SHA256` com o SHA256SUMS.txt externo. Confira RELEASE_MANIFEST.json e o sourceCommit. Extraia o ZIP interno para pasta nova, não sobre o Core instalado. O launcher verifica novamente o inventário interno; não acrescente arquivos ao diretório de distribuição.
3. Use Node 22.18.0 (mínimo 22.13), Git e um projeto de teste local com commit inicial. Não escolha o repositório oficial. Em cópia descartável, o launcher permite substituição somente de piloto antigo comprovado por recibo, pacote e entrada exata, mediante confirmação separada; entrada desconhecida ou alterada continua bloqueada. O piloto não instala o plugin global, não abre Unity e não habilita batchmode.
4. Execute `Start-MagicArchive-Pilot.cmd`, escolha a cópia e confirme. Guarde localmente os caminhos Pilot data e Project configuration exibidos no console (não compartilhe tokens ou config). A porta padrão é 47841. O navegador será aberto somente após verificar que o PID/porta pertencem ao novo serviço. Deixe a janela de serviço aberta.
5. Abra Fundação e inicie o inventário guiado. Use o fluxo V3 abaixo; confira escopo, símbolos, evidências, lacunas, contratos e preview antes de aprovar qualquer alteração. Abra Missões, crie um objetivo pequeno; use o MCP do workspace para ler a missão e planejar, depois Câmara para observar worktree autorizada. Explore Academia, Forja, Biblioteca, Scriptorium e Observatório. Verifique recusas, estados unknown/blocked, reabertura do dashboard e preservação de conhecimento.
6. Abra a cópia no Antigravity; confirme na própria interface do host se MCP foi descoberto. `.agents/mcp_config.json` materializado não prova discovery. Não instale plugin global nem copie credenciais de produção para obter um resultado verde. Sem discovery registre blocked; se a variante permitir configurar MCP do workspace, revise e use somente a configuração piloto. Hooks globais e captura de quota não são comprovados neste modo.
7. No Unity, instale o pacote UPM local somente na cópia (manifest em integrations/unity/com.taverna.magicarchive.editor). Observe import/compilação e registre versão. Para captura, entre manualmente em Play Mode, com cena salva e Game View em foco; menu MagicArchive/Game View/Capture next rendered frame. Não use cena suja nem considere screenshot substituto de compilação/testes.
8. Para o probe Windows Sandbox, consulte docs/forge-sandbox.md e rode scripts/windows-sandbox-probe.mjs em diretório descartável segundo o comando documentado. O probe não é executor de candidatas; BL01 continua aberto. Não habilite operações de ferramenta arbitrária.

### V3: delimitação e revisão recuperável

O schema local é 32; a versão nominal continua 0.8.2. Não abra o banco V2 com a V3. Guarde a distribuição e os recibos anteriores e use dados de um novo piloto. Na mesma cópia descartável, feche normalmente o serviço antigo antes de autorizar **Replace the verified previous pilot MCP entry?** (ou `-ReplaceVerifiedPilot` em automação explícita). O backup de configuração é privado; o banco anterior não é tocado. Se houver gateway App gerenciado anterior, aceite separadamente a atualização comprovada (ou `-UpgradeAppMcp`) e reinicie o Antigravity. Nunca autorize substituição de produção. O restore do workspace requer o serviço atual fechado e o recibo exato:

```powershell
node scripts/pilot-workspace-restore.mjs "CAMINHO DO RECIBO V3" --confirm-restore
```

O dashboard **Iniciar Fundação** prepara metadados e espera um plano do Arquimago. Copie as instruções de Fundação pelo painel; se a autorização do App ainda não existir, use primeiro o prompt privado do launcher, exclusivamente dentro do host local.

1. `get_foundation_guidance` (ou `begin_foundation_guidance`); confirme inventoryHash, guidanceId, guidanceHash, raízes e limites. Se houver páginas restantes, consulte `discover_project` com inventoryOnly:true e page/pageSize.
2. Examine o código e documentação dentro do workspace. Declare rootScopes com path, classification, reason, evidenceRefs e, quando pertinente, systemName; selecione focusPaths e orçamento. Não atribua autoria verificada sem evidência.
3. `submit_foundation_guidance` com guidanceId, expectedGuidanceHash, inventoryHash, rootScopes, focusPaths, summary e orçamento. Use `propose_foundation` exclusivamente com guidanceId e guidanceHash devolvidos, ou clique Compor proposta guiada. Não force descarte de revisão aceita.
4. Consulte qualidade, mapa e preview. Revise cada ID de qualityReport.semanticReview.requiredEntities; inclua caminhos/evidências pertinentes, cenários e lacunas. Contratos cross-layer usam boundaryContractRefinements; verificação estática não prova runtime.
5. Use `queue_foundation_revision` com requestKey único e revision contendo baseProposalHash e dryRun:true. Consulte `get_foundation_revision_job` com jobId e, quando completed, includeResult:true. Verifique recibo, previewHash e efeitos. Se a simulação estiver correta, recarregue o hash atual e enfileire a aplicação com outra requestKey e dryRun:false. Repetição da mesma chave com o mesmo payload recupera a operação existente, não duplica; não reenvie cegamente. Interrupção exige conferir o estado e decidir reenvio explícito. Cancelamento é somente de trabalho queued.
6. Registre tempo por etapa, quantidade de arquivos lidos por escopo, sistemas/externalizações, contagens de revisão, bloqueios, contratos e diferenças do piloto anterior. A UI atualiza estado da revisão e da proposta; aprovação e materialização seguem sob controle do usuário, não do Arquimago. Nenhuma confirmação de host ou runtime automática.

### Antigravity App: registro nativo automático (opt-in)

Ao executar Start-MagicArchive-Pilot.cmd normalmente, aceite a opção **Register the native Antigravity App MCP automatically?** depois do diagnóstico local. Para automação explícita, use -RegisterAppMcp. O instalador registra magicarchive-pilot em ~/.gemini/config/mcp_config.json, sem editar manualmente JSON, sem alterar outros servidores e sem incluir token, configuração ou cwd de um projeto específico. O backup/recibo é privado no diretório MagicArchive-Pilots. A entrada do workspace também declara cwd e três ferramentas eager conforme a documentação oficial: https://antigravity.google/docs/mcp/ e https://antigravity.google/docs/customization-discovery/.

O launcher abre um prompt privado no Bloco de Notas. Reinicie o Antigravity, abra exatamente o projeto descartável e cole o prompt no próprio chat local do Antigravity (não em outro chat, não em Git ou relatórios). Ele contém uma capacidade revogável de quatro horas para aquele piloto, não o token administrativo nem o token Core. O servidor global anuncia as ferramentas nativas e exige workspaceBinding em cada chamada, validando hash, validade, recibo, SHA e escopo antes de encaminhar ao MCP real. Sem capacidade, nenhuma informação de projeto é acessível. A capacidade NÃO prova identidade do workspace informado pelo host; quem recebe a capacidade pode usá-la enquanto válida. Não compartilhe entre conversas/projetos. Não use em produção.

Se o servidor magicarchive do workspace funcionar, use-o diretamente. Caso contrário, use magicarchive-pilot. Uma entrada global magicarchive manual antiga permanece intocada; desative exclusivamente aquela do primeiro piloto em Customizations para evitar confusão. Não substitua entradas existentes nem use a configuração de produção. Para renovar a autorização no mesmo build, reabra com -ResumeReceipt e -RegisterAppMcp. Para revogar a capacidade sem apagar dados, execute:

```powershell
node scripts/pilot-app-mcp.mjs revoke "CAMINHO DO pilot-receipt.json"
```

Para restaurar a configuração global original (preservando outros servidores adicionados depois), use `node scripts/pilot-app-mcp.mjs restore`. Na V3 também existe atualização explícita do gateway previamente gerenciado com recibo exato. Se a entrada gerenciada foi editada externamente, a restauração recusa sobrescrever. O registro e probe não confirmam que o App real descobriu o servidor: observe a interface e as três chamadas reais, sem reportar o prompt privado. O fallback abaixo continua disponível se a descoberta nativa falhar.

### Antigravity: fallback de diagnóstico/terminal

Se o App não descobrir a entrada do workspace, não copie o servidor normal para uma configuração global permanente. O registro global temporário de diagnóstico (scripts/pilot-registration.mjs, opt-in, prazo e recibo privado) anuncia apenas três consultas sanitizadas e não permite Fundação ou acesso aos dados da proposta. Restaure-o após o teste. Se houver a entrada global manual do primeiro piloto, remova somente essa entrada após confirmar seus caminhos; preserve os demais servidores. Não reutilize a credencial do primeiro piloto.

Se a descoberta nativa falhar mas o agente tiver acesso ao terminal local, use o fallback explícito **scripts/pilot-foundation.mjs**, dentro da raiz exata do projeto descartável. Ele valida recibo, SHA do pacote, configuração e workspace e chama o MCP real via stdio, permitindo apenas catálogo e operações de proposta/revisão da Fundação (sem aprovação, materialização ou gameplay). Exemplo PowerShell:

```powershell
# Execute no diretório raiz do projeto, substituindo o caminho da distribuição.
node "C:\caminho\magicarchive-0.8.2-win-portable\scripts\pilot-foundation.mjs" list_tools
node "C:\caminho\magicarchive-0.8.2-win-portable\scripts\pilot-foundation.mjs" get_foundation_status
node "C:\caminho\magicarchive-0.8.2-win-portable\scripts\pilot-foundation.mjs" discover_project
# Para revisões, passe o JSON canônico da ferramenta como argumento ou via stdin com "-".
```

O retorno é marcado local_terminal_stdio; não prova descoberta nativa do App, hooks, ativação ou delegação. Para uso completo de missões, valide workspace MCP no host/CLI/IDE. Se o terminal também estiver indisponível, registre bloqueio; não contorne escopo nem invente execução.

### Reabrir o mesmo piloto

Para retomar a mesma distribuição, execute `Start-MagicArchive-Pilot.cmd -ResumeReceipt "CAMINHO COMPLETO DO pilot-receipt.json"` após fechar normalmente o serviço. O launcher valida o SHA e a entrada de workspace antes de abrir o mesmo banco. Não é migração entre builds; se os caminhos, o SHA ou a entrada mudaram, ele recusa sem sobrescrever. Para uma nova distribuição, prepare um novo piloto com dados isolados; a substituição comprovada de vínculo de workspace é opcional.

Enquanto o serviço estiver rodando, reabra a aba do navegador (a sessão autenticada permanece na aba). Não execute o launcher de preparação outra vez sobre a mesma cópia. Para retomar após encerrar normalmente o serviço, abra PowerShell na mesma distribuição, confira pilot-receipt.json na pasta Pilot data e use **somente** os valores exatos de data, config e port desse recibo. Não use caminhos ou portas de produção; confira que não há outro serviço ativo na porta. Exemplo, substituindo os caminhos pelos exibidos na instalação:

```powershell
$env:MAGICARCHIVE_DATA = 'CAMINHO EXATO DO PILOTO'
$env:MAGICARCHIVE_CONFIG = 'CAMINHO EXATO DA CONFIG DO PILOTO'
$env:MAGICARCHIVE_PORT = '47841'
node apps/local-service/server.mjs
```

Abra a URL local da porta correspondente. Se pedir autenticação, abra em navegador local a URL com fragmento do token administrativo do arquivo `token` no diretório do piloto, sem colar em chat ou registrar em relatório. Em caso de lock órfão, use o procedimento documentado de recuperação; não apague lock ou mate processos por tentativa. Não copie DB/config entre pilotos; não execute scripts de atualização de produção.

## Sequência das 30 provas formais (todas ainda not_executed)

O procedimento detalhado e os negativos obrigatórios permanecem em CONSECRATION_CHECKLIST.md. Esta ordem agrupa a preparação operacional, não altera os critérios nem atribui aprovação.

| Grupo | IDs | Testar / limite atual |
|---|---|---|
| Instalação e host | C01 C02 C06 | ZIP, manifesto, config preservada; discovery real e ack exigem host |
| Fundação e continuidade | C03 C05 C09 | preview contextual, regeneração/CAS, contratos obrigatórios |
| Missão | C07 C08 C10 C29 | continuar, ramificar, retomar, três sistemas, conflito e Conselho; host real obrigatório |
| Unity | C11 C12 C13 C14 | CLI real, erro C#, EditMode/PlayMode XML, cenas/prefabs e limites |
| Forja | C15 | isolamento e reutilização real; blocked enquanto BL01 |
| Aprendizado | C16 C17 C18 C19 | reprodução, comparação, genealogia, obsolescência e restauração |
| Biblioteca/Academia | C20 C21 | dois projetos, privacidade, avaliações reais controladas e confusores |
| Observatório | C22 C23 | modelo e quota observados, sem inferência inventada |
| Pesquisa/preferências | C24 C25 | fonte/licença, experimento, preferência e revogação |
| Manutenção | C04 C26 C27 C28 | atualização autorizada, crash/recovery, regressão e concorrência |
| Interface | C30 | todas as salas, erros, vazio, offline, reload, teclado |

Para cada prova copie o modelo YAML do checklist, anote SHA, versão do Core/Companion/UPM/host/Unity, resultado observado, logs/hashes e verificador independente. Nunca marque pass de capacidade que não executou. Não compartilhe tokens, payload reservado, código privado ou caminho local sensível. A prova do host ausente, recurso indisponível ou fallback não aceito é blocked, não pass.

## Auditoria pré-piloto — 06/12/2026

Verificação estrutural do TRACEABILITY no commit cc39c1b: 108 linhas normativas únicas, 17 D01–D17 rastreadas, 30 C01–C30 e 6 BL01–BL06 presentes; todas as 108 linhas seguem IN_PROGRESS. Isto não é auditoria de completude funcional individual. CI b1181f6 aprovado Windows/Ubuntu; build/typecheck, suíte e pacote Windows. CI ba3e5d7: 174 pass, 1 skip, zero falhas Node no Ubuntu; smoke de browser falhou antes de abrir por Playwright incompatível com Ubuntu 26.04. Corrigido pin de Ubuntu 24.04 em cc39c1b. CI 47608792023: Chromium e integração real UI/Core/MCP/Git aprovados em Ubuntu; Windows testes/installer passaram, mas verificação do ZIP recusou trackedClean=false. Dist compilado era versionado; passa a ser gerado no CI (checkout fonte exige npm ci + npm run build em apps/dashboard). Reexecução pendente.

| Marco | Situação |
|---|---|
| 1 Funcionalidades | Incrementos entregues; 108 requisitos parciais, não concluídos |
| 2 Integração | Core/MCP/Git e painéis; prova de navegador adicionada, host real e ciclo autônomo pendentes |
| 3 Segurança/recovery | Gates e preservação, probe sintético; executor Windows e revisão independente pendentes |
| 4 UI | Novos fluxos expostos; não prova navegação completa, acessibilidade ou todos casos negativos |
| 5 Auditoria | CI e auditoria estrutural, não aceite das 108 fichas/30 provas |
| 6 Pacote | ZIP piloto anterior recusado por proveniência; rebuild limpo pendente, não RC homologada; sem tag, sem release e sem merge main |

**Decisão:** permitir exploração isolada do piloto e coleta de evidência local. Não autorizar produção, publicação, promoção autônoma, shell arbitrário ou aceitação formal. Blockers BL01–BL06 permanecem abertos.

### Verificação visual da V3
A janela Fundação oferece navegação por seções, indicação do próximo passo e métricas distintas para propostas, materialização e cobertura de revisão. Use os filtros de revisão semântica e de arquivos para conferir pendências e compare os diffs lado a lado. Entidades abre o catálogo por padrão: a quantidade de definições, avatares representados, confirmações de host e execuções observadas é apresentada separadamente dos verificadores e dos elementos decorativos. Use Rótulos, Mapa e Ajustar Tudo para controlar a visualização; o filtro Buscar no mapa encontra entidades por nome, sala ou ID. O movimento ambiental é decorativo. O CI pode fornecer capturas de tela do projeto sintético no artefato MagicArchive-dashboard-preview. Elas não comprovam qualidade visual no projeto real.
