# MagicArchive V5.5 — Runbook de Homologação Real no Fragmentos (M9)

**Estado:** `PENDING_REAL_HOST_AND_USER_ACCEPTANCE`  
**Aviso obrigatório:** Este documento prepara a execução humana do M9. O agente nunca aprova, materializa nem executa missões reais no Fragmentos sem aceite explícito do usuário.

---

## 0. Backup Opcional de Referências do Celestial Cross

O Celestial Cross não é mais ambiente obrigatório. Caso deseje preservar os relatórios e a proposta v7 antes de remover ou arquivar aquele repositório local:

- Copie a pasta de dados do piloto (`%LOCALAPPDATA%\MagicArchive\...`) ou gere um snapshot com `node scripts/library-snapshot.mjs` para um diretório externo de arquivo morto.
- Nunca copie bancos `.sqlite`, propostas ou skills específicas do Celestial Cross para o diretório de dados do Fragmentos.

---

## 1. Instalação Simplificada (Zero PowerShell Manual)

1. Execute **`MagicArchive-Setup.exe`** de qualquer diretório (executável autocontido por usuário, sem necessidade de administrador nem comando PowerShell manual).
2. Siga o assistente para instalar/atualizar o runtime verificado, validar e registrar o plugin do Antigravity, configurar o MCP global, iniciar/verificar o Core (`/api/health/fast`) e criar os atalhos (**Abrir Biblioteca**, **Reparar**, **Atualizar**, **Desinstalar**). O tema opcional Arcano do IDE (`workbench.colorCustomizations` + `editor.fontFamily`) pode ser alternado e revertido sem sobrescrever configurações alheias; o Antigravity 2.0 desktop expõe apenas modo/largura nativos.
3. Abra o projeto **Fragmentos** no Antigravity.
4. No chat do Antigravity, execute **`/magicarchive`** (alternativa de recuperação caso o menu não exiba o comando: *"Ative o MagicArchive neste projeto e abra a Biblioteca Arcana."*).
5. Confirme a janela local de consentimento verificando a raiz canônica do Fragmentos e o ID de projeto isolado.
6. A **Biblioteca Arcana** será aberta nativamente dentro do Antigravity.

---

## 2. Protocolo de Homologação M9 (10 Etapas)

1. **Instalação V5.5:** executar `MagicArchive-Setup.exe`, confirmar presença do plugin sem duplicar ativo global/workspace.
2. **Ativação por `/magicarchive`:** confirmar descoberta do comando no menu `/` do App, consentimento local e isolamento do projeto. Caso haja histórico prévio de Colmeia ou V4/V5 no Fragmentos, aceitar importação/avaliação sem duplicar nem contaminar.
3. **Biblioteca Nativa (Checklist M7.3 em host real):** validar abertura, navegação por todas as salas no mapa, pan/zoom/fit, seleção de magos, inspeção paginada de artefatos, abertura da janela de consentimento, redimensionamento e reconexão sem travamentos nem botões inertes.
4. **Grande Fundação Especializada (`/magicarchive-foundation`):** acompanhar as fases do Arquimago (reconhecimento → cartografia → alternativas de particionamento → crítica → decisão → competências → simulação de roteamento → submissão).
5. **Auditoria e Aprovação Humana:** revisar rubrica (meta ≥85/100), simulação de roteamento (≥90% casos inequívocos), dossiês, contratos e registro de riscos; aprovar pelo canal local confiável **somente se correta**.
6. **Materialização das Entidades:** confirmar criação e verificar descoberta real separadamente no Antigravity (skills, regras, agentes, hooks).
7. **Primeira Missão Real (`/mission` ou `/magicarchive-mission`):** criar primeira ferramenta real no Fragmentos após registrar baseline e critérios pré-fixados.
8. **Avaliação do Aprendizado:** curadoria na Academia, genealogia e provas antes de qualquer promoção.
9. **Segunda Missão Real:** validar reaproveitamento de ferramenta/conhecimento com recibos e baseline isolado.
10. **Fechamento para V6:** consolidar relatório de evidências reais e decidir próximos passos da V6.
