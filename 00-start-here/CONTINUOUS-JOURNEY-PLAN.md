# Warrior: The Road to the Summit

D-033 connects The Cedar Shrine, Lower Stair, Cliff Seam, Drifting Stones, Watchtower Ridge,
and Summit Ridge in one run from **Play**. The courtyard opens the game and arriving at
the summit shows the only campaign results screen. **Chapters** keeps the original selection and progression.

## What a run feels like

```mermaid
flowchart LR
    C[Courtyard fight] -->|Timber bridge| G[Cedar grove]
    G -->|Covered crossing| S[Cedar Shrine]
    G -->|Rope shortcut| S
    S --> L[Lower Stair]
    L --> F[Cliff Seam]
    F --> D[Drifting Stones]
    D --> W[Watchtower Ridge fork]
    W -->|Upper plank switchbacks| A[Ridge courtyard]
    W -->|Lower rope shortcut| A
    A -->|Clear two guards and cross the final span| R[Summit Ridge]
    R --> T[Summit finish]
```

| Place | What happens |
| --- | --- |
| The Cedar Shrine | Three swordsmen approach in the courtyard as crows circle. Hold C or step aside when a bird signals a dive. Clearing the guards opens the gate. A timber bridge reaches the grove, where a covered crossing and a rope shortcut rejoin at the shrine. |
| Lower Stair, Cliff Seam, Drifting Stones | The climb runs through the original stone paths, cliff ledges, moving platforms and timed hazards. The perched crow still cues its nearby hazard. |
| Watchtower Ridge | Upper plank bridges turn across the slope. A lower rope bridge and a single-jump climb offer a shortcut. Both routes reach a checkpoint and two guards. Their gate leads to the last span under the watchtower. |
| Summit Ridge | The summit path and timed crossings lead to the final torii. |

The first-player targets are **3–5 minutes** through the opening and **15–20 minutes**
for a full first clear. Use player observation to evaluate those targets. Automated clear
times describe the route and regressions.

## Phase 0: Reuse the current game

| Existing capability | Reference for implementation |
| --- | --- |
| Courtyard clash, goal that waits for every guard, and a working exit door | `tools/levelgen/courtyard-05.mjs`, the `level` object and gate boxes. `src/main.ts`, `rulesTick` and its goal guard. |
| Chapter ordering and selection | `src/systems/progression.ts`, the default run order and legacy chapter chain. `src/main.ts`, `boot`, `startGame` and `startLevel`. |
| Decode the next area before changing scenes | `src/loaders/level.ts`, `loadLevel(id): Promise<LevelData>`, `prepareLevel(data): Promise<PreparedLevel>`, `buildLevel(data, physics): LevelInstance` and `dispose()`. `src/main.ts`, `install`. |
| World-space turns, measured jumps, and box collision | `levels/02-cliff-seam.json`, the corridor's X/Z waypoints. `tools/levelgen/courtyard-05.mjs`, the corner-based box helper. `levels/level.schema.json` and `tools/lint-level.mjs`. |
| Timber dressing and crow flight driven by the game clock | `src/loaders/courtyard.ts` for timber. `src/loaders/courtyard-flock.ts` for the courtyard flock, and `src/loaders/level.ts` for the perched hazard cue. |
| Real input, checkpoint, and performance coverage | `tools/harness/reachable.ts`, `nav.ts`, `sweep.ts`, `touch.ts`, `ambient-motion.ts`, `post.ts`, and `counters.ts`. Follow-camera probes in `tools/harness/camera-room.ts`. |

The runtime keeps one active physics scene. Each area owns its authoring data and
stand-alone tests. The campaign uses an explicit run order and automatically installs
the prepared area when the player reaches the current goal.

## Phase 1: Opening fight and single-jump walls (D-031, D-032, D-034)

1. Use the courtyard as the prologue. Put the starting checkpoint inside the square
   with a clear view of the fight. Give the guards readable approaches and enough
   room for a new player to move. Keep the fight-to-open-gate objective.
2. Give the Cedar Shrine courtyard a small 3D flock driven by fixed game time.
   One bird at a time warns and swoops while a guard stands. C to kneel or a
   sidestep evades it. Contact briefly interrupts offense and sprint. Keep the
   flock separate from the perched hazard cues and identify it in ambient-motion.
3. Finish the Cliff Seam's single-jump wall and give players a run-up at the
   checkpoint before the first long double-jump gap.

Verify normal Play starts in the courtyard, the guards can be defeated and the exit
opens, the flock is visible from the follow camera, and a crow swoop can be
avoided or recovered from in the square. Confirm death restarts in the square.
Cross the lower wall with one held jump, then cross the long gap from both a fresh
run and a checkpoint retry. Use the existing fight, touch, nav and replay coverage.

## Phase 2: The Cedar Shrine (D-032)

The first slice connects the courtyard, grove and shrine inside one level file.
The fork gives players a choice between a covered route and the exposed rope shortcut.
Each route has its own harness fixture. The opening crows follow the game clock,
and the fight adds close framing, C to kneel, E for an airborne kick, and recorded
slow-motion replays. The Cedar Shrine remains playable on its own through Chapters.

## Phase 3: The six-area campaign (D-033)

An interior torii joins the next area at its authored spawn without a Continue button.
The run clock, death count and music carry forward. Each area starts fresh checkpoints,
hazard timing and recorded exchanges. During a slow load the exit frame holds with a
status message, and a load failure offers a retry.

The Watchtower Ridge fork gives the upper plank switchbacks and lower rope shortcut a
shared checkpoint before the guards. The ridge fight uses the same close framing,
sword, kneel, airborne kick and slow-motion replay as the opening. Each alternate
crossing has a fixture alongside the area's one `critical_path`. Keep ordinary rises
inside the measured single-jump envelope and the bridge collision aligned with the deck.

## Phase 4: Prove the full journey

Start from the normal title, fight through the courtyard, choose alternate branches in
separate runs, and reach one result at Summit Ridge. Exercise the same joins on a slow
load and a failed load that succeeds after retry. Check that the original Courtyard
still opens through Chapters and that an original chapter run retains its progression.

Cover both forks from the approach through their rejoin. Test a fall and checkpoint
retry at each crossing, then test the fight camera and replay in both encounter areas.
Check touch input and inspect elevated landings from the follow camera. Measure frame
time and transitions on desktop and phone.

Ask first-time players where they were going, what made them choose a route, and
which fights or crossings they wanted to try again. Record their first-clear times and
where they got lost before adjusting pace or adding distance (OQ-087).
