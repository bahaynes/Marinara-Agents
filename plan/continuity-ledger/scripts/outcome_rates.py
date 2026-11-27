#!/usr/bin/env python3
"""Player-outcome rates per chat and narrator model, read-only from instance storage (counts only, no story text).

The measure (spec 1): what players had to do. Per generated assistant reply:
  swiped  share of replies with more than one swipe       extra  extra swipes per reply
  edited  share of replies hand-edited (extra.handEdit; recorded only since 2026-11-22, so only replies after that count)
  noted   share of replies carrying a personal note (extra.privateNote)
  fixed   share of replies the player swiped, edited or noted (edit window only): the combined outcome
Narrator model = extra.generationInfo.model ("?" when the reply did not record it).
  python3 outcome_rates.py [--instance marinara|marinara-wife|both] [--days 30] [--min 30] [--json]
"""
import argparse, collections, datetime, glob, json, os, urllib.parse

ROOT = "/mnt/faststorage/{}/data/storage/tables"
EDITS_FROM = datetime.datetime(2026, 11, 22, tzinfo=datetime.timezone.utc)


def rows(path):
    try:
        d = json.load(open(path))
    except (OSError, ValueError):
        return []
    return d if isinstance(d, list) else []


def ts(v):
    if isinstance(v, (int, float)):
        return datetime.datetime.fromtimestamp(v / 1000 if v > 1e11 else v, datetime.timezone.utc)
    try:
        return datetime.datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except ValueError:
        return None


def extra(m):
    e = m.get("extra") or {}
    if isinstance(e, str):
        try:
            e = json.loads(e)
        except ValueError:
            e = {}
    return e if isinstance(e, dict) else {}


def chat_names(inst):
    names = {}
    for f in glob.glob(f"{ROOT.format(inst)}/chats/*.json"):
        for c in rows(f):
            if isinstance(c, dict) and c.get("id"):
                names[c["id"]] = c.get("name") or ""
    return names


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--instance", default="both"); ap.add_argument("--days", type=float, default=30)
    ap.add_argument("--min", type=int, default=30, help="skip chat/model cells with fewer replies")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    since = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=a.days)
    out = []
    for inst in (["marinara", "marinara-wife"] if a.instance == "both" else [a.instance]):
        names = chat_names(inst)
        for f in glob.glob(f"{ROOT.format(inst)}/messages/*.json"):
            cid = urllib.parse.unquote(os.path.basename(f))[:-5]
            msgs = rows(f)
            sw = collections.Counter(s.get("messageId") for s in rows(f"{ROOT.format(inst)}/message_swipes/{os.path.basename(f)}"))
            cells = collections.defaultdict(lambda: collections.Counter())
            for m in msgs:
                t = ts(m.get("createdAt"))
                e = extra(m)
                if m.get("role") != "assistant" or not e.get("isGenerated") or not t or t < since:
                    continue
                model = (e.get("generationInfo") or {}).get("model") or "?"
                c = cells[model]
                n_sw = sw.get(m.get("id"), 0)
                c["replies"] += 1
                c["swiped"] += n_sw > 1
                c["extra_swipes"] += max(0, n_sw - 1)
                c["noted"] += bool(e.get("privateNote"))
                if t >= EDITS_FROM:
                    c["edit_window"] += 1
                    c["edited"] += bool(e.get("handEdit"))
                    c["fixed"] += n_sw > 1 or bool(e.get("handEdit")) or bool(e.get("privateNote"))
            for model, c in cells.items():
                if c["replies"] < a.min:
                    continue
                r = c["replies"]
                out.append({"instance": inst, "chat": cid, "name": names.get(cid, "")[:40], "model": model, "replies": r,
                            "swiped": round(c["swiped"] / r, 3), "extra_per_reply": round(c["extra_swipes"] / r, 3),
                            "noted": round(c["noted"] / r, 3), "edit_window": c["edit_window"],
                            "edited": round(c["edited"] / c["edit_window"], 3) if c["edit_window"] else None,
                            "fixed": round(c["fixed"] / c["edit_window"], 3) if c["edit_window"] else None})
    out.sort(key=lambda o: (o["instance"], -o["replies"]))
    if a.json:
        print(json.dumps(out, indent=1)); return
    print(f"{'instance':13} {'chat':34} {'model':26} {'replies':>7} {'swiped':>7} {'xswipe':>7} {'noted':>6} {'edits(n)':>12} {'fixed':>6}")
    for o in out:
        ed = f"{o['edited']:.3f}({o['edit_window']})" if o["edited"] is not None else "-"
        print(f"{o['instance']:13} {o['name'][:34]:34} {o['model'][:26]:26} {o['replies']:7} {o['swiped']:7.3f} "
              f"{o['extra_per_reply']:7.3f} {o['noted']:6.3f} {ed:>12} {o['fixed'] if o['fixed'] is not None else '-':>6}")


if __name__ == "__main__":
    main()
