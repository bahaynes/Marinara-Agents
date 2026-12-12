#!/usr/bin/env python3
"""M1 trope scorer (plan/narrator-tropes.md). Rates per million words: narrator vs typed turns vs novels.

Usage: patterns.py <instance data dir> <novels dir>
"""
import glob,os,re,sys,collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure import rows, extra, gutenberg_body
T=os.path.join(sys.argv[1],'storage','tables')
modes={r['id']:r.get('mode') for r in rows(T+'/chats') if 'id' in r}
narr=collections.defaultdict(list); typed=[]
for r in rows(T+'/messages'):
    if modes.get(r.get('chatId')) not in ('roleplay','game'): continue
    t=(r.get('content') or '').replace('’',"'")
    if r.get('role')=='assistant': narr[r['chatId']].append(t)
    elif r.get('role')=='user' and not (extra(r).get('generationReplay') or {}).get('impersonate'): typed.append(t)
nov=[gutenberg_body(open(f,errors='ignore').read()) for f in glob.glob(os.path.join(sys.argv[2],'*.txt'))]
# Catalogue v0 (2026-12-12). Edit after Ben's review.
P={
 'bad/stiff knee or hip':r"\b(bad|stiff|aching|old|ruined|game|good) (knee|hip|leg)\b",
 'chipped/cracked object':r"\b(chipped|chip in|cracked|hairline crack|nicked|dented)\b",
 'mended/repaired object':r"\b(mended|repaired|patched|darned|re-?stitched)\b",
 "it matters / that matters":r"\b(it|that|this|which) matter(s|ed)\b",
 'means something':r"\bmean(s|t) something\b",
 'the weight of':r"\bthe weight of\b",
 'not X, but Y / not X. Y':r"\bnot (just |only |merely )?(a |an |the )?\w+(,| --| —)? but\b",
 'something shifts/changes':r"\bsomething (in \w+ \w+ )?(shift|change|loosen|tighten|settle|crack|break)s?\b",
 'the kind of X that':r"\bthe (kind|sort) of \w+( \w+)? (that|who)\b",
 'of someone who has':r"\b(of|like) (someone|a (man|woman|person)) who (has|had)\b",
 'goes still / very still':r"\b(goes|went|going|is|holds) (very |perfectly |utterly )?still\b",
 "a finger's/hand's width":r"\ba (finger|hand|hair)'s (width|breadth)\b",
 'X once (jaw works once)':r"\b(works|presses|taps|nods|flexes|tightens|squeezes) once\b",
 'with the particular':r"\bwith the particular\b",
 'for a long moment / a beat':r"\b(a long moment|a beat\b|half a beat|a heartbeat)",
 'testament/tapestry/pivotal':r"\b(testament|tapestry|pivotal|delve|underscore)",
 'em dash':r"—",
}
def rate(texts,pat):
    w=sum(len(t.split()) for t in texts); n=sum(len(re.findall(pat,t,re.I)) for t in texts); return 1e6*n/max(w,1)
alln=[t for v in narr.values() for t in v]
print(f"{'pattern':32} narr/M typed/M novels/M chats_with")
for k,p in P.items():
    cw=sum(1 for v in narr.values() if any(re.search(p,t,re.I) for t in v))
    print(f"{k:32} {rate(alln,p):6.0f} {rate(typed,p):7.0f} {rate(nov,p):8.0f} {cw:4}/{len(narr)}")
