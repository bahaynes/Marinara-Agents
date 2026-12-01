# NPC Agendas

Off-screen lives for named NPCs: each one has an agenda (goal, step n/max, location) that
advances while they are away, so the narrator can bring them back mid-errand instead of
frozen where they were left. Replaces the Agenda section of presets that have the
narrator write this state itself (an internal-states block), which costs narrator output
tokens every turn.

- **Extractor agent** (post-processing, built for local models): reads each reply and
  reports who is on screen, where the player is, new agendas for NPCs that need one,
  agendas finished on screen, and surfaced agendas the reply contradicted.
- **Code does the rest**: off-screen NPCs advance one step per reply and finish at max;
  on-screen NPCs hold; an NPC who leaves the scene is marked for a new agenda; a running
  agenda is never replaced. Steps are clamped to 1–5.
- **"since M#" and "not yet"** (continuity spec P7): each surfaced line says the message
  the agenda started at and what has not happened yet ("not yet: arrived at the mill",
  "not yet: done"), so the narrator does not skip ahead. Finished agendas have none.
- **Surface cap** (agent setting `surfaceCap`, default 5): every NPC is tracked, but the
  narrator sees only the top few: on screen now, then off-screen NPCs at the player's
  location (they intercept), then the most recently seen. The block goes in late in the
  prompt, so it does not break the prompt cache.
- **Who broke it**: each reply logs `[npc-agendas] blame` (Loki) with the narrator model:
  `unsurfacedActed` (a known NPC with an agenda the narrator was not shown took part: not a narrator
  error; frequent = the surfacing rule is wrong) and `contradicted` (the narrator went
  against an agenda or "not yet" it was shown: narrator side, or the injection wording). New NPCs count
  as `introduced`, neither; a known NPC on screen with no agenda yet counts as `noAgenda` (extractor side).
- **Service** `npc-agendas`: `current(chatId)` returns the live state.

## State

An append-only assertion log per chat (the npc-registry model, spec P8): one `scene`
assertion per reply (player location, who is on screen, cap, contradictions), an `agenda`
assertion per agenda (superseding the NPC's previous one) and `done` when one finishes on
screen. Each is anchored to its reply's message and swipe; reads keep only the active
path, so swiping, regenerating or deleting a reply drops its tick and swiping back restores
it. Steps, location, who left, the surfaced set, "since" and "not yet" are derived on read,
never stored. A branch inherits its parent's log.

Not built yet: completion effects that belong to other modules (bond changes, planted
threads, items), quest time-locks, and alias matching through the NPC registry (names
match exactly, case and spacing aside).

## Tests

```bash
node --test fork/packages/npc-agendas/tests/*.test.mjs
```
