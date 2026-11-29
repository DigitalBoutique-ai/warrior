#!/usr/bin/env node
// check:progression — campaign travel and D-014's original chapter-order rule, run under Node with no browser.
// Tests the runtime order (src/systems/progression.ts) on synthetic lists and on levels/ itself.
//
//   npm run check:progression      exit 0 every property holds · 1 a property failed

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { campaignChain, campaignNext, chapterChain, entryLevel, nextLevel, JOURNEY_ENTRY_ID, WATCHTOWER_ID, type LevelRef } from '../src/systems/progression.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const fails: string[] = [];
let checks = 0;
const ok = (name: string, cond: boolean, detail = ''): void => {
  checks++;
  if (!cond) fails.push(`${name}${detail ? `: ${detail}` : ''}`);
};
const ids = (l: readonly LevelRef[]): string => l.map((x) => x.id).join(' > ') || '(none)';
const L = (id: string, chapter: number): LevelRef => ({ id, chapter });

// synthetic: gym + four chapters, listed out of order
const four = [L('03-c', 3), L('00-gym', 0), L('01-a', 1), L('04-d', 4), L('02-b', 2)];
ok('entry skips the gym', entryLevel(four)?.id === '01-a', String(entryLevel(four)?.id));
ok('1 -> 2', nextLevel(four, L('01-a', 1))?.id === '02-b');
ok('3 -> 4', nextLevel(four, L('03-c', 3))?.id === '04-d');
ok('nothing after the last chapter', nextLevel(four, L('04-d', 4)) === null);
ok('the gym leads to chapter 1 (?level=00-gym is a dev route in)', nextLevel(four, L('00-gym', 0))?.id === '01-a');
ok('chain visits every chapter in order', ids(chapterChain(four)) === '01-a > 02-b > 03-c > 04-d', ids(chapterChain(four)));

// a gap in the numbering is not a dead end
const gap = [L('01-a', 1), L('03-c', 3)];
ok('a missing chapter is skipped, not a dead end', nextLevel(gap, L('01-a', 1))?.id === '03-c');

// only the gym: nothing for a player to meet
ok('no chapter >= 1: no entry', entryLevel([L('00-gym', 0)]) === null && chapterChain([L('00-gym', 0)]).length === 0);

// two files on one chapter: total order (ties on id), and the chain shows the loser is unreachable
const dup = [L('01-a', 1), L('01-b', 1), L('02-c', 2)];
ok('duplicate chapter: tie breaks on id', entryLevel(dup)?.id === '01-a');
ok('duplicate chapter: the chain misses one (REACHABLE fails on this)', chapterChain(dup).length === 2, ids(chapterChain(dup)));

const slice = L(JOURNEY_ENTRY_ID, 6);
const withSlice = [...four, slice];
ok('normal Play opens at the courtyard-to-shrine journey', entryLevel(withSlice)?.id === JOURNEY_ENTRY_ID);
ok('Cedar Shrine ends a standalone chapter', nextLevel(withSlice, slice) === null);
ok('the legacy run ends on its own last chapter', nextLevel(withSlice, L('04-d', 4)) === null);

// The shipped campaign intentionally puts Watchtower between Drifting Stones and Summit,
// while Chapter Select preserves the original numbered order and standalone additions.
const real = readdirSync(join(ROOT, 'levels'))
  .filter((f) => /^[0-9].*\.json$/.test(f))
  .map((f) => JSON.parse(readFileSync(join(ROOT, 'levels', f), 'utf8')) as LevelRef)
  .map((l) => L(l.id, l.chapter));
const expectedCampaign = [
  '06-cedar-shrine', '01-lower-stair', '02-cliff-seam', '03-drifting-stones', '07-watchtower-ridge', '04-summit-ridge',
];
const expectedLegacy = ['01-lower-stair', '02-cliff-seam', '03-drifting-stones', '04-summit-ridge', '05-courtyard'];
const campaign = campaignChain([...real].reverse());
const legacy = chapterChain(real.filter(({ id }) => id !== JOURNEY_ENTRY_ID));
ok('levels/: the whole campaign follows the intended narrative order',
  ids(campaign) === expectedCampaign.join(' > '), ids(campaign));
ok('levels/: normal Play begins the campaign at its first area', entryLevel(real)?.id === expectedCampaign[0]);
for (const [i, id] of expectedCampaign.entries()) {
  const level = real.find((l) => l.id === id);
  const want = expectedCampaign[i + 1] ?? null;
  const next = level ? campaignNext(real, level)?.id ?? null : null;
  ok(want ? `campaign handoff ${id} -> ${want}` : `campaign ends at ${id}`, !!level && next === want, `next: ${next}`);
}
ok('levels/: the original chapter-select order is unchanged', ids(legacy) === expectedLegacy.join(' > '), ids(legacy));
const watchtower = real.find((l) => l.id === WATCHTOWER_ID);
ok('Watchtower ends when played as a standalone chapter', !!watchtower && nextLevel(real, watchtower) === null);
const historicalCourtyard = real.find((l) => l.id === '05-courtyard');
ok('the historical courtyard ends the legacy run and is not a campaign area', !!historicalCourtyard &&
  nextLevel(real, historicalCourtyard) === null && campaignNext(real, historicalCourtyard) === null);
const missed = real.filter((l) => l.chapter >= 1 && ![...campaign, ...legacy].some((c) => c.id === l.id));
ok('levels/: the campaign and original chapters cover every playable level', missed.length === 0, `unreachable: ${ids(missed)}`);

console.log(`levels/ campaign: ${ids(campaign)}; original chapters: ${ids(legacy)}`);
if (fails.length) {
  for (const f of fails) console.log(`FAIL  ${f}`);
  console.log(`PROGRESSION FAIL  ${fails.length}/${checks}`);
  process.exit(1);
}
console.log(`PROGRESSION PASS  ${checks}/${checks}`);
