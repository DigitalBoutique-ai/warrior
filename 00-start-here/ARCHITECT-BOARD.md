# 🏗️ ARCHITECT BOARD (OVERSEER DIRECTIVES)

> **CLAUDE CODE MANDATE:** You must read this file before writing any code, modifying any schema, or running any tests. If there are items under [PENDING EXECUTION] or [DRIFT WARNING], you must resolve them first.

## [DRIFT WARNINGS]
1. **DANGEROUS SCHEMA DRIFT (`levels/level.schema.json`):** The schema violates `00-start-here/PHASE-0-DECISIONS.md` by exposing fields that were explicitly cut in Q1, Q2, Q2c, and Q3. Remember Q4 Amendment 2: *"a field an agent sees is a field it wires up."*
2. **LINTER SEVERITY DRIFT (`tools/lint-level.mjs`):** `NO_FALL_PLANE` and `FALL_DAMAGE` are currently warnings (`W`), which do not fail the build (`Exit 0`), and the Q2 patroller `speed`/`phase` check is missing.

## [PENDING EXECUTION]
Execute the following fixes in blast-radius order and run a before/after grep audit:

1. **Enforce Q2c Schema Cuts (`levels/level.schema.json`):**
   - Remove `"fire"` from `properties.hazards.items.properties.type.enum`.
   - Remove `"torch"` from `properties.interactables.items.properties.type.enum` (or remove `interactables` entirely if gate puzzles are deferred per Q3).
2. **Enforce Q1 & Q3 Traversal-Only Locks (`levels/level.schema.json`):**
   - Restrict `properties.goal.properties.type.enum` strictly to `["reach"]` (remove `"collect_all"`, `"defeat_all"`, `"strike"`).
   - Remove `collectibles` from top-level `properties` (deferred post-gold per Q3).
   - Remove `"charger"`, `"ranged"`, `"blocker"`, `aggroRadius`, and `hp` from `enemies`. If `patroller` remains as a deterministic moving obstacle per Q2, add `speed` and `phase` to its schema properties and enforce their presence/bounds in `tools/lint-level.mjs` with error code `PATROLLER_TIMING`.
3. **Upgrade Linter Severities (`tools/lint-level.mjs`):**
   - Change `NO_FALL_PLANE` and `FALL_DAMAGE` from `W(...)` (warn) to `E(...)` (error) so they fail CI builds as required by Q4.
   - Add the Q2 patroller `speed` and `phase` error check to `lintLevel()`.
4. **Verify Playbook Session Target (`00-start-here/AI-GAME-BUILD-PLAYBOOK-v2.1.md`):**
   - Grep `00-start-here/` for `15-25` or `45s` and mark any remaining instances SUPERSEDED by the Q3/Q4 budgets (8-12 min session, <=12s bot / 25-35s human segment).
5. **Re-run Linter & Tests:**
   - Run `node tools/lint-level.mjs levels/00-gym.json assets/dist/manifest.json` and ` tools/example-level.json` to verify all valid levels still pass and broken levels fail.

## [RESOLVED / LOCKED]
- `levels/level.schema.json`: `additionalProperties: false` and absence of `score`/`par_time`/`rank` verified.
