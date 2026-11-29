# Warrior: The Road to the Summit

The first playable slice is implemented as The Cedar Shrine (D-032). It opens inside
the courtyard and finishes at the shrine after either crossing. Later ridge and summit
sections remain design targets.

The game opens with a fight in the courtyard. Its far gate leads into a connected
mountain journey with wooden bridges, turns, and route choices. The player can read
the next destination from the landscape and reaches a single finish at the summit.

## What a run feels like

```mermaid
flowchart LR
    C[Courtyard fight] -->|Timber bridge| G[Cedar grove]
    G -->|Covered footbridge| S[Shrine checkpoint]
    G -->|Suspension bridge shortcut| S
    S -->|Switchback plank bridges| R[Watchtower ridge]
    R --> F[Summit finish]
```

| Place | What happens |
| --- | --- |
| Courtyard | Play puts the warrior inside the square, with swordsmen in view and crows circling above. A short sword prompt appears as the first guard approaches. Clearing the fight opens the far gate and reveals the route onward. |
| Cedar grove | A broad timber bridge takes a turn across a stream into a wooded clearing. The player can see the next torii from the bridge. A short climb and a fight among the trees give this stop a purpose. |
| Shrine ravine | The route splits. A covered wooden footbridge and stairs take the safer way to the shrine. A higher rope suspension bridge offers a quicker crossing with a visible timing challenge. Both routes reach the shrine checkpoint. |
| Watchtower ridge | A zigzag of plank bridges connects rock shelves at different heights. One crossing has a missing plank wide enough to read from the approach and small enough for a regular jump. A ridge fight and a final climb lead to the summit. |

Aim for 15–20 minutes on a first run. Give each added section its own destination,
obstacle, and payoff. Use a 3–5 minute playtest of the courtyard-to-shrine route to
set the pace before extending the rest of the mountain. Checkpoints should keep
retries short, especially before the exposed bridge and after the routes rejoin.

Keep the ink style and 3D cliffs. Use the warm wood inside the existing value ramp,
and keep vermilion for the torii. Give each bridge a different silhouette, sound
and approach. Give the suspension bridge moving ropes and creaks in the first slice;
the deck begins as a stable surface. Keep ordinary walls that were sized for double
jumps at a comfortable single-jump rise. Save double jump for wider gaps where the
landing and the takeoff are clear.

The opening crows circle above the combat space, with visible wingbeats and short
glides. A separate perched crow still lifts off next to its timed hazard to tell the
player when to cross. Height, placement and movement distinguish the two at a glance.

## Phase 0: Reuse the current game

| Existing capability | Reference for implementation |
| --- | --- |
| Courtyard clash, goal that waits for every guard, and a working exit door | `tools/levelgen/courtyard-05.mjs`, the `level` object and gate boxes. `src/main.ts`, `rulesTick` and its goal guard. |
| Chapter ordering and selection | `src/systems/progression.ts`, `entryLevel`, `nextLevel` and `chapterChain`. `src/main.ts`, `boot`, `startGame` and `startLevel`. |
| Decode the next area before changing scenes | `src/loaders/level.ts`, `loadLevel(id): Promise<LevelData>`, `prepareLevel(data): Promise<PreparedLevel>`, `buildLevel(data, physics): LevelInstance` and `dispose()`. `src/main.ts`, `install`. |
| World-space turns, measured jumps, and box collision | `levels/02-cliff-seam.json`, the corridor's X/Z waypoints. `tools/levelgen/courtyard-05.mjs`, the corner-based box helper. `levels/level.schema.json` and `tools/lint-level.mjs`. |
| Timber dressing and crow flight driven by the game clock | `src/loaders/courtyard.ts`, the gate planks. `src/loaders/level.ts`, `crowAt(h, t, out)` and render interpolation. |
| Real input, checkpoint, and performance coverage | `tools/harness/reachable.ts`, `nav.ts`, `sweep.ts`, `touch.ts`, `ambient-motion.ts`, `post.ts`, and `counters.ts`. Follow-camera probes in `tools/harness/camera-room.ts`. |

The current runtime has one active level and one authored critical path per file.
There is no existing world streaming or fork validation API. Keep one active physics
scene initially. Build on the current level loader and add explicit arrival links and
route coverage where needed. Keep the existing standalone level tests so chapter
authoring remains independently testable.

## Phase 1: Make the opening worth playing

1. Use the courtyard as the prologue. Put the starting checkpoint inside the square
   with a clear view of the fight. Give the guards readable approaches and enough
   room for a new player to move. Keep the fight-to-open-gate objective.
2. Add a small flock over the courtyard with flight driven by fixed game time.
   Give the flock an explicit render tag and keep it out of hazard logic. Count
   flock motion separately in the existing ambient motion check.
3. Finish the Cliff Seam's single-jump wall and give players a run-up at the
   checkpoint before the first long double-jump gap.

Verify normal Play starts in the courtyard, the guards can be defeated and the exit
opens, the crows are visible from the follow camera, and death restarts inside the
square. Verify the lower wall with one held jump and no air jump or climb, and verify
that both a fresh run and a checkpoint retry can cross the long gap. Use the existing
fight, touch, nav and replay coverage as the starting point.

## Phase 2: Build the first continuous route

1. Add the timber bridge from the courtyard to the grove and turn the route across the
   mountain. Build a deck with simple collision underneath the planks and rails. The
   deck is the playable surface, and the plank detail follows those bounds.
2. Connect the gate and bridge through the same run. For the first join, prepare the
   next area while the player approaches, then align the destination to the end of
   the bridge or the bend beyond it. Carry the player's direction, camera, input,
   journey progress and most recent checkpoint across. Keep the music running. If
   the next area loads slowly, use a short covered crossing or gate hold and resume
   into the same view.
3. Give the grove a small route fork that rejoins at the shrine. Provide a distinct
   practical choice: a steadier covered path takes longer, or a shorter exposed
   span has a readable gap or hazard.

Verify the player can get from the starting fight through the grove and to the shrine
without pressing Continue. Try both routes on keyboard and touch. Fail at each
crossing and check that the most recent torii is safe and the return leg works.
Measure transitions on a phone and test a slow load; turning the camera must not hide
the landing or make the previous area look unfinished. Reuse the loader prepare step
and the existing scene disposal path to keep memory bounded.

## Phase 3: Expand outward

Dress the shrine fork with its covered and suspension bridges. Add the switchback
plank bridges and the watchtower ridge using the validated crossing patterns. Add destinations and encounters to reach
the time target. Keep each branch bounded and let paths rejoin before they introduce
a required move. Give players a clear approach, sight of the next landing, and a
choice they can understand before jumping.

Require each authored branch to have a tested start, rejoin and respawn path. The
existing single `critical_path` only proves the main route. Add route fixtures and
run each through the movement and phase checks instead of treating the first green
path as proof of the entire area.

## Phase 4: Prove the full journey

Start from the normal title, fight through the courtyard, take each branch in separate
runs, cross every bridge, and reach one finish at the summit. Run the existing
collision, camera, fight, replay and touch checks along with the new connected-run
checks. Keep standalone chapter tests independent of full journey handoffs.
Inspect elevated crossings from the actual follow camera. Check frame time
and scene budgets on desktop and phone, including at area joins.

Ask first-time players to tell us where they were going, what made them pick a route,
and where they felt they were repeating the same jump. Record their first-clear times,
where they got lost and which fights or crossings they wanted to try again. Use those
answers to tune the route before adding distance.

Update the governing decisions as each phase lands. The prologue changes the
courtyard's role in D-026. The flock adds a narrow exception to the ambient-motion
rule while preserving the hazard cue. Connected areas and alternate paths update
the chapter and completion rules in Q4/Q5 and the single-route rule in NOT #12. Keep the current decisions and handoffs
as historical references and audit their active downstream instructions.
