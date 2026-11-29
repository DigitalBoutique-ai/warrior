// ambient-motion (B-15, SPEC §7 NOT row 18, Q2a; D-032/D-034): only gameplay movers and Cedar's
// designated courtyard flock can translate. The flock's attacker is independent of patroller cues.
//
// Every level in levels/ is loaded and left to run with no input for 10 s of world time. Every visible
// renderable is sampled once a second (window.__HARNESS__.translators()). An object whose world position
// moves, with no `userData.translates` tag on it or an ancestor, is ambient motion: an error.
//
// Tags, and where they are set: `enemy` (the level's swordsmen, src/main.ts: D-023), `player` (the player mesh and the landing mark, src/main.ts),
// `hazard` (hazard volumes and the patroller's crow cue, src/loaders/level.ts), `flock` (Cedar courtyard
// birds, including its swooping hazard), and `platform` (moving platforms, level.ts). Platforms are not in
// Q2a's sentence. They are allowed because `platform` is one
// of the eight moves Q2 closed, so a moving platform is the move's affordance, not ambience. That reading
// is OQ-054's, and the approver may override it.
//
// Rotation in place is allowed (Q2a: a perched crow's head-turn), so only translation is measured.
//
// Known limits:
//   - Motion done in a vertex shader or via a texture offset never moves an Object3D, so it is not seen.
//   - A tag is trusted. Tagging an ambient prop `hazard` would pass, but the tag can only come from code
//     a reviewer reads.
//   - 10 s idle at spawn: something that moves only when the player is near, or only after 10 s, is not
//     seen. The nav stages cover the route but do not sample this.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JOURNEY_ENTRY_ID } from '../../src/systems/progression.ts';
import { Stage, guard, openGame, type Ctx, type StageResult } from './lib.ts';
import { checkCrowAttacks, checkCrowWarning } from './crow-attacks.ts';

const SAMPLES = 10, TICKS_PER_SAMPLE = 60, EPS = 1e-4; // 10 s at 60 Hz; EPS: float noise in getWorldPosition, far below any visible motion

export async function ambientMotion(ctx: Omit<Ctx, 'levelId' | 'level' | 'segments'>): Promise<StageResult> {
  const st = new Stage('ambient-motion');
  return guard(st, async () => {
    const files = readdirSync(join(ctx.root, 'levels')).filter((f) => /^[0-9].*\.json$/.test(f)).sort();
    let taggedMovers = 0;
    for (const f of files) {
      const level = JSON.parse(readFileSync(join(ctx.root, 'levels', f), 'utf8'));
      const levelCtx = { ...ctx, levelId: level.id, level, segments: (level.checkpoints?.length ?? 0) + 1 } as Ctx;
      const g = await openGame(levelCtx);
      try {
        const first = await g.page.evaluate(() => { window.__HARNESS__!.setInput(null); return window.__HARNESS__!.translators(); });
        const max = new Map<string, number>();
        const cueModes = new Map<number, Set<boolean>>();
        let hasHunter = false;
        for (let k = 0; k < SAMPLES; k++) {
          const { now, cues, hunter } = await g.page.evaluate((n) => {
            const h = window.__HARNESS__!;
            const s = h.advance(n, 0);
            return { now: h.translators(), cues: s.crows, hunter: s.crowSwoop !== null };
          }, TICKS_PER_SAMPLE);
          hasHunter ||= hunter;
          for (const cue of cues) {
            const modes = cueModes.get(cue.index) ?? new Set<boolean>();
            modes.add(cue.airborne);
            cueModes.set(cue.index, modes);
          }
          const by = new Map(now.map((o) => [o.id, o]));
          for (const o of first) {
            const p = by.get(o.id);
            if (!p) continue;
            const d = Math.hypot(p.pos[0] - o.pos[0], p.pos[1] - o.pos[1], p.pos[2] - o.pos[2]);
            max.set(o.id, Math.max(max.get(o.id) ?? 0, d));
          }
        }
        const moved = first.filter((o) => (max.get(o.id) ?? 0) > EPS);
        const ambient = moved.filter((o) => !o.tag || (o.tag === 'flock' && level.id !== JOURNEY_ENTRY_ID));
        if (level.id === JOURNEY_ENTRY_ID) {
          const birds = new Set(moved.flatMap((o) => o.tag === 'flock' ? o.name.match(/\/scenic-crow-\d+(?=\/)/) ?? [] : []));
          st.check('the courtyard flock flies in the real game', birds.size === 3, `${birds.size} distinct visible birds changed position`);
          st.check('the courtyard attacker uses its own state, separate from timing cues', hasHunter && cueModes.size === 0);
        } else {
          st.check(`${level.id} has no courtyard attack bird`, !hasHunter);
        }
        if (level.id === '03-drifting-stones') {
          st.check('Drifting Stones keeps its independent perched-to-airborne timing cue', !hasHunter &&
            cueModes.size === 1 && [...cueModes.values()].every((modes) => modes.size === 2),
          `${cueModes.size} cue(s), states ${[...cueModes.values()].map((modes) => [...modes].join('/')).join(', ')}`);
        }
        taggedMovers += moved.length - ambient.length;
        st.check(
          `${level.id}: only designated gameplay actors and the courtyard flock translate`,
          ambient.length === 0,
          ambient.length
            ? ambient.slice(0, 4).map((o) => `${o.name} moved ${max.get(o.id)!.toFixed(3)} u`).join('; ')
            : `${first.length} renderables, ${moved.length} moved, all tagged (${[...new Set(moved.map((o) => o.tag))].join(', ') || 'none'})`,
        );
        st.check(`${level.id}: zero console errors`, g.errors.length === 0, g.errors.slice(0, 3).join(' | ') || 'none');
      } finally {
        await g.close();
      }
      if (level.id === JOURNEY_ENTRY_ID) {
        await checkCrowAttacks(levelCtx, st);
        await checkCrowWarning(levelCtx, st);
      }
    }
    // a stage that never sees anything move proves nothing: the gym's platforms and patrollers must register
    st.check('the sampler sees motion at all (tagged movers > 0 across levels)', taggedMovers > 0, `${taggedMovers} tagged movers`);
  });
}
