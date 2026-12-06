# Referência derivada do plano auditado (revisão 2)

Fonte normativa: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Em divergência, prevalece o plano e seu Anexo N.

## 8. Segurança, autonomia e recuperação

### 8.1 Matriz executável

| Risco | Exemplos | Regra de execução |
|---|---|---|
| R0 | Ler contexto autorizado; consultar mapa; registrar evidência | Automático no escopo; ainda negar segredos e acesso a outro projeto |
| R1 | Atualizar fato comprovado; organizar tarefas; propor skill em staging | Automático com versão, evidência, orçamento e rollback |
| R2 | Promover skill/tool com escrita delimitada; fundir/dividir magos | Gate independente + regressões + permissões já concedidas + checkpoint; perguntar apenas se exceder política |
| R3 | Criativo central; escopo relevante; compartilhamento sensível; reserva excepcional | Consulta humana vinculada ao digest/versão, sem bloquear tarefas independentes |
| R4 | Segurança, avaliação, permissões, publicação, descarte de trabalho | Autorização específica e revisão exigida; nenhum agente altera o próprio gate |

O Core calcula risco por efeito e combina com contrato; `risk:'low'` vindo de cliente não reduz classificação. Aprovação é específica para operação/escopo/versão/política/validade. Mudança de baseline ou permissões invalida aprovação. Mesmo usuário com token de projeto não ganha principal admin por campo no corpo.

### 8.2 Controles obrigatórios

- Preservar bind loopback, checagens Host/Origin, CSP, autenticação e limites do servidor atual. Rotas novas passam pelo mesmo middleware. Proteger SSE/export e endpoints de conta; negar CORS aberto e DNS rebinding.
- Secretos em armazenamento local protegido; ACL Windows além de mode POSIX. Nunca token `gh` no browser, eventos ou relatório. Env de subprocesso por allowlist. Redação não depende apenas do nome da chave: testes com token em mensagem/URL/log e dados pessoais.
- Paths canônicos com delimitadores de diretório, junctions/symlinks/UNC/drive/case; negar dispositivo Windows e traversal codificado. Revalidar antes da escrita e hashes sob lock. Documentar que validação de path em userland não elimina toda corrida TOCTOU contra ator local malicioso; sandbox/ACL deve fechar essa fronteira para código candidato.
- Executor Forja: sem shell concatenado, rede negada por padrão, roots mínimos, timeout/saída/processos limitados, kill apenas árvore iniciada pelo job. Candidato não enxerga segredos nem provas reservadas. Se isolamento forte não estiver disponível, não executar código não confiável autonomamente; permitir revisão/preparação e bloquear promoção de execução até autorização/isolamento comprovado.
- Provas e políticas vivem fora dos paths graváveis pelo candidato. Hash de suite fixado antes do trial, gate executado por principal diferente. Duas respostas do mesmo modelo não constituem verificação independente.
- Leases com fencing token monotônico; worker expirado não pode integrar. Reservar asset + `.meta`, cena/prefab como unidade. Lock de DB não protege arquivos sozinho.
- Quarentena bloqueia seleção futura da versão, preserva jobs/evidências; rollback só troca versão ativa se hashes confirmarem que conteúdo alvo ainda pertence à operação. Se houver conflito humano, recovery_required com diff.
- Retenção configurável por categoria. Não coletar conversa completa/cadeia de pensamento. Auditoria guarda metadados necessários; export/import sanitizados com consentimento; isolamento de dados de conta e dados de projeto.

### 8.3 Falhas e recovery a provar

Matar worker após download, snapshot, migração, primeiro rename e antes do healthcheck; simular disco cheio, DB bloqueado, JSON truncado, checksum inválido, pacote modificado, restart duplicado, lock órfão e serviço indisponível. Em todos: estado terminal claro ou recovery_required; arquivos humanos intactos; nenhum sucesso sem healthcheck real. `scripts/restore.mjs` e UI recebem preview; recuperação offline por script proposto `scripts/recover.mjs` precisa funcionar sem servidor. Mudança no próprio núcleo de segurança exige revisão humana prevista, não é removida pela autorização geral de execução.

