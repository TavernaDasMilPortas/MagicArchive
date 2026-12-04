import React, { useState } from 'react';
import type { CheckerDefinition, CheckerRunResult } from '../types';
import { dashboardApi } from '../api';

interface GuardiansPanelProps {
  project: string;
  token: string;
  demo: boolean;
  checkers: CheckerDefinition[];
  onError: (msg: string) => void;
}

export const GuardiansPanel: React.FC<GuardiansPanelProps> = ({
  project,
  token,
  demo,
  checkers,
  onError
}) => {
  const [lastResult, setLastResult] = useState<CheckerRunResult | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  return (
    <div>
      {checkers.map(c => (
        <div key={c.checkerId} className="entry">
          <div className="entry-head">
            <strong>{c.checkerId}</strong>
            <span className="badge">{c.category}</span>
          </div>
          <p className="meta">{c.description}</p>
          <p className="meta">Efeitos: {c.sideEffects} · Requisitos: {c.requiredCapabilities.join(', ')}</p>
          <div className="btn-row">
            <button
              type="button"
              disabled={demo || runningId === c.checkerId}
              onClick={async () => {
                setRunningId(c.checkerId);
                try {
                  const res = await dashboardApi.runChecker(project, c.checkerId, token);
                  setLastResult(res);
                } catch (e) {
                  onError(e instanceof Error ? e.message : String(e));
                } finally {
                  setRunningId(null);
                }
              }}
            >
              {runningId === c.checkerId ? 'Executando…' : 'Executar Somente Leitura'}
            </button>
          </div>
        </div>
      ))}
      {lastResult && (
        <div className="entry">
          <div className="entry-head">
            <strong>Resultado: {lastResult.checkerId}</strong>
            <span className={`badge ${lastResult.status === 'passed' ? 'ok' : lastResult.status === 'failed' ? 'err' : 'warn'}`}>
              {lastResult.status}
            </span>
          </div>
          <p className="meta">Achados: {lastResult.totalFindings} · Duração: {lastResult.durationMs}ms</p>
          {lastResult.limitations.map((l, i) => <p key={i} className="meta">Limite: {l}</p>)}
          {lastResult.findings.length > 0 && <pre>{JSON.stringify(lastResult.findings, null, 2)}</pre>}
        </div>
      )}
    </div>
  );
};
