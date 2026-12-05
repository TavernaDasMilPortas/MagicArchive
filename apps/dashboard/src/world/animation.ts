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

export function activeHighlightColor(state: MageVisualState, roleOrFamily?: string): string | null {
  if (state === 'idle' || state === 'retiring') return null;
  if (state === 'error') return '#ff6b7a';
  if (state === 'waiting') return '#f2b857';
  const key = (roleOrFamily ?? '').toLowerCase();
  if (key.includes('coord') || key.includes('archmage') || key.includes('rainha')) return '#c9a6ff';
  if (key.includes('build') || key.includes('artific') || key.includes('construtora') || key.includes('specialist')) return '#6be3b4';
  if (key.includes('check') || key.includes('guard') || key.includes('combat') || key.includes('sentinela')) return '#6dc3ff';
  if (key.includes('disc') || key.includes('council') || key.includes('mestra')) return '#f0c674';
  if (key.includes('report') || key.includes('herald') || key.includes('relator') || key.includes('scribe') || key.includes('escriv') || key.includes('walkthrough') || key.includes('gdd') || key.includes('chronic') || key.includes('carto')) return '#ff9ec7';
  return '#b6a1ee';
}

export function glowPulseAlpha(frame: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0.85;
  return 0.55 + 0.45 * Math.abs(Math.sin(frame * 0.65));
}
