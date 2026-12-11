# Mystery agent

## What & why

A rebuild of the Murder Mystery Agent (`github.com/himajan766/mysteryagent`, a Python/LangGraph/Streamlit app live on
Streamlit Cloud), hosted on Netlify instead. Netlify can't run Streamlit or Python servers, so this is a static front
end plus TypeScript Netlify Functions.

The game is unchanged in spirit: every playthrough generates a new case (cast, victim, weapon, clues). You interview
suspects in natural language, or let a Sherlock assistant ask for you, and name the killer before you run out of guesses.

Decisions (2026-12-09):

- **Visitors bring their own Anthropic API key.** No cost to Kamala, no shared key to abuse. The key stays in the
  browser (`sessionStorage`), travels per request in a header, and the functions never store or log it.
- **Model: Claude Haiku 5.5** (`claude-haiku-5-5`): fast and cheap for short in-character replies.
- **No LangGraph, no FAISS.** A 3–8 character cast fits in one prompt. The game is pure functions plus stateless
  functions. The portfolio card lists both, so its wording changes when this ships.
- **The killer never reaches the browser.** The case is generated server-side and handed to the page as an encrypted
  token (AES-GCM, secret in the `CASE_SECRET` env var). Only the guess endpoint can open it.
- **Kept from v2:** turn limit, guess limit, visited-suspects tracker, Watson's narration, Sherlock-asks-for-you.
  **Dropped:** the cache and vector store (nothing to cache once replies are this cheap).
- **The Streamlit version is retired** (2026-12-09). This rebuild replaced `main` in the same repo; the Python code
  is in the git history.

## Theme

**Lineup, with red strings** (picked 2026-12-09 from the prototype: A's look plus C's strings). A dark police-lineup
wall with height marks. Suspects stand as silhouettes, and the room is dark except where the lamp falls.

- **Palette:** ink `#0d1210`, wall `#131a17`, lit wall `#3b4943`, figure `#ece5cf`, sodium yellow `#f2c230`
  (the player, the lamp, wins), red `#e0472f` (accusing, losses, strings), muted `#7f8b85`. No purple, no gradients.
- **Type:** Big Shoulders Display (headlines, placards), Barlow Condensed (dialogue), IBM Plex Mono (labels).
  Self-hosted in `web/fonts/`, all OFL.
- **Signature interaction:** a hard-edged flashlight follows the cursor and lights whatever it passes over. Red
  strings run from the pinned victim card to each suspect you have questioned. A wrong accusation cuts that suspect's
  string. At the end the killer steps forward and the lamp locks onto them (yellow if you won, red if you lost).

## Sections

One page, three screens:

1. **Setup:** paste key, setting, suspects (3–8), guesses (1–5), questions (5–30). The wall previews the cast size.
2. **Building:** the lamp sweeps the empty wall while Claude writes the case (up to ~30s).
3. **Lineup:** the wall on top, the slate below. Pick a suspect to question them, ask in your own words or let Holmes
   ask, then name the killer. The verdict and the truth replace the conversation in the slate.

**Demo case** (added 2026-12-09): a "Play the demo case" link on setup opens a ready-made case (Wrexley Hall, 4
suspects, 2 guesses, 10 questions) that runs entirely in the browser from `web/demo.js`. No key, no API calls. Players
pick from prepared questions instead of typing, and the killer is readable in the page source, which is fine for a demo.

## Build status

**Live at https://murdermysteryagent.netlify.app** (deployed by Kamala 2026-12-09, from `main`).

- Live check: page, security headers and the demo all work. `CASE_SECRET` set on the site 2026-12-10; the functions read it.
- Netlify injects a HUD script that the page's CSP blocks. Harmless; nothing visible is lost.

- Functions: `new-case`, `question` (Holmes), `ask`, `accuse`. 21 tests pass, `tsc` clean, `netlify build --offline`
  bundles all four.
- Front end checked in a browser against a fake model (no API spend): setup, cast preview, greeting, questions,
  Holmes, the counters, strings, wrong and right accusations, loss, reload mid-game, and 390px mobile.
- Demo case played end to end in a browser (questions, Holmes, wrong and right accusations, back to setup).
- **Next: first real game (Kamala, later).** Not yet tried against the real model. Play one game on the live site with her own key and check case building time, answers and any errors.

## Open questions

- Case generation is one call against Netlify's 60s function limit (fixed, not configurable). It should take well
  under that on Haiku 5.5. If real runs come close, split it into two calls.
- Delete the app on Streamlit Cloud (Kamala, in its dashboard). It breaks on its next redeploy anyway.
- The portfolio card (`site/js/data.js`): new link, stack and highlights. Needs her go-ahead to push.
