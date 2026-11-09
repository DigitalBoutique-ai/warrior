# Open questions — the non-blocking protocol

**Agents must never print a question and wait.** The reviewer is asynchronous and may be minutes
away. A blocking question does not get answered faster by being asked; it just transfers the wait
to whoever happens to be in the room, which is how a human ends up hand-relaying A/B/C answers
between terminals.

## The protocol

When you hit a decision you would have asked about:

1. **Decide it.** Take the most reasonable reading.
2. **Append an entry here** — the question, the options you saw, the option you took, and the
   argument for it. Status `PROVISIONAL`.
3. **Keep working** on that basis. Do not stop, do not ask, do not idle.

The reviewer reads this file, then either sets `status: CONFIRMED` or writes an override as a new
decision entry in `PHASE-0-DECISIONS.md`. Re-read this file at every natural checkpoint and
reconcile.

Overriding a provisional decision costs one commit. Blocking on it costs a person's morning. The
asymmetry is the whole reason for this file.

## The one exception

Stop and wait **only** when a decision is both irreversible and could reasonably go either way —
a destructive migration, a production deploy, a financial commitment, publishing something
externally. Then do the preparatory work, set out the decision clearly, and stop there.

"I would like a second opinion" is not that exception. Decide, record, continue.

## Entry format

```
## OQ-001 — <the question in one line>
raised: <date> by <session/branch>
options: A <...> | B <...> | C <...>
took: B
because: <the argument, two or three lines>
status: PROVISIONAL        # PROVISIONAL | CONFIRMED | OVERRIDDEN by D-0NN
```

---

## OQ-001 — SPEC needs a premise sentence, but the interview never asked the premise question
raised: 2026-11-08 by phase0-spec
options: A draft it from locked artifacts | B leave it blank, blocking Gate A | C ask
took: A
because: Gate A's test is "describe the game in 20 seconds", and that can't run with a blank
premise. The sentence uses only what is already locked: the title, STYLE-BIBLE §7's exile, Q5's
ascent, Q2's torii and crow channels. No mechanic hangs off it, so overriding it costs one line.
status: PROVISIONAL

## OQ-002 — Where does the machine-checked NOT table live?
raised: 2026-11-08 by phase0-spec
options: A in SPEC.md between markers, parsed by the lint | B a JSON file that SPEC.md copies | C both
took: A
because: one copy. SPEC.md is what agents read, and tools/lint-not-list.mjs parses that exact table.
A JSON file plus a prose table is two sources, which is the drift class D-002 exists to stop.
status: PROVISIONAL

## OQ-003 — The NOT list has rows that are violated today, before the schema cut. Is CI red until it lands?
raised: 2026-11-08 by phase0-spec
options: A CI red | B rows marked pending, CI green | C per-check `!` marks for known-open checks, CI green
took: C
because: A blocks every PR on queued work. B lets a pending row absorb new violations: row 14 was
pending only for `damage`, so a new `playerHealth` would have passed. Tested: it slipped through
under B and is caught under C. A `!` check that starts holding also fails the lint, so the marks
can't go stale.
status: PROVISIONAL

## OQ-004 — How does a `src` NOT check match identifiers?
raised: 2026-11-08 by phase0-spec
options: A plain grep | B whole identifiers only | C comments stripped, identifiers split on camelCase/snake_case, word match
took: C
because: A fires on comments ("number lives in TUNING") and on substrings (`hp` inside unrelated
words). B misses `playerHealth`. C catches compound names and ignores prose. String literals are
still scanned, deliberately: `'collect_all'` in a type union is a real reference.
status: PROVISIONAL

## OQ-005 — P0.1 asks for placeholder tuning constants. The engine already has measured ones.
raised: 2026-11-08 by phase0-spec
options: A placeholders as written | B the measured values, each citing its source constant
took: B
because: placeholders in SPEC.md would disagree with TUNING and the MOVE table on day one, which is
the drift MEASUREMENTS.md warns about. The prompt predates the gym measurements.
status: PROVISIONAL

## OQ-006 — Q7 is half built (lint:not-list exists, the schema cut does not). What goes in its implemented_by?
raised: 2026-11-08 by phase0-spec
options: A this commit | B leave empty until the cut lands
took: B
because: D-002 says the field stays empty until the commit implementing the decision lands. A
partial fill would assert the code has properties it lacks. The open part is tracked visibly by the
`!` checks in SPEC §7. Q4 got `afb3e4b` because it is fully built.
status: PROVISIONAL

## OQ-007 — Does the patroller stay in `enemies` or move to `hazards`?
raised: 2026-11-08 by worktree-schema-cut
options: A keep `enemies` with only patroller allowed | B move to `hazards`, remove `enemies`
took: B
because: SPEC §7 row 1 requires the schema to reject `enemies`, and Q6 says a hazard is a moving fall
plane. The Architect Board allowed either ("if patroller remains"), so this satisfies both.
status: PROVISIONAL

## OQ-008 — What units do a hazard's `speed` and `phase` use?
raised: 2026-11-08 by worktree-schema-cut
options: A `speed` in u/s, `phase` in seconds | B `speed` in cycles/s, `phase` a fraction in [0,1)
took: B
because: Q6 defines position as a function of `phase + t*speed`, so both must share a unit, and a
fraction gives `phase` a real bound. `speed` has no upper bound because none has been measured.
No engine code reads these fields yet, so overriding costs one commit.
status: PROVISIONAL

## OQ-009 — Should `FALL_DAMAGE` be an error when Q6 removed damage from the game?
raised: 2026-11-08 by worktree-schema-cut
options: A error, as the Architect Board directs | B keep the warning | C error, renamed `DROP_LIMIT`
took: A
because: the Board directs it, and exceeding a measured `maxDrop` is still an unproven route. The name
is now misleading, since nothing takes damage. Q4 names the code but does not set its severity, so
this rests on the Board, not on Q4. C is worth doing if the reviewer agrees.
status: PROVISIONAL

## OQ-010 — The example level names a refused mechanic and uses a chapter 3 move in chapter 2. Fix both?
raised: 2026-11-08 by worktree-schema-cut
options: A only remove the fields | B also rename it and move it to chapter 3
took: B
because: Q7 says agents copy examples more faithfully than they follow rules. "Temple of Silent Bells"
names a refused puzzle, and `via: platform` arrives in chapter 3 (Q5). `lighting.sunAngle` and
`intensity` are also gone from the example, because row 16 refuses them.
status: PROVISIONAL
