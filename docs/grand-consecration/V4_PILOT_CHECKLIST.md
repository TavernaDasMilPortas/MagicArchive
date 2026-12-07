# V4 — piloto isolado Celestial Cross
     
Este roteiro não autoriza produção ou release. Use dois clones descartáveis, com o mesmo commit Git, e dados separados. Registre SHA do ZIP, manifesto, versão do Core/Companion/host/Unity e resultados. Nunca anexe credenciais, arquivos de pareamento, chaves privadas, código privado ou logs sem sanitização.
     
## 1. Preparação e Portal
     
- Use o artefato Windows do CI do SHA escolhido, somente após todos os jobs verdes. Execute a verificação de integridade conforme PILOT_RUNBOOK.md. Não reutilize recibo de outro build.
- Inicie Start-MagicArchive-Pilot.cmd, selecione o clone descartável, habilite autostart e autorização persistente se desejado. Confira porta alternativa e isolamento.
- Instale o plugin oficial contido em plugins/antigravity pelas opções de instalação local do host, se suportadas. Informe nas variáveis MAGICARCHIVE_INSTALL_ROOT e MAGICARCHIVE_PILOT_RECEIPT os caminhos locais exibidos pelo launcher. Não copie token para chat. Reabra o host e confirme que o plugin anuncia o MCP persistente; chamadas com expectedProjectId usam somente o identificador público correto.
- Teste reabertura, revogação, projeto errado, mudança de build, servidor desconhecido ocupando porta. Registre descoberta efetivamente observada e fallback quando necessário. Não certifique host com probe local.
     
## 2. Fundação
     
1. Inventário, classificação autoral/externa/gerada/desconhecida pelo Arquimago. Confira caminhos e fontes reais.
2. Delimite com submit_foundation_guidance, requireGuildPlan:true na abertura. Use advance_foundation_investigation enquanto houver lacunas relevantes, até 8 rodadas / 16 MiB, sem alegar leitura integral de prefixos.
3. prepare_foundation_guild_plan: confira cobertura por sistema, fronteiras sugeridas e fontes observadas. Investigue Backend, simulador, gameplay e consumidores, sem inventar contratos. Envie grupos completos com justificativas, responsabilidades e evidências.
4. Componha somente com plano e hashes atuais. Confira especialidades, conflitos e omissões. Revise entidades com dryRun e fila durável; reaproveite revisões válidas. Mudança de escopo não reutiliza instruções antigas sem revisão.
5. Inspecione as skills com as perguntas abaixo; registre exemplos e resultados, sem transformar opinião em validação técnica.
6. Confira preview e aprovação humana. Compare hashes depois de editar um arquivo controlado; preview antigo deve perder validade. Materialize somente no clone e confirme descoberta real do host.
     
### Rubrica de qualidade (por sistema crítico)
     
| Dimensão | Prova esperada |
|---|---|
| Contexto | Responsabilidades e caminhos autorais com fonte real |
| Utilidade | Procedimento concreto, símbolos, entradas, saídas e passos verificáveis |
| Fronteiras | Contratos com origem/consumidor e estado observado/documentado/hipótese explícito |
| Segurança | Ações proibidas, escopo, autorização, rollback e escalonamento |
| Validação | Checker aplicável e casos positivos/negativos; execução real separada da sugestão |
| Aprendizado | Incidente, evidência, revisão, versão e limites; não confundir registro com promoção |
     
Para cada dimensão: ausente / parcial / demonstrada, evidência e lacuna. Não aceite linguagem genérica, sistemas críticos sem responsável, ou um contrato alegadamente validado sem recibo.
     
## 3. Dois PCs (coordenação compartilhada — não execução remota)
     
- PC A é a autoridade, mantém seu Core e banco. PC B mantém seu clone. Não sincronize arquivos SQLite, recibos, tokens, chaves ou configurações privadas.
- No dashboard de A, Diagnóstico > Biblioteca entre computadores, crie/adote a identidade portátil. Versione apenas docs/magicarchive/project-identity.json e os artefatos de conhecimento aprovados. Faça pull no clone B e adote a mesma identidade.
- Em A, com serviço fechado, na pasta da distribuição execute:
     
```powershell
node scripts/configure-shared-authority.mjs "PASTA_PRIVADA_DE_DADOS_DO_PILOTO_A" "IP_LAN_OU_VPN_DE_A" "IP_OU_DNS_DE_A" 47842 --confirm-local
```
     
Requer OpenSSL confiável no PATH. O endereço deve ser específico, não wildcard; certificado SAN usa o endereço anunciado. Não publique a porta na Internet; permita apenas rede privada/VPN e dispositivo autorizado. O script não altera firewall. Se OpenSSL indisponível, provisionamento manual de certificado e chave PEM em pasta privada exige revisão local. Reinicie o mesmo recibo. Painel deve mostrar listening.
     
- Gere arquivo privado de pareamento com permissão Consulta ou Coordenação. Transfira por canal protegido, importe em B, apague cópias de transporte; nunca envie em chat/Git. Importação exige identidade vinculada e ausência de missão local ativa. Windows protege o descritor importado por DPAPI CurrentUser; em outros SOs arquivo 0600. O certificado privado permanece em A.
- Teste a conexão em B. O MCP consulta missões e aprendizado da mesma autoridade e permite criar/planejar/vincular/consultar perguntas de acordo com a permissão. A e B devem ver mesmo missionId; revisões antigas devem falhar. Revogue B e confira recusa imediata. Desconecte A: B deve retornar erro sem criar estado local independente.
- O clone remoto pode receber os arquivos versionados pelo Git, mas **a execução, aceitação técnica e promoção ainda não são autorizadas pelo transporte compartilhado**. Baseline da autoridade não é baseline do clone remoto. Dashboard operacional B ainda não projeta a sessão remota completa; use MCP para coordenação. Não alegue continuidade operacional integral até esse bloqueio ser resolvido. Não há cache offline de missões nem escrita offline.
- Backup SQLite contém hashes de credenciais de dispositivos, não os segredos nem chave TLS. Revogue dispositivos e reprovisione a confiança após restauração histórica; não use backup antigo como mecanismo de transferência de autoridade.
     
## 4. Registro final
     
Registre tempos por fase, amostras/bytes, cobertura autoral, quantidade de grupos, lacunas, revisões preservadas, preview e materialização; compare V3 sob condições equivalentes. Sem métricas medidas, não declare economia de tokens. Capture recibos e exemplos de skills. V5 só depois da análise do piloto V4. Duas missões de ferramentas depois de V5, V6 depois delas, conforme decisão do criador.
     
Os 108 requisitos e 30 provas formais continuam no TRACEABILITY e CONSECRATION_CHECKLIST. Nenhum passe formal inferido pelo CI.
