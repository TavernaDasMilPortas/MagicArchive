import React, { useCallback, useEffect, useRef, useState } from 'react';
import { dashboardApi, getToken, subscribeEventStream } from './api';
import type {
  CatalogAgent,
  CheckerDefinition,
  HistoryEvent,
  KnowledgeEntry,
  RoomId,
  SnapshotState
} from './types';
import { CHAMBERS, type DeskStation } from './world/layout';
import { LibraryCanvas } from './world/LibraryCanvas';
import { MissionPanel } from './components/MissionPanel';
import { AcademyPanel } from './components/AcademyPanel';
import { GrimoiresPanel } from './components/GrimoiresPanel';
import { GuardiansPanel } from './components/GuardiansPanel';
import { InboxPanel } from './components/InboxPanel';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';

type SideTab = 'missions' | 'inbox' | 'academy' | 'grimoires' | 'guardians' | 'diagnostics';

export const App: React.FC = () => {
  const [token] = useState<string>(() => getToken());
  const [demo, setDemo] = useState(false);
  const [projects, setProjects] = useState<string[]>([]);
  const [project, setProject] = useState('');
  const [catalog, setCatalog] = useState<CatalogAgent[]>([]);
  const [snapshot, setSnapshot] = useState<SnapshotState>({ cursor: 0, runs: [], questions: [], candidates: [], decrees: [], incidents: [], tools: [] });
  const [knowledge, setKnowledge] = useState<{ results: KnowledgeEntry[]; dossiers: KnowledgeEntry[] }>({ results: [], dossiers: [] });
  const [checkers, setCheckers] = useState<CheckerDefinition[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [historyCursor, setHistoryCursor] = useState(0);
  const [roomId, setRoomId] = useState<RoomId>('council');
  const [sideTab, setSideTab] = useState<SideTab>('missions');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [replayCursor, setReplayCursor] = useState<number | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<{ title: string; lines: string[] } | null>(null);
  const [connectionText, setConnectionText] = useState('Conectando ao serviço...');
  const [errorText, setErrorText] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadProjectData = useCallback(async (targetProject: string, signal?: AbortSignal) => {
    const [cat, snap, know, chk, hist] = await Promise.all([
      dashboardApi.catalog(targetProject, token, signal),
      dashboardApi.snapshot(targetProject, token, undefined, signal),
      dashboardApi.knowledge(targetProject, '', token, signal),
      dashboardApi.checkers(targetProject, token),
      dashboardApi.history(targetProject, 0, token, signal)
    ]);
    if (signal?.aborted) return;
    setCatalog(cat.agents ?? []);
    setSnapshot(snap);
    setKnowledge(know);
    setCheckers(chk.checkers ?? []);
    setHistory(hist);
    setHistoryCursor(hist.at(-1)?.cursor ?? 0);
  }, [token]);

  const init = useCallback(async () => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const st = await dashboardApi.status(token, ac.signal);
      if (ac.signal.aborted) return;
      setDemo(st.demo);
      const list = st.projects.length ? st.projects : [st.demo ? 'demo' : 'default'];
      setProjects(list);
      const chosen = project && list.includes(project) ? project : list[0];
      setProject(chosen);
      await loadProjectData(chosen, ac.signal);
      setErrorText(null);
    } catch (e) {
      if (!ac.signal.aborted) {
        setErrorText(e instanceof Error ? e.message : String(e));
        setConnectionText('Sem conexão · abra o endereço completo do terminal.');
      }
    }
  }, [token, project, loadProjectData]);

  useEffect(() => {
    init();
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!project || replayCursor !== null) return;
    const stop = subscribeEventStream(project, snapshot.cursor, token, {
      onStatus: (status, msg) => {
        if (status === 'connected') {
          setConnectionText(`Serviço conectado · ${snapshot.unattributed ?? 0} eventos sem atribuição`);
        } else {
          setConnectionText(`Sem conexão (${msg ?? 'reconectando'}) · histórico preservado`);
        }
      },
      onEvent: async evt => {
        setHistory(prev => (prev.some(x => x.cursor === evt.cursor) ? prev : [...prev, evt]));
        try {
          const next = await dashboardApi.snapshot(project, token);
          setSnapshot(next);
        } catch {
          // Next reconnect reconciles
        }
      }
    });
    return stop;
  }, [project, token, replayCursor]);

  useEffect(() => {
    if (!project) return;
    const t = setTimeout(() => {
      dashboardApi.knowledge(project, searchQuery, token).then(setKnowledge).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery, project, token]);

  const handleProjectChange = async (nextProj: string) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setProject(nextProj);
    setReplayCursor(null);
    setSelectedDetail(null);
    try {
      await loadProjectData(nextProj, ac.signal);
      setErrorText(null);
    } catch (e) {
      if (!ac.signal.aborted) setErrorText(e instanceof Error ? e.message : String(e));
    }
  };

  const enterReplay = async (cursorVal: number) => {
    try {
      const snap = await dashboardApi.snapshot(project, token, cursorVal);
      setReplayCursor(cursorVal);
      setSnapshot(snap);
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : String(e));
    }
  };

  const exitReplay = async () => {
    setReplayCursor(null);
    const snap = await dashboardApi.snapshot(project, token);
    setSnapshot(snap);
  };

  const handleStationSelect = (st: DeskStation) => {
    setSelectedDetail({
      title: st.title,
      lines: [
        `ID: ${st.agentId} · Papel: ${st.role}`,
        st.activeRun
          ? `Execução ativa: ${st.activeRun.id} (${st.activeRun.state})`
          : 'Cadastrado · sem execução ativa nesta estação'
      ]
    });
  };

  const qSearch = searchQuery.trim().toLowerCase();
  const visibleCatalog = catalog.filter(a => !qSearch || JSON.stringify(a).toLowerCase().includes(qSearch));

  return (
    <div>
      <header className="topbar">
        <div>
          <small>MAGIC ARCHIVE / ACERVO LOCAL</small>
          <h1>A Biblioteca de Magos</h1>
          <p role="status" className="meta">{replayCursor !== null ? `Reprodução histórica até evento ${replayCursor}` : connectionText}</p>
        </div>
        <div className="controls">
          <label htmlFor="project-select">Projeto</label>
          <select id="project-select" value={project} onChange={e => handleProjectChange(e.target.value)}>
            {projects.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <button type="button" onClick={() => project && loadProjectData(project)}>Atualizar</button>
        </div>
      </header>

      {demo && <div className="banner demo">DEMONSTRAÇÃO — eventos sintéticos, não são atividade real.</div>}
      {replayCursor !== null && (
        <div className="banner replay">
          <span>REPRODUÇÃO HISTÓRICA · evento {replayCursor} (somente leitura)</span>
          <button type="button" onClick={exitReplay}>Voltar ao vivo</button>
        </div>
      )}
      {errorText && <div className="banner error" role="alert">{errorText}</div>}

      <main className="layout">
        <section className="panel">
          <div className="entry-head">
            <h2>{CHAMBERS.find(c => c.roomId === roomId)?.title}</h2>
            <div className="controls">
              <label htmlFor="zoom-select">Zoom</label>
              <select id="zoom-select" value={zoom} onChange={e => setZoom(Number(e.target.value))}>
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={3}>3×</option>
              </select>
              <label>
                <input type="checkbox" checked={reducedMotion} onChange={e => setReducedMotion(e.target.checked)} />
                Reduzir movimento
              </label>
            </div>
          </div>

          <nav className="rooms-nav" aria-label="Câmaras da biblioteca">
            {CHAMBERS.map(c => (
              <button
                key={c.roomId}
                type="button"
                aria-pressed={roomId === c.roomId}
                onClick={() => setRoomId(c.roomId)}
              >
                {c.doorLabel}
              </button>
            ))}
          </nav>

          <LibraryCanvas
            projectId={project || 'default'}
            roomId={roomId}
            onSelectRoom={setRoomId}
            catalog={catalog}
            runs={snapshot.runs}
            questions={snapshot.questions}
            candidates={snapshot.candidates}
            knowledge={knowledge.results}
            zoom={zoom}
            reducedMotion={reducedMotion}
            replayMode={replayCursor !== null}
            onSelectStation={handleStationSelect}
          />
          <p className="meta">A sala é ilustrativa. Um mago cadastrado não está necessariamente executando uma tarefa.</p>

          {selectedDetail && (
            <div className="entry" aria-live="polite">
              <strong>{selectedDetail.title}</strong>
              {selectedDetail.lines.map((l, i) => <p key={i} className="meta">{l}</p>)}
            </div>
          )}

          <h2 style={{ marginTop: '0.8rem' }}>Magos e Execuções ({visibleCatalog.length})</h2>
          <input
            type="search"
            aria-label="Buscar mago, missão ou grimório"
            placeholder="Buscar mago, missão ou grimório"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ width: '100%', marginBottom: '0.6rem' }}
          />
          {visibleCatalog.map(a => {
            const matches = snapshot.runs.filter(r => r.agent === a.id);
            return (
              <div key={a.id} className="entry">
                <div className="entry-head">
                  <strong>{a.title}</strong>
                  <span className="badge">{matches.length ? matches.map(r => r.state).join(', ') : 'ocioso'}</span>
                </div>
                <p className="meta">ID: {a.id} · {a.scope ?? 'geral'} · {a.role}</p>
                <button
                  type="button"
                  onClick={() => setSelectedDetail({
                    title: a.title,
                    lines: [a.description || `Família: ${a.family ?? a.role}`, `ID: ${a.id} · Caminhos: ${(a.paths ?? []).join(', ') || 'n/d'}`]
                  })}
                >
                  Ficha
                </button>
              </div>
            );
          })}
        </section>

        <aside className="panel">
          <nav className="tabs-nav" aria-label="Painéis de engenharia">
            <button type="button" aria-pressed={sideTab === 'missions'} onClick={() => setSideTab('missions')}>Missões</button>
            <button type="button" aria-pressed={sideTab === 'inbox'} onClick={() => setSideTab('inbox')}>
              Inbox ({snapshot.questions.filter(q => ['open', 'awaiting_delivery'].includes(q.state) && !q.stale).length})
            </button>
            <button type="button" aria-pressed={sideTab === 'academy'} onClick={() => setSideTab('academy')}>Academia</button>
            <button type="button" aria-pressed={sideTab === 'grimoires'} onClick={() => setSideTab('grimoires')}>Grimórios</button>
            <button type="button" aria-pressed={sideTab === 'guardians'} onClick={() => setSideTab('guardians')}>Guardiões</button>
            <button type="button" aria-pressed={sideTab === 'diagnostics'} onClick={() => setSideTab('diagnostics')}>Diagnóstico</button>
          </nav>

          {sideTab === 'missions' && <MissionPanel runs={snapshot.runs} searchQuery={searchQuery} />}
          {sideTab === 'inbox' && (
            <InboxPanel
              project={project}
              token={token}
              demo={demo}
              replayMode={replayCursor !== null}
              questions={snapshot.questions}
              helpRequests={snapshot.helpRequests ?? []}
              onRefresh={async () => { await loadProjectData(project); }}
              onError={setErrorText}
            />
          )}
          {sideTab === 'academy' && (
            <AcademyPanel
              project={project}
              token={token}
              demo={demo}
              replayMode={replayCursor !== null}
              candidates={snapshot.candidates}
              onRefresh={async () => { await loadProjectData(project); }}
              onError={setErrorText}
            />
          )}
          {sideTab === 'grimoires' && (
            <GrimoiresPanel
              results={knowledge.results}
              dossiers={knowledge.dossiers}
              decrees={snapshot.decrees}
              incidents={snapshot.incidents}
              searchQuery={searchQuery}
            />
          )}
          {sideTab === 'guardians' && (
            <GuardiansPanel
              project={project}
              token={token}
              demo={demo}
              checkers={checkers}
              onError={setErrorText}
            />
          )}
          {sideTab === 'diagnostics' && (
            <DiagnosticsPanel project={project} token={token} onError={setErrorText} />
          )}

          <h2 style={{ marginTop: '1rem' }}>Arquivo de Pesquisas ({history.length})</h2>
          <div className="btn-row" style={{ marginBottom: '0.5rem' }}>
            <button
              type="button"
              onClick={async () => {
                try {
                  const more = await dashboardApi.history(project, historyCursor, token);
                  if (more.length) {
                    setHistory(prev => [...prev, ...more]);
                    setHistoryCursor(more.at(-1)!.cursor);
                  }
                } catch (e) {
                  setErrorText(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Carregar mais eventos
            </button>
          </div>
          {history.map(e => (
            <div key={e.cursor} className="entry">
              <div className="entry-head">
                <strong>{e.eventType}</strong>
                <span className="badge">{e.source}</span>
              </div>
              <p className="meta">{e.occurredAt} · {e.runId} · {e.evidenceRefs.join(', ')}</p>
              <details>
                <summary>Detalhes</summary>
                <pre>{JSON.stringify(e.payload, null, 2)}</pre>
              </details>
              <button type="button" onClick={() => enterReplay(e.cursor)}>Reproduzir até este evento</button>
            </div>
          ))}
        </aside>
      </main>

      <footer>MagicArchive · a conexão do serviço não demonstra atividade do agente.</footer>
    </div>
  );
};
