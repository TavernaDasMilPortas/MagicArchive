import type { QuestionProjection, RunProjection } from '../types';

export type MageVisualState =
  | 'idle'
  | 'walking'
  | 'reading'
  | 'writing'
  | 'delivering'
  | 'waiting'
  | 'reviewing'
  | 'error'
  | 'entering'
  | 'retiring';

export function deriveMageVisualState(
  run: RunProjection | undefined,
  questions: QuestionProjection[],
  recentToolName?: string,
  candidateState?: string
): MageVisualState {
  if (candidateState === 'activated') return 'entering';
  if (candidateState === 'retired') return 'retiring';
  if (!run) return 'idle';
  if (run.state === 'failed') return 'error';

  const hasPendingQuestion = questions.some(
    q => q.runId === run.id && q.sessionId === run.sessionId && ['open', 'awaiting_delivery', 'deferred'].includes(q.state)
  );
  if (run.state === 'blocked' || hasPendingQuestion) return 'waiting';

  if (run.state === 'working') {
    const t = (recentToolName ?? '').toLowerCase();
    if (t.includes('buscar') || t.includes('ler') || t.includes('read') || t.includes('search')) return 'reading';
    if (t.includes('review') || t.includes('verificador') || t.includes('check')) return 'reviewing';
    if (t.includes('checkpoint') || t.includes('finish') || t.includes('acknowledge')) return 'delivering';
    return 'writing';
  }
  if (run.state === 'reported_finished') return 'delivering';
  return 'idle';
}

export function animationBobOffset(state: MageVisualState, frame: number, reducedMotion: boolean): number {
  if (reducedMotion || state === 'idle' || state === 'waiting' || state === 'error') return 0;
  return Math.floor(frame / 2) % 2;
}
