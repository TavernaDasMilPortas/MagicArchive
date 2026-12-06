# Referência derivada do plano auditado (revisão 2)

Fonte normativa: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Em divergência, prevalece o plano e seu Anexo N.

## 4. Capacidade documentada versus comprovação local

Consulta oficial em 05/12/2026. Fontes podem evoluir: registrar versão instalada e hash dos resultados de probe no piloto. Esta tabela orienta implementação; não certifica o ambiente do usuário.

| Capacidade | Verificado em documentação oficial | Implementação e prova local exigidas |
|---|---|---|
| Hooks Antigravity | [Hooks](https://antigravity.google/docs/hooks/) descrevem metadados incluindo `modelName`, `conversationId` e mecanismos de invocação | Capturar apenas allowlist de metadados; testar payloads App/CLI/IDE. Não ler `transcriptPath` nem guardar `lastUserInput`. Não inferir versão exata se só nome vier |
| Skills / comandos | [Skills](https://antigravity.google/docs/skills/) e [Slash commands](https://antigravity.google/docs/slash-commands/) documentam extensão por skills | Validar descoberta/colisão de `/mission`; fallback namespaced e prompt preparado; limite de corpo recomenda referências sob demanda |
| Quota | [Usage](https://antigravity.google/docs/cli/commands/usage/) descreve `/usage` e alias `/quota`, painel TUI e grupos compartilhados | Não considerar `agy -p "/quota" --output-format json` comprovado. Testar somente se help/versão documentarem. Sem saída estruturada suportada: consulta humana assistida, origem `manual_observed`, limitação e aceite explícito antes da Consagração |
| Unity CLI | [Formatos](https://docs.unity.com/en-us/unity-cli/reference/output-formats) documenta JSON/NDJSON e envelope success/command/data/errors/warnings | Probe `unity --version`, `unity --help`, help dos subcomandos detectados; fixtures por versão; não usar parse de texto como resultado exato |
| Evolução CLI | [Release notes dezembro](https://docs.unity.com/en-us/unity-cli/release-notes/2026/december) descreve 1.3.0 de 03/12 e mudança de nomes de comandos | Não impor versão 1.3 ao usuário. Mapear capacidades por CLI+Pipeline+Editor; comandos antigos e novos não são intercambiáveis sem teste |
| Editor / Pipeline | CLI tem integração com Editor; alguns comandos dependem de Pipeline/versão | Descobrir comandos; usar operações semânticas internas e mapear somente as comprovadas. `unity eval`/execução de C# arbitrária não recebe autorização genérica |
| Delegação / UI nativa | Presença de documentação não certifica instalação | Probe nativo autorizado, comparar sequencial e concorrente. MCP Apps é opcional; painel local é fallback. Nenhum segundo executor de IA |

