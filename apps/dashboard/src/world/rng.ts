export function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deriveSubSeed(worldSeed: number, ...parts: Array<string | number>): number {
  return hashSeed(`${worldSeed}:${parts.join(':')}`);
}

export function pickDeterministic<T>(rng: () => number, items: readonly T[]): T {
  if (!items.length) throw new Error('Cannot pick from empty array');
  return items[Math.floor(rng() * items.length) % items.length];
}
