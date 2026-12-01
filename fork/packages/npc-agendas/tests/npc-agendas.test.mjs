// node --test fork/packages/npc-agendas/tests
import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyLog,
  inheritLog,
  needsAgenda,
  notYet,
  recordTurn,
  renderSurfaced,
  resolve,
  surface,
} from "../agendas.mjs";
import { createStore, finalize, prepare } from "../server.mjs";

/** A chat: each play() adds a user message and a reply, then records the extractor output for that reply. */
function chat() {
  const log = emptyLog();
  const messages = [];
  let n = 0;
  const play = (out, opts) => {
    n += 1;
    messages.push({ id: `u${n}`, role: "user", activeSwipeIndex: 0 });
    const reply = { id: `m${n}`, role: "assistant", activeSwipeIndex: 0 };
    messages.push(reply);
    return recordTurn(log, messages, reply, out, opts);
  };
  const reswipe = (id, w, out, opts) => {
    const reply = messages.find((m) => m.id === id);
    reply.activeSwipeIndex = w;
    return recordTurn(log, messages, reply, out, opts);
  };
  return { log, messages, play, reswipe, state: () => resolve(log, messages) };
}

test("on-screen NPCs hold their step; off-screen ones tick and finish at max", () => {
  const c = chat();
  c.play({
    here: "inn",
    onScreen: ["Mara"],
    agendas: [{ npc: "Mara", agenda: "fix the cart", steps: 2, kind: "repair" }],
  });
  assert.equal(c.state().npcs.mara.step, 0);
  c.play({ here: "inn", onScreen: ["Mara"] });
  assert.equal(c.state().npcs.mara.step, 0, "on screen: no tick");
  c.play({ here: "road", onScreen: [] });
  assert.equal(c.state().npcs.mara.step, 1);
  assert.equal(c.state().npcs.mara.left, true, "left the scene");
  assert.deepEqual(needsAgenda(c.state()), ["Mara"]);
  c.play({ here: "road", onScreen: [] });
  assert.equal(c.state().npcs.mara.done, true);
  c.play({ onScreen: [] });
  assert.equal(c.state().npcs.mara.step, 2, "never past max");
});

test("a running agenda is not replaced; a departing NPC gets a new one, which supersedes the old", () => {
  const c = chat();
  c.play({ onScreen: ["Ivo"], agendas: [{ npc: "Ivo", agenda: "study", steps: 3 }] });
  c.play({ onScreen: ["Ivo"], agendas: [{ npc: "Ivo", agenda: "nap", steps: 1 }] });
  assert.equal(c.state().npcs.ivo.agenda, "study");
  c.play({
    here: "hall",
    onScreen: [],
    agendas: [{ npc: "Ivo", agenda: "go to the docks", steps: 2, location: "docks", kind: "travel" }],
  });
  const ivo = c.state().npcs.ivo;
  assert.equal(ivo.agenda, "go to the docks");
  assert.equal(ivo.since, 6, "message number of the reply that set it");
  assert.equal(ivo.location, "docks");
  assert.equal(ivo.left, false);
  assert.equal(ivo.step, 0);
  assert.equal(c.log.assertions.filter((x) => x.p === "agenda").at(-1).sup.length, 1);
});

test("completed on screen finishes the agenda and lets a new one in", () => {
  const c = chat();
  c.play({ onScreen: ["Bo"], agendas: [{ npc: "Bo", agenda: "eat", steps: 3 }] });
  c.play({ onScreen: ["Bo"], completed: ["Bo"], agendas: [{ npc: "Bo", agenda: "sleep", steps: 1 }] });
  assert.equal(c.state().npcs.bo.agenda, "sleep");
  assert.equal(c.state().npcs.bo.done, false);
});

test("steps are clamped, junk kinds fall back to mundane, the persona is never tracked", () => {
  const c = chat();
  c.play(
    {
      onScreen: ["Hero", "A"],
      agendas: [
        { npc: "A", agenda: "x", steps: 99, kind: "dance" },
        { npc: "Hero", agenda: "y" },
      ],
    },
    { exclude: ["hero"] },
  );
  const s = c.state();
  assert.deepEqual(Object.keys(s.npcs), ["a"]);
  assert.equal(s.npcs.a.max, 5);
  assert.equal(s.npcs.a.kind, "mundane");
});

test("surfacing: on screen first, then those at the player's location, then most recent; capped", () => {
  const c = chat();
  const ag = (npc, location = "x") => ({ npc, agenda: "wait", steps: 5, location });
  c.play({ here: "farm", onScreen: ["A", "B", "C"], agendas: [ag("A"), ag("B"), ag("C")] }, { cap: 3 });
  c.play({ here: "farm", onScreen: ["B"], agendas: [ag("D", "mill")] }, { cap: 3 });
  c.play({ here: "mill", onScreen: ["C"] }, { cap: 3 });
  assert.deepEqual(surface(c.state()), ["C", "D", "B"]);
  assert.equal(surface(c.state(), 1).length, 1);
});

test("since and not yet: running agendas say what has not happened; finished ones do not", () => {
  const c = chat();
  c.play({
    here: "inn",
    onScreen: [],
    agendas: [
      { npc: "Mara", agenda: "ride to the mill", steps: 2, location: "mill", kind: "travel" },
      { npc: "Ivo", agenda: "sweep", steps: 1, location: "inn" },
    ],
  });
  c.play({ here: "inn", onScreen: [] });
  const s = c.state();
  assert.equal(notYet(s.npcs.mara), "arrived at mill");
  assert.equal(notYet(s.npcs.ivo), null, "finished");
  const text = renderSurfaced(s);
  assert.match(text, /never mention agendas/);
  assert.match(text, /- Mara: ride to the mill \(since M2\) \| step 1\/2 \| at mill \| not yet: arrived at mill/);
  assert.match(text, /- Ivo: sweep \(since M2\) \| finished \| at inn$/m);
  assert.equal(renderSurfaced(resolve(emptyLog(), [])), "");
});

test("blame: unsurfaced known NPC acting vs surfaced agenda contradicted; introductions are neither", () => {
  const c = chat();
  c.play({ onScreen: ["A", "B"], agendas: ["A", "B"].map((npc) => ({ npc, agenda: "g", steps: 5 })) }, { cap: 1 });
  const shown = surface(c.state());
  assert.equal(shown.length, 1);
  const hidden = ["A", "B"].find((n) => !shown.includes(n));
  const { blame } = c.play({ onScreen: [hidden, "New"], contradicted: [shown[0], hidden] }, { cap: 1 });
  assert.deepEqual(blame.unsurfacedActed, [hidden]);
  assert.deepEqual(blame.contradicted, [shown[0]], "only surfaced NPCs count as contradicted");
  assert.deepEqual(blame.introduced, ["New"]);
  assert.deepEqual(blame.noAgenda, []);
  // A known NPC the extractor never gave an agenda cannot be shown: agent side, not unsurfaced.
  c.play({ onScreen: ["Bare"] });
  const next = c.play({ onScreen: ["Bare"] }).blame;
  assert.deepEqual(next.unsurfacedActed, []);
  assert.deepEqual(next.noAgenda, ["Bare"]);
});

test("swipes: a regenerated reply does not double-tick, and swiping back restores its facts", () => {
  const c = chat();
  c.play({ onScreen: [], agendas: [{ npc: "Z", agenda: "walk", steps: 3 }] });
  c.play({ onScreen: [] });
  assert.equal(c.state().npcs.z.step, 1);
  // Regenerate m2 as swipe 1 where Z is on screen: no tick on this path.
  c.reswipe("m2", 1, { onScreen: ["Z"] });
  assert.equal(c.state().npcs.z.step, 0);
  assert.equal(c.state().npcs.z.location, "");
  // Swipe back to 0: its tick returns without re-running anything.
  c.messages.find((m) => m.id === "m2").activeSwipeIndex = 0;
  assert.equal(c.state().npcs.z.step, 1);
  // Re-running the agent on the same swipe supersedes that run instead of adding a second tick.
  c.reswipe("m2", 0, { onScreen: [] });
  assert.equal(c.state().turn, 2);
  // Deleting m2 drops it.
  c.messages.splice(2, 2);
  assert.equal(c.state().npcs.z.step, 0);
});

test("a branch inherits the log up to its copy of the messages", () => {
  const c = chat();
  c.play({ onScreen: [], agendas: [{ npc: "Z", agenda: "walk", steps: 3 }] });
  c.play({ onScreen: [] });
  c.play({ onScreen: [] });
  const branch = c.messages.slice(0, 4).map((m, i) => ({ ...m, id: `b${i}` }));
  const log = inheritLog(c.log, c.messages, branch);
  assert.equal(resolve(log, branch).npcs.z.step, 1);
});

test("prepare and finalize round-trip through the document store", async () => {
  const docs = new Map();
  const messages = [
    { id: "u1", role: "user", content: "hi", activeSwipeIndex: 0 },
    {
      id: "m1",
      role: "assistant",
      content: "Mara waves.",
      activeSwipeIndex: 0,
      extra: '{"generationInfo":{"model":"opus"}}',
    },
  ];
  const runtime = {
    json: { parseJsonish: JSON.parse },
    logger: { info() {} },
    persistence: {
      getChat: async () => ({}),
      listMessages: async () => messages,
      documents: {
        getById: async (_p, id) => docs.get(id) ?? null,
        create: async (d) => (docs.set(d.id, { ...d, revision: 1 }), docs.get(d.id)),
        update: async (d) => (docs.set(d.id, { ...d, revision: d.expectedRevision + 1 }), docs.get(d.id)),
      },
    },
  };
  const store = createStore(runtime);
  const context = { chatId: "c", chatMode: "roleplay", mainResponse: "Mara waves.", persona: { name: "Hero" } };
  const result = {
    success: true,
    data: {
      text: JSON.stringify({
        here: "inn",
        onScreen: ["Mara", "Hero"],
        agendas: [{ npc: "Mara", agenda: "sweep", steps: 2 }],
      }),
    },
  };
  const done = await finalize(runtime, store, { agent: { settings: { surfaceCap: 2 } }, context, result });
  assert.equal(done.data.text, "");
  assert.equal(done.data.diagnostics.model, "opus");
  assert.deepEqual(done.data.diagnostics.blame.introduced, ["Mara"]);
  messages.push({ id: "u2", role: "user", content: "bye", activeSwipeIndex: 0 });
  messages.push({ id: "m2", role: "assistant", content: "Later.", activeSwipeIndex: 0 });
  const view = await prepare(runtime, store, { ...context, mainResponse: "Later." });
  assert.deepEqual(view.inSceneLastTurn, ["Mara"]);
  assert.deepEqual(view.notNpcs, ["Hero"]);
  assert.match(view.surfaced[0], /Mara: sweep \(since M2\) \| step 0\/2 \| at inn \| not yet: done/);
  assert.equal((await store.current("c")).cap, 2);
});
