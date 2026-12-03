"use strict";

// Tic Guard UI: surfaces live auto-detected narrator & impersonate tics alongside manual phrases
// in one editable list. Plain DOM, drawn with the Engine's theme variables.
(() => {
  const TAG = "marinara-capability-tic-guard";
  const API = "/api/tic-guard";

  const esc = (v) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  function headers(json) {
    const h = { "x-marinara-csrf": "1" };
    try {
      const secret = window.localStorage.getItem("marinara_admin_secret")?.trim();
      if (secret) h["X-Admin-Secret"] = secret;
    } catch {
      /* storage blocked */
    }
    if (json) h["Content-Type"] = "application/json";
    return h;
  }

  async function request(path, method = "GET", body) {
    const res = await fetch(API + path, {
      method,
      headers: headers(body !== undefined),
      cache: "no-store",
      credentials: "same-origin",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) throw new Error(payload?.error || `Request failed (${res.status})`);
    return payload;
  }

  const CSS = `
    .tg-shell { display: grid; gap: .625rem; font-size: .8125rem; color: var(--foreground); }
    .tg-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
    .tg-title { font-weight: 600; font-size: .875rem; }
    .tg-muted { color: var(--muted-foreground); font-size: .75rem; }
    .tg-error { color: #f87171; font-size: .75rem; }
    .tg-row { display: flex; gap: .375rem; align-items: center; flex-wrap: wrap; }
    .tg-input { flex: 1; min-width: 10rem; border-radius: .5rem; background: var(--secondary); color: var(--foreground); padding: .375rem .5rem; border: 1px solid var(--border); font: inherit; }
    .tg-num { width: 4rem; border-radius: .375rem; background: var(--secondary); color: var(--foreground); padding: .25rem .375rem; border: 1px solid var(--border); font: inherit; }
    .tg-btn { padding: .35rem .65rem; border-radius: .5rem; border: 1px solid var(--border); background: var(--secondary); color: var(--foreground); cursor: pointer; font-size: .75rem; }
    .tg-btn:hover { background: var(--accent); }
    .tg-btn--primary { border-color: var(--primary); background: color-mix(in srgb, var(--primary) 18%, var(--secondary)); }
    .tg-list { display: grid; gap: .375rem; max-height: 18rem; overflow-y: auto; }
    .tg-item { display: flex; align-items: center; justify-content: space-between; gap: .5rem; border: 1px solid var(--border); background: var(--card); border-radius: .5rem; padding: .375rem .5rem; }
    .tg-phrase { overflow-wrap: anywhere; flex: 1; }
    .tg-badge { font-size: .6875rem; padding: .1rem .4rem; border-radius: 9999px; border: 1px solid var(--border); color: var(--muted-foreground); white-space: nowrap; }
    .tg-badge--manual { border-color: var(--primary); color: var(--primary); }
    .tg-x { border: 0; background: transparent; color: var(--muted-foreground); cursor: pointer; padding: .15rem .35rem; border-radius: .375rem; font-size: .875rem; line-height: 1; }
    .tg-x:hover { background: rgba(239,68,68,.15); color: #f87171; }
    .tg-details { border-top: 1px solid var(--border); padding-top: .5rem; }
    .tg-details summary { cursor: pointer; color: var(--muted-foreground); font-size: .75rem; }
  `;

  class TicGuardElement extends HTMLElement {
    constructor() {
      super();
      this.state = { chatId: null, data: null, draft: "", error: "", loading: false };
    }

    get props() {
      return this.capabilityProps ?? {};
    }

    connectedCallback() {
      if (!this.bound) {
        this.bound = true;
        this.addEventListener("marinara-capability-props", () => this.sync());
        this.addEventListener("click", (e) => this.onClick(e));
        this.addEventListener("input", (e) => {
          if (e.target?.dataset?.role === "draft") this.state.draft = e.target.value;
        });
        this.addEventListener("keydown", (e) => {
          if (e.target?.dataset?.role === "draft" && e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            void this.addManual();
          }
        });
      }
      this.sync();
    }

    sync() {
      const chatId = this.props.chatId || null;
      if (chatId !== this.state.chatId) {
        this.state = { ...this.state, chatId, data: null, error: "" };
        if (chatId) void this.load();
      }
      const key = JSON.stringify([chatId, this.props.chatMode]);
      if (key === this.drawnKey) return;
      this.drawnKey = key;
      this.render();
    }

    async load() {
      const chatId = this.state.chatId;
      if (!chatId) return;
      this.state.loading = true;
      this.render();
      try {
        const data = await request(`/chats/${encodeURIComponent(chatId)}`);
        if (chatId === this.state.chatId) this.state.data = data;
        this.state.error = "";
      } catch (err) {
        this.state.error = err.message;
      } finally {
        this.state.loading = false;
        this.render();
      }
    }

    async mutate(work) {
      try {
        this.state.data = await work();
        this.state.error = "";
      } catch (err) {
        this.state.error = err.message;
      }
      this.render();
    }

    async addManual() {
      const phrase = this.state.draft.trim();
      const chatId = this.state.chatId;
      if (!phrase || !chatId) return;
      this.state.draft = "";
      await this.mutate(() => request(`/chats/${encodeURIComponent(chatId)}/manual`, "POST", { phrase }));
    }

    onClick(e) {
      const btn = e.target?.closest?.("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const phrase = btn.dataset.phrase;
      const chatId = this.state.chatId;
      if (!chatId) return;
      const base = `/chats/${encodeURIComponent(chatId)}`;

      if (action === "refresh") return void this.load();
      if (action === "add") return void this.addManual();
      if (action === "remove-manual") return void this.mutate(() => request(`${base}/manual`, "DELETE", { phrase }));
      if (action === "dismiss") return void this.mutate(() => request(`${base}/dismiss`, "POST", { phrase }));
      if (action === "restore") return void this.mutate(() => request(`${base}/dismiss`, "DELETE", { phrase }));
      if (action === "save-settings") {
        const win = Number(this.querySelector('[data-setting="window"]')?.value);
        const min = Number(this.querySelector('[data-setting="minCount"]')?.value);
        return void this.mutate(() => request(`${base}/settings`, "PUT", { window: win, minCount: min }));
      }
    }

    render() {
      const { chatId, data, draft, error, loading } = this.state;
      if (!chatId) {
        this.innerHTML = `<style>${CSS}</style><div class="tg-shell"><div class="tg-muted">Open a chat to view Tic Guard detections.</div></div>`;
        return;
      }

      const manual = data?.manual ?? [];
      const dismissed = data?.dismissed ?? [];
      const detectedUser = data?.detected?.user ?? [];
      const detectedAssistant = data?.detected?.assistant ?? [];
      const settings = data?.settings ?? { window: 12, minCount: 3 };

      const activeItems = [
        ...manual.map((p) => ({
          phrase: p,
          badge: "Manual",
          badgeClass: "tg-badge--manual",
          action: "remove-manual",
          title: "Remove manual phrase",
        })),
        ...detectedUser.map((d) => ({
          phrase: d.phrase,
          badge: `Impersonate ${d.count}/${d.window}`,
          badgeClass: "",
          action: "dismiss",
          title: "Allow this phrase (dismiss)",
        })),
        ...detectedAssistant.map((d) => ({
          phrase: d.phrase,
          badge: `Narrator ${d.count}/${d.window}`,
          badgeClass: "",
          action: "dismiss",
          title: "Allow this phrase (dismiss)",
        })),
      ];

      this.innerHTML = `
        <style>${CSS}</style>
        <div class="tg-shell">
          <div class="tg-head">
            <span class="tg-title">Tic Guard</span>
            <button type="button" class="tg-btn" data-action="refresh">${loading ? "Scanning…" : "Rescan"}</button>
          </div>
          <div class="tg-muted">Detected tics and manual phrases are placed on cooldown at the prompt tail for both narrator and /impersonate turns.</div>
          ${error ? `<div class="tg-error">${esc(error)}</div>` : ""}
          <div class="tg-row">
            <input class="tg-input" type="text" data-role="draft" placeholder="Add a phrase or tic to suppress…" value="${esc(draft)}" />
            <button type="button" class="tg-btn tg-btn--primary" data-action="add">Add</button>
          </div>
          <div class="tg-list">
            ${
              activeItems.length === 0
                ? `<div class="tg-muted">No repeated tics detected in the last ${settings.window} turns.</div>`
                : activeItems
                    .map(
                      (item) => `
                  <div class="tg-item">
                    <span class="tg-phrase">&ldquo;${esc(item.phrase)}&rdquo;</span>
                    <span class="tg-badge ${item.badgeClass}">${esc(item.badge)}</span>
                    <button type="button" class="tg-x" data-action="${item.action}" data-phrase="${esc(item.phrase)}" title="${esc(item.title)}">&times;</button>
                  </div>`,
                    )
                    .join("")
            }
          </div>
          ${
            dismissed.length > 0
              ? `<details class="tg-details">
                  <summary>Allowed / dismissed (${dismissed.length})</summary>
                  <div class="tg-list" style="margin-top:.375rem;">
                    ${dismissed
                      .map(
                        (p) => `
                      <div class="tg-item">
                        <span class="tg-phrase tg-muted">&ldquo;${esc(p)}&rdquo;</span>
                        <button type="button" class="tg-btn" data-action="restore" data-phrase="${esc(p)}">Restore</button>
                      </div>`,
                      )
                      .join("")}
                  </div>
                </details>`
              : ""
          }
          <details class="tg-details">
            <summary>Sensitivity (last ${settings.window} turns, &ge;${settings.minCount} repeats)</summary>
            <div class="tg-row" style="margin-top:.375rem;">
              <label class="tg-muted">Window <input class="tg-num" type="number" min="3" max="40" data-setting="window" value="${settings.window}" /></label>
              <label class="tg-muted">Min repeats <input class="tg-num" type="number" min="2" max="10" data-setting="minCount" value="${settings.minCount}" /></label>
              <button type="button" class="tg-btn" data-action="save-settings">Save</button>
            </div>
          </details>
        </div>
      `;
    }
  }

  if (!customElements.get(TAG)) customElements.define(TAG, TicGuardElement);
})();
