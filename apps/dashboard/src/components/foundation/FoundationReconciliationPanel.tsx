import React from 'react';
import {
  type FileReconciliationChoice,
  type PreviewData,
  type PreviewFile,
  type ReconciliationDecisions,
  summarizeReconciliationConsequences
} from './reconciliationModel';

export interface ArtifactPageState {
  path: string;
  proposalHash: string;
  previewHash: string;
  content: string;
  nextOffset: number | null;
  offset: number;
  totalCharacters: number;
}

interface FoundationReconciliationPanelProps {
  previewData: PreviewData;
  decisions: ReconciliationDecisions;
  disabled: boolean;
  previewUpdating: boolean;
  invalidationNotice: string;
  artifactPage: ArtifactPageState | null;
  artifactBusy: boolean;
  onChangeDecisions: (next: ReconciliationDecisions) => void;
  onReadArtifact: (path: string, offset?: number) => void;
}

function conflictNatureLabel(file: PreviewFile): string {
  if (file.relativePath === 'docs/magicarchive/architecture-map.json') {
    return 'Conflito no mapa arquitetural personalizado (arquivo existente diverge do proposto)';
  }
  if (file.relativePath === 'docs/magicarchive/guild-catalog.json') {
    return 'Conflito no catálogo da guilda personalizado (instalação anterior ou edição externa)';
  }
  if (file.managedHash) {
    return 'Arquivo gerenciado alterado externamente desde a última materialização';
  }
  return 'Arquivo personalizado pré-existente sem proveniência gerenciada pelo Core';
}

function formatLineDiffInfo(file: PreviewFile): string {
  const beforeLines = file.beforeText ? file.beforeText.split(/\r?\n/).length : 0;
  const afterLines = file.afterText ? file.afterText.split(/\r?\n/).length : 0;
  return `${file.diffSummary} (${beforeLines} linha(s) atuais → ${afterLines} linha(s) propostas)`;
}

export const FoundationReconciliationPanel: React.FC<FoundationReconciliationPanelProps> = ({
  previewData,
  decisions,
  disabled,
  previewUpdating,
  invalidationNotice,
  artifactPage,
  artifactBusy,
  onChangeDecisions,
  onReadArtifact
}) => {
  const consequences = summarizeReconciliationConsequences(previewData, decisions);

  // Show all document_or_config files that are either blocking conflicts, already decided, or customized updates
  const customDocEntries = previewData.files.filter(
    f =>
      f.kind === 'document_or_config' &&
      (f.action === 'conflict_customized' ||
        f.customizedExternally ||
        Boolean(f.reconciliationDecision) ||
        Object.hasOwn(decisions.fileDecisions, f.relativePath))
  );

  const setFileDecision = (path: string, choice: FileReconciliationChoice) => {
    onChangeDecisions({
      ...decisions,
      fileDecisions: {
        ...decisions.fileDecisions,
        [path]: choice
      }
    });
  };

  const setApplyAgentsMd = (apply: boolean) => {
    onChangeDecisions({
      ...decisions,
      applyAgentsMd: apply
    });
  };

  const toggleRuleUpgrade = (ruleId: string, upgrade: boolean) => {
    const next = upgrade
      ? [...new Set([...decisions.upgradeRuleIds, ruleId])]
      : decisions.upgradeRuleIds.filter(id => id !== ruleId);
    onChangeDecisions({ ...decisions, upgradeRuleIds: next });
  };

  const toggleSkillUpgrade = (skillId: string, upgrade: boolean) => {
    const next = upgrade
      ? [...new Set([...decisions.upgradeSkillIds, skillId])]
      : decisions.upgradeSkillIds.filter(id => id !== skillId);
    onChangeDecisions({ ...decisions, upgradeSkillIds: next });
  };

  const toggleArchiveSuperseded = (entityId: string, archive: boolean) => {
    const next = archive
      ? [...new Set([...decisions.archiveSupersededSkills, entityId])]
      : decisions.archiveSupersededSkills.filter(id => id !== entityId);
    onChangeDecisions({ ...decisions, archiveSupersededSkills: next });
  };

  const renderPaginatedArtifact = (path: string) => (
    <div style={{ marginTop: 6 }}>
      <button
        type="button"
        className="btn-arcane"
        disabled={artifactBusy || !previewData.previewHash || !previewData.proposalHash}
        onClick={() => onReadArtifact(path, 0)}
      >
        Ler diff/conteúdo proposto integral
      </button>
      {artifactPage?.path === path && artifactPage.previewHash === previewData.previewHash && (
        <div style={{ marginTop: 6 }}>
          <p className="meta">
            Caracteres {artifactPage.offset + 1}–{artifactPage.offset + artifactPage.content.length} de{' '}
            {artifactPage.totalCharacters} · proposta verificada
          </p>
          <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 320, overflow: 'auto' }}>{artifactPage.content}</pre>
          <div className="entry-actions">
            <button
              type="button"
              className="btn-arcane"
              disabled={artifactBusy || artifactPage.offset === 0}
              onClick={() => onReadArtifact(path, 0)}
            >
              Início
            </button>
            {artifactPage.nextOffset !== null && (
              <button
                type="button"
                className="btn-arcane"
                disabled={artifactBusy}
                onClick={() => onReadArtifact(path, artifactPage.nextOffset!)}
              >
                Próxima página
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const hasAnyReconciliationSection =
    customDocEntries.length > 0 ||
    Boolean(consequences.agentsEntry) ||
    consequences.existingRules.length > 0 ||
    consequences.existingSkills.length > 0 ||
    consequences.supersededSkills.length > 0;

  return (
    <section
      className="entry foundation-section"
      id="foundation-reconciliation"
      aria-label="Reconciliação e Consentimento"
    >
      <div className="entry-head">
        <strong>Reconciliação de Conflitos e Artefatos Existentes</strong>
        <span className={`badge ${consequences.blockingConflicts.length > 0 ? 'warn' : 'ok'}`}>
          {previewUpdating
            ? 'Recalculando prévia…'
            : consequences.blockingConflicts.length > 0
            ? `${consequences.blockingConflicts.length} conflito(s) bloqueante(s)`
            : 'Sem conflitos bloqueantes'}
        </span>
      </div>

      <p className="meta">
        Decisões vinculadas à proposta <code>{previewData.proposalHash?.slice(0, 12) ?? '—'}</code> e prévia{' '}
        <code>{previewData.previewHash?.slice(0, 12) ?? '—'}</code>. Nenhuma ação destrutiva é pré-selecionada.
      </p>

      {invalidationNotice && (
        <p role="alert" className="meta" style={{ color: '#ff9c9c' }}>
          <strong>Decisões invalidadas:</strong> {invalidationNotice}
        </p>
      )}

      {!hasAnyReconciliationSection && (
        <p className="meta">
          Nenhum conflito com arquivos personalizados, regras, skills existentes ou artefatos superados detectado.
        </p>
      )}

      {customDocEntries.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <h4>1. Arquivos Personalizados (Mapa Arquitetural, Catálogo e Documentos)</h4>
          {customDocEntries.map(file => {
            const currentChoice = decisions.fileDecisions[file.relativePath] ?? file.reconciliationDecision ?? null;
            const isBlocking = file.action === 'conflict_customized' || !currentChoice;
            return (
              <div
                key={file.relativePath}
                className="foundation-finding"
                style={{
                  borderLeft: `3px solid ${isBlocking ? '#ff8a8a' : 'var(--gold)'}`,
                  paddingLeft: 10,
                  marginTop: 8
                }}
              >
                <div className="entry-head">
                  <code>{file.relativePath}</code>
                  <span className={`badge ${isBlocking ? 'warn' : 'ok'}`}>
                    {currentChoice === 'preserve_existing'
                      ? 'Preservar existente'
                      : currentChoice === 'apply_proposed'
                      ? 'Atualização autorizada'
                      : 'Decisão obrigatória'}
                  </span>
                </div>
                <p className="meta">
                  <strong>Natureza:</strong> {conflictNatureLabel(file)}
                </p>
                <p className="meta">
                  <strong>Resumo do diff:</strong> {formatLineDiffInfo(file)}
                </p>
                <p className="meta">
                  <strong>Hash atual:</strong> <code>{file.baseHash?.slice(0, 12) ?? 'novo'}</code> ·{' '}
                  <strong>Hash proposto:</strong> <code>{file.nextHash?.slice(0, 12) ?? '—'}</code>
                </p>

                <div style={{ display: 'grid', gap: 4, margin: '8px 0' }}>
                  <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="radio"
                      name={`conflict-${file.relativePath}`}
                      disabled={disabled || previewUpdating}
                      checked={currentChoice === 'preserve_existing'}
                      onChange={() => setFileDecision(file.relativePath, 'preserve_existing')}
                    />
                    <span>
                      <strong>Preservar existente</strong> — mantém o arquivo atual em disco sem sobrescrever.
                    </span>
                  </label>
                  <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="radio"
                      name={`conflict-${file.relativePath}`}
                      disabled={disabled || previewUpdating}
                      checked={currentChoice === 'apply_proposed'}
                      onChange={() => setFileDecision(file.relativePath, 'apply_proposed')}
                    />
                    <span>
                      <strong>Autorizar atualização proposta</strong> — substitui pelo artefato da proposta (com journal
                      para rollback).
                    </span>
                  </label>
                </div>

                <details>
                  <summary>Examinar conteúdo atual vs. proposto</summary>
                  <div className="foundation-diff-grid">
                    <div>
                      <p className="meta">Conteúdo existente</p>
                      <pre>{file.beforeText ?? '(arquivo ausente)'}</pre>
                    </div>
                    <div>
                      <p className="meta">Conteúdo proposto</p>
                      <pre>{file.afterText ?? '(sem conteúdo de prévia)'}</pre>
                    </div>
                  </div>
                  {renderPaginatedArtifact(file.relativePath)}
                </details>
              </div>
            );
          })}
        </div>
      )}

      {consequences.agentsEntry && (
        <div style={{ marginTop: 12 }}>
          <h4>2. Reconciliação de AGENTS.md (Preservação de Conteúdo Humano)</h4>
          <div
            className="foundation-finding"
            style={{ borderLeft: '3px solid var(--gold)', paddingLeft: 10, marginTop: 6 }}
          >
            <div className="entry-head">
              <code>AGENTS.md</code>
              <span className="badge">
                {decisions.applyAgentsMd ? 'Reconciliação autorizada' : 'Mantido intacto (padrão seguro)'}
              </span>
            </div>
            <p className="meta">
              <strong>Natureza:</strong>{' '}
              {consequences.agentsEntry.baseHash
                ? 'AGENTS.md existente com regras humanas; a reconciliação anexa/atualiza apenas o bloco gerenciado da Guilda.'
                : 'AGENTS.md ausente; pode ser criado com o guia operacional da Guilda.'}
            </p>
            <p className="meta">
              <strong>Resumo do diff:</strong> {formatLineDiffInfo(consequences.agentsEntry)}
            </p>
            <div style={{ display: 'grid', gap: 4, margin: '8px 0' }}>
              <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="radio"
                  name="agents-md-decision"
                  disabled={disabled || previewUpdating}
                  checked={!decisions.applyAgentsMd}
                  onChange={() => setApplyAgentsMd(false)}
                />
                <span>
                  <strong>Manter AGENTS.md intacto</strong> — nenhuma modificação será gravada em AGENTS.md.
                </span>
              </label>
              <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="radio"
                  name="agents-md-decision"
                  disabled={disabled || previewUpdating}
                  checked={decisions.applyAgentsMd}
                  onChange={() => setApplyAgentsMd(true)}
                />
                <span>
                  <strong>Reconciliar bloco gerenciado</strong> — preserva o conteúdo humano existente e aplica o bloco
                  da Guilda.
                </span>
              </label>
            </div>
            <details>
              <summary>Examinar AGENTS.md atual vs. reconciliado</summary>
              <div className="foundation-diff-grid">
                <div>
                  <p className="meta">Existente</p>
                  <pre>{consequences.agentsEntry.beforeText ?? '(arquivo ausente)'}</pre>
                </div>
                <div>
                  <p className="meta">Proposto</p>
                  <pre>{consequences.agentsEntry.afterText ?? '(sem conteúdo)'}</pre>
                </div>
              </div>
              {renderPaginatedArtifact('AGENTS.md')}
            </details>
          </div>
        </div>
      )}

      {consequences.existingRules.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <h4>3. Decretos Existentes (.agents/rules/*.md)</h4>
          {consequences.existingRules.map(rule => {
            const ruleId = rule.candidateId ?? rule.relativePath;
            const isUpgrade = decisions.upgradeRuleIds.includes(ruleId);
            return (
              <div
                key={rule.relativePath}
                className="foundation-finding"
                style={{ borderLeft: '3px solid var(--gold-dim)', paddingLeft: 10, marginTop: 6 }}
              >
                <div className="entry-head">
                  <code>{rule.relativePath}</code>
                  <span className="badge">{isUpgrade ? 'Atualização autorizada' : 'Decreto preservado'}</span>
                </div>
                <p className="meta">
                  <strong>Natureza:</strong> Decreto pré-existente em <code>.agents/rules/</code>.{' '}
                  {formatLineDiffInfo(rule)}
                </p>
                <div style={{ display: 'grid', gap: 4, margin: '6px 0' }}>
                  <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="radio"
                      name={`rule-${ruleId}`}
                      disabled={disabled || previewUpdating}
                      checked={!isUpgrade}
                      onChange={() => toggleRuleUpgrade(ruleId, false)}
                    />
                    <span>
                      <strong>Preservar decreto existente</strong> — mantém a regra atual sem alteração.
                    </span>
                  </label>
                  <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="radio"
                      name={`rule-${ruleId}`}
                      disabled={disabled || previewUpdating}
                      checked={isUpgrade}
                      onChange={() => toggleRuleUpgrade(ruleId, true)}
                    />
                    <span>
                      <strong>Autorizar atualização do decreto</strong> — aplica a versão proposta pela Academia.
                    </span>
                  </label>
                </div>
                <details>
                  <summary>Examinar decreto atual vs. proposto</summary>
                  <div className="foundation-diff-grid">
                    <div>
                      <p className="meta">Existente</p>
                      <pre>{rule.beforeText ?? '(ausente)'}</pre>
                    </div>
                    <div>
                      <p className="meta">Proposto</p>
                      <pre>{rule.afterText ?? '(sem conteúdo)'}</pre>
                    </div>
                  </div>
                  {renderPaginatedArtifact(rule.relativePath)}
                </details>
              </div>
            );
          })}
        </div>
      )}

      {consequences.existingSkills.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <h4>4. Skills Existentes (.agents/skills/*/SKILL.md)</h4>
          {consequences.existingSkills.map(skill => {
            const skillId = skill.candidateId ?? skill.relativePath;
            const isUpgrade = decisions.upgradeSkillIds.includes(skillId);
            return (
              <div
                key={skill.relativePath}
                className="foundation-finding"
                style={{ borderLeft: '3px solid var(--gold-dim)', paddingLeft: 10, marginTop: 6 }}
              >
                <div className="entry-head">
                  <code>{skill.relativePath}</code>
                  <span className="badge">{isUpgrade ? 'Atualização autorizada' : 'Skill preservada'}</span>
                </div>
                <p className="meta">
                  <strong>Natureza:</strong> Skill pré-existente na instalação do host. {formatLineDiffInfo(skill)}
                </p>
                <div style={{ display: 'grid', gap: 4, margin: '6px 0' }}>
                  <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="radio"
                      name={`skill-${skillId}`}
                      disabled={disabled || previewUpdating}
                      checked={!isUpgrade}
                      onChange={() => toggleSkillUpgrade(skillId, false)}
                    />
                    <span>
                      <strong>Preservar skill existente</strong> — mantém a skill atual intacta no host.
                    </span>
                  </label>
                  <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="radio"
                      name={`skill-${skillId}`}
                      disabled={disabled || previewUpdating}
                      checked={isUpgrade}
                      onChange={() => toggleSkillUpgrade(skillId, true)}
                    />
                    <span>
                      <strong>Autorizar atualização da skill</strong> — instala a nova versão via Academia (reversível).
                    </span>
                  </label>
                </div>
                <details>
                  <summary>Examinar skill atual vs. proposta</summary>
                  <div className="foundation-diff-grid">
                    <div>
                      <p className="meta">Existente</p>
                      <pre>{skill.beforeText ?? '(ausente)'}</pre>
                    </div>
                    <div>
                      <p className="meta">Proposta</p>
                      <pre>{skill.afterText ?? '(sem conteúdo)'}</pre>
                    </div>
                  </div>
                  {renderPaginatedArtifact(skill.relativePath)}
                </details>
              </div>
            );
          })}
        </div>
      )}

      {consequences.supersededSkills.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <h4>5. Arquivamento Reversível de Especialistas e Skills Superados</h4>
          {consequences.supersededSkills.map(leg => {
            const checked = decisions.archiveSupersededSkills.includes(leg.entityId);
            return (
              <div
                key={leg.entityId}
                className="foundation-finding"
                style={{ borderLeft: '3px solid var(--gold-dim)', paddingLeft: 10, marginTop: 6 }}
              >
                <div className="entry-head">
                  <code>{leg.entityId}</code>
                  <span className="badge">{checked ? 'Arquivamento autorizado' : 'Mantida no host'}</span>
                </div>
                <p className="meta">
                  <strong>Natureza:</strong> Skill legada ativa em <code>{leg.hostDiscoveryPath}</code>, superada por{' '}
                  <code>{leg.supersededBy ?? (leg.supersededByAll ?? []).join(', ')}</code> ({leg.supersessionRelation ?? '1:1'}).
                </p>
                <p className="meta">
                  <strong>Consequência se arquivada:</strong> conteúdo original + <code>metadata.json</code> com hash{' '}
                  <code>{leg.baseHash?.slice(0, 12) ?? '—'}</code> são salvos em <code>{leg.archivePath}</code> e{' '}
                  <code>{leg.hostDiscoveryPath}</code> é removido da descoberta ativa.
                </p>
                <p className="meta">
                  <strong>Restauração:</strong> {leg.restoreProcedure}
                </p>
                <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                  <input
                    type="checkbox"
                    disabled={disabled || previewUpdating}
                    checked={checked}
                    onChange={e => toggleArchiveSuperseded(leg.entityId, e.target.checked)}
                  />
                  <span>Autorizar arquivamento reversível e desativação no host</span>
                </label>
                {checked && (
                  <div style={{ marginTop: 4 }}>
                    {renderPaginatedArtifact(leg.archivePath)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div
        className="foundation-next"
        style={{ marginTop: 12 }}
        aria-label="Resumo das consequências da reconciliação"
      >
        <span className="foundation-eyebrow">Resumo das Consequências</span>
        <p className="meta">
          Conflitos bloqueantes pendentes: <strong>{consequences.blockingConflicts.length}</strong> · Novos arquivos:{' '}
          <strong>{consequences.filesToCreate.length}</strong> · Atualizações autorizadas:{' '}
          <strong>{consequences.filesToUpdate.length}</strong> · Preservados:{' '}
          <strong>{consequences.filesPreserved.length}</strong> · Arquivamentos reversíveis:{' '}
          <strong>{consequences.archivedSupersededCount}</strong>
        </p>
        <p className="meta">
          <code>AGENTS.md</code>:{' '}
          {consequences.agentsMdStatus === 'reconcile_preserving_human'
            ? 'Bloco gerenciado será reconciliado preservando conteúdo humano.'
            : consequences.agentsMdStatus === 'create_approved'
            ? 'Será criado com o guia da Guilda.'
            : consequences.agentsMdStatus === 'preserve_or_skip'
            ? 'Permanecerá intacto (nenhuma escrita).'
            : 'Não aplicável.'}
        </p>
        {consequences.blockingConflicts.length > 0 && (
          <p className="meta" style={{ color: '#ff9c9c' }}>
            Pendente de decisão:{' '}
            {consequences.blockingConflicts.map(c => c.relativePath).join(', ')}.
          </p>
        )}
      </div>
    </section>
  );
};
