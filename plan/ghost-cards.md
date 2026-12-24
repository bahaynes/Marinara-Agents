# Ghost cards: NPCs that act like character cards

Status: proposal, 2026-12-24. Nothing here is decided or built. Topic for `decisions.md`: `npc-registry`.

**Goal.** A person the story invents ("ghost") has a face, looks, a voice and an animated avatar from the moment they matter, without anyone making a card. The entry fills in while the chat is played, and becomes a real card when a player wants to keep them.

## Why

Many busy cards are narrators. In one chat on Erin's instance, a single card speaks for 32 tagged people, and two others talk more than the card's own character. Avatars, voices and the stage only know cards, so those people have no face, and in chats without speaker tags the wrong face moves.

## What exists already

| Piece | Where | State |
|---|---|---|
| Name, aliases, pronouns, looks, portrait per NPC, tied to the message swipe that made them | `npc-registry` package | works; about 130 NPCs in 10 of Erin's recent story chats, about 95 with looks, about 80 with a portrait |
| Portrait drawn from looks when first needed | Engine, `ensureIllustratorNpcPortraits` | works, only when an illustration asks for the person |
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
| Regular | lines pass a limit (setting) | a portrait from their looks, fading in when they speak | one image |
| Favourite | a player asks | mouth and blink pictures, or a turning head | GPU time |
| Card | Promote | a real card carrying all of it | none |

Portraits need a queue with a per-chat limit (setting), so a crowded scene does not hold the GPU.

**Who is talking.** Speaker tags are read by code, matched to names and aliases. This also works on turns where agents are blocked, which is most impersonated turns. A tagged name the registry lacks becomes an entry straight away, except roles without a name ("Clerk", "Guard"). Untagged chats: try upstream's speaker extractor first; if it cannot be reused, ask the narrator for tags in chats that opt in. When unsure, no face moves.

**The stage.** Show whoever is speaking and fade between them; the player's persona fades in for their own message. A speaker with only a portrait shows as a still picture.

**Promote** keeps the link: the registry entry points at the new card, so the person is not in the roster twice. Adding the card to the chat becomes a choice, because it changes what the model is sent. The reverse, "keep as ghost", covers deleted cards whose people still talk.

**Across stories.** Ghosts belong to one story and its branches. "Bring in from another story" is a button, never automatic: the same name is often a different person, and one story must not leak into another.

## Order of work

Each phase is useful alone.

1. **See who talks.** `resolveCast` plus line counts from tags, shown in the roster window sorted by lines. *Pass:* on a copied tagged chat, counts equal a direct count of the tags; swiping a reply away removes its lines.
2. **Faces that fade.** The stage shows the current speaker, card or ghost, with portraits as stills. *Pass:* in a chat with one narrator card and two ghosts, the right face shows for each line, unknown speakers move nobody, and chats without ghosts look as they do now.
3. **Grow by themselves.** Portrait at the line limit, default voice, queue. *Pass:* one portrait per person, never for a swiped-away one, never past the limit.
4. **Untagged chats.** *Pass:* measured on a hand-checked sample; the accuracy needed is Ben's number.
5. **Animated ghosts.** A third avatar owner type, `npc`, whose id is stored in the registry so branches share it. *Pass:* promoting keeps the avatar; deleting the chat cleans it up.
6. **Better Promote.** Carry voice and avatar, optional joining, "keep as ghost".

Where it lands: phases 1, 2, 4, 5, 6 are Engine work; the registry package gets the new fields and the create-from-tag step. `resolveCast` lives in new files so it rebases easily.

## Risks

- **Same person twice** ("Abbot", "Dr. Jackson Abbot"). Only exact names and known aliases match by code; the extractor's merge handles the rest. First-name matches must be unique.
- **Portrait does not match later looks.** Offer a redraw; never replace a portrait by itself.
- **Speed.** The registry reads every message on each lookup. The stage must keep the result and refresh it when a reply is saved.

## Questions for Ben

1. When a ghost speaks, show them alone with a fade, or beside the persona where the screen is wide enough?
2. How many lines before a ghost gets a portrait automatically, and how many portraits per chat?
3. Should D-132's rolled traits show on the ghost card, or stay for the narrator only?
