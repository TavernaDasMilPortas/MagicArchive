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

  const clampedLeft = Math.min(window.innerWidth - 296, Math.max(10, screenX + 14));
  const clampedTop = Math.min(window.innerHeight - 130, Math.max(60, screenY + 14));

  return (
    <div
      id="world-entity-tooltip"
      role="tooltip"
      className="world-tooltip"
      style={{ left: clampedLeft, top: clampedTop }}
      onMouseEnter={onPointerEnterTooltip}
      onMouseLeave={onPointerLeaveTooltip}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <strong>{target.label}</strong>
        {badgeText && <span className="badge">{badgeText}</span>}
      </div>
      {summaryLines.map((line, i) => (
        <div key={i} className="meta" style={{ color: '#eae4d5' }}>{line}</div>
      ))}
      <div className="meta" style={{ fontSize: 11, marginTop: 4 }}>Clique para fixar ficha · Esc para fechar</div>
    </div>
  );
};
