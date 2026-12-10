import React from 'react';
import { formatActionError } from '../../v6Labels';

interface ActionCenterBannerProps {
  errorText: string;
  onDismiss: () => void;
  onOpenDiagnostics?: () => void;
}

export const ActionCenterBanner: React.FC<ActionCenterBannerProps> = ({
  errorText,
  onDismiss,
  onOpenDiagnostics
}) => {
  const formatted = formatActionError(errorText);
  return (
    <div className="status-strip error action-center-banner" role="alert">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <strong>{formatted.title}</strong>
        <span>{formatted.detail}</span>
        <span className="meta" style={{ fontSize: '0.82rem' }}>
          Próximo passo: {formatted.remediation}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {onOpenDiagnostics && (
          <button type="button" onClick={onOpenDiagnostics}>
            Abrir diagnóstico
          </button>
        )}
        <button type="button" onClick={onDismiss}>
          Dispensar
        </button>
      </div>
    </div>
  );
};
