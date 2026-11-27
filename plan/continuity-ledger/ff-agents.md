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

Verified 2026-11-27 against the preset's module text, Opus's 397 blocks since 11-20 (section sizes), and the
3,496 agent runs on Dartalia Two (output fields and fill rates). Share = that section's part of the block.

| FF section (share) | What the preset asks for | Marinara today | Verdict |
|---|---|---|---|
| NPC agendas (26%) | per named NPC: agenda, step n/max, location; off-screen NPCs advance a step a turn; completion effects; plus aware (secrets), fibs, circle, body | character tracker: present cast only, mood/appearance/outfit/thoughts, `customFields.status`; NPC registry: roster and looks | **gap**: agendas and off-screen ticking; aware/fibs are the knowledge ledger (spec 4) |
| GM's notebook (16%) | up to 20 entries: [R] rules and knowledge limits, [T] threads and foreshadowing, [D] checks; pruned oldest-first | Lorebook Keeper writes scene log and NPC entries to lorebooks, not a working list; quest covers some threads | **gap** |
| Bonds (13%) | NPC↔user BOND (−5..+20), Sparks, Grudge; Sparks convert to BOND every 5 turns, Grudge halves gains; tiers and physical gates drive behaviour | `relationship-tracker` 0.7.3 (installed, not active here): text labels between character *cards* plus persona perception; no numbers, no gates, NPCs that are not cards not covered | **gap** (the tracker is a different model) |
| Inventory & skills (12.5%) | user only: items, titles/skills, status conditions, roll modifiers | persona stats: four need bars plus a status line; `inventory-tracker`, Quartermaster: items/gear (not active here) | **partial**: items via a package; titles and modifiers gap |
| Internal thoughts (10%) | up to 3 NPCs, off-screen allowed, 10–40 words | character tracker `thoughts`, filled on 851 of 857 entries; present cast only | **covered** (off-screen NPCs missing) |
| Quests (10%) | main and side quest, progress, reward | quest agent: name, objectives, rewards, notes; updates on 172 of 262 turns | **covered** |
| Physics & world (7%) | environment; positions, distances, line of sight | `world-state` (enabled, not active on this chat): date, time, weather, location | **partial**: positions gap |
| DnD sim (6%) | DC, roll, outcome | stays in the preset; its section supports Agents mode | stays |

Not used by Erin: Chekhov's Gun, World Sim, Twitter feed.

**The gaps are 55% of the block** (agendas, notebook, bonds), so Agents mode today would drop most of it.

**Rules go with the state.** Several modules are rule engines, not just state: bond tiers gate touch and intimacy,
agendas set how an NPC enters a scene. Those rules live in the Internal-only preset sections, so Agents mode drops
them too. A replacement agent must inject its rules (static, cacheable text) along with its numbers.

**Math in code.** BOND/Sparks/Grudge arithmetic, the every-5-turns conversion, agenda step ticking and notebook
pruning are code; the model only classifies the turn (which NPC had a positive interaction or a slight, whose
agenda step completed, which notebook entries to add or close). That is what Gemma can do reliably.

### Build list, by share

1. **NPC agendas agent**: agenda, step, location per named NPC; code ticks off-screen NPCs; Gemma proposes new
   agendas and marks completions. Uses the NPC registry roster for names. Aware/fibs wait for the knowledge ledger.
2. **GM's notebook agent**: a 20-entry working list with [R]/[T]/[D] types, add/close per turn, oldest pruned in
   code. Overlaps the quest agent on threads; split by rule (quest = goals with objectives, notebook = the rest).
3. **Bonds agent**: FF's numeric model per NPC↔user, arithmetic in code, Gemma classifies interactions; injects
   the tier and gate rules. Separate from `relationship-tracker`, which tracks something else.
4. **Inventory & skills**: enable an existing item tracker for items; titles, status and modifiers either as
   custom-tracker fields or a small addition. Smallest gap.
5. **Positions** for physics: a world-state custom field, if Erin's chats need it.

Step 2 reports each module apart and does not hide gaps in an average.

### Decisions (Ben, 2026-11-27)

- **Exit gate: Erin prefers it.** She has turned off most of what was built for her. Done means she chooses
  these agents over her ChatGPT copy-paste codex and over Frankenstein's block. Matching Opus's block (step 2) is
  only the entry ticket to offering it. It is a high bar.
- **Three packages**, one per gap (agendas, notebook, bonds), so each can be enabled alone. The fork's other
  unfinished packages get cleaned up for the same reason: built, never adopted.
- **Agendas have a cap, like the quest tracker's WIP limit.** Every named NPC is tracked; only the active ones
  (cap is a setting, default **5**: the median NPC agendas in Opus's blocks) are surfaced to the narrator. Off-screen ticking runs for all of them in code.
- **Who broke it: narrator or agent.** When the narrator moves an NPC the agent did not surface, or acts against a
  surfaced agenda, the agent's output records which case it was:
  - *Unsurfaced NPC acts*: the narrator pulled them in for the scene. Not a narrator error; the agent should
    promote that NPC to active. If this happens often, the surfacing rule is wrong (an agent problem).
  - *Surfaced agenda contradicted*: the narrator ignored what it was given. That is a narrator problem, or the
    injection wording; count it per narrator model.
  These counts go to the narration matrix, so a bad result is assigned to the right side before anyone changes
  the agent.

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
