# Ghost cards: NPCs that act like character cards

Status: proposal, 2026-12-24, updated the same day with Ben's answers (D-142). Nothing is built. Topic for `decisions.md`: `npc-registry`.

**Goal.** A person the story invents ("ghost") has a face, looks, a voice and an animated avatar from the moment they matter, without anyone making a card. The entry fills in while the chat is played, and becomes a real card when a player wants to keep them.

## Why

Many busy cards are narrators. In one chat on Erin's instance, a single card speaks for 32 tagged people, and two others talk more than the card's own character. Avatars, voices and the stage only know cards, so those people have no face, and in chats without speaker tags the wrong face moves.

## What exists already

| Piece | Where | State |
|---|---|---|
| Name, aliases, pronouns, looks, portrait per NPC, tied to the message swipe that made them | `npc-registry` package | works; about 130 NPCs in 10 of Erin's recent story chats, about 95 with looks, about 80 with a portrait |
| Automatic portraits, main source | Character Tracker, `drawMissingPortraits` with *Auto-generate avatars* | works, but draws anyone in the scene straight away; see "Portraits today" |
| Portrait drawn from looks when first needed | Engine, `ensureIllustratorNpcPortraits` | works, only when an illustration asks for the person; none on Erin's instance in the last 14 days |
| Roster window with edit and Promote to Card | Engine, `NpcRegistryModal`, `/npc-registry/promote` | works; copies name, pronouns, looks and portrait, then always adds the card to the chat |
| Default voices for NPCs; a speaker extractor for text to speech | upstream, `tts` settings and `tts-roleplay-speaker-extractor.ts` | works for voice only |
| Card updates suggested from the story, with approval | upstream, `card-evolution-auditor` | cards only |
| Personality and history of an NPC | Lorebook Keeper entries | works; not linked to the registry |
| Rolled traits and speech tics at creation | D-132 | decided; not found in `npc-registry` 0.4.0 |

So this is mostly joining pieces. The gaps are: nothing answers "who is this speaker?" for the whole app, animated avatars can only belong to a character or persona, and nobody notices who actually talks.

## Design

**The registry stays the source of truth. A ghost card is a view of it, not a stored card.** One Engine function, `resolveCast(chatId)`, returns everyone in the story in one shape: cards, the player, and ghosts. The stage, voices, portraits and Illustrator all ask it instead of matching names themselves.

Not a hidden real card, because:
- Registry facts vanish when a reply is swiped away and return when it comes back. A card would stay behind.
- A card in the chat is sent to the model every turn. A ghost costs only its name in the roster, as now.
- Libraries would fill with one-line shopkeepers.

**A ghost holds:** name, aliases, pronouns, looks, portrait (all exist) + `voice`, `avatarModel` (which animated avatar) and `lines` (counted, see below). Its description is read from the Keeper entry with the same name and never copied, so there is one place to correct.

**How it grows**

| Stage | When | What it gains | Cost |
|---|---|---|---|
| Named | the story names them | registry entry, as now | none extra |
| Speaking | they have a tagged line | shown on the stage; a default voice | none |
| Regular | lines pass a limit (setting) | if their looks are unknown, the narrator is asked to describe them; once known, a portrait | one short prompt line, then one image |
| Favourite | a player asks | mouth and blink pictures, or a turning head | GPU time |
| Card | Promote | a real card carrying all of it | none |

Portraits need a queue with a per-chat limit (setting), so a crowded scene does not hold the GPU or run up image costs.

**Asking for a description.** When a regular has no recorded looks, one line goes to the narrator: "X has not been described yet; show what they look like when it fits the scene." It goes at the end of the prompt, not in the roster, so the prompt cache survives. One person at a time, and it stops once the extractor records looks or after a set number of turns (setting). The portrait waits for looks; nobody is drawn from a name alone.

**One portrait maker.** In chats with the registry, portraits come from registry looks (body only) and pronouns, and the tracker's own auto-drawing stands down. The current outfit is left out: it describes a moment, not a person.

**Who is talking.** Speaker tags are read by code, matched to names and aliases. This also works on turns where agents are blocked, which is most impersonated turns. A tagged name the registry lacks becomes an entry straight away, except roles without a name ("Clerk", "Guard"). Untagged chats: try upstream's speaker extractor first; if it cannot be reused, ask the narrator for tags in chats that opt in. When unsure, no face moves.

**The stage.** Narrow screens show one person, whoever is speaking, and fade between them; the player's persona fades in for their own message. Wide screens show the persona and the other speaker together, and the other side fades from speaker to speaker. A speaker with only a portrait shows as a still picture.

**Promote** keeps the link: the registry entry points at the new card, so the person is not in the roster twice. Adding the card to the chat becomes a choice, because it changes what the model is sent. The reverse, "keep as ghost", covers deleted cards whose people still talk.

**Across stories.** Ghosts belong to one story and its branches. "Bring in from another story" is a button, never automatic: the same name is often a different person, and one story must not leak into another.

## Portraits today (Erin's instance, read-only check, 2026-12-24)

The tracker drew 22 portraits in 14 days, all with NanoGPT `qwen-image` at 1024x1024 in the Painterly Fantasy style. They included "Desk clerk", "Door Occupant" and "Unknown Tapper". Of the newest 24 pictures, many are not usable as a face: full figures, masks, side views, and one with two people in it.

The prompt is the first thing to fix, not the model:
- **Outfit text holds the scene.** Tracker rows say things like "seated on bed edge, palm on her shin" or "mask on belt", and that text goes into the portrait prompt.
- **No gender or pronouns** are sent, and men with long hair came out looking like women.
- **"Head and shoulders" comes last**, after all of that.

**Tested the same day** with made-up characters on the four image models in Erin's NanoGPT subscription (100 pictures a day at no extra cost; other models bill the balance):
- Portraits: the old prompt reproduced the faults, a second person included. With the frame first and the outfit left out, all four models gave one clear face. With a scene-like outfit left in, Qwen still drew full figures, so *include outfit* has to be off.
- Scenes: Qwen lost most of the written detail in all six pictures made with reference pictures attached, and kept it in all four made without. Without them faces vary more between pictures.
- Models: stay on `qwen-image`. Z Image Turbo is a good second but takes 1,200 characters and no references. HiDream left a person out of the scene; Chroma drew two of the people twice.

Engine changes: `c5627fb467` (portrait prompt), `b018ec1516` (a prompt over the model's limit loses card text and old outfits first), `3854e35a9e` (Chroma's new refusal wording). Pronouns come from the tracker, the registry or the looks text; members of an ensemble card often have none in any of them.

## Order of work

Each phase is useful alone.

1. **See who talks.** `resolveCast` plus line counts from tags, shown in the roster window sorted by lines. *Pass:* on a copied tagged chat, counts equal a direct count of the tags; swiping a reply away removes its lines.
2. **Faces that fade.** The stage shows the current speaker, card or ghost, with portraits as stills. *Pass:* in a chat with one narrator card and two ghosts, the right face shows for each line, unknown speakers move nobody, and chats without ghosts look as they do now.
3. **Grow by themselves.** Description request, portrait at the line limit, default voice, queue. *Pass:* one portrait per person, only with recorded looks, never for a swiped-away one, never past the limit; one face, facing the viewer, with nobody else in the picture.
4. **Untagged chats.** *Pass:* measured on a hand-checked sample; the accuracy needed is Ben's number.
5. **Animated ghosts.** A third avatar owner type, `npc`, whose id is stored in the registry so branches share it. *Pass:* promoting keeps the avatar; deleting the chat cleans it up.
6. **Better Promote.** Carry voice and avatar, optional joining, "keep as ghost".

Where it lands: phases 1, 2, 4, 5, 6 are Engine work; the registry package gets the new fields and the create-from-tag step. `resolveCast` lives in new files so it rebases easily.

## Risks

- **Same person twice** ("Abbot", "Dr. Jackson Abbot"). Only exact names and known aliases match by code; the extractor's merge handles the rest. First-name matches must be unique.
- **Portrait does not match later looks.** Offer a redraw; never replace a portrait by itself.
- **Speed.** The registry reads every message on each lookup. The stage must keep the result and refresh it when a reply is saved.

## Answers from Ben (2026-12-24)

1. Wide screens show both, with a fade between speakers (above).
2. The narrator should be nudged to describe people who appear regularly, and the portrait follows once there is a real appearance. The two numbers are settings; pick starting values from the line counts phase 1 shows.
3. Rolled traits (D-132) are the player's decision. Proposed as a per-chat choice: off, narrator only, or shown on the ghost. Off as the starting value is a proposal, not Ben's word.
