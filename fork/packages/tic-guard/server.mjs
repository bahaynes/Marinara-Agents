// Tic Guard: zero-LLM-cost repetition/tic suppression for narrator and /impersonate turns.
// Dormant unless added to a chat's activeAgentIds.

import {
  buildRepetitionGuardBlock,
  cleanSettings,
  detectTics,
  mergeEffectiveTics,
  normalizePhrase,
} from "./detector.mjs";

export const PACKAGE_ID = "tic-guard";
const CHAT_KIND = "tic-guard-chat";
const chatDocId = (chatId) => `${PACKAGE_ID}:chat:${chatId}`;
const MODES = new Set(["roleplay", "game", "conversation"]);

export class TicGuardError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function emptyChat() {
  return {
    manual: [],
    dismissed: [],
    settings: cleanSettings({}),
  };
}

function createLocks() {
  const tails = new Map();
  return (key, work) => {
    const run = (tails.get(key) ?? Promise.resolve()).then(work, work);
    const tail = run.catch(() => {});
    tails.set(key, tail);
    void tail.then(() => tails.get(key) === tail && tails.delete(key));
    return run;
  };
}

export function createStore(documents) {
  const lock = createLocks();
  const stamp = () => new Date().toISOString();

  async function write(id, name, data, revision) {
    const base = { id, packageId: PACKAGE_ID, name, description: "", data };
    if (revision) {
      const updated = await documents.update({ ...base, expectedRevision: revision, updatedAt: stamp() });
      if (!updated) throw new TicGuardError(409, "Tic Guard settings changed in another window. Reload and try again.");
      return updated;
    }
    return documents.create({ ...base, kind: CHAT_KIND, createdAt: stamp(), updatedAt: stamp() });
  }

  return {
    async load(chatId) {
      const doc = await documents.getById(PACKAGE_ID, chatDocId(chatId));
      const raw = doc?.data ?? {};
      return {
        data: {
          manual: Array.isArray(raw.manual) ? raw.manual.filter((x) => typeof x === "string" && x.trim()) : [],
          dismissed: Array.isArray(raw.dismissed) ? raw.dismissed.filter((x) => typeof x === "string" && x.trim()) : [],
          settings: cleanSettings(raw.settings),
        },
        revision: doc?.revision ?? 0,
      };
    },
    update(chatId, change) {
      return lock(chatId, async () => {
        const { data, revision } = await this.load(chatId);
        await change(data);
        await write(chatDocId(chatId), `Tic Guard ${chatId}`, data, revision);
        return data;
      });
    },
  };
}

export function parseMeta(meta) {
  if (meta && typeof meta === "object") return meta;
  try {
    return JSON.parse(meta || "{}");
  } catch {
    return {};
  }
}

/** Dormant unless Tic Guard is added to the chat's active agents. */
export function isActive(meta, mode) {
  const m = parseMeta(meta);
  return (
    MODES.has(mode) &&
    m.enableAgents === true &&
    Array.isArray(m.activeAgentIds) &&
    m.activeAgentIds.includes(PACKAGE_ID)
  );
}

/**
 * Determine which role is about to generate based on the last non-system message.
 * - Last message is `assistant` => `/impersonate` turn => scan `user` messages.
 * - Last message is `user` => narrator turn => scan `assistant` messages.
 */
export function resolveTargetRole(messages) {
  for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
    const r = messages[i]?.role;
    if (r === "assistant") return "user";
    if (r === "user") return "assistant";
  }
  return "assistant";
}

/** Prompt-context contributor: read-only, cache-safe tail injection. */
export function repetitionGuardContext(store, chats) {
  return async (request) => {
    if (!request?.chatId || !isActive(request.chatMeta, request.mode)) return null;
    const [{ data }, messages] = await Promise.all([store.load(request.chatId), chats.listMessages(request.chatId)]);
    const targetRole = resolveTargetRole(messages);
    const detected = detectTics(messages, {
      role: targetRole,
      window: data.settings.window,
      minCount: data.settings.minCount,
      maxItems: data.settings.maxItems,
      dismissed: data.dismissed,
    });
    const effective = mergeEffectiveTics({
      detected,
      manual: data.manual,
      dismissed: data.dismissed,
    });
    return buildRepetitionGuardBlock(effective, request.wrapFormat);
  };
}

export async function chatView(store, chats, chatId) {
  const [{ data }, messages] = await Promise.all([store.load(chatId), chats.listMessages(chatId)]);
  const detectedUser = detectTics(messages, {
    role: "user",
    window: data.settings.window,
    minCount: data.settings.minCount,
    maxItems: data.settings.maxItems,
    dismissed: data.dismissed,
  });
  const detectedAssistant = detectTics(messages, {
    role: "assistant",
    window: data.settings.window,
    minCount: data.settings.minCount,
    maxItems: data.settings.maxItems,
    dismissed: data.dismissed,
  });
  return {
    manual: data.manual,
    dismissed: data.dismissed,
    settings: data.settings,
    detected: {
      user: detectedUser,
      assistant: detectedAssistant,
    },
  };
}

export async function activate(context) {
  const runtime = context.api.runtime;
  const store = createStore(runtime.persistence.documents);
  const chats = runtime.persistence.chats;

  const handle = (work) => async (request, reply) => {
    try {
      return reply.send(await work(request.params ?? {}, request.body ?? {}));
    } catch (error) {
      const status = error instanceof TicGuardError ? error.statusCode : 500;
      if (status >= 500) runtime.logger?.error?.(error, "Tic Guard request failed");
      return reply
        .status(status)
        .send({ error: error instanceof TicGuardError ? error.message : "Tic Guard request failed." });
    }
  };

  const release = await context.api.registerPrivilegedRoutes(
    async (routes) => {
      routes.get(
        "/chats/:chatId",
        handle(({ chatId }) => chatView(store, chats, chatId)),
      );

      routes.post(
        "/chats/:chatId/manual",
        handle(async ({ chatId }, body) => {
          const phrase = String(body?.phrase ?? "")
            .trim()
            .slice(0, 200);
          const norm = normalizePhrase(phrase);
          if (!phrase || !norm) throw new TicGuardError(400, "Enter a phrase to suppress.");
          await store.update(chatId, (data) => {
            if (!data.manual.some((p) => normalizePhrase(p) === norm)) {
              data.manual.push(phrase);
            }
            data.dismissed = data.dismissed.filter((d) => normalizePhrase(d) !== norm);
          });
          return chatView(store, chats, chatId);
        }),
      );

      routes.delete(
        "/chats/:chatId/manual",
        handle(async ({ chatId }, body) => {
          const norm = normalizePhrase(body?.phrase ?? "");
          if (!norm) throw new TicGuardError(400, "Phrase is required.");
          await store.update(chatId, (data) => {
            data.manual = data.manual.filter((p) => normalizePhrase(p) !== norm);
          });
          return chatView(store, chats, chatId);
        }),
      );

      routes.post(
        "/chats/:chatId/dismiss",
        handle(async ({ chatId }, body) => {
          const phrase = String(body?.phrase ?? "")
            .trim()
            .slice(0, 200);
          const norm = normalizePhrase(phrase);
          if (!phrase || !norm) throw new TicGuardError(400, "Phrase is required.");
          await store.update(chatId, (data) => {
            if (!data.dismissed.some((d) => normalizePhrase(d) === norm)) {
              data.dismissed.push(phrase);
            }
          });
          return chatView(store, chats, chatId);
        }),
      );

      routes.delete(
        "/chats/:chatId/dismiss",
        handle(async ({ chatId }, body) => {
          const norm = normalizePhrase(body?.phrase ?? "");
          if (!norm) throw new TicGuardError(400, "Phrase is required.");
          await store.update(chatId, (data) => {
            data.dismissed = data.dismissed.filter((d) => normalizePhrase(d) !== norm);
          });
          return chatView(store, chats, chatId);
        }),
      );

      routes.put(
        "/chats/:chatId/settings",
        handle(async ({ chatId }, body) => {
          await store.update(chatId, (data) => {
            data.settings = cleanSettings({ ...data.settings, ...(body ?? {}) });
          });
          return chatView(store, chats, chatId);
        }),
      );
    },
    { prefix: `/api/${PACKAGE_ID}` },
  );

  const releaseContext = context.api.registerPromptContext(repetitionGuardContext(store, chats));
  return async () => {
    await releaseContext();
    await release();
  };
}
