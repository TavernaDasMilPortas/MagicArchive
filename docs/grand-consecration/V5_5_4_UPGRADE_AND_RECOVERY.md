# MagicArchive V5.5.4 — Guia de Atualização Segura e Recuperação da 1ª Missão

**Versão de destino:** `0.9.1` (`V5.5.4 — A Continuidade Arcana`, schema SQLite `v40`)  
**Compatibilidade:** Atualização direta e não destrutiva a partir da V5.5 / V5.5.3 (`0.9.0`, schema `v39`).

---

## 1. Atualização Simplificada no Windows (Preservando Fundação e Missões)

1. Feche sessões ativas que estejam bloqueando arquivos ou aguarde a parada cooperativa pelo próprio instalador.
2. Execute **`MagicArchive-Setup.exe`** (da distribuição V5.5.4) e selecione **Atualizar** (ou execute `Update-MagicArchive.cmd -Apply` caso utilize a versão portátil).
3. O atualizador executará automaticamente:
   - Verificação SHA-256 e integridade do pacote.
   - Backup completo dos bancos SQLite (`events.sqlite`, `knowledge.sqlite`) antes de qualquer troca.
   - Atualização idempotente do runtime, do plugin global do Antigravity e do registro MCP.
   - Migração automática **v39 → v40** na inicialização do Core, preservando 100% de:
     - `projectId` (`project-34b9e9b4209d80f0`), tokens e consentimentos locais;
     - Fundação materializada (`stage: completed`, `proposalVersion: 6`), especialistas, skills, grimórios, dossiês e contratos;
     - Missão original (`9ed436a8-3560-428b-9cb4-db44109e8e59`), eventos, recibos e histórico sem fabricar registros ausentes.
4. **Não é necessário** refazer a Fundação, reconfigurar o MCP manualmente ou reinstalar o plugin do zero.

---

## 2. Procedimento de Recuperação da 1ª Missão (`9ed436a8-3560-428b-9cb4-db44109e8e59`)

Após abrir o projeto **Fragmentos** no Antigravity com a V5.5.4 instalada:

1. **Diagnosticar e retomar a missão existente** (nunca criar missão substituta):
   - Chamar `resume_mission({ missionId: "9ed436a8-3560-428b-9cb4-db44109e8e59" })`.
   - O retorno trará `diagnostics.inconsistencies` (`missing_plan_version`, `mission_blocked`) e `diagnostics.recoveryGuidance`.
2. **Desbloquear e registrar o plano retrospectivo**:
   - Chamar `transition_mission` para retornar ao `resumeState` (`preparing`).
   - Chamar `revise_mission_plan` com `expectedVersion: 0` e **`retrospective: true`** (preserva `preRegistered: false` e a ausência histórica do pré-registro sem fabricar timestamps).
3. **Vincular evidências técnicas e homologação manual da Unity**:
   - Executar os verificadores sugeridos via `sugerir_verificadores` + `executar_verificador` usando `recommendedScope`.
   - Transicionar `planned → executing → review`, executar `check_mission_criterion` para critérios `file_sha256` observados e avançar para `implemented` enquanto aguarda ou após concluir a homologação na Unity `2022.3.41f1`.
   - Registrar a homologação manual da Unity via canal local confiável (`POST /api/v1/missions/9ed436a8-3560-428b-9cb4-db44109e8e59/manual-evidence`).
4. **Submeter os 3 aprendizados candidatos do Relatório B**:
   - Usar `capture_learning_proposal` no modo de experiência estruturada vinculando `missionId: "9ed436a8-3560-428b-9cb4-db44109e8e59"` (sem auto-promoção):
     1. Especialista `artifice-pixel-art-studio` (`targetKind: "specialist"`, `epistemicStatus: "hypothesis"`).
     2. Separação Core C# puro vs `UnityEditor/IMGUI` para validação standalone via Roslyn (`targetKind: "skill"`, `epistemicStatus: "fact"`).
     3. Padrão dual-host `#if ODIN_INSPECTOR` (`targetKind: "grimoire"`, `epistemicStatus: "fact"`).
5. **Avaliar a lacuna de especialização do Pixel Art Studio**:
   - Chamar `propose_incremental_evolution({ targetPaths: ["Assets/Fragmentos/Tools/PixelArtStudio"], missionId: "9ed436a8-3560-428b-9cb4-db44109e8e59" })` e apresentar ao usuário a comparação entre ampliar `artifice-editor-visual-tooling` e criar `artifice-pixel-art-studio` antes de aprovar localmente.
6. **Fechamento autorizado**:
   - Somente após todos os critérios e aprovação do usuário local: validar (`POST /api/v1/missions/.../validate`) e arquivar (`archived`).

---

## 3. Prompt Pronto para Recuperação e Fechamento no Antigravity

```text
Use a skill magicarchive-mission. Retome a missão original 9ed436a8-3560-428b-9cb4-db44109e8e59 do projeto project-34b9e9b4209d80f0 via MCP `resume_mission` (NÃO crie uma missão nova).

Siga estritamente o diagnóstico retornado em `diagnostics`:
1. Desbloqueie a missão com `transition_mission` para o estado de retomada informado em `diagnostics.allowedTransitions`.
2. Registre retrospectivamente o plano M0+M1 via `revise_mission_plan` com `expectedVersion: 0` e `retrospective: true`, preservando a ausência histórica de pré-registro.
3. Rode `sugerir_verificadores` e `executar_verificador` usando exclusivamente o `recommendedScope` de cada verificador nos caminhos de `Assets/Fragmentos/Tools/PixelArtStudio`.
4. Submeta os 3 aprendizados candidatos identificados na Missão 1 via `capture_learning_proposal` vinculados a `missionId: "9ed436a8-3560-428b-9cb4-db44109e8e59"` (sem auto-promoção) e confirme a recuperação com `list_learning_curation`.
5. Execute `propose_incremental_evolution` em `["Assets/Fragmentos/Tools/PixelArtStudio"]` para apresentar a comparação entre ampliar `artifice-editor-visual-tooling` e criar `artifice-pixel-art-studio`, aguardando minha decisão local antes de qualquer materialização.
6. Mantenha a missão em `implemented` até eu concluir e registrar as evidências da homologação manual na Unity 2022.3.41f1; só então finalize validação e arquivamento pelo canal local autorizado.
```
