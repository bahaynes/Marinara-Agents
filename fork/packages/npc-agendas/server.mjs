// NPC Agendas: off-screen NPC lives, so the narrator can bring people back mid-errand instead of frozen where they
// were left. One assertion log per chat (see agendas.mjs). The post-processing extractor classifies each reply;
// code ticks, gates and picks the agendas the narrator sees (agent setting `surfaceCap`, default 5), each with
// "since M#" and a "not yet" line. The block is injected late in the prompt (fork placement), so it never breaks
// the prompt cache.

import {
  capFrom,
  emptyLog,
  inheritLog,
  inScene,
  needsAgenda,
  recordTurn,
  renderSurfaced,
  resolve,
  surfacedLines,
} from "./agendas.mjs";

export const PACKAGE_ID = "npc-agendas";
const DOC_KIND = "npc-agendas-log";
const MODES = new Set(["roleplay", "game"]);
/** NPCs listed to the extractor, most recently seen first. ponytail: older ones still tick, the model just cannot assign them. */
const EXTRACTOR_LIMIT = 40;

const docId = (chatId) => `${PACKAGE_ID}:${chatId}`;
const parseJson = (value) => {
  if (value && typeof value === "object") return value;
  try {
    return JSON.parse(value || "{}");
  } catch {
    return {};
  }
};
const isEnabled = (meta, mode) =>
  MODES.has(mode) &&
  meta?.enableAgents === true &&
  Array.isArray(meta.activeAgentIds) &&
  meta.activeAgentIds.includes(PACKAGE_ID);

export function createStore(runtime) {
  const { persistence } = runtime;
  const { documents } = persistence;

  async function load(chatId, depth = 0) {
    const doc = await documents.getById(PACKAGE_ID, docId(chatId));
    if (doc) return { log: doc.data, revision: doc.revision };
    // A branch starts with its parent's agendas, remapped onto the copied messages.
    const chat = await persistence.getChat?.(chatId);
    const parentId = chat?.branch?.parentChatId;
    if (parentId && depth < 8) {
      const parent = await load(parentId, depth + 1);
      if (parent.log.assertions.length) {
        const [parentMessages, messages] = await Promise.all([
          persistence.listMessages(parentId),
          persistence.listMessages(chatId),
        ]);
        return { log: inheritLog(parent.log, parentMessages, messages), revision: 0 };
      }
    }
    return { log: emptyLog(), revision: 0 };
  }

  async function save(chatId, log, revision) {
    const now = new Date().toISOString();
    const base = {
      id: docId(chatId),
      packageId: PACKAGE_ID,
      name: `NPC agendas ${chatId}`,
      description: "",
      data: log,
    };
    if (revision) {
      // The host returns null (not a throw) when the revision moved underneath us.
      const updated = await documents.update({ ...base, expectedRevision: revision, updatedAt: now });
      if (!updated) throw new Error("NPC agendas changed concurrently");
      return updated;
    }
    return documents.create({ ...base, kind: DOC_KIND, createdAt: now, updatedAt: now });
  }

  /** The live state on the active path. */
  async function current(chatId) {
    const [{ log }, messages] = await Promise.all([load(chatId), persistence.listMessages(chatId)]);
    return resolve(log, messages);
  }

  return { load, save, current };
}

/** The message this run describes: the newest assistant message matching mainResponse. */
function anchorFor(messages, mainResponse) {
  const assistants = messages.filter((message) => message.role === "assistant");
  return (
    assistants.findLast((message) => mainResponse && message.content.trim() === mainResponse.trim()) ??
    assistants.at(-1) ??
    null
  );
}

const personaOf = (context) => [context?.persona?.name].filter(Boolean);

/** The extractor's view: the state this reply was written against. */
export async function prepare(runtime, store, context) {
  if (!MODES.has(context?.chatMode)) return null;
  const [{ log }, messages] = await Promise.all([
    store.load(context.chatId),
    runtime.persistence.listMessages(context.chatId),
  ]);
  const state = resolve(log, messages, anchorFor(messages, context.mainResponse)?.id);
  const tracked = Object.values(state.npcs)
    .sort((a, b) => b.seen - a.seen)
    .slice(0, EXTRACTOR_LIMIT)
    .map((npc) => [npc.name, npc.agenda || "(none)", npc.done ? "finished" : `${npc.step}/${npc.max}`, npc.location]);
  return {
    playerLocation: state.here,
    tracked,
    inSceneLastTurn: inScene(state),
    needAgenda: needsAgenda(state),
    surfaced: surfacedLines(state),
    notNpcs: personaOf(context),
  };
}

export async function finalize(runtime, store, { agent, context, result }) {
  const done = (diagnostics) => ({
    ...result,
    type: "context_injection",
    data: { text: "", diagnostics },
    success: true,
    error: null,
  });
  if (!result?.success || !MODES.has(context?.chatMode)) return result;
  const raw = typeof result.data?.text === "string" ? result.data.text : "";
  let out;
  try {
    out = raw.trim() ? runtime.json.parseJsonish(raw) : {};
  } catch {
    return done({ error: "extractor output was not JSON" });
  }
  if (!out || typeof out !== "object" || Array.isArray(out))
    return done({ error: "extractor output was not an object" });

  // Single writer per chat, but retry once if a concurrent run bumped the revision.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const [{ log, revision }, messages] = await Promise.all([
      store.load(context.chatId),
      runtime.persistence.listMessages(context.chatId),
    ]);
    const anchor = anchorFor(messages, context.mainResponse);
    if (!anchor) return done({ error: "no assistant message to anchor to" });
    const { state, blame } = recordTurn(log, messages, anchor, out, {
      cap: capFrom(agent?.settings),
      exclude: personaOf(context),
    });
    try {
      await store.save(context.chatId, log, revision);
    } catch (error) {
      if (attempt === 1) throw error;
      continue;
    }
    const model = parseJson(anchor.extra)?.generationInfo?.model ?? "?";
    // Narration matrix evidence: who broke it, narrator or agent. Query Loki for "[npc-agendas] blame".
    runtime.logger?.info(
      "[npc-agendas] blame chat=%s msg=%s model=%s tracked=%d unsurfacedActed=%d noAgenda=%d contradicted=%d introduced=%d",
      context.chatId,
      anchor.id,
      model,
      Object.keys(state.npcs).length,
      blame.unsurfacedActed.length,
      blame.noAgenda.length,
      blame.contradicted.length,
      blame.introduced.length,
    );
    return done({ turn: state.turn, tracked: Object.keys(state.npcs).length, blame, model });
  }
  return done({ error: "could not save" });
}

export function agendaContext(store) {
  return async (request) => {
    if (!isEnabled(request?.chatMeta, request?.mode)) return null;
    return renderSurfaced(await store.current(request.chatId)) || null;
  };
}

export async function activate(context) {
  const runtime = context.api.runtime;
  const store = createStore(runtime);
  const releases = [];
  try {
    releases.push(
      context.api.registerService(`agent-runtime:${PACKAGE_ID}`, {
        prepareContext: ({ context: agentContext }) => prepare(runtime, store, agentContext),
        finalizeResult: (input) => finalize(runtime, store, input),
      }),
    );
    releases.push(context.api.registerService(PACKAGE_ID, { current: (chatId) => store.current(chatId) }));
    releases.push(context.api.registerPromptContext(agendaContext(store)));
  } catch (error) {
    for (const release of releases.reverse()) await release();
    throw error;
  }
  return async () => {
    for (const release of releases.reverse()) await release();
  };
}
