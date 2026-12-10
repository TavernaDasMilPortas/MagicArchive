import React, { useEffect, useState } from 'react';
import type { DiagnosticsReport } from '../types';
import type { WorldLayout } from '../world/model';
import { dashboardApi } from '../api';
import {SharedAuthorityPanel} from './SharedAuthorityPanel';
import {OperationsPanel} from './OperationsPanel';
import {ObservatoryPanel} from './ObservatoryPanel';
import {CreatorCodexPanel} from './CreatorCodexPanel';
import {PilotEvidencePanel} from './PilotEvidencePanel';

interface DiagnosticsPanelProps {
  project: string;
  token: string;
  layout: WorldLayout;
  onPreviewSeed: (seed: number) => void;
  onCommitSeed: (seed: number) => void;
  onError: (msg: string) => void;
}

export const DiagnosticsPanel: React.FC<DiagnosticsPanelProps> = ({
  project,
  token,
  layout,
  onPreviewSeed,
  onCommitSeed,
  onError
}) => {
  const [diag, setDiag] = useState<DiagnosticsReport | null>(null);
  const [metricsData, setMetricsData] = useState<Record<string, unknown> | null>(null);
  const [optIn, setOptIn] = useState<boolean>(true);
  const [seedInput, setSeedInput] = useState<string>(String(layout.seed));
  const [previewSeed, setPreviewSeed] = useState<number | null>(null);

  useEffect(() => {
    setSeedInput(String(layout.seed));
  }, [layout.seed]);

  useEffect(() => {
    if (!project || !token) return;
    dashboardApi.metricsSettings(project, token).then(s => setOptIn(s.optIn)).catch(() => {});
  }, [project, token]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <SharedAuthorityPanel key={'shared-'+project} project={project} token={token}/>
      <OperationsPanel key={project} project={project} token={token} onError={onError}/>
      <ObservatoryPanel key={'obs-'+project} project={project} token={token} onError={onError}/>
      <CreatorCodexPanel key={'codex-'+project} project={project} token={token} onError={onError}/>
      <PilotEvidencePanel key={'pilot-evidence-'+project} project={project} token={token}/>
      <div className="entry">
        <div className="entry-head">
          <strong>Diagnóstico Procedural da Biblioteca</strong>
          <span className="badge ok">Geração v{layout.generatorVersion}</span>
        </div>
        <p className="meta">
          Seed persistente: <code>{layout.seed}</code> · Revisão: <code>R{layout.revision}</code>
        </p>
        <p className="meta">
          Alas: {layout.rooms.length} · Estações: {layout.stations.length} · Repouso: {layout.restSlots.length} · Conectividade BFS: {layout.connectivityOk ? 'íntegra' : 'falha'}
        </p>
        <p className="meta">
          Formas não retangulares: {(layout.nonRectangularFamilies ?? []).join(', ') || 'nenhuma'}
        </p>

        <div className="btn-row" style={{ alignItems: 'center' }}>
          <label htmlFor="world-seed-input" className="meta">Seed:</label>
          <input
            id="world-seed-input"
            type="number"
            value={seedInput}
            onChange={e => setSeedInput(e.target.value)}
            style={{ width: 120 }}
          />
          <button
            type="button"
            onClick={() => {
              const s = Math.max(1, Math.floor(Number(seedInput) || layout.seed));
              setPreviewSeed(s);
              onPreviewSeed(s);
            }}
          >
            Pré-visualizar Seed
          </button>
          {previewSeed !== null && (
            <button
              type="button"
              className="btn-gold"
              onClick={() => {
                onCommitSeed(previewSeed);
                setPreviewSeed(null);
              }}
            >
              Confirmar Nova Seed
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const url = URL.createObjectURL(new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = `magicarchive-world-${project}-seed-${layout.seed}.json`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            Exportar Layout JSON
          </button>
        </div>

        <details style={{ marginTop: 8 }}>
          <summary>Histórico de Expansões ({layout.expansionHistory.length})</summary>
          <pre>{JSON.stringify(layout.expansionHistory, null, 2)}</pre>
        </details>
      </div>

      <div className="entry">
        <div className="entry-head">
          <strong>Serviço Local &amp; Métricas Opt-In</strong>
          <span className={`badge ${optIn ? 'ok' : 'warn'}`}>{optIn ? 'opt-in ativo' : 'opt-in desativado'}</span>
        </div>
        <div className="btn-row">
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
                const res = await dashboardApi.setMetricsSettings(project, token, !optIn);
                setOptIn(res.optIn);
                setMetricsData(await dashboardApi.metrics(project, token));
              } catch (e) {
                onError(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            {optIn ? 'Desativar Coleta' : 'Ativar Coleta'}
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm('Apagar toda a telemetria mecânica armazenada para este projeto?')) return;
              try {
                await dashboardApi.purgeTelemetry(project, token);
                setMetricsData(await dashboardApi.metrics(project, token));
              } catch (e) {
                onError(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            Apagar Telemetria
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
        {diag && <pre style={{ marginTop: 8 }}>{JSON.stringify(diag, null, 2)}</pre>}
        {metricsData && <pre style={{ marginTop: 8 }}>{JSON.stringify(metricsData, null, 2)}</pre>}
      </div>
    </div>
  );
};
