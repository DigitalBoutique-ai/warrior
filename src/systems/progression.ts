export const JOURNEY_ENTRY_ID = '06-cedar-shrine';
export const WATCHTOWER_ID = '07-watchtower-ridge';

const CAMPAIGN_ORDER: readonly string[] = [
  JOURNEY_ENTRY_ID,
  '01-lower-stair',
  '02-cliff-seam',
  '03-drifting-stones',
  WATCHTOWER_ID,
  '04-summit-ridge',
];

export interface LevelRef {
  id: string;
  chapter: number;
  title?: string;
}

const byOrder = (a: LevelRef, b: LevelRef): number => a.chapter - b.chapter || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The continuous Play route, in story order. Fixtures may contain only part of it. */
export function campaignChain(levels: readonly LevelRef[]): LevelRef[] {
  return CAMPAIGN_ORDER.flatMap((id) => levels.find((level) => level.id === id) ?? []);
}

export function campaignNext(levels: readonly LevelRef[], current: LevelRef): LevelRef | null {
  const position = CAMPAIGN_ORDER.indexOf(current.id);
  if (position < 0) return null;
  return campaignChain(levels).find((level) => CAMPAIGN_ORDER.indexOf(level.id) > position) ?? null;
}

/** Prefer the opening journey. A fixture without it starts at its first regular chapter. */
export function entryLevel(levels: readonly LevelRef[]): LevelRef | null {
  return levels.find((l) => l.id === JOURNEY_ENTRY_ID) ?? levels.filter((l) => l.chapter >= 1 && l.id !== WATCHTOWER_ID).sort(byOrder)[0] ?? null;
}

/** The original numbered chapters can still be played in order from chapter select. */
export function nextLevel(levels: readonly LevelRef[], current: LevelRef): LevelRef | null {
  if (current.id === JOURNEY_ENTRY_ID || current.id === WATCHTOWER_ID) return null;
  return levels.filter((l) => l.id !== JOURNEY_ENTRY_ID && l.id !== WATCHTOWER_ID && l.chapter > current.chapter).sort(byOrder)[0] ?? null;
}

/** Every level a player reaches by starting at the entry and finishing each level in turn. */
export function chapterChain(levels: readonly LevelRef[]): LevelRef[] {
  const out: LevelRef[] = [];
  for (let l = entryLevel(levels); l; l = nextLevel(levels, l)) out.push(l);
  return out;
}
