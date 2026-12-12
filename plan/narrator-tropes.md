# Narrator tropes: stop the house style

Status: **intent only, nothing built.** Written 2026-12-12.

## 1. Intent

The narrator writes the same stock moves in every story. The goal is to make it stop.

The point is not to hide that an AI wrote the text. Reading the same tics turn after turn is tiring, and once you notice them they pull you out of the story.

Examples from play:

- **Stock "lived-in" details.** Every old person has a bad knee. Every unique plate has a chip in it. The model reaches for a concrete detail to make a scene feel real, but it reaches for the same detail every time.
- **Inflated significance.** Every emotional moment "means something." Even a pancake "matters."
- The general Opus house style: phrasing that survives every card, every preset and every genre.

## 2. Non-goals

- Not a detector, and not a way to disguise AI authorship.
- Not a ban on em dashes or any other single surface mark. Humans use them too, and a player's own writing is the standard (Erin's typed input contains em dashes).
- Not a rewrite pass by a weaker model over a stronger model's prose (`match_agent_model_to_job`).

## 3. Sources

1. **Wikipedia, "Signs of AI writing"** (`https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing`, oldid 1390786860). The page is written for encyclopedia text, so only part of it applies to fiction:
   - Undue significance: "a testament to", "a pivotal moment", "underscores", "indelible mark". This is the "it matters" trope.
   - Superficial "-ing" tails: "…, highlighting…", "…, reflecting…".
   - Negative parallelism: "not X, but Y", "not just X, but also Y", "Y rather than X".
   - Rule of three.
   - Elegant variation: swapping synonyms for the same referent.
   - Avoiding plain "is/has": "serves as", "stands as", "boasts".
   - AI vocabulary: "delve", "tapestry", "testament", "multifaceted".

   The fiction tropes (the bad knee, the chipped plate) are not on that page. We catalogue those ourselves.
2. **Measured tics.** Compare phrase frequency in narrator output against the players' own writing. A phrase the narrator repeats across chats that the players never write is a candidate. Code finds them; an LLM doesn't judge them (`prefer_config_over_code`, math in code).
3. **The players' own words, as a counterweight.** Ben types his turns: the two Liege roleplay chats hold about 950 typed turns, median about 44 words. Erin's impersonate inputs total about 3,650, median 55 words. A 6-gram check against nearby assistant messages and swipes found her inputs are essentially all her own writing; only 14 copy more than half.

## 4. Known risk

A banned-word list invites substitution: forbid "chip" and the plate gets a hairline crack. Measure and target the *move* (a stock flaw detail, a significance claim), not only the word. Re-run the measurement after each change to catch the replacement tic.

## 4a. Approach (Ben, 2026-12-12): code picks the device, the model writes it

Models are lazy. Left to choose, they take the first device they think of and keep it for many turns. So instead of only banning tropes, code picks the tic, detail or narrative device for each turn from a pool and hands it to the narrator. The model executes the choice; it doesn't make it.

Prototype with existing Engine features, no fork code:

- A short prompt block per turn using upstream's `{{random::A::B::C}}` or weighted `{{random::A@2::B@0.5}}` macro (`packages/shared/src/utils/macro-engine.ts`), drawing from authored pools, e.g. "this scene's telling detail", "how this beat ends", "sentence rhythm".
- The block goes **after** the cache breakpoint (depth 0 / tail). A per-turn random value in the prefix would break caching every turn.
- Pools in shared presets stay generic. Story-flavoured pools go in the per-chat layer.
- Upstream's Push Story "Randomly" is related but different: manual, one reply, and the LLM picks the surprise.

`ponytail:` known ceilings of the macro route, and the upgrade path for each:

- No memory, so the same pick can repeat on consecutive turns. A cooldown via `setvar`/`getvar` may cover it; otherwise it becomes a small Engine-side picker.
- A swipe re-rolls the pick. That's probably fine and may even help.
- The narrator may use the injected device *and* its default. Measure for that (§ 5 step 2), don't assume.

## 5. Plan shape

1. Prototype on Ben's Liege chat.
2. Baseline: trope rate per narrator reply, using the catalogue and measured phrases.
3. Change config first: preset/prompt guidance, possibly fixed style examples. Fixed examples sit in the cached prefix (Engine `CUSTOM_MODS.md` § 2.D) and do not rotate per turn.
4. Re-measure on the same chat.
5. If it works, offer it to Erin. Nothing changes on her instance until she wants it.

## 5a. Benchmark: constraint rolls (draft 2026-12-12)

Question: does a per-turn constraint roll cut stock tropes without making the prose worse, and does it beat simply telling the model to avoid clichés?

### Arms

| Arm | Prompt tail |
| --- | --- |
| A, baseline | Current Liege preset, unchanged. |
| B, roll | A plus a constraint block, e.g. "Include one telling detail: a **sound**, from something the character **repaired**, that **contradicts** their mood." Axes are sense × source × relation to mood, each rolled by code. |
| C, instruction control | A plus a plain "avoid stock details and clichés; vary your details" line. Without C, a win for B could just mean "any reminder helps". |

All three arms put their change after the cache breakpoint, so the arms at one turn point share the prompt prefix and its cache.

### Inputs

- **Turn points:** N points spread evenly through Ben's Liege roleplay chat (default N = 20).
- **Prompt at a point:** the newest stored prompt (`data/prompt-cache/<chatId>/`), with history cut back to end at that point. Only 9 stored prompts survive for the chat, so older turns can't be replayed exactly. Known skew: lorebook and tracker state is current, not historical. It's the same for every arm, so it doesn't bias the comparison.
- **Samples:** k replies per arm per point (default k = 3), on the model the chat uses. In B, every sample at a point uses the same logged roll.
- **Cost at defaults:** 20 × 3 × 3 = 180 narrator calls. N and k are configurable; Ben sets them against quota.

### Metrics (code first, LLM only where code can't)

| # | Metric | How |
| --- | --- | --- |
| M1 | Trope rate per 1,000 words (**primary**) | Regex catalogue: the Wikipedia subset (§ 3), Ben's examples (bad knee, chipped plate, "means something", "matters"), and phrases the measurement finds overrepresented in Ben's narrator output relative to his typed turns. |
| M2 | Sameness across swipes | Mean pairwise 4-gram overlap among the k samples at one point. Measures how strongly the model collapses to one answer. |
| M3 | Recurrence across scenes | Concrete detail phrases (extracted by local Gemma) that recur at 3 or more of the N points within one arm. This is the "every old man has a bad knee" effect. |
| M4 | Compliance (B only) | Local Gemma answers yes/no: does the reply contain the rolled detail? Validate the judge first against 20 replies Ben labels. |
| M5 | Quality guard | Ben compares blind pairs (A vs B, B vs C, sides randomised) at 10 points. Also report length per arm. |

Also check for the "lazy compliance" risk: B's extracted details are fed into M3. If they collapse to a new stock detail (e.g. "rings clicking"), the roll only moved the cliché.

### Before running

1. Build the M1 catalogue and have Ben review it. He can add tropes he's seen.
2. Ben sets N, k and the success thresholds. Proposed shape: B lowers M1 and M3 compared with both A and C, without losing on M5.
3. The harness is a script, not a `.test.ts`. Its location is still to decide.

## 6. Open questions

- Where player-voice examples go. In the narrator prompt they may make the narrator sound like the player's character. In the impersonate prompt they suit Erin but can't be tested on Liege, where Ben types his turns.
- Numbers (example count and length, refresh cadence, what trope-rate drop counts as success). Ben's call or configurable.
- Whether the measured list is per-story, per-player or global. Shared config stays generic, so story-specific phrases stay out of global presets.
