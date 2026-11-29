// The opening route is a complete courtyard-to-shrine run. The original chapters
// stay available through chapter select and retain their own progression.
export const JOURNEY_ENTRY_ID = '06-cedar-shrine';

export interface LevelRef {
  id: string;
  chapter: number;
}

const byOrder = (a: LevelRef, b: LevelRef): number => a.chapter - b.chapter || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Prefer the opening journey. A fixture without it starts at its first regular chapter. */
export function entryLevel(levels: readonly LevelRef[]): LevelRef | null {
  return levels.find((l) => l.id === JOURNEY_ENTRY_ID) ?? [...levels].filter((l) => l.chapter >= 1).sort(byOrder)[0] ?? null;
}

/** The journey has one finish. The older numbered chapters can still be played in order. */
export function nextLevel(levels: readonly LevelRef[], current: LevelRef): LevelRef | null {
  if (current.id === JOURNEY_ENTRY_ID) return null;
  return [...levels].filter((l) => l.id !== JOURNEY_ENTRY_ID && l.chapter > current.chapter).sort(byOrder)[0] ?? null;
}

/** Every level a player reaches by starting at the entry and finishing each level in turn. */
export function chapterChain(levels: readonly LevelRef[]): LevelRef[] {
  const out: LevelRef[] = [];
  for (let l = entryLevel(levels); l; l = nextLevel(levels, l)) out.push(l);
  return out;
}
