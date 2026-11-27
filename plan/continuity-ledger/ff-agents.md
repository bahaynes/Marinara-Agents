# Replacing Freaky Frankenstein's Internal States with Marinara agents

Status: plan, 2026-11-27 (Ben). Nothing built. Part of the continuity work (`README.md`); success measure is spec 1.

## Why

Erin's chats run Freaky Frankenstein 5.4 with `state_mode` = Internal and six modules (Agenda, GM's Notebook,
Bonds, Thoughts, DnD, Inventory). Opus writes an internal-states block at the end of every reply:
**53% of each reply, about 860 output tokens a turn** (379 of 410 replies since 11-20). Those tokens are Claude
subscription output, so they limit how many turns she gets a week. Old blocks stay in the narrator's history with
HTML tags stripped, so Opus reads its previous state each turn.

Her Marinara trackers already run alongside it (character tracker, persona stats, quest, world state, custom
tracker, NPC registry, Lorebook Keeper; local Gemma). The preset has a built-in `state_mode` = Agents toggle that
switches the six Internal sections off and leaves state to Marinara agents, with the prose instructions unchanged.
So the replacement is a toggle flip plus agents that are good enough. This plan finds out whether they are.

## Rule: agents never see the block

Every input an agent gets is stripped of the preset's block: everything from `<!-- GFX_START -->` to
`<!-- GFX_END -->` in every message, including the reply being tracked. Otherwise an agent copies Opus's state and
the test measures copying. This matches live Agents mode, where the block does not exist. (The first replay, run
and stopped 11-27, broke this rule: its input held Opus's previous blocks. Its outputs are in `~/.trash`.)

## Step 1: map modules to agents

For each Internal module, name the agent and output field that would carry it, from the agents' real output
(`agent_runs`) and their prompts. Draft, to verify:

| FF module / section | Marinara agent | Expected gap |
|---|---|---|
| Quests | quest | probably covered |
| Inventory, feats, titles | persona stats; Quartermaster package | titles/feats? |
| Thoughts | character tracker | probably covered |
| NPC agendas: body, circle | character tracker, NPC registry | |
| NPC agendas: agenda steps, aware, fibs | none (knowledge ledger, spec 4, is the planned home) | gap |
| Bonds | none (relationship tracker redesign, parked) | gap |
| GM's Notebook (secrets, plants) | none; Lorebook Keeper / long-term memory only in part | gap |
| Physics, engine & world | world state (env); positions: none | partial |
| DnD simulator | stays in the preset (works in Agents mode) | none |

The gaps are the build list. Step 2 reports them per module and does not hide them in an average.

## Step 2: offline replay with the real agents

- **Turns:** a run of consecutive Dartalia Two turns, so state builds and snowballs the way it would live.
  Proposed: 60 turns, the first 10 warm-up, 50 scored (numbers are settings).
- **Agents:** Erin's agent configs and prompts, run by Engine code (the agent pipeline), on local Gemma as
  configured. Each turn's agents see the stripped history and their own previous outputs only. They run against a
  scratch copy of the chat, never her instance. The runner is the first build task; check the existing replay
  scripts (`~/codex-eval/scripts/ledger_replay.mjs`, `tracker_export.cjs`) before writing a new one.
- **What is scored:** the agent state as the narrator would read it in Agents mode (the injected tracker context),
  against Opus's block for the same turn.
- **Judge:** GLM on NanoGPT. For each item in Opus's block: covered / partial / missing / contradicts, plus agent
  items that contradict the prose. About 0.4M tokens for 50 turns.
- **Two kinds of item, scored apart.** Observable state (body, location, inventory, quests, who is present) can be
  derived from the prose. Planning state (agenda steps, fibs, notebook plants, secrets not yet shown) is Opus's own
  forward plan, and no tracker can derive it from prose. A miss there is expected and means the narrator loses its
  planning scratchpad in Agents mode. If that matters, the fix is a slim planning module kept in the preset, not a
  tracker.
- **Cost columns:** agent calls and local seconds per turn, against about 860 Opus output tokens saved.

The reference is Opus's block, not the truth: the test measures whether agents give the narrator the state Erin
plays with today.

## Step 3: live, Erin's call

If observable state matches well enough (threshold Ben sets) and the gaps are built or accepted, Erin decides
whether to flip `state_mode` to Agents on a chat. Compare by narrator model (spec 3): fix rate (swipes, edits) per
reply, Opus output tokens per turn, and turns a week. The toggle is per chat, so the comparison alternates periods
unless the Engine gains a per-turn preset-choice flip (small, generic; would make it a randomised test).
