import React from 'react';
import type { RunProjection } from '../../types';

interface HeaderProps {
  projects: string[];
  project: string;
  onProjectChange: (next: string) => void;
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected';
  connectionText: string;
  lastEventAt: string | null;
  primaryRun: RunProjection | undefined;
  replayCursor: number | null;
  highContrast: boolean;
  onToggleHighContrast: () => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  onOpenSearch: () => void;
  onRefresh: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  projects,
  project,
  onProjectChange,
  connectionStatus,
  connectionText,
  lastEventAt,
  primaryRun,
  replayCursor,
  highContrast,
  onToggleHighContrast,
  reducedMotion,
  onToggleReducedMotion,
  onOpenSearch,
  onRefresh
}) => {
  const validatedPct = primaryRun?.progress?.percent ?? null;
  const reportedCov = primaryRun?.progress?.coverage ?? null;

  return (
    <header className="tome-header">
      <div className="brand-seal">
        <div className="seal-emblem" aria-hidden="true">MA</div>
        <div className="brand-titles">
          <h1>MagicArchive · Biblioteca Arcana</h1>
          <div className="conn-status" role="status" aria-live="polite">
            <span className={`flame-dot ${connectionStatus}`} aria-hidden="true" />
            <span>{replayCursor !== null ? `Crônica até evento #${replayCursor}` : connectionText}</span>
            {lastEventAt && <span>· Último evento: {new Date(lastEventAt).toLocaleTimeString()}</span>}
          </div>
        </div>
      </div>

      <div className="header-ribbon">
        <div className="progress-ribbon" title="Progresso validado por Guardiões/usuário vs cobertura declarada">
          <span>
            {primaryRun
              ? `Missão: ${primaryRun.plan?.title ?? primaryRun.id}`
              : 'Sem missão ativa'}
          </span>
          <div className="progress-meter" aria-label="Progresso validado e cobertura">
            <div className="progress-meter-cov" style={{ width: `${reportedCov ?? 0}%` }} />
            <div className="progress-meter-val" style={{ width: `${validatedPct ?? 0}%` }} />
          </div>
          <span>
            {validatedPct !== null ? `${validatedPct}% validado` : 'n/d'}
            {reportedCov !== null ? ` (${reportedCov}% relatado)` : ''}
          </span>
        </div>

        <div className="header-actions">
          <label htmlFor="project-select" className="sr-only">Projeto</label>
          <select
            id="project-select"
            aria-label="Selecionar projeto"
            value={project}
            onChange={e => onProjectChange(e.target.value)}
          >
            {projects.map(p => <option key={p} value={p}>{p}</option>)}
          </select>

          <button type="button" className="btn-arcane" onClick={onOpenSearch} title="Busca global (Ctrl+K)">
            Buscar (Ctrl+K)
          </button>

          <button
            type="button"
            aria-pressed={highContrast}
            onClick={onToggleHighContrast}
            title="Alternar alto contraste acessível"
          >
            Alto Contraste
          </button>

          <button
            type="button"
            aria-pressed={reducedMotion}
            onClick={onToggleReducedMotion}
            title="Reduzir animações e deslocamentos"
          >
            Reduzir Movimento
          </button>

          <button type="button" onClick={onRefresh} title="Recarregar snapshot e catálogo">
            Atualizar
          </button>
        </div>
      </div>
    </header>
  );
};
