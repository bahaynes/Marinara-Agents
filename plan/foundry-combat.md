# Foundry combat handoff (Phase 2)

Status: plan, 2026-11-28. Phase 1 (Foundry → Marinara recap) is built: Engine `POST /api/chats/:id/foundry/combat-result`
(marinara-engine 7c42cbfa07) and the `marinara-bridge` Foundry module (`minecraftdocker/foundryvtt/local-modules`).

## Why
Narrated 5e combat costs one strong-model reply per action, move and bonus action. Foundry (dnd5e 6.1.1 + midi-qol + DAE)
already runs the rules, and ddb-importer brings D&D Beyond characters in with their features. Combat goes there; the
chat narrates the lead-in and one aftermath reply.

## Decisions (Ben, 2026-11-28)
- Player characters and companions are built on D&D Beyond and imported with ddb-importer. No sheet → actor converter.
- Maps are reused: one forge blueprint per recurring site, rendered once. The forge's procedural layout with
  Dungeondraft assets is the fallback for a site with no map.
- Our ruleset sheet stays the out-of-combat layer (checks, saves, slots, the narrator's view). Feature gaps there
  (invocations, Scribes) drop in priority.

## Slices — each one is useful on its own; stop after any of them
0. **Prove the loop by hand, no code.** At the first real fight in a chat, Claude uses the forge MCP and the Foundry
   gateway: pick or render the site map, create the scene, place the party's imported actors and compendium foes,
   set `marinara-bridge` chatId to the chat. Ben plays it in Foundry; the bridge posts the recap; the narrator writes the
   aftermath. Record what broke. Exit: one fight completed end to end.
1. **One command does slice 0.** A forge script/MCP tool `forge_stage_fight {chatId, site, foes[]}` that does the
   scene + tokens + bridge setting. Party = actors whose names match the chat's party. Exit: slice 0 in one call.
2. **Button in the chat.** Engine: a "Fight in Foundry" action on a roleplay ruleset chat that calls slice 1 with the
   site and foes from one cheap local-model call (names only; budget via `forge_calc_encounter`, positions in code).
   Exit: Ben starts a fight without Claude.
3. **Later, only if wanted:** Mist as a scene region (hold-breath clock, lights out below the line), map library
   growth, NPC foes from the chat's NPC registry.

## Not doing
Narrated tactical combat in the chat; building actors in Foundry by hand; a sheet converter; fresh maps per fight.

## Slice 0 findings (first fight, 2026-11-28, Kaldhof)
- **Workload:** solo, the player runs the foes, both companions and their own character. That is a babysitting job, the
  opposite of the side-screen goal. Foe and ally turns need automating before this is a good loop (options: Claude drives
  foes/allies through the Foundry gateway for now; later code tactics for foes and a cheap local-model pick for allies).
- **Bridge bug:** ending an older, unrelated combat posted its recap into the newly linked chat. The bridge needs to send
  only combats that belong to the linked chat (e.g. combats started after linking, or a scene/combat flag set at staging).
- The gateway (foundry-mcp-gateway) is reachable over plain HTTP JSON-RPC from a script; no MCP registration needed to
  read combat state. It is bound to the world with the MCP-Bot user (currently testworlddonotupvote).
- **Gateway writes are not live:** token moves, HP edits and conditions written through foundry-mcp-gateway land in the
  world data but connected clients don't redraw until a page reload. Rolls made outside Foundry bypass midi-qol entirely
  (no roll cards, no reactions). So an LLM-run turn needs an in-world harness: a GM-client module exposing act
  (`activity.use()` so midi-qol/DAE resolve), move (core movement: animation, walls, regions), state (current turn,
  positions, HP, conditions, reactions) and a turn guard. This slice comes before the chat button.
- **State is one-way:** the bridge writes Foundry → chat at combat end only. Healing and slots spent in the chat between
  fights never reach the Foundry actors, so the next fight starts from Foundry's stale values and its recap then
  overwrites the chat's. Staging a fight (slice 1) must first push the chat's live HP/slots/conditions into the actors.
