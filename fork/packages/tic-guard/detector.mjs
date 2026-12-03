// Pure, zero-dependency repetition/tic detector and prompt formatter for Tic Guard.

const DEFAULT_WINDOW = 12;
const DEFAULT_MIN_COUNT = 3;
const DEFAULT_MAX_ITEMS = 8;
const MIN_NGRAM = 3;
const MAX_NGRAM = 7;

const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "hers",
  "him",
  "his",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "me",
  "my",
  "no",
  "not",
  "of",
  "on",
  "one",
  "or",
  "our",
  "out",
  "over",
  "she",
  "so",
  "some",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "to",
  "up",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "would",
  "you",
  "your",
  "don't",
  "doesn't",
  "didn't",
  "isn't",
  "aren't",
  "wasn't",
  "weren't",
  "won't",
  "wouldn't",
  "couldn't",
  "can't",
  "it's",
  "he's",
  "she's",
  "that's",
  "there's",
  "i'm",
  "you're",
  "we're",
  "they're",
  "i've",
  "you've",
  "we've",
]);

/** Strip inline Marinara/game tags, HTML/XML tags, and markdown emphasis. */
export function stripTags(text) {
  return String(text ?? "")
    .replace(/\[(?:time|map_update|reputation|inventory|hp|xp|roll|stat|quest|mood|scene|location)\b[^\]]*\]/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_`~]/g, "");
}

/** Normalize a phrase for matching and deduplication. */
export function normalizePhrase(text) {
  return stripTags(text)
    .toLowerCase()
    .replace(/[^a-z0-9'\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tokenize text into words with their original surface form and character offsets. */
function tokenize(text) {
  const cleaned = stripTags(text);
  const tokens = [];
  const re = /[A-Za-z0-9]+(?:'[A-Za-z0-9]+)*/g;
  let match;
  while ((match = re.exec(cleaned)) !== null) {
    tokens.push({
      norm: match[0].toLowerCase(),
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return { cleaned, tokens };
}

function contentWords(normPhrase) {
  return normPhrase.split(" ").filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

function isValidCandidate(normPhrase) {
  const words = normPhrase.split(" ");
  if (words.length < MIN_NGRAM || words.length > MAX_NGRAM) return false;
  const content = contentWords(normPhrase);
  if (content.length < 2) return false;
  // Avoid phrases that are mostly stopwords at both ends unless they are longer
  if (words.length === 3 && STOPWORDS.has(words[0]) && STOPWORDS.has(words[2])) return false;
  return true;
}

/** Clean up a surface snippet extracted from the original message text. */
function cleanSurface(raw) {
  return raw
    .replace(/\s+/g, " ")
    .replace(/^[\s,.;:!?'"()-]+|[\s,;:!?'"()-]+$/g, "")
    .trim();
}

/**
 * Detect repeated phrases/tics across a list of messages.
 *
 * @param {Array<{ role?: string, content?: string }>} messages
 * @param {{
 *   role?: "user" | "assistant" | null,
 *   window?: number,
 *   minCount?: number,
 *   maxItems?: number,
 *   dismissed?: string[],
 * }} [options]
 * @returns {Array<{ phrase: string, normalized: string, count: number, window: number, role: string }>}
 */
export function detectTics(messages, options = {}) {
  const role = options.role ?? null;
  const windowSize = clampInt(options.window, 3, 40, DEFAULT_WINDOW);
  const minCount = clampInt(options.minCount, 2, 10, DEFAULT_MIN_COUNT);
  const maxItems = clampInt(options.maxItems, 1, 20, DEFAULT_MAX_ITEMS);
  const dismissedSet = new Set((options.dismissed ?? []).map(normalizePhrase).filter(Boolean));

  const filtered = (messages ?? [])
    .filter((m) => m && typeof m.content === "string" && m.content.trim() && (!role || m.role === role))
    .slice(-windowSize);

  if (filtered.length < minCount) return [];

  // Map normalized n-gram -> { count, lastIndex, surface, wordCount }
  const stats = new Map();

  for (let msgIdx = 0; msgIdx < filtered.length; msgIdx++) {
    const { cleaned, tokens } = tokenize(filtered[msgIdx].content);
    const seenInMsg = new Set();

    for (let n = MIN_NGRAM; n <= MAX_NGRAM; n++) {
      for (let i = 0; i <= tokens.length - n; i++) {
        const slice = tokens.slice(i, i + n);
        const norm = slice.map((t) => t.norm).join(" ");
        if (seenInMsg.has(norm)) continue;
        if (!isValidCandidate(norm)) continue;
        seenInMsg.add(norm);

        const surface = cleanSurface(cleaned.slice(slice[0].start, slice[n - 1].end));
        const prev = stats.get(norm);
        if (prev) {
          prev.count += 1;
          prev.lastIndex = msgIdx;
          if (surface) prev.surface = surface;
        } else {
          stats.set(norm, {
            normalized: norm,
            phrase: surface || norm,
            surface: surface || norm,
            count: 1,
            lastIndex: msgIdx,
            wordCount: n,
          });
        }
      }
    }
  }

  // Filter by minCount and dismissed list
  let candidates = [];
  for (const entry of stats.values()) {
    if (entry.count < minCount) continue;
    if (dismissedSet.has(entry.normalized)) continue;
    // Also skip if a dismissed phrase is contained inside or contains this candidate
    let isDismissed = false;
    for (const d of dismissedSet) {
      if (d && (entry.normalized.includes(d) || d.includes(entry.normalized))) {
        isDismissed = true;
        break;
      }
    }
    if (isDismissed) continue;
    candidates.push(entry);
  }

  // Sort: higher count first, then longer phrase, then more recent
  candidates.sort((a, b) => b.count - a.count || b.wordCount - a.wordCount || b.lastIndex - a.lastIndex);

  // Subsumption & overlap collapsing:
  // Keep longer/higher-count phrases and drop overlapping fragments that share >= 50% content words
  // or are substrings of an already-accepted phrase.
  const accepted = [];
  for (const cand of candidates) {
    const candContent = new Set(contentWords(cand.normalized));
    let dominated = false;

    for (let i = 0; i < accepted.length; i++) {
      const kept = accepted[i];

      // Exact substring containment in either direction
      if (kept.normalized.includes(cand.normalized)) {
        dominated = true;
        break;
      }
      if (cand.normalized.includes(kept.normalized)) {
        // Candidate is a longer extension of kept; replace kept if count is close (>= kept.count - 1)
        if (cand.count >= kept.count - 1) {
          accepted[i] = cand;
        }
        dominated = true;
        break;
      }

      // Content-word overlap check (catches shifted windows of the same beat)
      const keptContent = contentWords(kept.normalized);
      let shared = 0;
      for (const w of keptContent) {
        if (candContent.has(w)) shared += 1;
      }
      const minSize = Math.min(candContent.size, keptContent.length);
      if (minSize > 0 && shared / minSize >= 0.5) {
        dominated = true;
        break;
      }
    }

    if (!dominated) {
      accepted.push(cand);
    }
  }

  return accepted.slice(0, maxItems).map((item) => ({
    phrase: item.surface || item.normalized,
    normalized: item.normalized,
    count: item.count,
    window: filtered.length,
    role: role ?? "all",
  }));
}

/**
 * Merge auto-detected tics with user-added manual phrases.
 *
 * @param {{
 *   detected?: Array<{ phrase: string, normalized: string, count: number, window: number, role?: string }>,
 *   manual?: string[],
 *   dismissed?: string[],
 * }} input
 */
export function mergeEffectiveTics({ detected = [], manual = [], dismissed = [] }) {
  const dismissedSet = new Set(dismissed.map(normalizePhrase).filter(Boolean));
  const seen = new Set();
  const items = [];

  for (const raw of manual) {
    const phrase = String(raw ?? "").trim();
    const norm = normalizePhrase(phrase);
    if (!phrase || !norm || seen.has(norm)) continue;
    seen.add(norm);
    items.push({ phrase, normalized: norm, source: "manual" });
  }

  for (const det of detected) {
    const norm = det.normalized || normalizePhrase(det.phrase);
    if (!norm || seen.has(norm) || dismissedSet.has(norm)) continue;
    seen.add(norm);
    items.push({
      phrase: det.phrase,
      normalized: norm,
      source: "auto",
      count: det.count,
      window: det.window,
      role: det.role,
    });
  }

  return items;
}

/**
 * Build the prompt-context block injected at the cache-safe tail.
 *
 * @param {Array<{ phrase: string, source: "auto" | "manual", count?: number, window?: number }>} items
 * @param {"xml" | "markdown" | "none"} [wrapFormat]
 * @returns {string | null}
 */
export function buildRepetitionGuardBlock(items, wrapFormat = "xml") {
  if (!Array.isArray(items) || items.length === 0) return null;

  const lines = items.map((item) => {
    if (item.source === "auto" && item.count && item.window) {
      return `- "${item.phrase}" (used in ${item.count} of the last ${item.window} turns)`;
    }
    return `- "${item.phrase}"`;
  });

  const body = [
    "The following phrases, mannerisms, or physical tics have been overused recently. Do NOT reuse them or close paraphrases in this reply unless the scene explicitly requires it; choose fresh physical actions and phrasing instead:",
    ...lines,
  ].join("\n");

  if (wrapFormat === "markdown") {
    return `### Repetition Guard\n${body}`;
  }
  if (wrapFormat === "none") {
    return `Repetition Guard:\n${body}`;
  }
  return `<repetition_guard>\n${body}\n</repetition_guard>`;
}

export function cleanSettings(raw) {
  return {
    window: clampInt(raw?.window, 3, 40, DEFAULT_WINDOW),
    minCount: clampInt(raw?.minCount, 2, 10, DEFAULT_MIN_COUNT),
    maxItems: clampInt(raw?.maxItems, 1, 20, DEFAULT_MAX_ITEMS),
  };
}

export function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}
