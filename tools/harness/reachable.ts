// reachable (D-014) — the only stage that runs as a PLAYER rather than as the harness.
//
// Every other stage opens /?harness=1&level=<id>, so it can reach any level whatever the game's own
// front door does. That is how chapter 1 merged reachable by the bot and by nobody else: ?level= was
// honoured only in harness mode and the default was the gym. This stage asks the missing question,
// "can a person who loads the game with no query string reach the opening and finish the campaign?"
//
//   1. PRODUCTION bundle (dist/, its own preview server), the bare URL, no query string at all:
//      the title screen (D-022) -> Enter -> which level loaded (body[data-level], set on install, never rendered).
//      It must be the campaign opening at Cedar Shrine.
//      D-022 put the title screen at this door, so this step is also where it is held to its brief: the
//      painting, the two buttons and the two credit lines are shown, nothing sets the name again in HTML,
//      Enter passes it, a press made before the game is ready is not lost, and a page with a test or tool
//      parameter has none of it. The wait is on <html data-shell="ready">, which the game sets when the
//      title can start it: the painting is in the page long before that, so its being there proves nothing.
//      Sound is held here too, by what the page DOES (nobody running this can hear it): no audio context and
//      no audio file before the Play press; after it a context that runs, the music started as a loop, and a
//      jump that starts the jump's sound; the mute key writes the one cookie; a hidden tab suspends the
//      context; and a bare page never opens a context or fetches a sound.
//   2. FINISH the campaign with deterministic input and the game's own automatic handoffs. Check the
//      entire order, the arrival and departures of the two branch levels, and the one final results screen.
//   3. Check the alternate routes and finish the original chapter-select run with Enter after each
//      result, preserving D-014's older progression checks.

import { spawn, type ChildProcess } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIXED_HZ, Stage, VIEWPORT, fmt, guard, hdist, openGame, wp, type Ctx, type StageResult } from './lib.ts';
import { campaignChain, chapterChain, entryLevel as entryOf, JOURNEY_ENTRY_ID, WATCHTOWER_ID, type LevelRef } from '../../src/systems/progression.ts';
import { paths as journeyPaths } from '../levelgen/cedar-shrine-06.mjs';
import { paths as ridgePaths } from '../levelgen/watchtower-ridge-07.mjs';
import { NAV_CONFIG, walk, type WalkResult } from './nav.ts';
import type { Page } from '@playwright/test';
import { chaptersFit, keepZone, titleFit } from './title-fit.ts';
import { INPUT_CONFIG } from '../../src/engine/input.ts';
import { keyName } from '../../src/ui/howto.ts';

const PROD_PORT = 4318; // beside preflight's 4317 (dist-harness)

/** Runs in the page before any of its scripts: counts audio contexts opened, sounds decoded and buffer sources started. */
const AUDIO_PROBE = `(() => {
  const probe = (window.__audioProbe = { contexts: 0, ctx: null, decoded: [], starts: [] });
  const Real = window.AudioContext;
  if (!Real) return;
  window.AudioContext = class extends Real { constructor(...a) { super(...a); probe.contexts++; probe.ctx = this; } };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (...a) {
    const p = decode.apply(this, a);
    p.then((b) => probe.decoded.push(Math.round(b.duration * 100) / 100), () => {});
    return p;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    probe.starts.push({ seconds: this.buffer ? Math.round(this.buffer.duration * 100) / 100 : -1, loop: this.loop, rate: this.playbackRate.value });
    return start.apply(this, a);
  };
})()`;
interface AudioProbe { contexts: number; ctx: AudioContext | null; decoded: number[]; starts: { seconds: number; loop: boolean; rate: number }[] }
declare global { interface Window { __audioProbe?: AudioProbe; __pad?: { on: boolean; down: number[] }; __lock?: { exits: number; held: boolean } } }

/** Runs in the page before any of its scripts: a standard-layout gamepad the test holds buttons down on. No real pad is involved (B-57). */
const PAD_FAKE = `(() => {
  const pad = (window.__pad = { on: false, down: [] });
  const buttons = Array.from({ length: 17 }, (_, i) => ({ get pressed() { return pad.down.includes(i); }, get value() { return pad.down.includes(i) ? 1 : 0; } }));
  navigator.getGamepads = () => (pad.on ? [{ connected: true, mapping: 'standard', id: 'faked', index: 0, axes: [0, 0, 0, 0], buttons }] : []);
})()`;

/** Runs in the page before any of its scripts: no WebGL, so the game's boot fails where a player's old machine would fail it. */
const NO_WEBGL = `(() => {
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/i.test(String(type)) ? null : real.call(this, type, ...rest); };
})()`;

/** D-022: what the title screen must show (the brief's own words), and the parameters that must leave a page bare. D-025 adds Chapters. */
const TITLE = {
  name: 'Karasu: Flight of the Exile',
  buttons: ['Play', 'How to play', 'Chapters'],
  credits: ['Designed by Tim de Vallée', 'Dedicated to Remi'],
  bare: ['harness=1', 'playtest=1', 'replay=1', 'instrument=on', 'level=01-lower-stair'],
};

function levelRefs(root: string): LevelRef[] {
  return readdirSync(join(root, 'levels'))
    .filter((f) => /^[0-9].*\.json$/.test(f))
    .map((f) => JSON.parse(readFileSync(join(root, 'levels', f), 'utf8')) as LevelRef)
    .map((l) => ({ id: l.id, chapter: l.chapter }));
}

const originalChapters = (refs: readonly LevelRef[]): LevelRef[] =>
  chapterChain(refs.filter(({ id }) => id !== JOURNEY_ENTRY_ID && id !== WATCHTOWER_ID));

/** The level a player must meet first: the journey when present, otherwise the first numbered chapter. */
export function entryLevel(root: string): LevelRef | null {
  return entryOf(levelRefs(root));
}

function serveProduction(root: string): Promise<{ url: string; proc: ChildProcess }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(join(root, 'node_modules/.bin/vite'), ['preview', '--outDir', 'dist', '--host', '127.0.0.1', '--port', String(PROD_PORT), '--strictPort'], { cwd: root });
    let buf = '';
    const t = setTimeout(() => reject(new Error(`production preview not ready after 20s: ${buf}`)), 20000);
    const on = (d: Buffer): void => {
      buf += d.toString();
      if (buf.includes(String(PROD_PORT))) {
        clearTimeout(t);
        resolve({ url: `http://127.0.0.1:${PROD_PORT}`, proc });
      }
    };
    proc.stdout.on('data', on);
    proc.stderr.on('data', on);
    proc.on('exit', (c) => reject(new Error(`production preview exited (${c}): ${buf}`)));
  });
}

export async function reachable(ctx: Omit<Ctx, 'levelId' | 'level' | 'segments'>): Promise<StageResult> {
  const st = new Stage('reachable');
  return guard(st, async () => {
    const want = entryLevel(ctx.root);
    if (!st.check('an entry chapter exists', !!want, want ? `${want.id} (chapter ${want.chapter})` : 'no level with chapter >= 1 in levels/')) return;

    // 1. as a player: production bundle, bare URL
    const prod = await serveProduction(ctx.root);
    try {
      // The pinned harness viewport, as every other stage's page. A level load is ~25 async hops and each one
      // queues behind a rendered frame, so on SwiftShader the load time is 25 x the frame time: at Playwright's
      // default 1280x720 that overran this wait on a CI runner (MEASUREMENTS "D-020 production load").
      const page = await ctx.browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
      await page.addInitScript(AUDIO_PROBE);
      const sounds: string[] = [];
      page.on('request', (r) => { if (/\.(mp3|m4a|ogg|wav)(\?|$)/.test(r.url())) sounds.push(r.url().split('/').pop() ?? ''); });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); // showError logs, it does not throw
      await page.goto(`${prod.url}/`);
      const ready = await page.waitForFunction(() => document.documentElement.dataset['shell'] === 'ready', null, { timeout: 20000 }).then(() => true).catch(() => false);
      const seen = await page.evaluate(() => {
        const t = document.getElementById('title');
        const art = t?.querySelector('img');
        const shown = (e: Element | null | undefined): boolean => !!e && (e as HTMLElement).getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
        return {
          title: document.title,
          description: document.querySelector('meta[name="description"]')?.getAttribute('content') ?? null,
          shown: shown(t),
          art: art ? `${art.naturalWidth}x${art.naturalHeight} ${art.currentSrc.split('/').pop() ?? ''}` : 'no image',
          buttons: [...(t?.querySelectorAll('button') ?? [])].filter((b) => shown(b)).map((b) => b.textContent ?? ''),
          credits: [...(t?.querySelectorAll('.credits span') ?? [])].filter((c) => shown(c)).map((c) => c.textContent ?? ''),
          headings: [...(t?.querySelectorAll('h1, h2, h3') ?? [])].length,
          text: (t as HTMLElement | null)?.innerText ?? '',
        };
      }).catch(() => null);
      st.check('bare URL shows the title screen, and the game is ready behind it', ready && !!seen?.shown, ready ? `title ${seen?.shown ? 'shown' : 'NOT shown'}; art ${seen?.art}` : 'the game never marked the shell ready (20 s)');
      st.check('page title and description are the game\'s name', seen?.title === TITLE.name && seen?.description === TITLE.name, `title ${JSON.stringify(seen?.title)}, description ${JSON.stringify(seen?.description)}`);
      st.check('the title painting is drawn (1376x768)', /^1376x768 /.test(seen?.art ?? ''), seen?.art ?? 'no page');
      st.check('the title has Play, How to play and Chapters', TITLE.buttons.every((b) => seen?.buttons.includes(b)), `buttons: ${JSON.stringify(seen?.buttons ?? [])}`);
      st.check('the two credit lines, exactly', JSON.stringify(seen?.credits) === JSON.stringify(TITLE.credits), JSON.stringify(seen?.credits ?? []));
      st.check('the name is not set again in HTML over the painting', seen?.headings === 0 && !/karasu|exile/i.test(seen?.text ?? 'karasu'), `headings ${seen?.headings}; text ${JSON.stringify((seen?.text ?? '').slice(0, 120))}`);
      const quiet = await page.evaluate(() => window.__audioProbe?.contexts ?? -1);
      st.check('before Play: no audio context, no sound fetched', quiet === 0 && sounds.length === 0, `${quiet} contexts, ${sounds.length} sound files requested`);
      const pressed = Date.now();
      await page.keyboard.press('Enter');
      const got = await page.waitForFunction(() => document.body.dataset['level'] ?? null, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
      const took = `${((Date.now() - pressed) / 1000).toFixed(1)}s after Enter`;
      const shown = got ? '' : `; page shows: ${JSON.stringify((await page.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 160))}`;
      const after = await page.waitForFunction(() => document.getElementById('title')?.hidden === true, null, { timeout: 5000 }).then(() => 'gone').catch(() => 'STILL SHOWN');
      st.check('the title screen leaves when the level starts', after === 'gone', after);
      st.check('bare URL reaches the entry chapter (production bundle)', got === want!.id, `loaded "${got ?? '(nothing)'}", expected "${want!.id}", ${took}${shown}${errors.length ? `; page errors: ${errors.slice(0, 3).join(' | ')}` : ''}`);
      // sound, by what the page does. The music is the one looping source; a jump starts the jump's buffer.
      const want9 = JSON.parse(readFileSync(join(ctx.root, 'assets/audio/audio.json'), 'utf8')) as { music: { file: string; loopSeconds: number }; effects: Record<string, { file: string; seconds: number }> };
      const music = await page.waitForFunction(() => window.__audioProbe?.starts.find((s) => s.loop) ?? null, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
      const ctxState = await page.evaluate(() => `${window.__audioProbe?.contexts} context(s), ${window.__audioProbe?.ctx?.state ?? 'none'}`);
      st.check('after Play: one audio context, running', ctxState === '1 context(s), running', ctxState);
      // decoded, not requested: the bundler inlines a file under 4 KB (the wall grab), which is then never a request
      const lengths = [...Object.values(want9.effects).map((e) => e.seconds), Math.round((want9.music.loopSeconds + 1) * 100) / 100].sort((a, b) => a - b);
      const decoded = await page.evaluate(() => [...(window.__audioProbe?.decoded ?? [])].sort((a, b) => a - b));
      // an MP3 decodes a few hundredths of a second long or short of what was encoded
      st.check('after Play: every sound in audio.json is decoded, and nothing else', decoded.length === lengths.length && decoded.every((d, i) => Math.abs(d - lengths[i]!) < 0.08) && sounds.length <= lengths.length, `decoded ${decoded.length} of ${lengths.length} (${decoded.join(', ')} s); ${sounds.length} requested`);
      st.check('the music starts as a loop', !!music && Math.abs(music.seconds - want9.music.loopSeconds) < 2, music ? `a looping source of ${music.seconds} s (the loop is ${want9.music.loopSeconds} s)` : 'no looping source was started in 20 s');
      // A move key is SAMPLED once a fixed tick, so a tap shorter than a frame is never seen: on a CI runner a
      // frame of SwiftShader is tens of milliseconds, and the first cut of this check (a bare press) failed
      // there. The key is held for several frames, and pressed again until the sound starts or 15 s pass (the
      // player may still be in the air from the level's start on the first press).
      const soundAfter = async (code: string, seconds: number): Promise<{ seconds: number; loop: boolean; rate: number } | null> => {
        const from = await page.evaluate(() => window.__audioProbe?.starts.length ?? 0);
        for (let i = 0; i < 20; i++) {
          await page.keyboard.down(code);
          await page.waitForTimeout(350);
          await page.keyboard.up(code);
          await page.waitForTimeout(400);
          const hit = await page.evaluate(([n, sec]) => window.__audioProbe?.starts.slice(n).find((x) => !x.loop && x.seconds === sec) ?? null, [from, seconds] as const);
          if (hit) return hit;
        }
        return null;
      };
      const jump = await soundAfter('Space', want9.effects['jump']!.seconds);
      st.check('a jump starts the jump sound', !!jump, jump ? `a ${jump.seconds} s source at rate ${jump.rate} (jump.mp3 is ${want9.effects['jump']!.seconds} s)` : 'Space, held and repeated for 15 s, started no jump sound');
      const cut = await soundAfter('KeyJ', want9.effects['slash']!.seconds);
      st.check('the slash key starts the slash sound', !!cut, cut ? `a ${cut.seconds} s source (slash.mp3 is ${want9.effects['slash']!.seconds} s)` : 'J, held and repeated for 15 s, started no slash sound');
      await page.keyboard.press('KeyN');
      const muted = await page.evaluate(() => `${document.cookie} | ${document.getElementById('hint')?.textContent ?? ''}`);
      st.check('the mute key is remembered in one cookie and shown in the hint', /^karasu_sound=1\.\d+ \| .*sound: off/.test(muted), muted);
      const hidden = await page.evaluate(async () => {
        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        await new Promise((r) => setTimeout(r, 300));
        return window.__audioProbe?.ctx?.state ?? 'none';
      });
      st.check('a hidden tab suspends the sound', hidden === 'suspended', `context ${hidden}`);
      await page.close();

      // a press made the moment the title is in the page, before the game has loaded, must not be lost
      const early = await ctx.browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
      await early.goto(`${prod.url}/`, { waitUntil: 'commit' });
      await early.waitForFunction(() => !!document.getElementById('title-play'), null, { timeout: 20000 });
      const wasReady = await early.evaluate(() => document.documentElement.dataset['shell'] === 'ready');
      await early.keyboard.press('Enter');
      const earlyGot = await early.waitForFunction(() => document.body.dataset['level'] ?? null, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
      st.check('Enter pressed as soon as the title is in the page still starts the game', earlyGot === want!.id, `loaded "${earlyGot ?? '(nothing)'}"; the game was ${wasReady ? 'already ready' : 'not yet ready'} at the press`);
      await early.close();

      // ---- B-59, B-60 (OQ-074). The title fits a window that is neither a phone nor a monitor: in the tall layout
      // the buttons and the credit lines stand under the painting, and in a near-square window or on a tablet held
      // upright there was no room under it, so they were off the screen.
      // D-025 put a fourth button on the title and a chapter list over it: the phone the brief names (400 px) is
      // held here too, and at each size the list's own buttons must be on screen.
      for (const [width, height] of [[1000, 900], [810, 1010], [400, 800]] as const) {
        const shaped = await ctx.browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
        await shaped.goto(`${prod.url}/`);
        await shaped.waitForFunction(() => document.documentElement.dataset['shell'] === 'ready', null, { timeout: 20000 }).catch(() => null);
        const fit = await titleFit(shaped, keepZone(ctx.root));
        st.check(`the title at ${width}x${height}: every button and credit line on screen, the painting's keep zone whole`, fit.whole && fit.cut.length === 0, `keep zone x ${fit.keepLeft.toFixed(0)}..${fit.keepRight.toFixed(0)}, painting y ${fit.top.toFixed(0)}..${fit.bottom.toFixed(0)} in a box y ${fit.box.top.toFixed(0)}..${fit.box.bottom.toFixed(0)}: ${fit.whole ? 'whole' : 'CROPPED'}; ${fit.cut.length ? `CUT OFF: ${fit.cut.join(', ')}` : 'nothing cut off'}`);
        await shaped.click('#title-chapters');
        await shaped.waitForFunction(() => document.querySelectorAll('#chapters-list button').length > 0, null, { timeout: 20000 }).catch(() => null);
        const list = await chaptersFit(shaped);
        st.check(`the chapter list at ${width}x${height}: every chapter and Back on screen`, list.rows > 0 && list.cut.length === 0, `${list.rows} chapters; ${list.cut.length ? `CUT OFF: ${list.cut.join(', ')}` : 'nothing cut off'}`);
        await shaped.close();
      }
      // How to play pressed before the game has loaded lists the moves. The page was built once, at the moment
      // the game became ready, when the chapters had not yet been read; it showed "The moves" and nothing under
      // it. The game's scripts are held back until the button has been clicked, so the press is always early.
      const earlyHelp = await ctx.browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
      let letGameLoad!: () => void;
      const gameGate = new Promise<void>((r) => { letGameLoad = r; });
      await earlyHelp.route(/\.js(\?|$)/, async (route) => { await gameGate; await route.continue().catch(() => {}); });
      await earlyHelp.goto(`${prod.url}/`, { waitUntil: 'commit' });
      await earlyHelp.waitForFunction(() => !!document.getElementById('title-help'), null, { timeout: 20000 });
      await earlyHelp.click('#title-help');
      const pressedEarly = await earlyHelp.evaluate(() => document.documentElement.dataset['shell'] !== 'ready');
      letGameLoad();
      const helpOpened = await earlyHelp.waitForFunction(() => document.getElementById('help')?.hidden === false, null, { timeout: 20000 }).then(() => true).catch(() => false);
      const chapterHeads = (): Promise<number> => earlyHelp.evaluate(() => document.querySelectorAll('#help-content h3').length);
      await earlyHelp.waitForFunction(() => document.querySelectorAll('#help-content h3').length > 0, null, { timeout: 20000 }).catch(() => null); // a cold load on a slow runner
      const listedEarly = await chapterHeads();
      await earlyHelp.keyboard.press('Escape'); // and what the same page lists when it is opened again, the game long since ready
      await earlyHelp.keyboard.press('KeyH');
      const listedAgain = await chapterHeads();
      st.check('How to play pressed before the game has loaded lists the moves', pressedEarly && helpOpened && listedEarly > 0 && listedEarly === listedAgain, `pressed ${pressedEarly ? 'before the game was ready' : 'AFTER the game was ready'}; the page ${helpOpened ? 'opened' : 'did NOT open'} with ${listedEarly} chapter(s) of moves; opened again it lists ${listedAgain}`);
      await earlyHelp.close();

      // ---- OQ-073: five things the review of D-022 found that a player hits, one check each. Every page here is
      // its own, so the cookie, the probe's counts and the warrior's place in the checks above are untouched.
      const fresh = async (...scripts: string[]): Promise<Page> => {
        const p = await ctx.browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
        for (const s of scripts) await p.addInitScript(s);
        await p.goto(`${prod.url}/`);
        return p;
      };
      const shellReady = (p: Page): Promise<boolean> => p.waitForFunction(() => document.documentElement.dataset['shell'] === 'ready', null, { timeout: 20000 }).then(() => true).catch(() => false);
      const levelOf = (p: Page, ms: number): Promise<string | null> => p.waitForFunction(() => document.body.dataset['level'] ?? null, null, { timeout: ms }).then((h) => h.jsonValue()).catch(() => null);
      /** What is on screen: the two shell layers, and the HUD's text (which names the state: PAUSED, fell, COMPLETE, BOOT FAILED). */
      const screen = (p: Page): Promise<{ title: boolean; help: boolean; hudShown: boolean; hud: string }> => p.evaluate(() => {
        const on = (id: string): boolean => (document.getElementById(id)?.getClientRects().length ?? 0) > 0;
        return { title: on('title'), help: on('help'), hudShown: on('hud'), hud: document.getElementById('hud')?.textContent ?? '' };
      });

      // 1. a boot that fails says so on screen (the title painting used to cover the message, with Play dead)
      const broken = await fresh(NO_WEBGL);
      const failed = await broken.waitForFunction(() => /^BOOT FAILED/.test(document.getElementById('hud')?.textContent ?? ''), null, { timeout: 20000 }).then(() => true).catch(() => false);
      const wreck = await screen(broken);
      st.check('a boot failure is on screen, not under the title painting (WebGL refused)', failed && wreck.hudShown && !wreck.title && !wreck.help, failed ? `message ${wreck.hudShown ? 'shown' : 'NOT shown'}; title ${wreck.title ? 'STILL OVER IT' : 'gone'}; how-to-play ${wreck.help ? 'STILL OVER IT' : 'gone'}` : `the boot did not fail in 20 s: HUD ${JSON.stringify(wreck.hud.slice(0, 60))}`);
      await broken.close();

      // 2. Enter held on another of the title's buttons is not Play (the key's repeats started the game past the
      //    Play press, so with no sound for the whole visit)
      const heldPage = await fresh(AUDIO_PROBE);
      const heldReady = await shellReady(heldPage);
      await heldPage.focus('#title-sound');
      for (let i = 0; i < 4; i++) {
        await heldPage.keyboard.down('Enter'); // a key already down goes down again as a repeat
        await heldPage.waitForTimeout(120);
      }
      const startedByRepeat = await heldPage.waitForFunction(() => (document.body.dataset['level'] || (document.getElementById('title-play') as HTMLButtonElement | null)?.disabled ? 'started' : null), null, { timeout: 3000 }).then(() => true).catch(() => false);
      await heldPage.keyboard.up('Enter');
      const heldSeen = await screen(heldPage);
      st.check('Enter held on the title\'s Sound button does not start the game', heldReady && !startedByRepeat && heldSeen.title, heldReady ? `${startedByRepeat ? 'the game STARTED' : 'no start in 3 s'}; title ${heldSeen.title ? 'shown' : 'gone'}` : 'the game never marked the shell ready (20 s)');
      await heldPage.close();

      // 3. the how-to-play page never sits over a game that is running. Death and loading are the two states it
      //    could be opened in without pausing; both are refused by the one guard. Loading is the one a test can
      //    hold open: the level's meshes are kept back until How to play has been clicked.
      const under = await ctx.browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
      let letMeshesThrough!: () => void;
      const meshGate = new Promise<void>((r) => { letMeshesThrough = r; });
      await under.route(/\.glb(\?|$)/, async (route) => { await meshGate; await route.continue().catch(() => {}); });
      await under.goto(`${prod.url}/`);
      const underReady = await shellReady(under);
      await under.keyboard.press('Enter');
      const wasLoading = await under.waitForFunction(() => (document.getElementById('title-play') as HTMLButtonElement | null)?.disabled === true && !document.body.dataset['level'], null, { timeout: 5000 }).then(() => true).catch(() => false);
      await under.click('#title-help', { timeout: 5000 }).catch(() => {});
      const openedWhileLoading = (await screen(under)).help;
      letMeshesThrough();
      const underLevel = await levelOf(under, 20000);
      await under.waitForFunction(() => document.getElementById('title')?.hidden === true, null, { timeout: 5000 }).catch(() => null);
      const over = await screen(under);
      st.check('How to play clicked while the level loads is not left over a running game', underReady && wasLoading && underLevel !== null && (!over.help || /^PAUSED/.test(over.hud)), `${wasLoading ? 'clicked during loading' : 'the click was NOT during loading'}; the page ${openedWhileLoading ? 'opened' : 'stayed shut'}; then level ${underLevel ?? 'NOT LOADED'}, how-to-play ${over.help ? 'shown' : 'not shown'}, HUD ${JSON.stringify(over.hud.slice(0, 20))}`);
      await under.close();

      // 4 and 5 share a page in the game: the mouse, then a pad
      const inGame = await fresh(AUDIO_PROBE, PAD_FAKE);
      await shellReady(inGame);
      await inGame.keyboard.press('Enter');
      const inLevel = await levelOf(inGame, 20000);
      await inGame.waitForFunction(() => document.getElementById('title')?.hidden === true, null, { timeout: 5000 }).catch(() => null);
      // every sound decoded first (a slow runner decodes for seconds, and check 5 listens for the dash), then
      // let the warrior land and every sound of the start finish starting: nothing new for a second
      await inGame.waitForFunction((n) => (window.__audioProbe?.decoded.length ?? 0) >= n, Object.keys(want9.effects).length + 1, { timeout: 20000 }).catch(() => null);
      for (let i = 0, n = -1; i < 10; i++) {
        const now = await inGame.evaluate(() => window.__audioProbe?.starts.length ?? 0);
        if (now === n) break;
        n = now;
        await inGame.waitForTimeout(1000);
      }
      // 4. opening How to play gives the mouse back. Headless Chromium grants no real pointer lock, so the lock is
      //    faked the way the hidden tab is above: the page is told the canvas holds it, and its release is counted.
      await inGame.evaluate(() => {
        const lock: { exits: number; held: boolean } = (window.__lock = { exits: 0, held: true });
        const canvas = document.querySelector('canvas');
        Object.defineProperty(document, 'pointerLockElement', { get: () => (lock.held ? canvas : null), configurable: true });
        document.exitPointerLock = () => { lock.exits++; lock.held = false; document.dispatchEvent(new Event('pointerlockchange')); };
      });
      await inGame.keyboard.press('KeyH');
      await inGame.waitForTimeout(300);
      const lock = await inGame.evaluate(() => ({ ...window.__lock! }));
      const lockSeen = await screen(inGame);
      st.check('opening How to play in the game releases the mouse (a faked pointer lock)', inLevel !== null && lockSeen.help && /^PAUSED/.test(lockSeen.hud) && lock.exits === 1 && !lock.held, `level ${inLevel ?? 'NOT LOADED'}; how-to-play ${lockSeen.help ? 'shown' : 'NOT shown'}, HUD ${JSON.stringify(lockSeen.hud.slice(0, 6))}; the lock was released ${lock.exits} time(s) and is ${lock.held ? 'STILL HELD' : 'free'}`);
      await inGame.evaluate(() => { window.__lock!.held = false; });
      // 5. B closes the page on a pad and is also dash: the press that closes it must not be a dash. Then B again,
      //    in the game, must be one, or the first half proves nothing.
      const dashSec = want9.effects['dash']!.seconds;
      const startsFrom = (n: number): Promise<number[]> => inGame.evaluate((k) => (window.__audioProbe?.starts ?? []).slice(k).filter((s) => !s.loop).map((s) => s.seconds), n);
      const count = (): Promise<number> => inGame.evaluate(() => window.__audioProbe?.starts.length ?? 0);
      await inGame.evaluate(() => { window.__pad!.on = true; });
      await inGame.waitForTimeout(200);
      const beforeClose = await count();
      await inGame.evaluate(() => { window.__pad!.down = [1]; });
      const padClosed = await inGame.waitForFunction(() => document.getElementById('help')?.hidden === true, null, { timeout: 5000 }).then(() => true).catch(() => false);
      await inGame.waitForTimeout(800); // B is still down: many ticks in which a held dash would be read
      const leaked = await startsFrom(beforeClose);
      await inGame.evaluate(() => { window.__pad!.down = []; });
      await inGame.waitForTimeout(400);
      const beforeDash = await count();
      await inGame.evaluate(() => { window.__pad!.down = [1]; });
      await inGame.waitForTimeout(600);
      await inGame.evaluate(() => { window.__pad!.down = []; });
      await inGame.waitForTimeout(300);
      const control = await startsFrom(beforeDash);
      const dashed = control.some((s) => Math.abs(s - dashSec) < 0.05);
      st.check('B on a pad closes How to play and is not also a dash (a faked pad)', padClosed && leaked.length === 0 && dashed, `the page ${padClosed ? 'closed' : 'did NOT close'}; with B still held ${leaked.length ? `sounds STARTED (${leaked.join(', ')} s)` : 'no sound started'}; B pressed again ${dashed ? `started the dash sound (${control.join(', ')} s; dash.mp3 is ${dashSec} s)` : `started NO dash sound (${control.join(', ') || 'nothing'})`}`);
      // B-61 (OQ-074): back at the title the mouse is free too. Paused, then M: the title's buttons could not be
      // clicked while the canvas still held the lock. The same faked lock as check 4.
      await inGame.evaluate(() => { window.__lock!.exits = 0; window.__lock!.held = true; });
      // P pauses only a game that is being played: pressed again until it has (a warrior that fell just now is
      // back within a second), so a failure below says whether the game was ever paused
      let pausedForTitle = false;
      for (let i = 0; i < 10 && !pausedForTitle; i++) {
        await inGame.keyboard.press('KeyP');
        pausedForTitle = await inGame.waitForFunction(() => /^PAUSED/.test(document.getElementById('hud')?.textContent ?? ''), null, { timeout: 1500 }).then(() => true).catch(() => false);
      }
      await inGame.keyboard.press('KeyM');
      const backAtTitle = await inGame.waitForFunction(() => (document.getElementById('title')?.getClientRects().length ?? 0) > 0, null, { timeout: 5000 }).then(() => true).catch(() => false);
      const lockAtTitle = await inGame.evaluate(() => ({ ...window.__lock! }));
      st.check('back at the title the mouse is released (a faked pointer lock)', pausedForTitle && backAtTitle && lockAtTitle.exits === 1 && !lockAtTitle.held, `the game ${pausedForTitle ? 'paused' : 'was NEVER paused'}; the title is ${backAtTitle ? 'shown' : 'NOT shown'}; the lock was released ${lockAtTitle.exits} time(s) and is ${lockAtTitle.held ? 'STILL HELD' : 'free'}`);
      await inGame.close();

      // ---- D-025: the chapter list, and the teach line at the wall Tim could not get up (chapter 2's first face).
      // All of it as a player: the production page has no harness API, so every step is a real key or click, and
      // what is read is what the page shows (which level loaded, the sounds started, the teach line's element).
      const refs = levelRefs(ctx.root);
      const original = originalChapters(refs);
      const chapterFiles = refs.filter((r) => r.chapter >= 1)
        .sort((a, b) => Number(b.id === JOURNEY_ENTRY_ID) - Number(a.id === JOURNEY_ENTRY_ID) || a.chapter - b.chapter)
        .map((r) => JSON.parse(readFileSync(join(ctx.root, 'levels', `${r.id}.json`), 'utf8')) as { id: string; chapter: number; title: string; critical_path: unknown[]; enemies?: { id: string }[] });
      const listOf = (p: Page): Promise<{ open: boolean; rows: { id: string; text: string; disabled: boolean }[]; focus: string | null }> => p.evaluate(() => ({
        open: (document.getElementById('chapters')?.getClientRects().length ?? 0) > 0,
        rows: [...document.querySelectorAll<HTMLButtonElement>('#chapters-list button')].map((b) => ({ id: b.dataset['level'] ?? '', text: b.textContent ?? '', disabled: b.disabled })),
        focus: (document.activeElement as HTMLElement | null)?.dataset?.['level'] ?? (document.activeElement as HTMLElement | null)?.id ?? null,
      }));
      const teachOf = (p: Page): Promise<{ shown: boolean; move: string | null; spot: string | null; keys: string[]; text: string }> => p.evaluate(() => {
        const t = document.getElementById('teach');
        return { shown: !!t && t.getClientRects().length > 0, move: t?.dataset['move'] ?? null, spot: t?.dataset['spot'] ?? null, keys: [...(t?.querySelectorAll('kbd') ?? [])].map((k) => k.textContent ?? ''), text: t?.textContent ?? '' };
      });
      const teachIs = (p: Page, move: string | null, ms: number): Promise<boolean> => p.waitForFunction((m) => {
        const t = document.getElementById('teach');
        const shown = !!t && t.getClientRects().length > 0;
        return m === null ? !shown : shown && t!.dataset['move'] === m;
      }, move, { timeout: ms }).then(() => true).catch(() => false);
      const cliffSeam = chapterFiles.find((c) => c.chapter === 2);
      if (st.check('Cliff Seam can be chosen from the chapter list', !!cliffSeam, chapterFiles.map((c) => c.id).join(' > '))) {
        // 1. the list, opened with the mouse; a chapter chosen with the keyboard; it starts with sound, as Play does
        const pick = await fresh(AUDIO_PROBE);
        await shellReady(pick);
        await pick.click('#title-chapters');
        const listed = await listOf(pick);
        st.check('Chapters lists every chapter by name, in order, none locked', listed.open && JSON.stringify(listed.rows.map((r) => r.id)) === JSON.stringify(chapterFiles.map((c) => c.id)) && listed.rows.every((r, i) => r.text.includes(chapterFiles[i]!.title) && !r.disabled),
          `${listed.open ? 'open' : 'NOT open'}: ${listed.rows.map((r) => `${r.text}${r.disabled ? ' (DISABLED)' : ''}`).join(' | ') || 'no chapters'}`);
        // what the list stands over cannot be reached while it is open: Enter on a Play that Tab had found under it
        // would start a game beneath an open list
        const under = await pick.evaluate(() => ['title-play', 'title-help', 'title-chapters'].filter((id) => { document.getElementById(id)?.focus(); return document.activeElement?.id === id; }));
        await pick.evaluate(() => document.querySelector<HTMLElement>('#chapters-list button')?.focus());
        st.check('with the chapter list open, the title\'s buttons under it cannot take the focus', listed.open && under.length === 0, under.length ? `took the focus: ${under.join(', ')}` : 'Play, How to play and Chapters all refuse it');
        const focusBounds = () => pick.evaluate(() => {
          const row = document.activeElement as HTMLElement | null;
          const pos = row?.getBoundingClientRect();
          const id = row?.dataset['level'] ?? '(none)';
          const visible = Boolean(pos && pos.top >= 0 && pos.bottom <= innerHeight + 0.5);
          return { id, visible };
        });
        for (let i = 1; i < chapterFiles.length; i++) await pick.keyboard.press('ArrowDown');
        const lastFocused = await focusBounds();
        for (let i = 1; i < chapterFiles.length; i++) await pick.keyboard.press('ArrowUp');
        const firstFocused = await focusBounds();
        st.check('the focused chapter stays in view when stepping through the compact list',
          lastFocused.visible && lastFocused.id === chapterFiles.at(-1)?.id &&
          firstFocused.visible && firstFocused.id === chapterFiles[0]?.id,
          `${lastFocused.id} ${lastFocused.visible ? 'in view' : 'off screen'}, then ${firstFocused.id} ${firstFocused.visible ? 'in view' : 'off screen'}`);
        const silent = await pick.evaluate(() => window.__audioProbe?.contexts ?? -1);
        for (let i = 0; i < chapterFiles.indexOf(cliffSeam!); i++) await pick.keyboard.press('ArrowDown');
        const focused = (await listOf(pick)).focus;
        await pick.keyboard.press('Enter');
        const picked = await levelOf(pick, 20000);
        const pickedMusic = await pick.waitForFunction(() => window.__audioProbe?.starts.find((s) => s.loop) ?? null, null, { timeout: 20000 }).then(() => true).catch(() => false);
        const pickedCtx = await pick.evaluate(() => `${window.__audioProbe?.contexts} context(s), ${window.__audioProbe?.ctx?.state ?? 'none'}`);
        await pick.waitForFunction(() => document.getElementById('title')?.hidden === true, null, { timeout: 5000 }).catch(() => null);
        const pickedSeen = await screen(pick);
        st.check('Chapters: the arrow and Enter start the chosen chapter, and the title and the list leave', focused === cliffSeam!.id && picked === cliffSeam!.id && !pickedSeen.title && !(await listOf(pick)).open, `focus after ArrowDown: ${focused}; loaded "${picked ?? '(nothing)'}", expected "${cliffSeam!.id}"; title ${pickedSeen.title ? 'STILL SHOWN' : 'gone'}`);
        st.check('Chapters: the chosen chapter starts with sound, as Play does', silent === 0 && pickedCtx === '1 context(s), running' && pickedMusic, `${silent} context(s) before the choice; after it ${pickedCtx}, the music ${pickedMusic ? 'started as a loop' : 'did NOT start'}`);

        // 2. the teach line, on that same page: he is at the start of chapter 2, a first visit
        const keysOf = (action: keyof typeof INPUT_CONFIG.bindings): string[] => [...new Set(INPUT_CONFIG.bindings[action].map(keyName))];
        const walk = await teachIs(pick, 'ground', 20000);
        const walkLine = await teachOf(pick);
        const moveKeys = (['forward', 'left', 'back', 'right'] as const).map((a) => keyName(INPUT_CONFIG.bindings[a][0]!));
        st.check('at the start the line is how to move, its keys read from the binding table', walk && JSON.stringify(walkLine.keys) === JSON.stringify([...moveKeys, ...keysOf('sprint')]), `${walkLine.shown ? JSON.stringify(walkLine.text) : 'no line'}; keys ${JSON.stringify(walkLine.keys)}, the table gives ${JSON.stringify([...moveKeys, ...keysOf('sprint')])}`);
        // Forward is toward the face (the level runs the way he faces). Held from here to the catch but for the
        // one control that lets it go: at the wall it is "pushing in".
        const forward = INPUT_CONFIG.bindings.forward[0]!, jumpKey = INPUT_CONFIG.bindings.jump[0]!;
        const climbStep = cliffSeam!.critical_path.findIndex((w) => !Array.isArray(w) && (w as { via?: string }).via === 'climb');
        await pick.keyboard.down(forward);
        const atFace = await teachIs(pick, 'climb', 30000);
        const faceLine = await teachOf(pick);
        st.check('the ledge-grab line is up as he comes to chapter 2\'s first face, its keys read from the binding table', atFace && faceLine.spot === `step:${climbStep}` && faceLine.keys.length > 0 && faceLine.keys.every((k) => keysOf('jump').includes(k)), `${faceLine.shown ? `${faceLine.move} at ${faceLine.spot}: ${JSON.stringify(faceLine.text)}` : 'no line'}; keys ${JSON.stringify(faceLine.keys)}`);
        // control 1: at the wall, pushing in, no jump: the line stays (long enough that he is at the wall on any runner)
        await pick.waitForTimeout(8000);
        const pushed = await teachOf(pick);
        // control 2: a held jump WITHOUT pushing in catches nothing (MEASUREMENTS "D-025 the wall"): the line stays
        await pick.keyboard.up(forward);
        await pick.waitForTimeout(400);
        await pick.keyboard.down(jumpKey);
        await pick.waitForTimeout(2500);
        await pick.keyboard.up(jumpKey);
        await pick.waitForTimeout(1200);
        const hopped = await teachOf(pick);
        st.check('the line stays while he pushes at the wall, and through a held jump without pushing in', pushed.move === 'climb' && pushed.shown && hopped.move === 'climb' && hopped.shown, `after 8 s pushing in: ${pushed.shown ? pushed.move : 'NO LINE'}; after a held jump, not pushing: ${hopped.shown ? hopped.move : 'NO LINE'}`);
        // the move as the line says it: push in, hold the jump. Pressed again until the ledge is caught: a frame
        // on a CI runner is long, and the first press can come before he is back against the wall.
        const grabSec = want9.effects['wall_grab']!.seconds;
        const grabs = (): Promise<number> => pick.evaluate((sec) => (window.__audioProbe?.starts ?? []).filter((s) => !s.loop && s.seconds === sec).length, grabSec);
        await pick.keyboard.down(forward);
        await pick.waitForTimeout(1500);
        const grabsBefore = await grabs();
        let caught = false, tries = 0;
        for (; tries < 8 && !caught; tries++) {
          await pick.keyboard.down(jumpKey);
          caught = await teachIs(pick, 'hang', 4000);
          if (!caught) { await pick.keyboard.up(jumpKey); await pick.waitForTimeout(1500); }
        }
        const hang = await teachOf(pick);
        const grabbed = (await grabs()) - grabsBefore;
        st.check('a held jump while pushing in catches the ledge: the ledge-grab line goes, and the hang\'s line takes its place', caught && hang.move === 'hang' && grabbed >= 1, `${caught ? `caught on try ${tries}` : `NOT caught in ${tries} tries`}; the line is ${hang.shown ? `${hang.move}: ${JSON.stringify(hang.text)}` : 'gone'}; the grab sound started ${grabbed} time(s)`);
        // still holding the jump he hangs: the line says to press it AGAIN. Let go, press: up he goes. Forward is
        // still down, so on top he walks on, and the next line is the first swordsman's, who stands on top of the
        // face: only a warrior who is up there is near him.
        await pick.waitForTimeout(1500);
        const stillHanging = (await teachOf(pick)).move === 'hang';
        await pick.keyboard.up(jumpKey);
        await pick.waitForTimeout(300);
        await pick.keyboard.down(jumpKey);
        await pick.waitForTimeout(300);
        await pick.keyboard.up(jumpKey);
        const guard = cliffSeam!.enemies?.[0]?.id;
        // read in the same breath as it is seen: he runs on past the swordsman, and the line goes with him
        const topLine = await pick.waitForFunction((spot) => {
          const t = document.getElementById('teach');
          return t && t.getClientRects().length > 0 && t.dataset['spot'] === spot ? { move: t.dataset['move'] ?? '', keys: [...t.querySelectorAll('kbd')].map((k) => k.textContent ?? ''), text: t.textContent ?? '' } : null;
        }, `foe:${guard}`, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
        await pick.keyboard.up(forward);
        st.check('holding the jump he hangs; pressing it again pulls him up, and on top the next line is the first swordsman\'s', stillHanging && topLine?.move === 'fight' && topLine.keys.includes(keyName(INPUT_CONFIG.bindings.slash[0]!)), `${stillHanging ? 'hung while the jump was held' : 'did NOT stay hanging'}; then ${topLine ? `${topLine.move} at foe:${guard}: ${JSON.stringify(topLine.text)}` : `no line at foe:${guard} in 20 s`}`);
        await pick.close();

        // 3. Play is still the first chapter, whatever was played last; and the list is in the how-to-play page of a
        //    running game, so a player who is stuck can move on
        const roam = await fresh(AUDIO_PROBE);
        await shellReady(roam);
        const levelIs = (id: string, ms: number): Promise<boolean> => roam.waitForFunction((want8) => document.body.dataset['level'] === want8, id, { timeout: ms }).then(() => true).catch(() => false);
        await roam.keyboard.press('KeyC'); // the list's own key, at the title
        const byKey = (await listOf(roam)).open;
        const last = original.at(-1)!;
        const clickError = await roam.click(`#chapters-list [data-level="${last.id}"]`, { timeout: 5000 })
          .then(() => '').catch((err: Error) => err.message.split('\n').at(-2) ?? err.message);
        const wentLast = await levelIs(last.id, 20000);
        await roam.waitForFunction(() => document.getElementById('title')?.hidden === true, null, { timeout: 5000 }).catch(() => null);
        let pausedThere = false;
        for (let i = 0; i < 10 && !pausedThere; i++) {
          await roam.keyboard.press('KeyP');
          pausedThere = await roam.waitForFunction(() => /^PAUSED/.test(document.getElementById('hud')?.textContent ?? ''), null, { timeout: 1500 }).then(() => true).catch(() => false);
        }
        await roam.keyboard.press('KeyM');
        await roam.waitForFunction(() => (document.getElementById('title')?.getClientRects().length ?? 0) > 0, null, { timeout: 5000 }).catch(() => null);
        await roam.keyboard.press('Enter');
        const backToFirst = await levelIs(want!.id, 20000);
        st.check('Play starts the first chapter, even after another was chosen and left', byKey && wentLast && pausedThere && backToFirst, `the list ${byKey ? 'opened on its key' : 'did NOT open on its key'}; chose ${last.id}: ${wentLast ? 'loaded' : 'NOT loaded'}; ${pausedThere ? 'paused' : 'NEVER paused'}, back to the title, Play: ${backToFirst ? `loaded ${want!.id}` : `level is "${await roam.evaluate(() => document.body.dataset['level'] ?? '(none)')}"`}${clickError ? `; chapter click failed (${clickError.trim()})` : ''}`);
        await roam.waitForFunction(() => document.getElementById('title')?.hidden === true, null, { timeout: 5000 }).catch(() => null);
        await roam.keyboard.press('KeyH');
        await roam.waitForFunction(() => document.getElementById('help')?.hidden === false, null, { timeout: 5000 }).catch(() => null);
        const helpBefore = await screen(roam);
        await roam.click('#help-chapters', { timeout: 5000 }).catch(() => {});
        const overHelp = (await listOf(roam)).open;
        const third = chapterFiles[Math.min(2, chapterFiles.length - 1)]!;
        await roam.click(`#chapters-list [data-level="${third.id}"]`, { timeout: 5000 }).catch(() => {});
        const wentThird = await levelIs(third.id, 20000);
        await roam.waitForFunction(() => document.getElementById('hud')?.textContent === '', null, { timeout: 5000 }).catch(() => null);
        const after3 = await screen(roam);
        const ctx3 = await roam.evaluate(() => `${window.__audioProbe?.contexts} context(s), ${window.__audioProbe?.ctx?.state ?? 'none'}`);
        st.check('Chapters is in the how-to-play page of a running game, and a chapter chosen there starts, not paused', helpBefore.help && /^PAUSED/.test(helpBefore.hud) && overHelp && wentThird && !after3.help && !(await listOf(roam)).open && after3.hud === '' && ctx3 === '1 context(s), running',
          `how-to-play ${helpBefore.help ? 'open over a paused game' : 'NOT open'}; the list ${overHelp ? 'opened over it' : 'did NOT open'}; chose ${third.id}: ${wentThird ? 'loaded' : 'NOT loaded'}; then how-to-play ${after3.help ? 'STILL SHOWN' : 'gone'}, HUD ${JSON.stringify(after3.hud.slice(0, 12))}, ${ctx3}`);
        await roam.close();

        // 4. a pad: Y opens the list, the D-pad moves in it, A chooses (a faked pad, as B-57's)
        const padded = await fresh(PAD_FAKE);
        await shellReady(padded);
        const press = async (button: number): Promise<void> => {
          await padded.evaluate((b) => { window.__pad!.on = true; window.__pad!.down = [b]; }, button);
          await padded.waitForTimeout(250);
          await padded.evaluate(() => { window.__pad!.down = []; });
          await padded.waitForTimeout(250);
        };
        await press(3);
        const padOpen = await listOf(padded);
        await press(13);
        const padFocus = (await listOf(padded)).focus;
        await press(0);
        const padLevel = await levelOf(padded, 20000);
        const afterOneStep = chapterFiles[1]?.id;
        st.check('a pad: Y opens the chapter list, the D-pad moves down it, A starts the chapter in focus (a faked pad)', padOpen.open && padFocus === afterOneStep && padLevel === afterOneStep, `the list ${padOpen.open ? 'opened' : 'did NOT open'} with the focus on ${padOpen.focus}; after D-pad down it is on ${padFocus}; A loaded "${padLevel ?? '(nothing)'}"`);
        await padded.close();

        // 5. Chapters pressed before the game has loaded opens the list, and the list has the chapters in it (the
        //    same lesson as B-60: the names are read after the game is ready)
        const earlyList = await ctx.browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
        let letListLoad!: () => void;
        const listGate = new Promise<void>((r) => { letListLoad = r; });
        await earlyList.route(/\.js(\?|$)/, async (route) => { await listGate; await route.continue().catch(() => {}); });
        await earlyList.goto(`${prod.url}/`, { waitUntil: 'commit' });
        await earlyList.waitForFunction(() => !!document.getElementById('title-chapters'), null, { timeout: 20000 });
        await earlyList.click('#title-chapters');
        const listPressedEarly = await earlyList.evaluate(() => document.documentElement.dataset['shell'] !== 'ready');
        letListLoad();
        await earlyList.waitForFunction(() => document.querySelectorAll('#chapters-list button').length > 0, null, { timeout: 20000 }).catch(() => null);
        const earlyRows = await listOf(earlyList);
        st.check('Chapters pressed before the game has loaded opens the list, with the chapters in it', listPressedEarly && earlyRows.open && earlyRows.rows.length === chapterFiles.length, `pressed ${listPressedEarly ? 'before the game was ready' : 'AFTER the game was ready'}; the list ${earlyRows.open ? 'opened' : 'did NOT open'} with ${earlyRows.rows.length} of ${chapterFiles.length} chapters`);
        await earlyList.close();
      }

      // with a test or tool parameter the page is bare: no title screen, no how-to-play page, no sound
      for (const q of TITLE.bare.map((p) => `?${p}`)) {
        const bare = await ctx.browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
        await bare.addInitScript(AUDIO_PROBE);
        const bareSounds: string[] = [];
        bare.on('request', (r) => { if (/\.(mp3|m4a|ogg|wav)(\?|$)/.test(r.url())) bareSounds.push(r.url()); });
        await bare.goto(`${prod.url}/${q}`);
        await bare.waitForFunction(() => /Enter: start/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => null);
        const dom = await bare.evaluate(() => ({
          cls: document.documentElement.className,
          ids: [...document.querySelectorAll('[id]')].map((e) => e.id).sort().join(' '),
          media: document.querySelectorAll('audio, video, img, picture, template').length,
          text: document.body.innerText,
        }));
        await bare.keyboard.press('Enter'); // start the level as that page's player would, then jump
        await bare.waitForFunction(() => document.body.dataset['level'] ?? null, null, { timeout: 20000 }).catch(() => null);
        await bare.waitForTimeout(600);
        await bare.keyboard.down('Space');
        await bare.waitForTimeout(500);
        await bare.keyboard.up('Space');
        await bare.waitForTimeout(300);
        const bareAudio = await bare.evaluate(() => `${window.__audioProbe?.contexts ?? -1} contexts, ${window.__audioProbe?.starts.length ?? -1} sources started`);
        st.check(`${q}: a bare page (no title, no how-to-play, the old menu text)`, dom.cls === 'bare' && dom.ids === 'app hud' && dom.media === 0 && /Enter: start/.test(dom.text), `class ${dom.cls}; ids: ${dom.ids}; media elements ${dom.media}; text ${JSON.stringify(dom.text.slice(0, 60))}`);
        st.check(`${q}: no sound (in the level, after a jump)`, bareAudio === '0 contexts, 0 sources started' && bareSounds.length === 0, `${bareAudio}, ${bareSounds.length} sound files requested`);
        await bare.close();
      }
    } finally {
      prod.proc.kill();
    }

    await verifyProgression(ctx, st);
  });
}

type RunCtx = Omit<Ctx, 'levelId' | 'level' | 'segments'>;
type Path = Ctx['level']['critical_path'];
const CAMPAIGN_QUERY = '?harness=1&campaign=1';
const levelContext = (ctx: RunCtx, id: string, path?: Path): Ctx => {
  const level = JSON.parse(readFileSync(join(ctx.root, 'levels', `${id}.json`), 'utf8')) as Ctx['level'];
  if (path) level.critical_path = path;
  return { ...ctx, levelId: id, level, segments: level.checkpoints.length + 1 };
};

const playLevel = (ctx: Ctx, page: Page, untilHandoff: boolean): Promise<WalkResult> =>
  walk(ctx, page, {
    startIndex: 1,
    tickLimit: Math.round(ctx.segments * NAV_CONFIG.segmentBudgetSec * NAV_CONFIG.stallMultiplier * FIXED_HZ),
    quiet: true,
    untilHandoff,
  });

/** The bot must enter the authored goal in the departing world and see the expected state on that tick. */
function checkFinish(st: Stage, ctx: Ctx, run: WalkResult, next: string | null, label: string): boolean {
  const { goal } = ctx.level;
  const { snap } = run;
  const atGoal = hdist(snap.feet, goal.pos) < (goal.radius ?? ctx.lintRules.goalRadiusDefault) &&
    Math.abs(snap.feet[1] - goal.pos[1]) < ctx.lintRules.heightTolerance;
  const finished = next ? snap.state === 'play' && snap.campaign.handoff === 'loading' && snap.campaign.next === next
    : snap.state === 'results' && snap.campaign.handoff === null;
  const secs = (run.ticks / FIXED_HZ).toFixed(2);
  const status = snap.campaign.handoff ? `${snap.state}, handoff ${snap.campaign.handoff} to ${snap.campaign.next}` : snap.state;
  return st.check(label, !run.failure && finished && atGoal && snap.deaths === 0,
    run.failure ?? `${status} after ${secs}s at ${fmt(snap.feet)}, ${snap.deaths} deaths, checkpoints [${snap.checkpoints.join(', ')}]`);
}

/** A result at the shared goal is insufficient evidence that a branch actually was traversed. */
function checkBranch(st: Stage, name: string, ctx: Ctx, run: WalkResult, otherRoute: Path): void {
  const otherPositions = new Set(otherRoute.map((w) => wp(w).pos.join(',')));
  const exclusive = ctx.level.critical_path.map(wp)
    .map((w, index) => ({ ...w, index }))
    .filter((w) => !otherPositions.has(w.pos.join(',')));
  const covered = exclusive.filter((w) => run.reached.includes(w.index));
  st.check(`${name}: all exclusive waypoints reached`, exclusive.length > 0 && covered.length === exclusive.length,
    `${covered.length}/${exclusive.length}: ${covered.map((w) => fmt(w.pos)).join(' > ')}`);
  const checkpoints = run.snap.checkpoints;
  st.check(`${name}: all checkpoints activated in order`,
    checkpoints.length === ctx.level.checkpoints.length && checkpoints.every((checkpoint, i) => checkpoint === i),
    `activated [${checkpoints.join(', ')}]`);
  const lastFell = Math.max(-1, ...run.fightLog.filter(([, , mode]) => mode === 'fallen').map(([tick]) => tick));
  const down = run.snap.enemies.filter((e) => e.mode === 'fallen').length;
  st.check(`${name}: all defenders down and gate opened after the fight`,
    ctx.level.goal.once_clear === true && down > 0 && down === ctx.level.enemies?.length && lastFell >= 0 &&
    run.gateEarly === 0 && run.gateOpenTick > lastFell && run.snap.gate === 1,
    `${down} down; last fell on tick ${lastFell}; gate fully open on tick ${run.gateOpenTick}; ${run.gateEarly} ticks opened early`);
}

async function waitForPlay(page: Page, id: string, travels?: number): Promise<string> {
  return page
    .waitForFunction(({ next, travels }) => {
      const harness = window.__HARNESS__!;
      const { state, campaign } = harness.snapshot();
      return harness.level()?.id === next && document.body.dataset['level'] === next && state === 'play' && campaign.handoff === null &&
        (travels === undefined ? !campaign.active : campaign.active && campaign.travels === travels);
    }, { next: id, travels }, { timeout: 20000 })
    .then(() => id)
    .catch(() => page.evaluate(() => {
      const harness = window.__HARNESS__!;
      const { state, campaign } = harness.snapshot();
      return `${harness.level()?.id ?? '(none)'} in ${state}; campaign ${JSON.stringify(campaign)}`;
    }));
}

async function enterToMenu(st: Stage, page: Page, last: string): Promise<void> {
  await page.keyboard.press('Enter');
  const state = await page.waitForFunction(() => window.__HARNESS__!.snapshot().state === 'menu', null, { timeout: 20000 })
    .then(() => 'menu')
    .catch(() => page.evaluate(() => window.__HARNESS__!.snapshot().state));
  st.check(`Enter at results of ${last} returns to the menu`, state === 'menu', `state ${state}`);
}

export async function verifyProgression(ctx: RunCtx, st: Stage): Promise<void> {
  const refs = levelRefs(ctx.root);
  const campaign = campaignChain(refs);
  const legacy = originalChapters(refs);
  const orphans = refs.filter((l) => l.chapter >= 1 && ![...campaign, ...legacy].some((c) => c.id === l.id));
  st.check('the opening and chapter select cover every playable chapter', orphans.length === 0,
    orphans.length ? `unreachable: ${orphans.map((l) => l.id).join(', ')}`
      : `campaign ${campaign.map((l) => l.id).join(' > ')}; original ${legacy.map((l) => l.id).join(' > ')}`);

  if (!st.check('campaign has its opening and final ridge', campaign[0]?.id === JOURNEY_ENTRY_ID && campaign.at(-1)?.id === '04-summit-ridge')) return;
  const game = await openGame(levelContext(ctx, JOURNEY_ENTRY_ID), { query: CAMPAIGN_QUERY });
  try {
    const harnessIds = await game.page.evaluate(() => `${document.documentElement.className}: ${[...document.querySelectorAll('[id]')].map((e) => e.id).sort().join(' ')}`);
    st.check('the harness page is bare (D-022: it sees no title, no how-to-play, no sound)', harnessIds === 'bare: app hud', harnessIds);
    const initial = await waitForPlay(game.page, JOURNEY_ENTRY_ID, 0);
    st.check('the default campaign opens at Cedar Shrine', initial === JOURNEY_ENTRY_ID, `loaded "${initial}"`);

    // Observe rendered results messages and world installs, including ones that could occur between two bot ticks.
    const timeline = await game.page.evaluateHandle(() => {
      const level = () => document.body.dataset['level'] ?? '(none)';
      const levels = [level()];
      const results: string[] = [];
      const hud = document.getElementById('hud')!;
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === 'attributes') levels.push(level());
          else if ([...record.addedNodes].some((node) => /^COMPLETE\b/.test(node.textContent ?? ''))) results.push(level());
        }
      });
      observer.observe(document.body, { attributes: true, attributeFilter: ['data-level'] });
      observer.observe(hud, { childList: true });
      return { levels, results, observer };
    });
    const stages: { level: string; state: string; seconds: number; checkpoints: number[]; deaths: number; campaign: WalkResult['snap']['campaign'] }[] = [];
    for (const [i, ref] of campaign.entries()) {
      const lctx = levelContext(ctx, ref.id);
      const next = campaign[i + 1];
      const run = await playLevel(lctx, game.page, Boolean(next));
      stages.push({ level: ref.id, state: run.snap.state, seconds: run.ticks / FIXED_HZ,
        checkpoints: run.snap.checkpoints, deaths: run.snap.deaths, campaign: run.snap.campaign });
      const finished = checkFinish(st, lctx, run, next?.id ?? null,
        next ? `campaign finish at ${ref.id} begins automatic travel` : `campaign finish at ${ref.id} shows results`);
      if (ref.id === JOURNEY_ENTRY_ID) checkBranch(st, 'Cedar covered bridges', lctx, run, journeyPaths.rope);
      if (ref.id === WATCHTOWER_ID) checkBranch(st, 'Watchtower switchback', lctx, run, ridgePaths.shortcut);
      if (!finished) break;
      if (next) {
        const got = await waitForPlay(game.page, next.id, i + 1);
        if (!st.check(`${ref.id} → ${next.id} without a keypress`, got === next.id, `loaded "${got}"`)) break;
      }
    }
    const observed = await timeline.evaluate(({ levels, results, observer }) => {
      observer.disconnect();
      return { levels, results };
    });
    await timeline.dispose();
    st.data['campaign'] = { ...observed, stages };
    st.check('campaign loaded every chapter in order on the same page',
      observed.levels.join(' > ') === campaign.map((r) => r.id).join(' > '), observed.levels.join(' > '));
    const final = campaign.at(-1)!.id;
    if (st.check('campaign showed exactly one results screen, at the Summit', observed.results.length === 1 && observed.results[0] === final,
      `results: ${observed.results.join(' > ') || '(none)'}`)) {
      await enterToMenu(st, game.page, final);
    }
    st.check('campaign has no browser errors', game.errors.length === 0, game.errors.slice(0, 5).join(' | ') || 'none');
  } finally {
    await game.close();
  }

  const first = legacy[0];
  if (first) {
    const game = await openGame(levelContext(ctx, first.id));
    try {
      const loaded = await waitForPlay(game.page, first.id);
      st.check('the original chapters can still start directly', loaded === first.id, `loaded "${loaded}"`);
      for (const [i, ref] of legacy.entries()) {
        const lctx = levelContext(ctx, ref.id);
        const run = await playLevel(lctx, game.page, false);
        if (!checkFinish(st, lctx, run, null, `a player can finish ${ref.id} in chapter-select mode`)) break;
        const next = legacy[i + 1];
        if (next) {
          await game.page.keyboard.press('Enter');
          const got = await waitForPlay(game.page, next.id);
          if (!st.check(`Enter at results of ${ref.id} loads the next original chapter`, got === next.id, `loaded "${got}"`)) break;
        } else {
          await enterToMenu(st, game.page, ref.id);
        }
      }
      st.check('chapter-select run has no browser errors', game.errors.length === 0, game.errors.slice(0, 5).join(' | ') || 'none');
    } finally {
      await game.close();
    }
  }

  const cedar = levelContext(ctx, JOURNEY_ENTRY_ID, journeyPaths.rope);
  const rope = await openGame(cedar, { query: CAMPAIGN_QUERY });
  try {
    const run = await playLevel(cedar, rope.page, true);
    checkBranch(st, 'Cedar rope shortcut', cedar, run, journeyPaths.covered);
    const next = campaign[1]!.id;
    if (checkFinish(st, cedar, run, next, 'the exposed rope route reaches Cedar Shrine without an intermediate result')) {
      const got = await waitForPlay(rope.page, next, 1);
      st.check('the rope route continues automatically from Cedar Shrine', got === next, `loaded "${got}"`);
    }
    st.check('the rope route has no browser errors', rope.errors.length === 0, rope.errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await rope.close();
  }

  const ridge = levelContext(ctx, WATCHTOWER_ID, ridgePaths.shortcut);
  const shortcut = await openGame(ridge, { query: `${CAMPAIGN_QUERY}&level=${WATCHTOWER_ID}` });
  try {
    const run = await playLevel(ridge, shortcut.page, true);
    checkBranch(st, 'Watchtower shortcut', ridge, run, ridgePaths.switchback);
    const next = campaign.at(-1)!.id;
    if (checkFinish(st, ridge, run, next, 'Watchtower shortcut reaches its exit without an intermediate result')) {
      const got = await waitForPlay(shortcut.page, next, 1);
      st.check('the Watchtower shortcut continues automatically to Summit', got === next, `loaded "${got}"`);
    }
    st.check('the Watchtower shortcut has no browser errors', shortcut.errors.length === 0, shortcut.errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await shortcut.close();
  }
}
