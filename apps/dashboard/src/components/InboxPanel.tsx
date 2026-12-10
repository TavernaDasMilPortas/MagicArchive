import React, { useState } from 'react';
import type { HelpRequestProjection, QuestionProjection } from '../types';
import { dashboardApi } from '../api';

interface InboxPanelProps {
  project: string;
  token: string;
  demo: boolean;
  replayMode: boolean;
  questions: QuestionProjection[];
  helpRequests: HelpRequestProjection[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export const InboxPanel: React.FC<InboxPanelProps> = ({
  project,
  token,
  demo,
  replayMode,
  questions,
  helpRequests,
  onRefresh,
  onError
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'awaiting_delivery' | 'acknowledged'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const readOnly = demo || replayMode;

  const sortedQuestions = [...questions]
    .filter(q => {
      if (filter === 'pending') return ['open', 'deferred', 'awaiting_delivery'].includes(q.state);
      if (filter === 'awaiting_delivery') return q.state === 'awaiting_delivery';
      if (filter === 'acknowledged') return q.state === 'acknowledged';
      return true;
    })
    .sort((a, b) => Number(b.blocking ?? false) - Number(a.blocking ?? false));

  const actQuestion = async (eventType: string, q: QuestionProjection, field: 'answer' | 'reason') => {
    try {
      const val = window.prompt(
        eventType === 'question.answered'
          ? 'Resposta para o mago'
          : eventType === 'question.deferred'
          ? 'Motivo para adiar'
          : 'Motivo para arquivar/fechar'
      );
      if (!val?.trim()) return;
      await dashboardApi.decision(project, token, {
        eventType,
        payload: { questionId: q.questionId, [field]: val }
      });
      await onRefresh();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  const copyFallback = async (q: QuestionProjection) => {
    const text = [
      `[MagicArchive Resposta]`,
      `questionId: ${q.questionId}`,
      `runId: ${q.runId}`,
      `planVersion: ${q.planVersion ?? 1}`,
      `answerEventId: ${q.answerEventId ?? 'n/d'}`,
      `resposta: ${q.answer ?? '(pendente)'}`
    ].join(' | ');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(q.questionId);
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      window.prompt('Copie manualmente para colar na conversa do Antigravity:', text);
    }
  };

  const unreadCount = questions.filter(q => ['open', 'awaiting_delivery'].includes(q.state) && !q.stale).length;

  return (
    <div>
      <div className="entry-head" style={{ marginBottom: '0.5rem' }}>
        <span className="badge warn">Pendências: {unreadCount}</span>
        <select aria-label="Filtrar correspondência" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="all">Todas ({questions.length})</option>
          <option value="pending">Pendentes</option>
          <option value="awaiting_delivery">Aguardando entrega</option>
          <option value="acknowledged">Reconhecidas</option>
        </select>
      </div>

      {!sortedQuestions.length && <div className="entry"><p className="meta">Nenhuma correspondência neste filtro.</p></div>}

      {sortedQuestions.map(q => (
        <div key={q.questionId} className="entry">
          <div className="entry-head">
            <strong>{q.context ?? q.questionId}</strong>
            <span className={`badge ${q.stale ? 'err' : q.state === 'open' ? 'warn' : q.state === 'acknowledged' ? 'ok' : ''}`}>
              {q.state === 'awaiting_delivery'
                ? 'aguardando entrega'
                : q.state === 'acknowledged'
                ? 'recebido, aguardando continuação'
                : q.state}
              {q.stale ? ' · desatualizada' : ''}
            </span>
          </div>
          <p className="meta">
            Run {q.runId} · plano v{q.planVersion ?? '?'} · {q.blocking ? 'Bloqueante' : 'Consultiva'}
            {q.recommendation ? ` · Recomendação: ${q.recommendation}` : ''}
          </p>
          {q.answer && <p>Resposta: <strong>{q.answer}</strong></p>}
          <div className="btn-row">
            {!readOnly && ['open', 'deferred'].includes(q.state) && !q.stale && (
              <button type="button" onClick={() => actQuestion('question.answered', q, 'answer')}>Responder</button>
            )}
            {!readOnly && q.state === 'open' && !q.stale && (
              <button type="button" onClick={() => actQuestion('question.deferred', q, 'reason')}>Adiar</button>
            )}
            {!readOnly && ['open', 'deferred', 'awaiting_delivery'].includes(q.state) && (
              <button type="button" onClick={() => actQuestion('question.dismissed', q, 'reason')}>Arquivar</button>
            )}
            {q.answer && (
              <button type="button" onClick={() => copyFallback(q)}>
                {copiedId === q.questionId ? 'Copiado!' : 'Copiar mensagem para Antigravity'}
              </button>
            )}
          </div>
        </div>
      ))}

      {helpRequests.length > 0 && (
        <>
          <h3 style={{ fontSize: '0.95rem', color: 'var(--accent-gold)', marginTop: '0.9rem' }}>
            Relatos de ajuda legados ({helpRequests.length})
          </h3>
          {helpRequests.map(h => (
            <div key={h.helpId} className="entry">
              <div className="entry-head">
                <strong>{h.problem}</strong>
                <span className="badge">{h.requestType} · {h.state}</span>
              </div>
              <p className="meta">Especialista sugerido: {h.suggestedSpecialist ?? 'n/d'} · Risco: {h.risk ?? 'medium'}</p>
              {h.opinions.map((op, i) => (
                <p key={i} className="meta">Parecer relatado ({op.author}): {op.recommendation}{op.divergence ? ` · Divergência: ${op.divergence}` : ''}</p>
              ))}
              {h.resolution && (
                <p className="meta"><strong>Resolução relatada ({h.resolution.author}):</strong> {h.resolution.decision} — {h.resolution.reason}</p>
              )}
              {!readOnly && h.state !== 'resolved' && (
                <div className="btn-row">
                  <button
                    type="button"
                    onClick={async () => {
                      const decision = window.prompt('Decisão final do Conselho (ex.: aprovar_abordagem, recusar)');
                      if (!decision?.trim()) return;
                      const reason = window.prompt('Motivo da decisão');
                      if (!reason?.trim()) return;
                      try {
                        await dashboardApi.helpResolve(project, token, { helpId: h.helpId, decision, reason });
                        await onRefresh();
                      } catch (e) {
                        onError(e instanceof Error ? e.message : String(e));
                      }
                    }}
                  >
                    Registrar Decisão do Conselho
                  </button>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
};
