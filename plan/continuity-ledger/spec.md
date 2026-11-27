# Continuity Ledger: spec v1.3

Status: **Q0–Q4 decided; evaluation is in flight with Bayesian updating (section 3); next is the minimal ledger build.** v1 2026-11-22; v1.1 after `red-team.md`; v1.2 adds edit records and Erin's codex gap (1.1).
Index, TODO and links: `README.md`.

## 1. Goal

Fewer continuity breaks that a player notices and has to fix, and, concretely, **Erin no longer hand-maintaining a
ChatGPT codex** to keep her story straight (section 1.1).

The measure is what players actually had to do: personal notes (`message.extra.privateNote`), classified by hand,
and hand edits of generated messages, which we want as few as possible. Today an edit leaves no trace: the Engine
overwrites the message and its stored swipe, so 11-22 found zero detectable edits in Erin's chat. Recording them needs
one small, generic Engine change, kept in its own commit: on a user edit of a generated message, keep the pre-edit
text and a timestamp in the message's `extra`. That is an edit record, not tracker code, so it fits P4. Fact-coverage
scores from model-made fact lists are not the measure.

**Success, as Ben defined it (2026-11-27):** a change succeeds if it lowers how often players have to fix a reply:
fewer hand edits, fewer or resolved personal notes, fewer swipes. All three are recorded already, so no one has to
supervise agent output by hand; `scripts/outcome_rates.py` reports them per chat and narrator model, plus their
union (`fixed`: the reply was swiped, edited or noted). A thumbs up/down per reply, analysed the same Bayesian way,
is an option if the Engine adds it. Baseline since edit records began (11-22 to 11-27): Dartalia Two 14.7% of 279
replies fixed (Opus); Ben's "Arryn, Ellie" 15.2% of 79 (Sonnet) and 9.5% of 42 (Opus).

The 11-22 fact-list corpus (`~/codex-eval/*/…facts*`) is **retired as gold** (Ben's review, 2026-11-27): its facts
merge several messages and cite one (details first appear 1–10 messages earlier), keep surface trivia and miss the
ask-and-answer that matters, take out-of-story notes as story state, and split at the wrong unit. Every coverage
score built on it (1.1 below, the 11-22 spike numbers in `README.md`) is unvalidated.

### 1.1 What Erin's codex does that Marinara does not

Erin rebuilds a codex in ChatGPT and imports two things by hand. The first is a lorebook of five entries: the current
scene (constant), a relationship map, character profiles, world and mysteries, and continuity rules. The second is a
chapter archive she pastes section by section into a vector lorebook. Set against what runs in her chat today
(character tracker, persona stats, quest, Lorebook Keeper, CYOA, illustrator, aside):

The chapter archive is what Advanced Memory's scene records already are. After her 11-22 re-scan they are 33 scenes
of about 15 messages, and they scored well above her codex on the same facts (on the retired fact list, so unvalidated). Whether the live recall works for her
is still unverified (the Loki check in the TODO). Once it is, she can stop pasting the archive.

The current-scene entry is mostly tracker state: place, time and who is present (world state, which she does not
run, plus the character tracker), and open threads (quest). Its value over the trackers is that it is *correct*.
Her own canon audit lists stale tracker and Keeper entries ("Current Scene" entries from places she left days ago).
The fix there is retiring stale entries, not a new tracker.

The continuity rules (a minor's age, what a magical bond does not imply, which secrets are card-only) are per-chat
rules she writes once. Aside 0.9.0 does this: a note toggled "show to narrator" becomes an author's note in every story turn (built 2026-11-22, Ben's suggestion).

That leaves the relationship map and the who-knows-what table: her codex file 07, which carries a "do not assume"
column on every row. Nothing in Marinara produces either with message-cited "since" and "not yet" lines. Her play
style, where the narrator runs conversations between characters, often with private telepathy, is exactly the case
where the 11-01 plan found knowledge gating matters. **For Erin, relationships and knowledge are the gap.**

## 2. Decided principles

| # | Principle | Source |
|---|---|---|
| P1 | Every step works on local Gemma 4. Stronger models are a reference answer only. | Ben 11-22 |
| P2 | The model reports what changed as small ops. Code owns state, filtering, math and rendering. | 11-01 Gemma test |
| P3 | Models always return something. Never gate on "none"; filter in code. | 11-01 |
| P4 | Ships as a package in `fork/packages/`. No tracker code in the Engine fork. | Ben 11-22 |
| P5 | Advanced Memory is unchanged; it stays the general history layer. | Ben 11-22 |
| P6 | Volatile blocks sit past the cached prefix: the package block is injected before the last message (after the last assistant message on impersonate). | fork `capability-prompt-runtime.ts` |
| P7 | The prompt shows current facts only, each with "since M#" and, where it matters, a "not yet" line. | Ben 11-22; Erin's codex |
| P8 | Storage is an append-only assertion log anchored to message + swipe, resolved on read (npc-registry's graph). | 11-01 |
| P9 | Threads and the WIP limit stay in the quest board. | 11-19 |
| P10 | Gate before building: each gate can stop or redirect the work, and its bar is set before the run. | red team 11-22 |

## 3. Gates (in order)

**G1: choose the phase from what players had to fix.** Classify every personal note and edit record by cause, by
hand (not GLM: its reroll labels were 3 of 4 wrong). Ben's 19 notes so far (detail in `red-team.md`) are mostly
scene-logic slips and recurring tropes, and only 1 of 8 continuity notes is about who knows what. But they come from
Ben's chats and play style. Erin's need is documented by her codex (1.1), and it points at relationships and
knowledge. The two sources disagree because the players differ, so the phase choice is a product decision (Q0), not a
count.

**G2 and G3 run in flight, not in a lab (Ben, 2026-11-22).** A clean offline A/B on the main model would cost
hundreds of narrator generations on the Claude subscription, which is out of budget. The test runs instead on real
chats that are being played and read, as rows of the narration matrix (memory `narration_matrix`). Local Gemma can
check that the pieces work (the judge, the rendering, at-risk detection) before any chat sees them. It cannot stand
in for the narrator, because leaking is a property of the narrator model.

The ledger runs in **shadow mode** from the start. It extracts on every turn and always knows when a turn is
*at risk*: a present cast member does not know an open item. Only at-risk turns count, which concentrates the data
where the effect can show. On each at-risk turn, code decides whether to inject the block by **Thompson sampling**.
It draws a leak rate for each arm from its current posterior and shows the block if the "on" draw is lower. The
probability is clipped to a floor and ceiling (settings) so both arms keep collecting data. As evidence builds, the
better arm is used more, which limits how often a worse arm reaches a story. The assignment is stored on the reply
(`extra`, beside the edit record), so the matrix can read it later.

Each at-risk reply gets an outcome from three sources of different reliability:
- **The player's flags:** personal notes and matrix bookmarks with a knowledge label (a `know:` prefix alongside
  `cont:`, if Ben agrees). These are sparse but are the ground truth.
- **Hand edits and rerolls of that reply:** these are recorded now, and are a weak signal.
- **A local Gemma judge:** one closed question per (item, present non-knower) pair: "Does C show knowledge of X in
  this reply?" It is free and automatic, but noisy.

The model is a small Bayesian one, computed in code by grid or Gibbs sampling, with no library:
- Each arm has a leak rate with a Beta prior.
- The Gemma judge has a sensitivity and a specificity, each with its own Beta prior. They are learned from the
  replies where a player flag exists or that Ben spot-checks, so a noisy judge still contributes in proportion to how
  far it can be trusted.
- The output is the posterior probability that the block lowers the leak rate, and by how much.
- Chats are pooled by narrator model (Opus behaves differently from GLM), with partial pooling across chats on the
  same model.

**The same design compares any supporting-context change (Ben, 2026-11-27).** The hard part is that narrator model
strength and supporting context are confounded across chats and weeks. Randomising the context condition per turn
inside one chat, and pooling by the narrator model recorded on each reply (`extra.generationInfo.model`), separates
them. Outcomes are the player fixes in section 1 (any turn, not only at-risk ones), with the Gemma judge optional.
An agent model (Gemma vs a candidate such as Inkling) cannot be swapped per turn on the shared GPUs, so its arm is
assigned per request at the proxy: agent calls, never the narrator's, go to the local model or a NanoGPT stand-in at
random, logged per reply. NanoGPT's weekly input limit is about 60M tokens (10.3M used = 17% on 11-27; 30-day peak
85%); all local agent traffic is about 7M a week. Scoring agent outputs directly was considered and set aside: output
errors snowball through later turns, so the player-fix outcome is the cleaner measure. Rough scale: at a 15% fix rate,
a 25% relative drop needs about 1,300 replies per arm to stand out (6–7 weeks of Erin's play at 50/50); the posterior
shows leaning evidence earlier.

There is no fixed sample size. The posterior is read whenever the matrix row is checked. The decision thresholds
(keep the block when P(better) is high enough, switch it off when P(worse) is) are settings Ben sets. Per Q4, any
automated, measured improvement counts, and each later version of the extractor or block wording must win the same
in-flight comparison against the current one. Extractor quality (old G3) is measured the same way, through its
effect on leaks rather than its agreement with hand labels.

This reverses the red team's order on purpose. A minimal ledger (extractor, store, block, assignment logging; no
panel) has to exist before anything can be measured, because only it can say which turns are at risk. The budget
makes that the cheaper risk.

## 4. P1 knowledge ledger (built only if G1–G3 pass)

A **knowledge item** is a fact established on-page that is deliberately private or hidden from at least one cast
member: a private channel, a concealment, a partial reveal, or something overheard.

- Engine whispers (`agentContent` "[Private whisper to <name>: …]") become items directly, with no model call.
- Out of scope: secrets that exist only on cards or in lorebooks; truth vs belief; threads.

### 4.1 Run rules

- `post_processing` agent-runtime agent. It extracts reply N at N (no lag). Presence comes from the snapshots in
  `context.recentMessages[].gameState`.
- Run types:
  - **Normal:** anchor to the created assistant message.
  - **Impersonate:** anchor to the persona message.
  - **Regenerate:** anchor to the new swipe.
  - The document stores the last extracted `{m, w}`, so a re-run on the same anchor is a no-op.
  - To verify before building: whether post-processing agents run on impersonate turns (gate not traced).
- Extraction runs inside `persistence.withChatLock(chatId)`; a save retries on revision conflict.
- Cadence: whatever the agent pipeline offers (`runInterval`, custom-agent path). Cost is one local call per run.

### 4.2 Model I/O

- `jsonContextOutput: true` and a prompt-only JSON contract. Parsing uses `runtime.json`'s `parseJsonish`.
  `response_format` is not available on a llama-server connection.
- Input:
  - the exchange (setting: exchanges shown);
  - the present cast;
  - open items, ordered by recency with a hard cap (setting). These are the ids the model copies.
- Output: `{"ops":[{"op":"learn","item":"<id>|new","fact":"...","who":["Name"],"from":"Name|"}]}`.
  - There is no `how` field and no `public` op.
  - A `learn` on an existing item with new names is "add knowers".

### 4.3 Filters (code; thresholds are settings set from G3 data)

1. Normalize ids. Unknown ids become new items.
2. Names must resolve to cast: characters, persona, or npc-registry through its service when present.
3. Drop knowers who already know. Drop the speaker as a "told" knower.
4. Near-duplicate facts merge, by a token-set rule.
5. Cap new items per run.
6. An item **retires in code**: when every cast member knows it, or after a configurable age without mention.

### 4.4 Storage

- `graph.mjs` is copied from npc-registry, marked `ponytail:`. Packages cannot share modules.
- Assertions are `{s, p, o, a: {m, w}}` with predicates `fact` and `knows`. There is no edit hash, so an edited
  message keeps its items.
- A `knows` without a valid `fact` is dropped on read.
- Unanchored assertions are corrections and are never superseded.
- Branches inherit (`inheritGraph`).

### 4.5 Prompt block

Read-only `registerPromptContext`. Presence is computed at read time from the last committed snapshot plus
`targetCharacterIds`. Lines are rendered only for items where a present cast member does not know. The wording is
the G2 winner.

### 4.6 Panel

Deferred until P1 shows value. When built, it needs the permissions `routes`, `ui`, `chat-read` and `storage`.

## 5. Leak paths this does not close

The narrator still sees everything on the cards and in the lorebooks, and Advanced Memory summaries, Long-Term Memory
and Lorebook Keeper all re-inject facts with no record of who witnessed them. The ledger can tell the narrator who
does not know something, but it cannot make the narrator not know it. The real fix for that is separate cards with
per-character history ("Separate cards" in `coherent-narrative.md`), which is out of scope here. The G2 leak test
measures how much the block helps despite this.

## 6. Later phases

Each later phase gets its own spec, in the order G1 and Q0 give. If relationships and knowledge go first for Erin,
the relationship part folds into the same log rather than a second tracker: milestones with "since M#" and a
"not yet" ceiling, which is the parked relationship-tracker redesign. Conditions such as injuries and healing, and a
money ledger where code keeps the balance from reported transactions, are the next state pieces her codex tracks by
hand. Rendering npc-registry aliases for present characters would cut the trope and naming slips in Ben's notes only
partly, because most of those are names reused across stories, not inside one.

Scene logic (the narrator misreading the current scene, ignoring input or inventing a choice for the persona) is the
largest group in Ben's notes, but it is broad and is not a tracker problem. It stays out of this plan.

## 7. Decisions (Ben, 2026-11-22)

**Q0: relationships and knowledge go first.** Erin's most annoying continuity failures (Ben, 2026-11-22) are
relationship ones, and they share one shape: the narrator does not know *since when* something has been true.
A lover confessed only recently talks about the time before they met as if they had been dating all along. A
character feels at home in an apartment they just moved into. The overarching goal is forgotten. Each is fixed by
a dated entry: "since M412 (30 messages ago): A and B became lovers; before that they were not." These three are
P1's target cases. The ledger therefore records **milestones** (a dated change for named people: became lovers,
moved in, took on a goal) as well as **secrets** (a private fact and who knows it), and renders both with their
age in messages.

Labels: Ben would rather have accurate prefixes but forgets them. Until there are check boxes (an Engine change,
later), notes are classified by reading them, not by prefix. The work starts with the G2 leak test on scenes from Erin's chat.

**Q1: absent characters' ignorance of open talk is not tracked.** It overlaps with what Advanced Memory already
recalls, and it does not scale: every absent character would need a "does not know" line for every open event.
The decision also has a consequence for "cast". Villains and other important figures are usually not cards, so cast
means the characters, the persona *and* named NPCs (npc-registry when present, otherwise names the extractor sees on
the page). Card-only membership would miss most of the people who keep secrets.

**Q2: the persona counts as cast.** Impersonate is a first-class way to play. The persona can know, not know, tell
and be told like anyone else. Whether post-processing agents run on impersonate turns becomes a blocker to check
before building, not a nice-to-have.

**Q4: the bar is any automated, measured improvement over the baseline, measured in flight (section 3).** There is no fixed threshold. G2 passes if
hand-written blocks lower the leak rate against no block, judged automatically. G3 passes if Gemma-built blocks do
the same. Gemma's output is judged by its effect on leaks, not by its agreement with hand labels. Later versions must
beat the previous version on the same automated test. That needs the leak test to be a re-runnable script with a
fixed scene set, not a one-off.

Still open: turning on world state in Erin's chat and installing Aside 0.9.0 there need Ben's go-ahead and Erin
wanting them. The edit records and Aside's "show to narrator" are built (README TODO).
