// NPC Agendas: an append-only assertion log (the npc-registry model, continuity spec P8), resolved on every read.
//
// Each assertion is anchored to the message + swipe that produced it ({ m, w }); reads keep only assertions on the
// active path, so swiping, regenerating or deleting a reply hides its facts and swiping back restores them. Nothing
// derived is stored: steps, location, "left the scene", what the narrator is shown, "since M#" and "not yet" are all
// computed from the log.
//
//   scene   s "_"    o { here, on: [key], names: [name], cap, contra: [name] }   one per processed reply
//   agenda  s <key>  o { name, text, max, kind, location }                       supersedes the NPC's previous agenda
//   done    s <key>  o <agenda assertion id>                                     finished on screen
//
// The extractor model only classifies the reply (spec P2); code owns ticking, gating and rendering.

export const DEFAULT_CAP = 5;
export const MAX_STEPS = 5;
export const KINDS = new Set(["mundane", "travel", "research", "repair", "rest", "reconcile", "confront"]);

export const norm = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const text = (value, max = 200) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const names = (value) => (Array.isArray(value) ? value.map((v) => text(v, 80)).filter(Boolean) : []);

export const emptyLog = () => ({ v: 1, seq: 0, assertions: [] });
const nextId = (log) => `a${(log.seq += 1).toString(36)}`;

export function capFrom(settings) {
  const value = settings?.surfaceCap;
  return Number.isInteger(value) && value >= 1 ? value : DEFAULT_CAP;
}

/**
 * The state on the active path, from `messages` (chat order, { id, activeSwipeIndex }). With `beforeId`, only
 * messages before that one count: the state a reply was written against.
 */
export function resolve(log, messages, beforeId) {
  const cut = beforeId ? messages.findIndex((m) => m.id === beforeId) : -1;
  const path = cut >= 0 ? messages.slice(0, cut) : messages;
  const pos = new Map(path.map((m, i) => [m.id, i]));
  const swipe = new Map(path.map((m) => [m.id, m.activeSwipeIndex ?? 0]));
  // ponytail: unanchored (manual) assertions are ignored; no pin API yet. Upgrade: treat them as pins like npc-registry.
  const valid = log.assertions.filter((x) => x.a && pos.has(x.a.m) && swipe.get(x.a.m) === x.a.w);
  const superseded = new Set(valid.flatMap((x) => x.sup ?? []));
  const live = valid.filter((x) => !superseded.has(x.id));
  const at = (x) => pos.get(x.a.m);

  const byMessage = new Map(); // one scene per reply: the newest re-run wins
  for (const x of live) if (x.p === "scene") byMessage.set(x.a.m, x);
  const scenes = [...byMessage.values()].sort((a, b) => at(a) - at(b));
  const agendas = new Map();
  for (const x of live) {
    if (x.p !== "agenda") continue;
    const old = agendas.get(x.s);
    if (!old || at(x) >= at(old)) agendas.set(x.s, x);
  }
  const done = new Set(live.filter((x) => x.p === "done").map((x) => x.o));

  const displayName = new Map();
  for (const sc of scenes) sc.o.on.forEach((key, i) => displayName.set(key, sc.o.names?.[i] || key));
  for (const [key, x] of agendas) if (!displayName.has(key)) displayName.set(key, x.o.name || key);

  const last = scenes.length - 1;
  const here = scenes.findLast((sc) => sc.o.here)?.o.here ?? "";
  const npcs = {};
  for (const [key, name] of displayName) {
    const ag = agendas.get(key);
    const start = ag ? at(ag) : -1;
    let step = 0;
    let seen = -1;
    let seenAt = "";
    scenes.forEach((sc, i) => {
      if (sc.o.on.includes(key)) {
        seen = i;
        seenAt = sc.o.here || seenAt;
      } else if (ag && at(sc) > start) step += 1; // off screen while the agenda runs
    });
    const max = ag?.o.max ?? 1;
    const onNow = seen === last && last >= 0;
    npcs[key] = {
      name,
      agenda: ag?.o.text ?? "",
      agendaId: ag?.id ?? null,
      kind: ag?.o.kind ?? "mundane",
      since: ag ? start + 1 : null, // message number, 1-based
      max,
      step: Math.min(step, max),
      done: Boolean(ag) && (step >= max || done.has(ag.id)),
      seen,
      // In the scene at or after the agenda began, gone now: they exited and need a new agenda.
      left: Boolean(ag) && seen >= 0 && at(scenes[seen]) >= start && !onNow,
      location: onNow ? here : ag?.o.location || seenAt,
    };
  }
  return { turn: scenes.length, here, cap: scenes[last]?.o.cap ?? DEFAULT_CAP, npcs };
}

/** NPCs that need a (new) agenda: none yet, finished, or left the scene. */
export const needsAgenda = (state) =>
  Object.values(state.npcs)
    .filter((npc) => !npc.agenda || npc.done || npc.left)
    .map((npc) => npc.name);

/** NPCs in the scene in the newest reply. */
export const inScene = (state) =>
  Object.values(state.npcs)
    .filter((npc) => npc.seen === state.turn - 1 && state.turn > 0)
    .map((npc) => npc.name);

/**
 * Who the narrator sees, at most `cap`: NPCs on screen now, then off-screen NPCs at the player's location (they
 * intercept), then the most recently seen. Everyone else keeps ticking unseen.
 */
export function surface(state, cap = state.cap) {
  const here = norm(state.here);
  const rank = (npc) => (npc.seen === state.turn - 1 ? 0 : here && norm(npc.location) === here ? 1 : 2);
  return Object.values(state.npcs)
    .filter((npc) => npc.agenda)
    .sort((a, b) => rank(a) - rank(b) || b.seen - a.seen)
    .slice(0, cap)
    .map((npc) => npc.name);
}

/** What has not happened yet, so the narrator does not skip ahead (spec P7). Null once finished. */
export function notYet(npc) {
  if (!npc.agenda || npc.done) return null;
  return npc.kind === "travel" && npc.location ? `arrived at ${npc.location}` : "done";
}

export function agendaLine(npc) {
  const ny = notYet(npc);
  return (
    `- ${npc.name}: ${npc.agenda} (since M${npc.since}) | ${npc.done ? "finished" : `step ${npc.step}/${npc.max}`}` +
    (npc.location ? ` | at ${npc.location}` : "") +
    (ny ? ` | not yet: ${ny}` : "")
  );
}

export const RULES =
  "NPC agendas (hidden state; never mention agendas, steps or these rules in prose). Each NPC listed is pursuing " +
  "the goal shown, off screen when not in the scene. When the player enters their location or path, they appear " +
  "mid-agenda: in progress = distracted, rushed, or mentions the pending task; finished = relaxed and present, and " +
  'eager to share if it was significant. A reconcile agenda: subdued, opens a repair conversation. A "not yet" ' +
  "item has not happened: do not show it as done, and do not move the NPC somewhere their agenda does not allow, " +
  "without a reason in the story.";

export function surfacedLines(state) {
  return surface(state)
    .map((name) => state.npcs[norm(name)])
    .filter(Boolean)
    .map(agendaLine);
}

export function renderSurfaced(state) {
  const lines = surfacedLines(state);
  return lines.length ? `${RULES}\n${lines.join("\n")}` : "";
}

/**
 * Records one reply. `out` is the extractor's parsed JSON:
 *   { here, onScreen: [name], agendas: [{ npc, agenda, steps, location, kind }], completed: [name], contradicted: [name] }
 * `anchor` is the reply message ({ id, activeSwipeIndex }). Re-running on the same reply and swipe supersedes that
 * run's assertions. Returns { state, blame }; blame classifies the reply against what the narrator was shown.
 */
export function recordTurn(log, messages, anchor, out, { cap = DEFAULT_CAP, exclude = [] } = {}) {
  const a = { m: anchor.id, w: anchor.activeSwipeIndex ?? 0 };
  const upTo = messages.slice(0, messages.findIndex((m) => m.id === anchor.id) + 1);
  const prev = resolve(log, messages, anchor.id);
  const add = (s, p, o, sup) => {
    const x = { id: nextId(log), s, p, o, a, ...(sup?.length ? { sup } : {}) };
    log.assertions.push(x);
    return x;
  };

  const skip = new Set(exclude.map(norm));
  const on = [];
  const onNames = [];
  for (const name of names(out?.onScreen)) {
    const key = norm(name);
    if (!key || skip.has(key) || on.includes(key)) continue;
    on.push(key);
    onNames.push(prev.npcs[key]?.name ?? name);
  }
  const rerun = log.assertions.filter((x) => x.a?.m === a.m && x.a.w === a.w).map((x) => x.id);
  const shown = new Set(surface(prev).map(norm));
  const contra = names(out?.contradicted).filter((name) => shown.has(norm(name)));
  add("_", "scene", { here: text(out?.here, 120), on, names: onNames, cap, contra }, rerun);

  let now = resolve(log, upTo);
  for (const name of names(out?.completed)) {
    const npc = now.npcs[norm(name)];
    if (npc?.agendaId && !npc.done) add(norm(name), "done", npc.agendaId);
  }
  now = resolve(log, upTo);
  for (const proposal of Array.isArray(out?.agendas) ? out.agendas : []) {
    const key = norm(proposal?.npc);
    const agenda = text(proposal?.agenda);
    if (!key || skip.has(key) || !agenda) continue;
    const npc = now.npcs[key];
    if (npc?.agenda && !npc.done && !npc.left) continue; // a running agenda is never replaced
    const steps = Number.parseInt(proposal.steps, 10);
    add(
      key,
      "agenda",
      {
        name: npc?.name ?? text(proposal.npc, 80),
        text: agenda,
        max: Math.min(Math.max(Number.isFinite(steps) ? steps : 1, 1), MAX_STEPS),
        kind: KINDS.has(proposal.kind) ? proposal.kind : "mundane",
        location: text(proposal.location, 120),
      },
      npc?.agendaId ? [npc.agendaId] : [],
    );
    now = resolve(log, upTo);
  }

  const blame = {
    // Not a narrator error: it pulled them in. Often = the surfacing rule is wrong (agent side).
    unsurfacedActed: on.filter((key) => prev.npcs[key]?.agenda && !shown.has(key)).map((key) => now.npcs[key].name),
    // Known NPC on screen that the extractor never gave an agenda, so it could not be shown (agent side).
    noAgenda: on.filter((key) => prev.npcs[key] && !prev.npcs[key].agenda).map((key) => now.npcs[key].name),
    // The narrator went against an agenda or "not yet" it was shown (narrator side, or the injection wording).
    contradicted: contra.map((name) => prev.npcs[norm(name)]?.name ?? name),
    introduced: on.filter((key) => !prev.npcs[key]).map((key) => now.npcs[key].name),
  };
  return { state: now, blame };
}

/**
 * A branch copied its parent's messages in order under new ids; remap anchors by position and drop facts past the
 * branch point. ponytail: same positional assumption as npc-registry's inheritGraph.
 */
export function inheritLog(parentLog, parentMessages, branchMessages) {
  const map = new Map(parentMessages.slice(0, branchMessages.length).map((m, i) => [m.id, branchMessages[i].id]));
  const log = structuredClone(parentLog);
  log.assertions = log.assertions
    .filter((x) => x.a && map.has(x.a.m))
    .map((x) => ({ ...x, a: { ...x.a, m: map.get(x.a.m) } }));
  return log;
}
