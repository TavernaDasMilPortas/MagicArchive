import React, { useEffect } from 'react';
import type { HitTarget } from '../../world/model';

interface TooltipProps {
  target: HitTarget | null;
  screenX: number;
  screenY: number;
  summaryLines: string[];
  badgeText?: string;
  onDismiss: () => void;
  onPointerEnterTooltip: () => void;
  onPointerLeaveTooltip: () => void;
}

function formatTooltipLabel(target: HitTarget): string {
  if (target.kind !== 'decor' || !target.label.includes('.')) return target.label;
  const s = target.label.toLowerCase();
  if (s.includes('bookshelf')) return 'Estante do Acervo';
  if (s.includes('mail') || s.includes('notice')) return 'Correio / Mural Arcano';
  if (s.includes('memorial')) return 'Plinto Memorial';
  if (s.includes('fountain')) return 'Fonte do Claustro';
  if (s.includes('hearth') || s.includes('fireplace')) return 'Lareira Arcana';
  if (s.includes('table') || s.includes('desk')) return 'Mesa da Biblioteca';
  const last = target.label.split('.').pop() ?? target.label;
  return last.charAt(0).toUpperCase() + last.slice(1).replace(/[_-]/g, ' ');
}

export const Tooltip: React.FC<TooltipProps> = ({
  target,
  screenX,
  screenY,
  summaryLines,
  badgeText,
  onDismiss,
  onPointerEnterTooltip,
  onPointerLeaveTooltip
}) => {
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onDismiss]);

  if (!target) return null;

  const tipW = Math.min(280, Math.max(180, window.innerWidth - 20));
  const clampedLeft = Math.max(10, Math.min(window.innerWidth - tipW - 10, screenX + 14));
  const clampedTop = Math.max(56, Math.min(window.innerHeight - 150, screenY + 14));

  return (
    <div
      id="world-entity-tooltip"
      role="tooltip"
      className="world-tooltip"
      style={{ left: clampedLeft, top: clampedTop, maxWidth: tipW }}
      onMouseEnter={onPointerEnterTooltip}
      onMouseLeave={onPointerLeaveTooltip}
    >
      <div className="world-tooltip-head">
        <strong className="world-tooltip-title">{formatTooltipLabel(target)}</strong>
        {badgeText && <span className="badge">{badgeText}</span>}
      </div>
      {summaryLines.map((line, i) => (
        <div key={i} className="meta" style={{ color: '#eae4d5' }}>{line}</div>
      ))}
      <div className="meta" style={{ fontSize: 11, marginTop: 4 }}>Clique para fixar ficha · Esc para fechar</div>
    </div>
  );
};
