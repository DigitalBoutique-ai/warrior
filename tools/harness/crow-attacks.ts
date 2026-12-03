// The Cedar opening's attack bird, driven through the runtime's fixed input
// ticks. Compare the same first attack against a standing warrior and two dodges.
import type { Page } from '@playwright/test';
import { INPUT_CONFIG } from '../../src/engine/input.ts';
import { CROW_SWOOP } from '../../src/systems/crow-swoop.ts';
import { FIXED_HZ, NEUTRAL, VIEWPORT, fmt, hdist, openGame, type Ctx, type Snapshot, type Stage, type Vec3 } from './lib.ts';
import { NAV_CONFIG, walk } from './nav.ts';

const WINDOW_TICKS = 10 * FIXED_HZ;
// Enough to leave the locked attack lane while remaining on the empty spawn side of the courtyard.
const SIDESTEP_DISTANCE = 1.65;

type Defense = 'stand' | 'kneel' | 'sidestep';
type Contact = {
  before: Snapshot;
  impact: Snapshot;
  diveStart: Snapshot | null;
  lowestY: number | null;
  visualDiveY: number | null;
  visualContactY: number | null;
  locked: boolean;
  blockedSlash: boolean;
  recoveredSlash: boolean;
};

async function firstWarning(page: Page): Promise<Snapshot> {
  return page.evaluate(({ neutral, limit }) => {
    const h = window.__HARNESS__!;
    let s = h.snapshot();
    for (let i = 0; i < limit && s.state === 'play' && s.crowSwoop?.phase !== 'warning'; i++) s = h.step(neutral, false);
    return s;
  }, { neutral: NEUTRAL, limit: WINDOW_TICKS });
}

async function firstContact(page: Page, defense: Defense, start: Vec3): Promise<Contact> {
  const key = defense === 'kneel' ? INPUT_CONFIG.bindings.kneel[0]!
    : defense === 'sidestep' ? INPUT_CONFIG.bindings.right[0]! : null;
  if (key) await page.keyboard.down(key);
  try {
    return await page.evaluate(({ defense, neutral, limit, start, stepDistance }) => {
      const h = window.__HARNESS__!;
      let s = h.snapshot();
      let before = s, diveStart: Snapshot | null = null;
      let lowestY: number | null = null, locked = true;
      let visualDiveY: number | null = null;
      const target = s.crowSwoop?.target;
      const body = `/scenic-crow-${s.crowSwoop?.bird}/body`;
      const renderedHeight = (): number | null => {
        h.redraw();
        return h.translators().find((obj) => obj.tag === 'flock' && obj.name.endsWith(body))?.pos[1] ?? null;
      };
      for (let i = 0; i < limit && s.state === 'play' && !s.crowSwoop?.result; i++) {
        before = s;
        // Sword taps keep a real slash active during the dive without moving the warrior.
        const stand = { ...neutral, slash: s.crowSwoop?.phase === 'dive' && i % 2 === 0 };
        const moved = Math.hypot(s.feet[0] - start[0], s.feet[2] - start[2]);
        const frame = defense === 'stand' ? stand : defense === 'sidestep' && moved >= stepDistance ? neutral : null;
        s = h.step(frame, false);
        if (s.crowSwoop?.phase === 'dive' && !diveStart) {
          diveStart = s;
          if (defense === 'stand') visualDiveY = renderedHeight();
        }
        const y = s.crowSwoop?.position?.[1];
        if (y !== undefined) lowestY = lowestY === null ? y : Math.min(lowestY, y);
        if (!s.crowSwoop?.result) locked &&= Boolean(target &&
          s.crowSwoop?.target?.every((v, j) => v === target[j]));
      }
      const impact = s;
      const visualContactY = defense === 'stand' ? renderedHeight() : null;
      let blockedSlash = false, recoveredSlash = false;
      if (defense === 'stand' && s.crowSwoop?.stumble && s.state === 'play') {
        h.step(neutral, false);
        s = h.step({ ...neutral, slash: true }, false);
        blockedSlash = Boolean(s.crowSwoop?.stumble && s.slashes === impact.slashes && s.slash === null);
        for (let i = 0; i < limit && s.crowSwoop?.stumble && s.state === 'play'; i++) s = h.step(neutral, false);
        s = h.step({ ...neutral, slash: true }, false);
        recoveredSlash = s.state === 'play' && s.slashes === impact.slashes + 1 && s.slash !== null;
      }
      return { before, impact, diveStart, lowestY, visualDiveY, visualContactY, locked, blockedSlash, recoveredSlash };
    }, { defense, neutral: NEUTRAL, limit: WINDOW_TICKS, start, stepDistance: SIDESTEP_DISTANCE });
  } finally {
    if (key) await page.keyboard.up(key);
  }
}

export async function checkCrowAttacks(ctx: Ctx, st: Stage): Promise<void> {
  for (const defense of ['stand', 'kneel', 'sidestep'] as const) {
    const game = await openGame(ctx);
    try {
      const warning = await firstWarning(game.page);
      const crow = warning.crowSwoop;
      const target = crow?.target;
      if (!st.check(`a crow locks onto the stationary warrior before the ${defense} trial`,
        crow?.phase === 'warning' && crow.bird !== null && !!target && warning.grounded && warning.deaths === 0 &&
        hdist(warning.feet, target) < 0.05,
        `tick ${warning.tick}, ${crow?.phase ?? 'no hunter'}, feet ${fmt(warning.feet)}, target ${target ? fmt(target) : 'none'}`)) continue;
      const contact = await firstContact(game.page, defense, warning.feet);
      const { before, impact, diveStart, lowestY, visualDiveY, visualContactY } = contact;
      const outcome = impact.crowSwoop;
      const moved = hdist(impact.feet, warning.feet);
      const alive = impact.state === 'play' && impact.deaths === 0 && impact.grounded;
      const detail = `${outcome?.result ?? 'no contact'} on tick ${impact.tick}, ${moved.toFixed(2)}m from warning, stumble ${outcome?.stumble ?? 0} ticks`;
      if (defense === 'stand') {
        const warningTicks = (diveStart?.tick ?? warning.tick) - warning.tick;
        const diveHeight = diveStart?.crowSwoop?.position?.[1];
        const expectedTicks = Math.round(CROW_SWOOP.warningSec * FIXED_HZ);
        st.check('a warning gives time to react, then the crow visibly descends toward the locked point',
          Math.abs(warningTicks - expectedTicks) <= 1 && impact.tick > (diveStart?.tick ?? Infinity) && contact.locked &&
          diveHeight !== undefined && lowestY !== null && diveHeight - lowestY >= 1 &&
          visualDiveY !== null && visualContactY !== null && visualDiveY - visualContactY >= 1,
          `${warningTicks} warning ticks, simulation altitude ${diveHeight?.toFixed(2) ?? '?'}m → ${lowestY?.toFixed(2) ?? '?'}m, rendered bird ${visualDiveY?.toFixed(2) ?? '?'}m → ${visualContactY?.toFixed(2) ?? '?'}m`);
        st.check('a swoop hits a standing warrior and interrupts a real sword slash without causing a death',
          alive && moved < 0.05 && outcome?.result === 'hit' && outcome.stumble > 0 &&
          before.slash !== null && impact.slash === null,
          `${detail}, slash before ${before.slash}, after ${impact.slash}`);
        st.check('stumbling briefly blocks another sword slash and then restores control',
          contact.blockedSlash && contact.recoveredSlash,
          `blocked during stumble ${contact.blockedSlash}, recovered ${contact.recoveredSlash}`);
      } else if (defense === 'kneel') {
        st.check('holding the Kneel key dodges the swoop at the locked point',
          alive && moved < 0.05 && impact.kneeling && contact.locked && outcome?.result === 'dodged' && outcome.stumble === 0,
          detail);
      } else {
        st.check('sidestepping after lock-on dodges the swoop while standing',
          alive && !impact.kneeling && moved >= SIDESTEP_DISTANCE && contact.locked && outcome?.result === 'dodged' && outcome.stumble === 0,
          detail);
      }
      st.check(`the crow ${defense} trial has no browser errors`, game.errors.length === 0, game.errors.slice(0, 3).join(' | ') || 'none');
    } finally {
      await game.close();
    }
  }

  const cleared = await openGame(ctx);
  try {
    const run = await walk(ctx, cleared.page, {
      startIndex: 1,
      untilCheckpoint: 0,
      tickLimit: Math.round(ctx.segments * NAV_CONFIG.segmentBudgetSec * NAV_CONFIG.stallMultiplier * FIXED_HZ),
      quiet: true,
    });
    if (!st.check('the warrior can clear the courtyard normally with the crow present',
      !run.failure && run.snap.checkpoints.includes(0) && run.snap.gate === 1 && run.snap.deaths === 0 &&
      run.snap.enemies.length > 0 && run.snap.enemies.every((foe) => foe.mode === 'fallen'), run.failure ?? `${run.ticks} ticks to the first bridge`)) return;
    const returned = await cleared.page.evaluate(({ spawn, neutral, limit }) => {
      const h = window.__HARNESS__!;
      // Return to the same valid target position without resurrecting the guards.
      h.teleportPlayer(spawn.pos, spawn.facing);
      let s = h.snapshot();
      const phases = new Set<string>();
      for (let i = 0; i < limit; i++) {
        s = h.step(neutral, false);
        phases.add(s.crowSwoop?.phase ?? '(missing)');
      }
      return { phases: [...phases], s };
    }, { spawn: ctx.level.spawn, neutral: NEUTRAL, limit: WINDOW_TICKS });
    st.check('the crow stops attacking once the courtyard gate is clear',
      returned.phases.length === 1 && returned.phases[0] === 'quiet' && returned.s.gate === 1 &&
      returned.s.state === 'play' && returned.s.deaths === 0,
      `${WINDOW_TICKS / FIXED_HZ}s back at the courtyard spawn, phases ${returned.phases.join(', ')}, gate ${returned.s.gate}`);
    st.check('the cleared courtyard trial has no browser errors', cleared.errors.length === 0,
      cleared.errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await cleared.close();
  }
}

/** The live shell must show the warning. The deterministic page deliberately has no journey HUD. */
export async function checkCrowWarning(ctx: Ctx, st: Stage): Promise<void> {
  const page = await ctx.browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  try {
    await page.goto(`${ctx.baseUrl}/?touchprobe=1`);
    await page.waitForFunction(() => document.documentElement.dataset['shell'] === 'ready', null, { timeout: 20000 });
    await page.click('#title-play');
    const warning = await page.waitForFunction(() => {
      const state = window.__TOUCH_PROBE__?.snapshot();
      const heading = document.querySelector('#journey-hud strong')?.textContent ?? '';
      const line = document.querySelector('#journey-hud p');
      const text = line?.textContent ?? '';
      return state?.crowSwoop?.phase === 'warning' && line?.getClientRects().length &&
        /\bcrow\b/i.test(heading) && /\bkneel\b/i.test(text) ? { tick: state.tick, text: `${heading}. ${text}` } : null;
    }, null, { timeout: 20000 }).then((handle) => handle.jsonValue()).catch(() => null);
    st.check('the live courtyard names the Kneel response before the dive begins',
      Boolean(warning), warning ? `tick ${warning.tick}: ${warning.text}` : 'no visible crow warning before a dive within 20s of Play');
    st.check('the live crow warning has no browser errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await page.close();
  }
}
