# Decision log

Every decision Ben made about Marinara work (Engine fork, agents, instances, stories' shared config), in one place. Remarks, complaints and open ideas are not decisions and do not go here.

Rules:

- Append only. A new decision never rewrites an old entry; it gets a new entry with `Supersedes:`, and the old entry's `Status:` changes to `superseded by D-NNN`. That status line is the only edit allowed to an old entry.
- Before proposing or building, grep this file for the topic. If the proposal reverses an active entry, name the entry and ask Ben before going ahead.
- Record only what Ben decided, in his terms, with the date he decided it. Agent proposals he hasn't approved stay out.
- Topics are short kebab-case tags (`npc-registry`, `narrator-tropes`, `erin-instance`, …) so `grep '· npc-registry ·'` finds a thread.

Entry format:

```
## D-NNN · YYYY-MM-DD · topic · Short title
Decision: what was decided.
Why: Ben's reason.
Status: active | superseded by D-NNN
Supersedes: D-NNN (what changed) — omit if none
Source: memory file, plan doc or commit where it was first recorded
```

---
## D-001 · 2026-10-02 · restart-safety · Check for in-flight turns before restarting a Marinara container
Decision: Before recreating `marinara` or `marinara-wife`, check that no generation is running on either instance, in the same command as the restart (use `/api/generate/status/<chatId>`, gate on `active:false`).
Why: Game turns cannot be re-swiped; a restart cut off a slow turn and wiped the logs.
Status: active
Source: memory/check_inflight_before_restart.md

## D-002 · 2026-10-02 · restart-safety · Also check before bouncing llama-server
Decision: Treat `llama-server` and the llama backend like the Marinara containers: no restart while either instance has a generation running.
Why: Same lost-turn risk as a Marinara restart.
Status: superseded by D-102
Source: memory/check_inflight_before_restart.md

## D-003 · 2026-10-02 · comfyui · Keep FluxEdit reference stack at 1.0 MP
Decision: The `LocalComfy(FluxEdit)` reference stack stays at 1.0 megapixels for face fidelity, even though it overflows 16 GB VRAM and is slow. Do not lower it to speed things up without asking.
Why: He accepted the slowness; the host is meant to move to a bigger server.
Status: active
Source: memory/comfyui_host_vram_limit.md

## D-004 · 2026-10-05 · advanced-memory · Advanced Memory window: grow-then-trim, never near the newest messages
Decision: Cache fixes for Advanced Memory cut the live window only by growing then trimming within the user caps, timed to a natural cache expiry. Never cut close to the newest messages and never tie the cut to scene management.
Why: Continuity matters more than cache savings; a cut timed to a cache miss costs nothing.
Status: active
Source: memory/advanced_memory_window_ux.md

## D-005 · 2026-10-05 · config-vs-code · Prefer config over fork code
Decision: Default to configuration (prompt overrides, chat metadata, settings, connections) over code in the custom-mods fork. Code only when no config can express the fix.
Why: Every fork commit must be rebased; config never conflicts.
Status: superseded by D-018
Source: memory/prefer_config_over_code.md

## D-006 · 2026-10-06 · deploy · Build images with BUILD_BRANCH=staging
Decision: Every base-image rebuild passes `BUILD_BRANCH=staging` so the instance sees the preview package catalog (official 5e ruleset). Config, not a code change.
Why: Ben wanted to try the official D&D 5e ruleset.
Status: active
Source: memory/marinara_build_branch_arg.md

## D-007 · 2026-10-06 · presets · Copy presets, never edit them in place
Decision: Cache or layout experiments go on a copy of a preset; the original stays untouched.
Why: Ben corrected an in-place edit and had it reverted.
Status: active
Source: memory/claude_prompt_cache_findings.md

## D-008 · ~2026-10-06 · prompts · No names in agent or system prompts
Decision: No specific names, in-story or not, even as "e.g." examples, in agent or system prompts (Keeper, Director, presets). Delete the example parenthetical; do not swap in a neutral name.
Why: Names from a Keeper prompt example kept resurfacing in new characters.
Status: active
Source: memory/no_story_names_in_prompts.md

## D-009 · 2026-10-07 · host-changes · Host changes go through a GitLab MR
Decision: Homeserver NixOS changes: branch off master, commit, push, open an MR on bah-infra/bah-nixos. The server rebuilds nightly from master. Never suggest `nixos-rebuild switch`.
Why: An uncommitted edit never takes effect.
Status: active
Source: memory/bah_nixos_change_workflow.md

## D-010 · 2026-10-07 · multiplayer · Private-CA HTTPS on 7860 for Multiplayer
Decision: Run `marinara` with HTTPS on 7860 and a private-CA cert (not Caddy's Let's Encrypt key) so Multiplayer can start; Caddy proxies to `https://marinara:7860`.
Why: Multiplayer needs its own TLS and pins the host cert; sharing the Let's Encrypt key was worse. Ben dislikes app-managed TLS in general.
Status: superseded by D-025
Source: memory/marinara_multiplayer_tls.md

## D-011 · 2026-10-11 · lorebook-keeper · Keeper runs less often to cut cost
Decision: Lorebook Keeper reads every few messages (live setting: interval 5) instead of every message, with a name-free prompt.
Why: Cost. Per-message reading had raised NPC coverage but was not worth it.
Status: active
Source: memory/lorebook_keeper_config.md

## D-012 · 2026-10-15 · story-app · Stop tuning RP per chat; build the cache-first scene app
Decision: Stop tuning RP/Game mode chat by chat. Build a self-contained cache-first, scene-based story app package in marinara-agents (Call Sheet). Steer future cache, memory and tracker work toward it. A second goal is to shrink the custom-mods fork.
Why: RP chats used 7 memory combinations and cached poorly; trackers re-guessed facts the Engine should own.
Status: superseded by D-127
Source: memory/story_app_direction.md

## D-013 · 2026-10-15 · call-sheet · Scenes end manually
Decision: A scene ends only on a scene instruction from the player. No model decides a scene is over.
Why: Both players already end scenes by hand; no per-turn goal checker means nothing to get wrong.
Status: active
Source: plan/call-sheet.md

## D-014 · 2026-10-18 · character-tags · Character tags: prefix:value, six namespaces
Decision: Character tags are `prefix:value`, lowercase, underscores. Kept namespaces only: genre, setting, system, role, series, origin. Trait/species/class/gender tags were dropped.
Why: The UI list was too long (134 messy tags); he reads tags like variables.
Status: active
Source: memory/character_tag_convention.md

## D-015 · 2026-10-18 · shared-world · Shared-world scene: rounds wait for both players
Decision: Shared-world scene rounds wait for both players; the narration call is neutral and shared; the scene is a pop-up in classic Game mode with no new room or chat.
Why: Design answers for the shared-world scene prototype.
Status: superseded by D-025
Source: plan/shared-world-scene.md

## D-016 · 2026-10-22 · npc-registry · NPC Registry scope: names, aliases, pronouns only
Decision: NPC Registry records names, aliases and pronouns only, as a list of names not to duplicate. Descriptions and history belong to Lorebook Keeper entries. No registry-to-lorebook-entry link for now.
Why: Keeps the registry small; packages cannot read or force-fire lorebook entries without Engine code.
Status: superseded by D-059
Source: memory/npc_registry_state.md

## D-017 · 2026-10-22 · lorebook-keeper · Keeper entries use git-like chronology
Decision: An NPC must not be written doing what they could not yet do. Each Keeper entry gets a "now" paragraph plus a dated log stamped from the world-state clock; promises are not done things; old log lines fold.
Why: Keeps entries consistent with story time.
Status: active
Source: memory/lorebook_keeper_config.md

## D-018 · 2026-10-22 · config-vs-code · Config first, not config only: math and logic go in code
Decision: Config first, but anywhere the job is arithmetic, invariants or consistency checks, do it in code, not in a prompt. Prompts are for judgment.
Why: LLMs are unreliable at math and logic (world-state clock set to 00:00 without advancing the date).
Status: active
Supersedes: D-005 (narrowed: config first, but logic belongs in code)
Source: memory/prefer_config_over_code.md

## D-019 · 2026-10-22 · github · Nothing goes to GitHub without Ben approving the draft
Decision: Never post to GitHub from Ben's account without showing him the full draft and getting explicit approval of that draft. Approval of one post does not cover the next. Do not tag or assign maintainers, and do not volunteer his time.
Why: He objected to #8109 co-opting his account and tagging people as if they owed him.
Status: active
Source: memory/upstream_issue_etiquette.md

## D-020 · 2026-10-23 · prompt-archive · Archive full prompts for marinara only
Decision: Full prompts are archived for `marinara` (Ben) only; Erin's instance logs numbers only. Retention 90 days.
Why: Ben's call on privacy for Erin's chats.
Status: active
Source: memory/claude_prompt_cache_findings.md

## D-021 · 2026-10-27 · lore · Lore follows Ben's stated premise
Decision: When writing or editing lore, cards or personas, encode Ben's stated premise. Change only the lines that contradict it. Do not invent world rules, names or motives, except where he explicitly invites invention (and then only inside his premise, showing exactly what was written).
Why: Model-written lorebooks drifted from his intent ("I need to stop letting models write my lorebooks").
Status: active
Source: memory/lore_follows_bens_intent.md

## D-022 · 2026-10-27 · config-vs-code · Gating, counting and state machines live in Engine code
Decision: Pacing, phase gating, counters and state transitions are held in Engine code. LLMs only answer narrow classification questions. Reuse an existing classifier (e.g. Advanced Memory scene boundaries) and one shared "scene" concept before adding new ones.
Why: The railroader prototype wrote logic as prompt text and Decision questions; that was the wrong layer.
Status: active
Source: memory/prefer_config_over_code.md; plan/railroader.md section 10

## D-023 · 2026-10-27 · railroader · A story pack covers one act at a time
Decision: A pack covers one act, not the whole story. The next act gets a new fit pass when it starts, built from what play established. Do not plan several acts up front and gate phases on events.
Why: The ending belongs to the player; up-front multi-act plans go stale.
Status: active
Source: plan/railroader.md section 10

## D-024 · 2026-10-28 · upstream · Never propose upstream issues or PRs
Decision: Do not suggest filing upstream issues or PRs. Ben raises upstreaming himself, and only for proven, tested, universal fixes with no side effects (including cost for per-token-billed users).
Why: Anything filed goes out under his personal GitHub reputation to human maintainers.
Status: active
Source: memory/upstream_contribution_focus.md

## D-025 · 2026-10-28 · multiplayer · Multiplayer and live shared play abandoned
Decision: Ben and Erin tried Multiplayer and gave it up. Do not steer toward co-op or live shared-play features. The env and TLS setup stay live.
Why: Sharing prose live in front of each other is more pressure than fun.
Status: active
Supersedes: D-010 (feature dropped, TLS setup left in place); D-015 (shared-world scene is not pursued)
Source: memory/marinara_multiplayer_tls.md

## D-026 · 2026-10-29 · agent-models · Never let a weaker model rewrite a stronger model's prose
Decision: Local models fit extraction, classification, trackers, choices and music. Rewrite agents (prose-guardian, continuity, html) should be turned off or have their rules moved into the main model's preset, not moved to a strong model.
Why: "Gemma 12B rewriting Opus's prose is crazy."
Status: active
Source: memory/match_agent_model_to_job.md

## D-027 · 2026-10-29 · local-model · Turn off Gemma thinking on Erin's Local AI connection
Decision: Set reasoningEffort "none" on Erin's "Local AI" connection so local agents stop thinking. Ben's own local connections left unchanged.
Why: Thinking ate agents' token budgets and returned empty output.
Status: superseded by D-107
Source: memory/local_gemma_thinks_by_default.md

## D-028 · 2026-10-30 · narrator-tools · Design for narrators that cannot call tools
Decision: The `claude_subscription` narrator cannot make tool calls, so recall, lookup and write-back are Engine-owned steps (injection, agents), not narrator tools.
Why: Per Ben, the provider does no tool calls.
Status: superseded by D-119
Source: memory/claude_subscription_no_tools.md

## D-029 · 2026-10-30 · lore-graph · Lore graph has six node types
Decision: The lorebook knowledge graph has six node types: Person, Group, Place, Force, Event, Thing.
Why: Agreed in the lore-graph jam.
Status: active
Source: memory/lore_graph_decisions.md

## D-030 · 2026-10-30 · lore-graph · No hand approvals during play
Decision: Nothing is approved by hand during play. Write-back and checks must be automatic; never add a mid-play review step.
Why: Asking the player to DM mid-stream is homework; he already resents babysitting Advanced Memory summaries.
Status: active
Source: memory/lore_graph_decisions.md

## D-031 · 2026-10-30 · lore-graph · The graph lives in lorebooks; Call Sheet must prove parity first
Decision: The graph lives in lorebooks (Marinara primitives by default). Call Sheet must prove 1:1 feature parity with RP or Game mode before he switches to it.
Why: Stay on primitives he already has until a replacement is proven.
Status: superseded by D-131
Source: memory/lore_graph_decisions.md

## D-032 · 2026-10-30 · lore-graph · Contradictions of established rules rebound
Decision: Players may add new things, but a contradiction of established rules cannot just stand; it must rebound.
Why: The narrator invented a new rule for its threat every scene and retconned played facts.
Status: active
Source: memory/lore_graph_decisions.md

## D-033 · 2026-10-30 · media-retention · Generated media expires unless starred
Decision: Generated media (gallery, illustrations, generated backgrounds) expires unless starred. It is a setting under Generation settings; an additive module. Build as a dry-run report first, then apply retroactively. Erin gets it only when `:local` moves forward.
Why: Generated media dominates disk and the 7.8 GB backup zip.
Status: active
Source: memory/media_retention_design.md

## D-034 · 2026-10-30 · media-retention · Expired illustrations leave no placeholder
Decision: An expired illustration leaves nothing behind in its message.
Why: "It would just make someone sad."
Status: active
Source: memory/media_retention_design.md

## D-035 · 2026-10-30 · media-retention · Expressions and sprites are out of scope for retention
Decision: Expressions and sprites are out of scope for expiry (uploading a new one replaces the old). At most, warn users off giant animated webps.
Why: Uploads already replace them.
Status: active
Source: memory/media_retention_design.md

## D-036 · 2026-10-30 · image-models · Tracker NPC portraits use MOSS Turbo
Decision: Set the character-tracker agent's imageConnectionId to MOSS Turbo (global, 23 chats) so NPC portraits generate.
Why: Auto-generate was on but silently never ran with no image connection.
Status: superseded by D-052
Source: memory/moss_layout_and_style.md

## D-037 · 2026-10-30 · image-models · Layout-aware MOSS illustrations approved for later
Decision: Add bounding-box layout (CreateBoundingBoxes + MOSSImageLayoutPrompt) to in-chat MOSS illustrations; Engine-vs-package placement to be decided before building.
Why: Duplicated or misplaced subjects that text alone cannot fix.
Status: superseded by D-052
Source: plan/backlog.md

## D-038 · 2026-10-30 · deploy · Ben stays on the :nightly image
Decision: Ben's `marinara` builds FROM `marinara-engine:nightly` (the nightly rebase job deploys it), so manual deploys build `:nightly` too. Erin stays on `:local`.
Why: Ben chose "stay on nightly".
Status: active
Source: memory/marinara_build_branch_arg.md

## D-039 · 2026-10-31 · story-bible · New repo for worlds and stories as markdown with lint
Decision: Build a new repo holding worlds and stories as Obsidian-style markdown in a shared schema, with lint, grill and route checks. Varanth's worlds are extracted into it once updated.
Why: Spec compliance has to be enforced by code, and authoring has to be cheap and model-agnostic.
Status: active
Source: memory/story_bible_repo_decisions.md

## D-040 · 2026-10-31 · story-bible · Compilers are separate consumers of a story object
Decision: Compilers are separate consumers of a "story" object. Varanth stays the code name for story-to-Ren'Py; the mari scripts do story-to-Marinara.
Why: Keeps the schema independent of any one target.
Status: active
Source: memory/story_bible_repo_decisions.md

## D-041 · 2026-10-31 · story-bible · Story schema stays loose
Decision: The schema extends Varanth's character_template and stays loose on purpose. World-specific systems are first-class in their world but never mandatory across worlds. Tell Ben if a root class is too restrictive.
Why: Worlds differ; a tight root class would force invention.
Status: active
Source: memory/story_bible_repo_decisions.md

## D-042 · 2026-10-31 · story-bible · No model API calls from the repo scripts
Decision: The scripts make no model API calls (do not reuse Varanth's llm_client). The grill is driven by agentic sessions through MCP/CLI tools.
Why: Cheap, model-agnostic authoring.
Status: active
Source: memory/story_bible_repo_decisions.md

## D-043 · 2026-10-31 · story-bible · Roleplay is the first compile target
Decision: Roleplay is the first compile target, reusing the Engine's RP primitives first. Game Mode scripts are viable but not better by default.
Why: Anything disliked in Game Mode becomes fork-rebase pain; RP is more modular.
Status: active
Source: memory/story_bible_repo_decisions.md

## D-044 · 2026-11-01 · agent-design · Assume models always return something
Decision: Never gate on "none" or an empty field. When an extractor can produce noise, filter in code (dedupe, verify against source text, caps, thresholds), not with "answer none" prompt text.
Why: Gemma returned at least one delta on 65 of 65 exchanges; Opus never returned empty either.
Status: active
Source: memory/models_always_return_something.md

## D-045 · 2026-11-01 · continuity · Story-threads plan: one plugin, append-only assertions, Gemma extractor
Decision: Continuity is one plugin storing append-only assertions anchored to message and swipe, with a Gemma 4 extractor that reports op-style diffs and code-side filters.
Why: Offline Gemma test on 2026-11-01.
Status: superseded by D-093
Source: memory/story_threads_plan_docs.md

## D-046 · 2026-11-01 · fork-agents · Leave fork agent cleanup parked
Decision: Do not remove unfinished fork agent packages yet ("leave the agents for now"). Memory-nag and quest turn-off held until threads exist.
Why: Wait until the threads work replaces them.
Status: superseded by D-098
Source: handoffs/marinara-agents.md

## D-047 · 2026-11-02 · erin-instance · Erin's instance: no unrequested restarts; Ben asking is the go-ahead
Decision: Do not restart, recreate or rebuild `marinara-wife` or change her data unprompted. When Ben asks for a change there, do it at once and read it back; do not ask again. Read-only inspection is always fine.
Why: A ritual of re-asking locked him out of fixing her setup and cost her about 20x the tokens.
Status: active
Source: memory/erin_changes_need_confirmation.md

## D-048 · 2026-11-05 · world-jam · Jam answers never go to canon; they become requirements
Decision: Jam answers are never written to a bible, card or lorebook. A jam proposes each fact as one requirement worded MAY, SHOULD or SHALL for his approval.
Why: An offhand remark hardened into a sealed beat and a scripted NPC entrance.
Status: active
Source: memory/jam_requirements_not_canon.md

## D-049 · 2026-11-05 · world-jam · Jams start from required outcomes
Decision: A jam starts by asking which outcomes the story must deliver and drafts requirements around those first. Details no outcome depends on may be left for the narrator to improvise.
Why: Lore volume tracked what the agent found interesting, not what the story needed.
Status: active
Source: memory/jam_requirements_not_canon.md

## D-050 · 2026-11-05 · world-jam · Canon says what is true, not who voices it
Decision: Canon describes what is true about a character, not who voices them. Who voices the persona and familiar is set by the play mode in the preset. A story may say which mode it plays best in.
Why: Keeps canon portable across play modes.
Status: active
Source: memory/jam_requirements_not_canon.md

## D-051 · 2026-11-08 · image-style · Default image look: 90s D&D sourcebook ink plus flat vector
Decision: Default style is 90s D&D sourcebook mixed with flat vector comic, hand-drawn line work. Global profile "Line Art" with that text. No painterly, photoreal or anime.
Why: Detailed line work reads least uncanny to him.
Status: active
Source: memory/image_style_preference.md

## D-052 · 2026-11-08 · image-models · Standardize on Flux; MOSS evicted
Decision: Ben standardized image generation on Flux (better adherence and reference images; bounding-box code already built). MOSS was removed from the server.
Why: Adherence and reference-image support.
Status: superseded by D-106
Supersedes: D-036 (portraits move to Flux); D-037 (layout work done with Flux boxes)
Source: memory/moss_layout_and_style.md

## D-053 · 2026-11-08 · memory-hygiene · Story specifics go in stories/, not general memories
Decision: Memories and other global config stay abstract. Story, world and character specifics go in `stories/<story>.md` only.
Why: "We keep bleeding specific into places that should be abstract."
Status: active
Source: memory/no_story_names_in_prompts.md

## D-054 · 2026-11-08 · lore-graph · Magic system is a per-story setting
Decision: How magic works (none, low, hard, soft) is a per-story setting, never a global rule.
Why: Different stories need different magic.
Status: active
Source: memory/lore_graph_decisions.md

## D-055 · 2026-11-08 · git · Commit finished work at once
Decision: Commit each finished feature immediately; never end a turn or write a handoff with finished work uncommitted.
Why: He gets pulled away mid-session and cannot resume a lapsed session without re-paying its context.
Status: active
Source: memory/commit_per_feature.md

## D-056 · 2026-11-10 · avatars · Goal: Ben makes new avatar characters himself
Decision: Reach the point where Ben makes a new mesh-avatar character himself from the `/__picker` page. Fix pipeline bugs first; move pipeline steps onto that page and show failures there. A "start from a portrait" step is deferred.
Why: Each new character currently costs a long Claude session.
Status: active
Source: memory/avatar_pipeline_goal.md

## D-057 · 2026-11-10 · avatars · Avatar variants edited with Qwen; Klein only for the base
Decision: Mesh-avatar variants are edited with Qwen-Rapid-AIO on ComfyUI; Flux Klein draws only the base portrait. Do not retry Klein-based edit tricks.
Why: Klein copies its reference back for small edits; Ben judged the Qwen result good enough.
Status: active
Source: memory/avatar_edit_model_qwen.md

## D-058 · 2026-11-10 · avatars · Offer regeneration before portrait surgery
Decision: When an avatar portrait has a baked-in flaw, offer regenerating it first and state the cost trade-off before doing image surgery.
Why: Surgery on irises took about 6 rounds and likely cost more than re-running.
Status: active
Source: memory/regenerate_before_portrait_surgery.md

## D-059 · 2026-11-13 · npc-registry · NPC Registry widened to body looks
Decision: NPC Registry also records body looks (never clothing; the tracker owns outfits) so the Illustrator can draw card-less NPCs; the engine draws a just-in-time portrait. Multi-character cards keep using the card's ensemble Appearance.
Why: Card-less NPCs need portraits.
Status: superseded by D-132
Supersedes: D-016 (scope widened from names-only to names plus looks)
Source: memory/npc_registry_state.md

## D-060 · 2026-11-13 · fork-design · Check upstream's mechanism before designing a fork feature
Decision: Before planning a fork feature, find how upstream already solves it and build only the gap on that mechanism; say which parts are upstream's path and which are fork additions.
Why: Duplicating upstream's ensemble Appearance helpers costs rebase pain.
Status: superseded by D-075
Source: memory/check_upstream_approach_first.md

## D-061 · 2026-11-15 · rp-dnd · D&D in roleplay: dice in prose, no battle screen
Decision: D&D play in roleplay chats is dice in prose: the Engine rolls from 5e sheets inside normal messages, no battle screen. Stat confusion gets a guide, not UI.
Why: Erin finds combat setup too much and prefers prose fights.
Status: superseded by D-101
Source: memory/rp_dnd_direction.md

## D-062 · 2026-11-15 · rp-dnd · D&D build order
Decision: Order: (1) "Build 5e sheet" button filled from card plus the chat's story; (2) NPC/monster rolls from the shipped 5e bestiary or a threat tier, no cards; (3) in-prose attacks, damage and initiative; (4) level-up last, with no LLM in it.
Why: Cheapest useful steps first.
Status: active
Source: memory/rp_dnd_direction.md

## D-063 · 2026-11-15 · rp-dnd · Reuse the ruleset machinery; add no new 5e rules code
Decision: Reuse the ruleset builder, bestiary and resolver. Add no new 5e rules code. HP, slots and conditions live per chat, with the UI making that obvious.
Why: "We are building the most reinvented D&D Beyond wheel imaginable."
Status: active
Source: memory/rp_dnd_direction.md

## D-064 · 2026-11-15 · rp-dnd · Auto-built 5e characters are "semi-optimal" via code tables
Decision: Default builds use point buy 15/15/14/10/8/8 by a per-class priority order, CON second for most classes, DEX never 8, half-feats and level 8 to the main stat. Code and data tables only, never model logic. In the builder it is a "Use suggested" action; suggest, never hide options.
Why: Sensible defaults without LLM math.
Status: active
Source: memory/rp_dnd_direction.md

## D-065 · 2026-11-15 · rp-dnd · Remove the prompt-only dnd5e-combat agent
Decision: Remove the prompt-only `dnd5e-combat` agent from the fork and both instances.
Why: The model did the math.
Status: active
Source: memory/rp_dnd_direction.md

## D-066 · 2026-11-15 · tooling · Do not hand-build things others must repeat
Decision: Extend the shared tool (e.g. `scripts/marinara-deploy.py`) instead of typing a manual sequence someone else will need again.
Why: Hand routes cost tokens, skip safety checks and leave nothing reusable.
Status: active
Source: memory/no_hand_builds_for_shared_work.md

## D-067 · 2026-11-17 · deploy · Deploy to Ben's instance without asking
Decision: When a fix passes the pre-push regression suite and is pushed, deploy it to `marinara` with `marinara_deploy` right away. Do not ask. Still never touch `marinara-wife`, and do not deploy over a rebase in progress or a failed suite.
Why: "Asking me to deploy to my own instance is just wasting tokens."
Status: active
Source: memory/deploy_to_ben_without_asking.md

## D-068 · 2026-11-19 · quest-board · Quest board: WIP limit 3, narrator never sees the backlog
Decision: Quest board allows 3 active cards to start (a setting). The narrator never sees the backlog; when a slot frees it gets a shortlist at the prompt tail and picks with `[task: start=]`, else code starts the oldest. Dedupe is the checker's job.
Why: "A good GM leaves 3 clues"; plans offered as info failed every time.
Status: active
Source: memory/quest_board_plan.md

## D-069 · 2026-11-19 · quest-board · Planner pass reuses Game setup's campaign plan schema
Decision: The quest planner seeds the backlog by reusing Game setup's `campaignPlanSchema` rather than a new planner.
Why: Reuse over reinvention.
Status: active
Source: memory/quest_board_plan.md

## D-070 · 2026-11-19 · quest-board · Drop the preset Chekhov ledger on Ben's side
Decision: Drop the preset's Chekhov ledger on Ben's side only; it competes with the board. Erin's preset stays hers. A real Chekhov (plant clues early, pay off later) is a later side project.
Why: Two systems tracking the same threads.
Status: active
Source: memory/quest_board_plan.md

## D-071 · 2026-11-19 · quest-board · What counts as a quest card
Decision: A card is a thread with exit criteria: a doable task or a sharp open question. Not a goal like "protect X" and not a generic noun. Check old tracker objectives against the story before turning them into cards.
Why: Cards made from stale tracker objectives were partly already done.
Status: active
Source: memory/quest_board_plan.md

## D-072 · 2026-11-19 · illustrator · Max 3 characters per illustration; 4th slot is the background
Decision: An illustration has at most 3 characters; the 4th Klein reference slot is the background. Config value (`resolveComfyLayoutCharacterPromptLimit`).
Why: An illustration should be focused anyway.
Status: active
Source: memory/illustration_pipeline_design.md

## D-073 · 2026-11-19 · illustrator · Illustration prompts: layered spec plus code assembler
Decision: Each card has a short model-neutral visual line; an LLM fills a structured scene spec; code assembles the final prompt per model. The LLM never writes the final prompt. With a reference attached, send role and action only. Offline assembler first, run the flagged scenes before any Engine change.
Why: Dumped card paragraphs, "image N" names without references and boxed layouts were the failure causes ("seems more right", not a final spec).
Status: active
Source: memory/illustration_pipeline_design.md; handoffs/marinara-engine-de5d764a.md

## D-074 · 2026-11-19 · illustrator · Character LoRA tags belong on the card
Decision: Character-specific LoRA tags live on the card; the engine strips them for connections that cannot load them.
Why: A character LoRA is about that character.
Status: active
Source: memory/illustration_pipeline_design.md

## D-075 · 2026-11-19 · fork-design · Reuse upstream means building the gap, not declaring it closed
Decision: If upstream's mechanism was tried and failed, say so and propose code for the gap. Do not cite "check upstream first" to refuse code-held plot gates.
Why: An earlier session used the rule to push lorebooks that had already failed.
Status: active
Supersedes: D-060 (limit added: tried-and-failed upstream mechanisms do not block fork code)
Source: memory/check_upstream_approach_first.md

## D-076 · 2026-11-19 · git · Push custom-mods after commit
Decision: Push `custom-mods` after committing; the pre-push hook is the gate. Pushed fixup commits are fine.
Why: Ben approved the push after commit.
Status: active
Source: memory/commit_per_feature.md

## D-077 · 2026-11-20 · working-style · Apply diagnosed reversible fixes on Ben's instance, then report
Decision: When a fix is diagnosed, reversible and scoped to `marinara`, apply it (dry-run, apply, verify) and tell him after. Check-ins are for real design decisions only. Erin's instance and GitHub stay ask-first.
Why: Every wait is a missed notification while he plays, and each turn kept paying for the bug.
Status: active
Source: memory/apply_known_fixes_without_asking.md

## D-078 · 2026-11-20 · personas · Personas carry no story
Decision: Personas hold identity only: traits, appearance, history, habits. No scenario, premise or plot hooks, no example dialogue for a specific card. Strip or flag those lines.
Why: "Personas should never have story in them. They should be portable."
Status: active
Source: memory/personas_carry_no_story.md

## D-079 · 2026-11-20 · narration-test · Narration quality is tested by observing real chats
Decision: No synthetic runs Ben will not read. Each new chat he starts is one row of the narration matrix (config snapshot plus failures by axis and phase); he flags messages with bookmark labels (`mem:`, `time:`, `plot:`, `cont:`, `good:`, `trope:`).
Why: Judge from message 1 on real play.
Status: active
Source: memory/narration_matrix.md

## D-080 · 2026-11-21 · git · One commit per fork feature for its whole life
Decision: Each fork feature on `custom-mods` is one self-contained commit. Follow-up fixes, refactors, tests or docs are `git commit --fixup=<sha>`, and every rebase uses `--autosquash`. A new standalone commit only for a genuinely new feature or an upstream bug fix.
Why: The fork carried 188 commits and the rebase cost a weekly quota.
Status: active
Source: memory/commit_per_feature.md

## D-081 · 2026-11-21 · quest-board · Steps of an open card join it as objectives (partOf)
Decision: A step of an open quest card joins it as an objective via partOf (narrator propose and tracker create). No objective cap yet; measure card sizes first.
Why: The old "do not fold" line caused sub-thread cards.
Status: active
Source: memory/quest_board_plan.md

## D-082 · 2026-11-21 · working-style · Handoff notes are rewritten at each rewake
Decision: Handoff notes may be rewritten in full at each cache-expiry rewake (global CLAUDE.md changed 11-21 at his request).
Why: Keeps them current.
Status: active
Source: handoffs/marinara-engine-e3f3e7a5.md

## D-083 · 2026-11-22 · codex · Living codex runs from a button, about once a day
Decision: The in-Engine living-codex package is triggered by a button, about once a day. Chapters are about 14 messages. A helper connection is fine; also test on local Gemma. Whether it replaces Advanced Memory summaries waits for scores.
Why: Matches Erin's rhythm and gives a visible effect.
Status: superseded by D-129
Source: memory/codex_package_plan.md

## D-084 · 2026-11-22 · codex · Codex is evaluated on two separate chats
Decision: Evaluate the codex on Erin's Dartalia Two chat (ChatGPT v7 baseline) and one of Ben's chats whose baseline he generates in ChatGPT web.
Why: Two chats so one story does not decide it.
Status: superseded by D-129
Source: memory/codex_package_plan.md

## D-085 · 2026-11-22 · evaluation · GLM approved as judge, one judge per comparison
Decision: Ben approved GLM as judge after a check against Sonnet. Never mix numbers from different judges; gaps under about 5 points are a tie.
Why: Same aggregate as Sonnet but only 66% per-fact agreement.
Status: active
Source: memory/codex_package_plan.md

## D-086 · 2026-11-22 · agent-design · Design every agent and memory step for local Gemma 4
Decision: Every agent, tracker and memory design must work on local Gemma 4; evaluate on Gemma first. A stronger model is only a reference answer.
Why: "You can't magically make a worse model better."
Status: active
Source: memory/design_for_gemma.md

## D-087 · 2026-11-22 · working-style · Find the decided plan and build its next step
Decision: Before any design or eval spike, search the existing plans for the topic and work on its next unbuilt step. New eval only when a plan decision needs data. Handoffs name the governing plan.
Why: Whole sessions were spent re-deriving the same plans.
Status: active
Source: memory/build_dont_rederive.md

## D-088 · 2026-11-22 · rp-dnd · Port Game Mode tools into RP chats piecemeal
Decision: RP chats pinned to a ruleset borrow Game Mode's Engine tools one module at a time (sheets, skill checks, attacks, inventory) behind the `gameRuleset` pin, instead of tracker agents. Each port is its own fork feature commit.
Why: Game Mode already has Engine-checked versions; LLM trackers drift.
Status: active
Source: memory/port_game_mode_tools_to_rp.md; handoffs/marinara-engine-7a8188bc.md

## D-089 · 2026-11-22 · rp-dnd · Extract shared functions from upstream inline code
Decision: When porting, extract shared functions from upstream inline code rather than making fork copies.
Why: Less rebase pain.
Status: active
Source: handoffs/marinara-engine-7a8188bc.md

## D-090 · 2026-11-22 · rp-dnd · The Engine always rolls; narrator gives advantage mode
Decision: Roleplay never takes player dice: the Engine always rolls, and the narrator's `mode=` supplies advantage or disadvantage.
Why: Ben took all the recommended options.
Status: active
Source: handoffs/marinara-engine-c4d25098.md

## D-091 · 2026-11-22 · rp-dnd · Foe HP per chat and swipe; attacks both directions
Decision: Foe HP is stored per chat and per swipe, and attacks go both ways (party to bestiary and back).
Why: Ben took all the recommended options.
Status: active
Source: handoffs/marinara-engine-c4d25098.md

## D-092 · 2026-11-22 · relationship-tracker · Relationship tracker: NPC-to-NPC stays, "not yet" ceiling is brilliant
Decision: Relationships between NPCs stay in (maybe lower frequency). The narrator's "not yet" ceiling is "brilliant" and must come with gates from the character card. Finish the living codex spike before starting this one.
Why: The current tracker records almost nothing.
Status: superseded by D-129
Source: memory/relationship_tracker_redesign.md

## D-093 · 2026-11-22 · continuity · Continuity Ledger is priority one; it replaces the story-threads plan
Decision: The continuity plan lives in marinara-agents/plan/continuity-ledger/ and is priority one for memory work. Ships as a package, Advanced Memory unchanged, storage as an append-only assertion log.
Why: Consolidates the earlier plans.
Status: active
Supersedes: D-045 (storage and ops carried into the ledger spec; threads part became the quest board)
Source: memory/story_threads_plan_docs.md; plan/continuity-ledger/README.md

## D-094 · 2026-11-22 · continuity · Ledger first records relationships and knowledge
Decision: The first phase covers milestones (dated changes such as "became lovers") and secrets (who knows what), each rendered with its age in messages. Persona and named NPCs count as cast. Absent characters' ignorance of open talk is not tracked.
Why: Erin's worst continuity failures are "since when" ones.
Status: active
Source: plan/continuity-ledger/spec.md section 7

## D-095 · 2026-11-22 · continuity · Evaluate the ledger in flight; no offline A/B
Decision: Gate tests run on real chats being played, as narration-matrix rows. The bar is any automated, measured improvement over baseline; no fixed threshold. Placeholder settings (pOn 0.5, floor/ceiling 0.2/0.8) for now; classify notes by reading, no prefixes.
Why: An offline A/B on the main model costs hundreds of narrator calls on the subscription.
Status: active
Source: plan/continuity-ledger/spec.md section 7; plan/continuity-ledger/README.md

## D-096 · 2026-11-27 · erin-instance · Exit gate for Erin features: she prefers it to her workaround
Decision: A feature built for Erin is done only when she prefers it over her ChatGPT codex or Freaky Frankenstein's block. Offline scores are only the entry ticket to offering it.
Why: She turned off almost everything built for her.
Status: active
Source: memory/erin_exit_gate.md

## D-097 · 2026-11-27 · ff-agents · Three separate packages for Frankenstein-block gaps
Decision: Build NPC agendas, GM notebook and bonds as three packages so each can be enabled alone. Agenda cap is a setting, default 5 surfaced.
Why: Gaps are independent; default 5 is the median in Opus's blocks.
Status: active
Source: plan/continuity-ledger/ff-agents.md

## D-098 · 2026-11-27 · fork-agents · Clean up built-but-never-adopted fork packages
Decision: The fork's unfinished packages that were built but never adopted get cleaned up.
Why: Same reason as the three-package split.
Status: active
Supersedes: D-046 (cleanup now wanted)
Source: plan/continuity-ledger/ff-agents.md

## D-099 · 2026-11-27 · evaluation · Success is fewer player fixes per reply
Decision: The success measure for memory work is fewer hand edits, personal notes and swipes per reply, from storage, with no hand supervision. The 11-22 fact-list corpus is retired as gold.
Why: Review found composite facts, trivia over ask-and-answer, and out-of-story notes counted as state.
Status: superseded by D-128
Source: memory/codex_package_plan.md; plan/continuity-ledger/README.md

## D-100 · 2026-11-28 · agent-selection · Agents earn their place by in-chat Bayesian scores
Decision: Which agents run in chats is decided by evidence from regular play, scored per agent (randomised in-chat Thompson sampling, shrinkage prior). No unreviewed test runs; no toggling on whims. Don't recommend agents on opinion.
Why: New chats felt like a slot machine; picks were vibes.
Status: active
Source: memory/agent_evidence_scoring.md

## D-101 · 2026-11-28 · combat · Combat moves to Foundry
Decision: Narrated 5e combat is too expensive; fights go to Foundry VTT. PCs and companions are built on D&D Beyond and imported with ddb-importer; maps reused per site; ruleset sheet stays the out-of-combat layer. Slice 0 is running the first real fight by hand.
Why: Plans die unbuilt; combat narrated one reply per action costs too much.
Status: active
Supersedes: D-061 (combat leaves the prose path; checks and saves stay in prose)
Source: memory/foundry_combat_plan.md; plan/foundry-combat.md

## D-102 · 2026-11-28 · local-model · Swap local backends freely; never leave a service down silently
Decision: Swapping the local backend (Gemma, Inkling, NanoGPT stand-in) is fine any time, Erin included. If something is degraded, tell Ben and restore it or leave a working substitute. Marinara container recreates still go through the idle check.
Why: "This is a homelab, and if we don't experiment we'll never find good stuff."
Status: active
Supersedes: D-002 (llama-server restarts no longer need the in-flight check)
Source: memory/homelab-experiment-freely.md

## D-103 · 2026-11-28 · local-model · Goal: one small fast model on one card
Decision: Run one small fast model on one 2080 Ti to free the other card for music, TTS or images.
Why: The 26B and a second model cannot share the VRAM.
Status: active
Source: memory/one-card-model-trial.md

## D-104 · 2026-11-28 · nanogpt · Never use GLM 5.2
Decision: Route GLM agents to `z-ai/glm-5.3` or `z-ai/glm-latest`, never 5.2.
Why: It costs more weekly quota; trust Ben over connection labels.
Status: superseded by D-150
Source: memory/nanogpt_glm_quota_cost.md

## D-105 · 2026-11-28 · cards · Cards and personas use the short name
Decision: Name cards and personas by the short name used in the story; put full name and epithet in the description's first line.
Why: Trackers match by name; a long name split one person into two entries.
Status: active
Source: memory/card_names_short.md

## D-106 · 2026-11-28 · avatars · Avatars: MOSS t2i, then Flux i2i for transparency
Decision: Ben makes avatars with MOSS text-to-image, then Flux image-to-image for transparency. The Flux pass is deliberate; do not pitch dropping it.
Why: It softens MOSS's anime look while keeping the silhouette.
Status: active
Supersedes: D-052 (MOSS is back for avatar base images only)
Source: memory/image_style_preference.md

## D-107 · 2026-11-28 · local-model · Gemma thinking off at the backend; only explicit effort thinks
Decision: The llama.cpp backend runs `--reasoning off`; a null connection effort means no thinking, and only an explicit effort (e.g. Local Llama.cpp "low") thinks.
Why: Per the memory index entry marking the 10-29 setting superseded.
Status: active
Supersedes: D-027 (backend-wide off replaces per-connection setting)
Source: memory/MEMORY.md (local_gemma_thinks_by_default.md)

## D-108 · 2026-12-01 · image-models · No style training without Ben's review
Decision: Do not train a LoRA or run any training on generated images until Ben has reviewed and approved the training set; propose it as a reviewable list first.
Why: "Not convinced anything we've generated so far is my style."
Status: active
Source: memory/no_style_training_without_review.md

## D-109 · 2026-12-01 · rp-dnd · 5e sheet build is player-triggered and reviewed
Decision: The "From story" sheet build is triggered by a player button and reviewed in the guided builder, not narrator-triggered. For a companion the sheet goes on the chat's copy, not the library card.
Why: He values it as a functional test of the ruleset.
Status: active
Source: memory/rp_dnd_direction.md; handoffs/marinara-engine-42fac43f.md

## D-110 · 2026-12-01 · rp-dnd · Inventory stays; mundane gear is assumed
Decision: Keep the Game Mode inventory: mundane gear is assumed, bags are for magic items, consumables, loot and coin.
Why: The "left your purse at home" complaint came from missing coins and no add button on mobile.
Status: active
Source: handoffs/marinara-engine-42fac43f.md

## D-111 · 2026-12-04 · ruleset-items · Item text: structured fields, 300-char use cap, opt-in summary
Decision: Use structured fields over digests, a per-use `text` cap of 300 and an explicit `showsSummary` opt-in; update both instances to head for the Engine field change; collapsible rows for mobile.
Why: Ben chose between presented options.
Status: active
Source: handoffs/marinara-engine-92658d72.md

## D-112 · 2026-12-04 · cards · Cards: fixed role, open identity
Decision: Cards fix {{user}}'s role but leave identity open (persona-agnostic).
Why: Most winning cards fix the role; he wants persona-agnostic cards.
Status: active
Source: memory/card_design_evidence.md

## D-113 · 2026-12-05 · diffusion-toolbox · All non-Marinara ComfyUI scripting goes in diffusion-toolbox
Decision: One backend-neutral Python repo (~/git/diffusion-toolbox) holds all non-Marinara ComfyUI work: one commit per tool, verified live. Story files stay outside it.
Why: In case they switch backends.
Status: active
Source: memory/diffusion_toolbox_repo.md

## D-114 · 2026-12-05 · name-dedupe · Name check covers all names, per instance
Decision: The cross-story name check covers characters, places, factions and ships. Erin's instance stays separate. Branches of one chat and its game sessions count as one story; unplayed library cards do not count.
Why: Cross-story name bleed breaks immersion.
Status: active
Source: memory/name_dedupe_agent_plan.md; handoffs/marinara-engine-3db2ac1c.md

## D-115 · 2026-12-05 · name-dedupe · Lorebook canon names allowed only where that lorebook loads
Decision: Lorebook canon names are exempt in chats that have those entries and blocked in chats that do not.
Why: A non-WoW game naming a city "Stormwind" is jarring.
Status: active
Source: memory/name_dedupe_agent_plan.md

## D-116 · 2026-12-05 · name-dedupe · Name check is an Engine registry; agents never read other chats
Decision: Agents cannot and should not read other chats. The Engine keeps a name registry, and agents get only a verdict per name (ok, taken, lore-allowed-here or not).
Why: Privacy between stories.
Status: active
Source: memory/name_dedupe_agent_plan.md

## D-117 · 2026-12-05 · name-dedupe · No code name swaps and no name lists in prompts; narrator tool
Decision: No code name swaps and no prompt name lists. The design is a narrator tool call that asks before writing a name.
Why: A swap kills prose written around the name; a list primes new characters.
Status: active
Source: memory/name_dedupe_agent_plan.md

## D-118 · 2026-12-05 · local-model · Local connections are named for the slot, not the model
Decision: Name the local connection "Local model", not after the model, because the proxy swaps what the alias serves. Google-routed Claude connections are named "Agy · Claude Opus/Sonnet" and are fine for RP.
Why: The `local-model` alias currently serves Qwen; the agy Claude entitlement has tiny quota.
Status: active
Source: memory/local_llamacpp_setup.md

## D-119 · 2026-12-06 · narrator-tools · Narrator tool calls on claude_subscription are a valid route
Decision: Narrator tools are a valid design route on Ben's main connection (Opus on claude_subscription called npc_registry_lookup in a live chat).
Why: Proof from Loki on 12-06 after a 12-05 correction.
Status: active
Supersedes: D-028 (proved wrong: narrator tool calls work)
Source: memory/claude_subscription_no_tools.md

## D-120 · 2026-12-06 · graveyard-study · Loss function comes from abandoned chats, not swipes
Decision: The loss for tuning prompts and presets comes from chat death (abandonment) and Ben's recalled causes. Swipe and edit counts are a weak signal. Impersonated turns count as model output.
Why: He wants better rating tools before any textgrad loop; an Opus judge alone would optimise to Opus's taste.
Status: superseded by D-128
Source: memory/graveyard_loss_study.md

## D-121 · 2026-12-06 · graveyard-study · Ben labels each graveyard chat from memory; no fishing for metrics
Decision: Ben labels each graveyard chat (status plus what went wrong); metrics are validated against those labels before use.
Why: Retrospective data is found data.
Status: superseded by D-122
Source: memory/graveyard_loss_study.md

## D-122 · 2026-12-07 · graveyard-study · EDA phase: make metrics freely, unit is the chapter
Decision: This is exploratory analysis. Make new metrics freely and look for predictive strength. The unit is an arc or chapter, not a chat: chapters he continued past are "good enough", the chapter a chat died in is "over the threshold". Better labels come from future OOC notes; he will not re-read old chats.
Why: Retrospective labels are what stuck after days or weeks, not full cause lists.
Status: active
Supersedes: D-121 (old labelling plus no-fishing rule replaced by EDA with in-chat notes as ground truth)
Source: memory/graveyard_loss_study.md; handoffs/marinara-engine-98e13a48.md

## D-123 · 2026-12-07 · graveyard-study · Stop chat deaths first; first metric is "no way to win"
Decision: Stopping chat deaths comes first; annoyances (e.g. echo) later. First metric is "no way to win", measured by a local-model judge (`judge_nowin.py`).
Why: Echo killed no chat.
Status: active
Source: memory/graveyard_loss_study.md

## D-124 · 2026-12-07 · graveyard-study · Freeze judge prompts; score chats played after 12-07 blind
Decision: Freeze the judge prompts and score chats played after 12-07 blind; retrospective data only generates hypotheses. Ben logs annoyances and why-he-stopped in personal notes. A session end is not a death signal.
Why: Nothing was recorded a priori.
Status: active
Source: memory/graveyard_loss_study.md

## D-125 · 2026-12-11 · local-model · GPUs are free for tests; run them yourself
Decision: GPUs are free for tests since Erin moved to GLM; run tests directly instead of handing Ben commands.
Why: Erin no longer depends on the local model.
Status: active
Source: handoffs/marinara-1b140374.md

## D-126 · 2026-12-12 · narrator-tropes · Code picks the narrator's device each turn
Decision: To stop stock tropes, code picks the tic or device per turn and the model writes it. Start with constraint rolls (sense, source, relation to mood), not pools of finished details. Prototype on Ben's Liege chat; offer to Erin only once it works.
Why: Models take their first idea and keep it for many turns; reading tropes is tiring.
Status: active
Source: plan/narrator-tropes.md section 4a; handoffs/marinara-agents-41ad2405.md

## D-127 · 2026-12-12 · story-app · Call Sheet parked; RP chats are the platform
Decision: RP chats are the platform. Call Sheet is parked until Ben brings it back; if it is revived, the D-031 rule that it must reach 1:1 parity with RP or Game mode first still applies. Cache-first design and shrinking the fork remain general aims.
Why: Every decision since (quest board, Game Mode tools in RP, Continuity Ledger) builds on RP chats.
Status: active
Supersedes: D-012 (the "stop tuning RP, build Call Sheet" direction is dropped)
Source: handoffs/marinara-engine-bc5f6b21.md (questions answered 2026-12-12)

## D-128 · 2026-12-12 · evaluation · Fixes and abandonment are both weak signals; each benchmark sets its own metric
Decision: Hand edits, notes and swipes per reply, and chat abandonment, are both weak signals. Each future benchmark determines its own metrics. Impersonated turns still count as model output.
Why: Neither signal has been shown to track quality on its own.
Status: active
Supersedes: D-099 (fixes-per-reply as the success measure), D-120 (abandonment as the loss)
Source: handoffs/marinara-engine-bc5f6b21.md (questions answered 2026-12-12)

## D-129 · 2026-12-12 · continuity · Living codex and relationship tracker redesign are dead; ideas fold into current work
Decision: The living-codex package and the separate relationship tracker redesign are both dropped. Their ideas (NPC-to-NPC relationships, the narrator's "not yet" ceiling gated from the card) are rolled into current work (Continuity Ledger, bonds package) instead of built on their own.
Why: The codex scores were retired and the Ledger is priority one.
Status: active
Supersedes: D-083, D-084 (codex), D-092 (relationship tracker parked behind codex)
Source: handoffs/marinara-engine-bc5f6b21.md (questions answered 2026-12-12)

## D-130 · 2026-12-12 · fork-design · Rules are Engine tools, story state is packages
Decision: Rules mechanics (dice, sheets, skill checks, attacks, inventory) are Engine-checked tools ported from Game Mode (D-088). Narrative state (NPC agendas, GM notebook, bonds) lives in agent packages (D-097). Both entries stay active under this split.
Why: Resolves the apparent conflict between "tools, not tracker agents" and the three new packages.
Status: active
Source: handoffs/marinara-engine-bc5f6b21.md (questions answered 2026-12-12)

## D-131 · 2026-12-12 · lore-graph · World facts in lorebooks, story state in the Ledger
Decision: Static world lore stays in lorebooks. Facts that change during play (what happened, who knows what) live in the Continuity Ledger's append-only log anchored to messages.
Why: Keyword-gated lorebooks dropped facts in the 10-31 test; the Ledger spec (P8) already stores play state as an assertion log.
Status: active
Supersedes: D-031 (the graph is no longer lorebooks only; its Call Sheet parity half carries into D-127)
Source: handoffs/marinara-engine-bc5f6b21.md (questions answered 2026-12-12)

## D-132 · 2026-12-12 · npc-registry · Registry rolls NPC traits at creation
Decision: The NPC Registry (npc_registry_lookup / name_new) rolls traits for each new NPC from an archetype profile and shows them to the narrator each turn: physical traits and ailments, habits, and speech tics. Profiles and odds are package config with a per-world override. New NPCs only; existing NPCs keep what the prose established. Prose and object tropes stay with D-126's per-turn rolls.
Why: Stock tropes come from the same detail attaching to every character of an archetype; code-rolled traits break that.
Status: active
Supersedes: D-059 (scope widened from names and looks to rolled traits)
Source: handoffs/marinara-engine-bc5f6b21.md (questions answered 2026-12-12)

## D-133 · 2026-12-17 · avatars · Golden rule: animated art is never clipped or holed
Decision: An animated avatar is built from layers with the character drawn behind every moving part, so a misaligned or turned part shows more of the character, never background. The art must stay continuous at every pose, expression and combination the runtime plays; a hole, seam or clipped part blocks release. How the art moves (turn range, depth, jaw, lip sync) is improvement work that never trades against this rule.
Why: Any visible glitch breaks the illusion of a 2D picture brought to life. The 2.5D head export cut the head out of the base and left it transparent, so turning Cinder opened holes onto the background.
Status: superseded by D-135
Source: Ben, session marinara-engine (2026-12-17), reviewing Cinder's 2.5D head renders

## D-134 · 2026-12-17 · avatars · Every avatar step is gated by code before the next is built
Decision: Each step of the homeserver avatar pipeline ends in a code-made gate (mesh-avatar-studio homeserver/PIPELINE.md): numeric checks first (hard ones block the next stage), images only of what they flag, on magenta, in one shared format. No new step is built until the steps before it have gates that run. Cheap runs through every gate come before long runs; three failed fix rounds stop the work for a report.
Why: The 2.5D head was built as a chain judged by its own numbers and found broken only in final renders, after long runs; the upstream agent guide's per-step checks were bypassed.
Status: superseded by D-137
Source: Ben, session marinara-engine (2026-12-17)

## D-135 · 2026-12-18 · avatars · Pipeline changes never add holes; an existing hole does not block release
Decision: A change to the avatar pipeline must never add holes. A hole that is already there does not block a release.
Why: Reading D-133 as "any hole blocks release" spent large amounts of quota on glitches that are hard to see against a busy background.
Status: active
Supersedes: D-133 (a hole no longer blocks release; building from layers with the character drawn behind moving parts stays the method)
Source: Ben, session marinara-engine (2026-12-18); gate in mesh-avatar-studio homeserver/check-poses.py

## D-136 · 2026-12-18 · avatars · The avatar pipeline must run without a frontier model
Decision: The goal for the avatar pipeline is a set of code that works without a frontier model babysitting it. Prove it on more characters: Hera and Aluco, plus a third.
Why: The repo has become dependent on Claude, and Ben can't run it without Claude at the moment.
Status: active
Source: Ben, session marinara-engine (2026-12-18); handoffs/marinara-engine-93fe5665.md

## D-137 · 2026-12-18 · avatars · Every avatar step is code-verifiable or a clear vision task
Decision: Gates are how the pipeline is built, not a check on one character. Every step is either verifiable by code or a clear vision task, and the scripts produce a step-by-step guide for the model.
Why: It is the only reason mavatar works.
Status: active
Supersedes: D-134 (same method; its order-of-work and three-round limits were agent wording, and "no new feature until Cinder passes" in PIPELINE.md was never a decision: Ben meant to stop hunting for new methods until one had been tried)
Source: Ben, session marinara-engine (2026-12-18)

## D-138 · 2026-12-22 · git · Keep the full pre-push gate and make the suite faster
Decision: Every push still runs `pnpm check` plus the full regression suite. To make it faster: regressions share processes in every folder (exceptions in `scripts/regressions-alone.txt`), `pnpm check` runs two lanes, one suite runs at a time on the machine, and the nightly runs each regression in its own process.
Why: Pushes took too long because of the regression suites. Ben turned down a rebase-and-push queue.
Status: active
Source: Ben, sessions marinara-engine (2026-12-22); handoffs/marinara-engine-d2190334.md

## D-139 · 2026-12-23 · nightly · A fork edit inside code upstream rewrote no longer blocks the nightly
Decision: The nightly rebase stops refusing every answer for such a conflict: GLM resolves it, the remaining checks and the suite judge it, and the report marks it CHECK THIS MERGE. A test repair step (GLM fixes a few failing regressions, then the whole gate reruns) was to be trialled on the 2026-12-23 failure.
Why: On 2026-12-23 the rule threw away four correct merges, and no model was asked about the failing test.
Status: active; running test repair unattended is not decided
Source: Ben, session marinara-engine (2026-12-23); handoffs/marinara-engine-9931c3f4.md

## D-140 · 2026-12-23 · nightly · No GLM for coding: local model first, then Claude
Decision: Coding work in the nightly (conflicts, type errors, test repair) does not use NanoGPT GLM. The local model goes first and real Claude is the fallback (`MARINARA_REBASE_FALLBACK_MODEL`, default `sonnet`, picked by the agent).
Why: Coding is the one way to burn through the weekly GLM quota; three test repair trials used 4.6M tokens.
Status: active; running test repair unattended is still not decided
Supersedes: D-139 (only its use of GLM)
Source: Ben, session marinara-engine (2026-12-23)

## D-141 · 2026-12-23 · nightly · Upstream's tests run with upstream's defaults; failures are compared with plain upstream
Decision: The regression runner turns the fork's new-chat defaults off for upstream's tests (the fork's own tests of them turn them back on), and when a few regressions fail the nightly reruns them on plain upstream to say whether the fork, upstream or a flaky test is behind each. No model updates tests ahead of a run.
Why: Ben asked for test updates to come before verification, because the tests are what verify the rebase. The 2026-12-23 failure was only a changed default, and a model told to make it pass loosened the test.
Status: active; test repair by a model stays off
Source: Ben, session marinara-engine (2026-12-23)

## D-142 · 2026-12-24 · npc-registry · Ghost cards: both on wide screens, describe before drawing, traits are the player's choice
Decision: On wide screens the stage shows the persona and the other speaker, fading between speakers. An NPC who appears regularly without recorded looks is brought to the narrator's attention for a description, and the portrait is made once there is an appearance. Whether D-132's rolled traits are used and shown is up to the player.
Why: Two people on stage is closer to a visual novel; a portrait without a described appearance is a guess; hidden rolled traits worried Ben.
Status: active; D-132 stands otherwise. Line limit, per-chat portrait limit and the traits' starting value are not decided.
Source: Ben, session mesh-avatar-studio (2026-12-24); plan/ghost-cards.md

## D-143 · 2026-12-24 · ops · Sessions stay out of the docker group and use a root-owned helper
Decision: `bah` does not go back in the docker group. A small root-owned helper (`marinara-ops`, in bah-nixos) does only three jobs: run mari in `marinara` with `marinara-wife` read-only, report whether the instances are idle, and deploy a commit that passed the checks from a root-owned compose file.
Why: Docker access is root, and a compose file that sessions can edit would give root back.
Status: active; whether to cover connections, packages and embedding rebuilds, and moving the nightly's deploy onto the helper, are not decided
Source: Ben, session marinara-engine (2026-12-24); bah-nixos !122, !123

## D-144 · 2026-12-25 · ops · marinara-ops also covers three MCP tools and the nightly
Decision: The helper also serves the marinara MCP's connection, package and embedding tools, limited to the Engine routes they call. The nightly's idle check and deploy go through it, so its units lose Docker access.
Why: Those tools stopped working without Docker access, and a nightly script that sessions can edit was a way to root.
Status: active; whether the nightly should still upgrade `marinara-wife` on version bumps is not decided (the helper leaves her instance alone, so for now it only reports)
Supersedes: D-143 (only its three-job limit and the nightly's place)
Source: Ben, session marinara-engine (2026-12-25); bah-nixos !124

## D-145 · 2026-12-25 · ops · Erin's upgrades stay automatic, from a root timer
Decision: `marinara-wife` keeps upgrading on version bumps without anybody running a command. A root timer (05:10, bah-nixos `marinara-wife-upgrade`) puts her on the image `marinara` is healthy on; failures reach Discord. Sessions can't start it.
Why: A recurring manual step would not get done.
Status: active; the 05:10 time and 10 minute wait were picked by Claude
Supersedes: D-144 (only its open question)
Source: Ben, session marinara-engine (2026-12-25); bah-nixos !124

## D-146 · 2026-12-25 · mari · Professor Mari gets zip attachments and web search
Decision: Mari opens an attached zip as a tick list of its files, and has the `web_search` and `web_fetch` tools. The prompt-injection risk that would matter upstream is accepted here, because the instances have two trusted users.
Why: Erin builds lore in ChatGPT web and copies it into Marinara by hand; Mari should be able to do the whole job.
Status: active on `marinara`; not yet offered to Erin. The 200 KB cutoff for unticked files was Claude's suggestion and can be changed in the list.
Source: Ben, session marinara-engine (2026-12-25); marinara-engine a039ea47c8, c0b3e6a169

## D-147 · 2026-12-30 · ops · The fork no longer changes ruleset-5e-2014
Decision: `ruleset-5e-2014` is upstream's package unchanged. Fork work on 5e goes into `ruleset-5e-2024`; the 4000-character descriptions are set in its builder, because that builder starts from the 2014 sheet.
Why: Ben's fork changes have all moved to 2024, and a fork 2014 version clashed with upstream's version numbers in the nightly rebase.
Status: active
Source: Ben, session marinara-engine (2026-12-30)

## D-148 · 2026-12-30 · git · One commit per fork feature is enforced by the nightly and the pre-push hook
Decision: The fork was squashed again (137 to 66 commits). The nightly folds `fixup!` commits and its own repairs into the feature they belong to; repairs that touch several features go into one last commit, `fork: rebase glue`. Pre-push refuses `nightly:` and `fix(rebase)` commits and warns when a new commit looks like a follow-up.
Why: D-080 was only written down, and 35 commits grew back to 137 in five weeks.
Status: active
Source: Ben, session marinara-engine (2026-12-30)

## D-149 · 2027-01-01 · chat-profile · New roleplay chats start from sane defaults in the "Generic RP" profile
Decision: Recurring per-chat fixes go into the starred roleplay profile ("Generic RP"), not into each chat. It now uses the Bastardized preset, the trackers plus NPC Registry and Illustrator, and narrator-triggered pictures. Story-specific notes stay in the chat.
Why: The profile was from November and Ben was correcting the same settings in most new chats.
Status: active on `marinara`. Claude picked the numbers and they can be changed in the profile: replies "under 150 words" (the preset's own Short option), Advanced Memory 64k (Miu's value). The profile's model is unchanged (local).
Source: Ben, session marinara-engine (2027-01-01)

## D-150 · 2027-01-01 · nanogpt · GLM agents use a pinned `z-ai/glm-5.3`, never `glm-latest` or 5.2
Decision: Route GLM agents and summaries to `z-ai/glm-5.3`. Never `z-ai/glm-latest` or `z-ai/glm-5.2`. Supersedes D-104.
Why: NanoGPT lists both at 2x weekly input quota, 5.3 at 1x. `glm-latest` now routes to GLM 5.4 Thinking (catalogue date 2026-12-02), so its cost changed without notice.
Status: active on `marinara`: Lorebook Keeper, Continuity Ledger and Card Evolution Auditor moved. Multipliers are from NanoGPT's model list, not a measured charge.
Source: Ben, session marinara-engine (2027-01-01)
