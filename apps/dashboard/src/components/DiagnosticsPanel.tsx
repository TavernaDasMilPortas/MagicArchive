import React, { useState } from 'react';
import type { DiagnosticsReport } from '../types';
import { dashboardApi } from '../api';

interface DiagnosticsPanelProps {
  project: string;
  token: string;
  onError: (msg: string) => void;
}

export const DiagnosticsPanel: React.FC<DiagnosticsPanelProps> = ({ project, token, onError }) => {
  const [diag, setDiag] = useState<DiagnosticsReport | null>(null);
  const [metricsData, setMetricsData] = useState<Record<string, unknown> | null>(null);

  return (
    <div>
      <div className="btn-row" style={{ marginBottom: '0.6rem' }}>
        <button
          type="button"
          onClick={async () => {
            try {
              setDiag(await dashboardApi.diagnostics(project, token));
            } catch (e) {
              onError(e instanceof Error ? e.message : String(e));
            }
          }}
        >
          Atualizar Diagnóstico
        </button>
        <button
          type="button"
          onClick={async () => {
            try {
              setMetricsData(await dashboardApi.metrics(project, token));
            } catch (e) {
              onError(e instanceof Error ? e.message : String(e));
            }
          }}
        >
          Ver Métricas Mecânicas
        </button>
        <button
          type="button"
          onClick={async () => {
            try {
              const exp = await dashboardApi.exportEvents(project, token);
              const url = URL.createObjectURL(new Blob([JSON.stringify(exp, null, 2)], { type: 'application/json' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = `magicarchive-${project}.json`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            } catch (e) {
              onError(e instanceof Error ? e.message : String(e));
            }
          }}
        >
          Exportar Histórico Sanitizado
        </button>
      </div>
      {diag && <pre>{JSON.stringify(diag, null, 2)}</pre>}
      {metricsData && <pre>{JSON.stringify(metricsData, null, 2)}</pre>}
    </div>
  );
};
