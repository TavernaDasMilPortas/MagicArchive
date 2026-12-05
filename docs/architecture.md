# MagicArchive — Arquitetura e Contratos (v1.0)

## 1. Princípio Central

MagicArchive é uma camada local de **organização, memória, qualidade e representação** dos agentes de engenharia.  
**O Antigravity permanece como único executor de IA.** O serviço local nunca invoca modelos externos, APIs de inferência, embeddings remotos ou bancos vetoriais na nuvem.

## 2. Fluxo de Dados

```text
ANTIGRAVITY (único executor; permissões próprias)
  | hooks não bloqueantes / MCP stdio / declarações
  v
Adapter Antigravity -> fila durável (backoff + dead-letter) -> Serviço HTTP Local (autenticado)
                                                                      |
                                      +-------------------------------+-------------------------------+
                                      |                               |                               |
                             Domínio & Eventos               Motor de Conhecimento            Guardiões & Academia
                             SQLite WAL + Replay             Índice SQLite + Watcher          Staging + Leases + Checkers
                                      |                               ^                               |
                                      |                         Arquivos / Git                  Pacote Unity (opcional)
                                      v
                               HTTP + SSE (cursor)
                                      |
                             Dashboard React/TS + Canvas 2D
```

## 3. Envelope de Eventos (Schema v1)

Campos canônicos em `packages/domain/index.mjs`:
- `schemaVersion`: `1`
- `eventId`: identificador único idempotente
- `eventType`: tipo versionado de evento
- `projectId`, `sessionId`, `runId`, `taskId?`, `agentDefinitionId`, `parentRunId?`
- `source`: `agent | hook | file | git | checker | demo | user`
- `occurredAt`, `receivedAt`, `sequence?`
- `payload`, `evidenceRefs`

## 4. Separação de Entidades e Camadas de Evidência

- **Entidades distintas:** definição, instância/run, missão/plano, tarefa, delegação/lease, candidata, decreto, dossiê, incidente, verificador e correspondência/pedido de ajuda. Nunca usar o nome de exibição como chave primária.
- **Camadas de evidência:**
  1. Declaração do agente (`source: 'agent'`) — nunca valida progresso sozinha.
  2. Observação de hook (`source: 'hook'`) — registra sinais de ferramenta/sessão sem inventar `parentRunId`.
  3. Evidência de Git/arquivo (`source: 'git' | 'file'`).
  4. Verificador autenticado pelo serviço (`source: 'checker'`).
  5. Confirmação explícita do usuário (`source: 'user'`).

## 5. Fórmula de Progresso Ponderado

$$\text{Progresso} = 100 \times \frac{\sum (\text{peso da folha} \times \text{fração validada})}{\sum \text{peso das folhas}}$$

- Apenas marcos concluídos por fonte independente (`checker` ou `user`, ou `demo` com `demoValidated: true`) e com `evidenceRefs` não vazio contam para `percent` (validado).
- Relatos de agente contam apenas para `coverage` (relatado).
- Reabertura (`reopened`) invalida a validação do marco até nova evidência independente.

## 6. Limites Cooperativos vs. Garantias do Pacote

- **Garantido pelo pacote:** autenticação Bearer por projeto e token administrativo separado, verificação de `Origin`/`Host`, isolamento por `projectId`, prevenção contra path traversal/symlinks fora da raiz, idempotência de ingestão, imutabilidade do log de eventos, validação de transições de ciclo de vida, leases cooperativos por caminho normalizado e verificação de hash no staging/instalação da Academia.
- **Cooperativo (não sandbox de SO):** limites de delegação (máx. 2 trabalhadores ativos, 1 camada, 2 correções antes de replanejar) e leases de escrita são aplicados pelo dispatcher/MCP do MagicArchive; agentes ou processos executando fora do protocolo do pacote não são bloqueados pelo sistema operacional.

## 7. Segurança Local

- Serviço escuta exclusivamente em `127.0.0.1` com CSP restrita (`default-src 'self'`).
- Tokens armazenados fora do Git em `%LOCALAPPDATA%\MagicArchive` com ACL restrita ao usuário atual no Windows.
- Exportações, logs, fila e métricas sanitizam ou excluem credenciais, configurações MCP e prompts completos.
