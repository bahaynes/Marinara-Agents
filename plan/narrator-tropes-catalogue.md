# Narrator trope catalogue v0 (for review)

Measured 2026-12-12 on Ben's instance. Narrator corpus: roleplay and game assistant messages, about 2.37M words across 110 chats. References: Ben's typed turns (about 290k words) and 25 public-domain novels from Gutenberg (about 3.2M words). Scripts: `scripts/narrator-tropes/measure.py` (finds candidates) and `patterns.py` (M1 scorer).

Rates are per million words. "Chats" counts how many of the 110 chats show the pattern at least once.

## A. Semantic tropes (regex, `patterns.py`)

| Trope | Narrator | Typed | Novels | Chats | Verdict |
| --- | ---: | ---: | ---: | ---: | --- |
| Chipped / cracked object | 213 | 26 | 15 | 77 | **Confirmed.** 14× novels; the chipped plate is real. |
| "of someone who has…" / "like a man who had…" | 165 | 69 | 5 | 57 | **Confirmed.** 33× novels. |
| "a finger's / hand's width" | 185 | 13 | 0 | 46 | **Confirmed.** |
| "jaw works once", "presses once" (X once) | 151 | 23 | 0 | 46 | **Confirmed.** |
| "the weight of" | 112 | 30 | 9 | 61 | **Confirmed.** |
| "with the particular…" | 59 | 0 | 0 | 18 | **Confirmed.** |
| "something shifts / loosens / settles" | 33 | 0 | 0 | 33 | **Confirmed.** Low rate but in many chats. |
| "it matters" / "that matters" | 35 | 16 | 4 | 36 | Confirmed, 9× novels. |
| "the kind of X that…" | 49 | 33 | 4 | 37 | Likely. |
| "means something" | 5 | 0 | 0 | 10 | Rare, but never in either reference. |
| Bad / stiff knee or hip | 20 | 10 | 1 | 9 | Real but narrower than it feels: 9 chats. |
| Mended / repaired object | 45 | 10 | 19 | 35 | Weak (2× novels). |
| "goes (very) still" | 381 | 251 | 28 | 85 | Confirmed against novels. Ben's own typing also uses it. |
| "a long moment" / "a beat" / "a heartbeat" | 458 | 346 | 1 | 86 | Same as above. |
| testament / tapestry / pivotal / delve | 49 | 7 | 19 | 20 | Minor. The Wikipedia vocabulary barely shows in fiction. |
| **Em dash** | 6196 | 1907 | 5460 | 96 | **Not a tic.** Same rate as the novels. |
| "not X, but Y" (regex) | 48 | 142 | 60 | 32 | **Regex unreliable**: it mostly matches normal "not only… but". Needs a better detector or the LLM pass. |

## B. Measured phrases (`measure.py`, top of 500)

These are overrepresented against both references and appear in 15 or more chats. Names and story-specific phrases are left out (eye colours, "the east wing", "white and gold").

- **Gesture tics:** she tilts / turns / lifts her head (toward); eyes go to / stay on / drop to / lift to; her gaze drops; her voice drops / comes out / is low and rough; corner of her mouth; her mouth curves; jaw works (once); jaw tightens; her thumb finds; lets out a; she catches herself; folds her hands; inclines her head; her free hand; flat against the.
- **Stage blocking:** crosses to the; she sets the (cup) / sets it down; stops at / stands at the; the far end / side / wall; at the threshold; on the sill; the rim of; the hem of.
- **Narrative framing:** a long moment; for a long (moment); and for a moment; a moment longer; close enough that; nothing at all; says nothing; without a word; and stays there; and something in; who has just; the words come (out).

## C. Not caught by counting

- Inflated significance in general ("it meant more than…"). The regex finds only the exact words.
- Rule of three. Needs a parser or the LLM pass.
- Single stock moves that use different words each time (the knee showed up in only 9 chats, so the "every old person" feeling may come from a few vivid chats). Your reading is the check here.

## Questions for Ben

1. Which rows in A and B are actually tiring, and which are ordinary prose you don't mind? "Goes still" and "a beat" show up in your typing too.
2. Tropes you've noticed that aren't on this list.
