import React, { useEffect, useRef, useState } from 'react';
import type { RunProjection } from '../../types';

interface HeaderProps {
  updateControl?: React.ReactNode;
  projects: string[];
  projectLabels?:Record<string,{name:string;source:string}>;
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
  onOpenFoundation?: () => void;
  onRefresh: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  updateControl,
  projects,
  projectLabels={},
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
  onOpenFoundation,
  onRefresh
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [menuOpen]);

  const validatedPct = primaryRun?.progress?.percent ?? null;
  const reportedCov = primaryRun?.progress?.coverage ?? null;
  const statusLabel = replayCursor !== null ? `Crônica até evento #${replayCursor}` : connectionText;

  return (
    <header className="tome-header">
      <div className="header-top-row">
        <div className="brand-seal">
          <div className="seal-emblem" aria-hidden="true">MA</div>
          <div className="brand-titles">
            <div className="brand-title-line">
              <h1>
                MagicArchive<span className="brand-subtitle"> · Biblioteca Arcana</span>
              </h1>
              <span
                className={`flame-dot compact-dot ${connectionStatus}`}
                title={statusLabel}
                aria-hidden="true"
              />
            </div>
            <div className="conn-status" role="status" aria-live="polite">
              <span className={`flame-dot ${connectionStatus}`} aria-hidden="true" />
              <span className="conn-status-text">{statusLabel}</span>
              {lastEventAt && (
                <span className="conn-last-event">· Último evento: {new Date(lastEventAt).toLocaleTimeString()}</span>
              )}
            </div>
          </div>
        </div>

        <div className="header-actions">
          <label htmlFor="project-select" className="sr-only">Projeto</label>
          <select
            id="project-select"
            className="project-select"
            aria-label="Selecionar projeto"
            value={project}
            onChange={e => onProjectChange(e.target.value)}
          >
            {projects.length === 0 && <option value="">Projeto…</option>}
            {projects.map(p => <option key={p} value={p} title={p}>{projectLabels[p]?.name??p}{projectLabels[p]?.source==='folder_fallback'?' (pasta)':''}</option>)}
          </select>
          <span className="meta" title="Identificador técnico do projeto">{project}</span>

          {onOpenFoundation && <button type="button" className="btn-gold" disabled={!project} onClick={onOpenFoundation} title="Consultar proposta, revisões, aprovação e materialização">Fundação</button>}
          <button type="button" className="btn-arcane header-search-btn" onClick={onOpenSearch} title="Busca global (Ctrl+K)" aria-label="Buscar (Ctrl+K)">
            <span className="btn-icon" aria-hidden="true">⌕</span>
            <span className="btn-label-full">Buscar (Ctrl+K)</span>
            <span className="btn-label-short">Buscar</span>
          </button>

          <button
            type="button"
            className="desktop-only-btn"
            aria-pressed={highContrast}
            onClick={onToggleHighContrast}
            title="Alternar alto contraste acessível"
          >
            Alto Contraste
          </button>

          <button
            type="button"
            className="desktop-only-btn"
            aria-pressed={reducedMotion}
            onClick={onToggleReducedMotion}
            title="Reduzir animações e deslocamentos"
          >
            Reduzir Movimento
          </button>

          <button type="button" className="header-refresh-btn" onClick={onRefresh} title="Recarregar snapshot e catálogo" aria-label="Atualizar">
            <span className="btn-icon" aria-hidden="true">↻</span>
            <span className="btn-label-full">Atualizar</span>
          </button>

          {updateControl}
          <div className="header-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="header-menu-btn"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Opções e status da Biblioteca"
              title="Opções de acessibilidade e status"
              onClick={() => setMenuOpen(v => !v)}
            >
              ⚙
            </button>
            {menuOpen && (
              <div className="header-popover" role="menu" aria-label="Opções da Biblioteca">
                <div className="popover-status">
                  <span className={`flame-dot ${connectionStatus}`} aria-hidden="true" />
                  <div>
                    <div className="popover-status-title">{statusLabel}</div>
                    {lastEventAt && (
                      <div className="meta">Último evento: {new Date(lastEventAt).toLocaleTimeString()}</div>
                    )}
                  </div>
                </div>
                <div className="popover-actions">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={highContrast}
                    aria-pressed={highContrast}
                    onClick={onToggleHighContrast}
                  >
                    <span>Alto Contraste</span>
                    <span className={`badge ${highContrast ? 'ok' : ''}`}>{highContrast ? 'Ativo' : 'Padrão'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={reducedMotion}
                    aria-pressed={reducedMotion}
                    onClick={onToggleReducedMotion}
                  >
                    <span>Reduzir Movimento</span>
                    <span className={`badge ${reducedMotion ? 'ok' : ''}`}>{reducedMotion ? 'Ativo' : 'Padrão'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onRefresh();
                      setMenuOpen(false);
                    }}
                  >
                    <span>Recarregar Snapshot</span>
                    <span aria-hidden="true">↻</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={`header-ribbon ${primaryRun ? 'has-run' : 'no-run'}`}>
        <div className="progress-ribbon" title="Progresso validado por Guardiões/usuário vs cobertura declarada">
          <span className="progress-title">
            {primaryRun
              ? `Missão: ${primaryRun.plan?.title ?? primaryRun.id}`
              : 'Sem missão ativa'}
          </span>
          <div className="progress-meter" aria-label="Progresso validado e cobertura">
            <div className="progress-meter-cov" style={{ width: `${reportedCov ?? 0}%` }} />
            <div className="progress-meter-val" style={{ width: `${validatedPct ?? 0}%` }} />
          </div>
          <span className="progress-pct">
            {validatedPct !== null ? `${validatedPct}%` : 'n/d'}
            <span className="progress-pct-detail">
              {validatedPct !== null ? ' validado' : ''}
              {reportedCov !== null ? ` (${reportedCov}% relatado)` : ''}
            </span>
          </span>
        </div>
      </div>
    </header>
  );
};
