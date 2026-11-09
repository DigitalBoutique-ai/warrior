# Handoff: worktree-schema-cut (DO NOT LAND)

Written by /eod, 2026-11-09 00:30 PT. This branch is local only and based on `1191a34`, which
`main` has long passed. It exists so the work is not lost in an uncommitted worktree.

## Where things stand

- This branch applied a pasted "Architect Board" directive on 2026-11-08 around 07:10: schema cut,
  patroller moved to `hazards`, `PATROLLER_TIMING`, and `NO_FALL_PLANE`/`FALL_DAMAGE` as errors.
- It passed every check at its own base. That says nothing about current `main`.
- Another session landed its own schema cut in `19234ab`, and `main` has moved on by hundreds of
  commits since. Nearly everything here is redundant.

## Why it must not land

- `PHASE-0-DECISIONS.md` says "`NO_FALL_PLANE` and `FALL_DAMAGE` warn, structural faults error", and
  `CLAUDE.md` ranks that file highest. The severity change here contradicts it. Only a later entry
  in that file, approved by Tim, can change it.
- `00-start-here/ARCHITECT-BOARD.md` tells agents they "must resolve" its items first.
  `state/REVIEW-BOARD.md` says outside findings are proposals, not orders. The text is also
  truncated: the paste cut off inside `[RESOLVED / LOCKED]`, and that partial line was left out.
- OQ-007 to OQ-010 here were numbered at this base and collide with entries on `main`.

## Pick up next

1. Decide whether to delete this worktree and branch. Recommended: yes. Awaiting the owner's answer.
2. If the Architect Board's concerns still matter, file them in `state/REVIEW-BOARD.md`, each with a
   falsifiable `check:`.

## Worth keeping

- `PATROLLER_TIMING` as a named code: `main` enforces patroller timing under a different name. Not
  worth a change by itself.
- `FALL_DAMAGE` is a misleading name now that Q6 removed damage from the game. `DROP_LIMIT` would
  read better. This is a proposal for the review board, not a decided change.

## What surprised us

- `main` moved 251 commits in one day across several sessions, so any worktree goes stale within hours.
  Fetch first and check `state/CLAIMS.jsonl` before starting work.
- This repo uses Git LFS. A fresh clone fails at checkout without `git-lfs`, and the playtest
  harness needs Playwright's pinned Chromium (`npx playwright install chromium`).

## Checks at this commit

`lint:levels`, `lint:not-list` and `typecheck` all exit 0, run by /eod at 00:30. The browser playtest
was skipped under EOD rules; its last pass on this code was on 2026-11-08.
