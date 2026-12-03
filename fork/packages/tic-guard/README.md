# Tic Guard

Zero-LLM-cost repetition guard for Marinara narrator and `/impersonate` turns.

## What it does

- Stays completely dormant until you add **Tic Guard** in **Chat Settings → Agents**.
- Scans recent turns for repeated 3–7 word phrases, mannerisms, and physical tics (separately for narrator `assistant` turns and `/impersonate` `user` turns).
- Injects a concise `<repetition_guard>` cooldown block at the prompt-cache-safe tail when repeated tics or manual phrases are present.
- Surfaces live detections in the **Tic Guard** panel (in Chat Settings and the Tracker Panel), where you can dismiss false positives or add manual phrases to suppress.
