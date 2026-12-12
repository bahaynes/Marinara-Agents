#!/usr/bin/env python3
"""Find phrases the narrator overuses (plan/narrator-tropes.md § 5a, catalogue for M1).

Reads one Marinara instance's storage JSON (read-only) and a folder of public-domain novels.
A phrase is a candidate when it is overrepresented in narrator output (roleplay + game assistant
messages) against BOTH references: the player's own typed turns, and the novels. Requiring both
cancels register (first-person player voice vs prose narration) and era (old novels vs modern
chats). It must also appear in many different chats: house style survives every card.

Score: log-odds ratio with an informative Dirichlet prior (Monroe et al. 2008), z-scored.

Usage: measure.py <instance data dir> <novels dir> [--min-chats 8] [--top 400] > out.tsv
"""
import argparse
import collections
import glob
import json
import math
import os
import re
import sys

WORD = re.compile(r"[a-z]+(?:'[a-z]+)?")
CAPWORD = re.compile(r"\b[A-Za-z]+(?:'[a-z]+)?\b")
NS = (3, 4, 5)


def rows(table_dir):
    for f in glob.glob(os.path.join(table_dir, "*.json")):
        try:
            data = json.load(open(f))
        except Exception:
            continue
        for r in data.get("rows", list(data.values())) if isinstance(data, dict) else data:
            if isinstance(r, dict):
                yield r


def extra(r):
    e = r.get("extra")
    if isinstance(e, str):
        try:
            e = json.loads(e)
        except Exception:
            return {}
    return e if isinstance(e, dict) else {}


def grams(text):
    text = re.sub(r"\[[^\]]*\]|<[^>]*>", " ", text)  # sprite/expression tags, html
    toks = WORD.findall(text.lower().replace("’", "'"))
    for n in NS:
        for i in range(len(toks) - n + 1):
            yield " ".join(toks[i : i + n])


def gutenberg_body(text):
    start = re.search(r"\*\*\* ?START OF.*?\*\*\*", text)
    end = re.search(r"\*\*\* ?END OF", text)
    return text[start.end() if start else 0 : end.start() if end else len(text)]


def zscores(target, ref, prior, n_t, n_r, a0):
    out = {}
    n_p = sum(prior.values())
    for g, yt in target.items():
        ag = a0 * prior.get(g, 0) / n_p + 0.01
        yr = ref.get(g, 0)
        d = math.log((yt + ag) / (n_t + a0 - yt - ag)) - math.log((yr + ag) / (n_r + a0 - yr - ag))
        out[g] = d / math.sqrt(1 / (yt + ag) + 1 / (yr + ag))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data_dir")
    ap.add_argument("novels_dir")
    ap.add_argument("--min-chats", type=int, default=8)
    ap.add_argument("--min-count", type=int, default=20)
    ap.add_argument("--top", type=int, default=400)
    a = ap.parse_args()
    tables = os.path.join(a.data_dir, "storage", "tables")

    modes = {r["id"]: r.get("mode") for r in rows(os.path.join(tables, "chats")) if "id" in r}
    narr, typed = [], []
    for r in rows(os.path.join(tables, "messages")):
        if modes.get(r.get("chatId")) not in ("roleplay", "game"):
            continue
        text = r.get("content") or ""
        if r.get("role") == "assistant":
            narr.append((r["chatId"], text))
        elif r.get("role") == "user" and not (extra(r).get("generationReplay") or {}).get("impersonate"):
            typed.append(text)

    # Proper nouns: tokens capitalised in most of their narrator uses (names, places). Drop grams holding one.
    caps, seen = collections.Counter(), collections.Counter()
    for _, t in narr:
        for w in CAPWORD.findall(t):
            lw = w.lower()
            seen[lw] += 1
            caps[lw] += w[0].isupper()
    proper = {w for w, n in seen.items() if w != "i" and n >= 5 and caps[w] / n > 0.6}

    nc = collections.Counter(g for _, t in narr for g in grams(t))
    nc = collections.Counter({g: c for g, c in nc.items() if c >= a.min_count and not (set(g.split()) & proper)})
    spread = collections.defaultdict(set)
    for chat, t in narr:
        for g in grams(t):
            if g in nc:
                spread[g].add(chat)
    nc = collections.Counter({g: c for g, c in nc.items() if len(spread[g]) >= a.min_chats})

    tc = collections.Counter(g for t in typed for g in grams(t) if g in nc)
    novels = collections.Counter()
    for f in glob.glob(os.path.join(a.novels_dir, "*.txt")):
        novels.update(g for g in grams(gutenberg_body(open(f, errors="ignore").read())) if g in nc)

    def total(texts):
        return sum(max(len(WORD.findall(t.lower())) - n + 1, 0) for t in texts for n in NS)

    n_n = total(t for _, t in narr)
    n_t = total(typed)
    n_g = total(gutenberg_body(open(f, errors="ignore").read()) for f in glob.glob(os.path.join(a.novels_dir, "*.txt")))
    prior = nc + tc + novels
    z_t = zscores(nc, tc, prior, n_n, n_t, 1000.0)
    z_g = zscores(nc, novels, prior, n_n, n_g, 1000.0)

    ranked = sorted(nc, key=lambda g: -min(z_t[g], z_g[g]))
    kept = []
    for g in ranked:  # drop a gram contained in a higher-ranked kept gram, or containing one with similar count
        if any(g in k or (k in g and nc[g] > 0.7 * nc[k]) for k in kept):
            continue
        kept.append(g)
        if len(kept) >= a.top:
            break
    print(f"# narrator words~{n_n // len(NS)} typed~{n_t // len(NS)} novels~{n_g // len(NS)} chats={len(set(c for c, _ in narr))}", file=sys.stderr)
    print("gram\tnarr_per_M\ttyped_per_M\tnovels_per_M\tchats\tz_min")
    for g in kept:
        per = lambda c, n: f"{1e6 * c * len(NS) / max(n, 1):.1f}"
        print(f"{g}\t{per(nc[g], n_n)}\t{per(tc.get(g, 0), n_t)}\t{per(novels.get(g, 0), n_g)}\t{len(spread[g])}\t{min(z_t[g], z_g[g]):.1f}")


if __name__ == "__main__":
    main()
