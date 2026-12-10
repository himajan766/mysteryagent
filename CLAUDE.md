# Mystery agent

A murder mystery game: an LLM builds the case and plays every suspect. What, why and build status live in `PLAN.md`;
read it first. Rebuild of the Python/Streamlit app, which it replaced on `main` of `github.com/himajan766/mysteryagent`.

## Stack

- Static HTML, CSS and JS in `web/`, no build step, no animation library unless `PLAN.md` says otherwise.
- Netlify Functions in TypeScript (`netlify/functions/`). Netlify bundles them, so there is no separate build.
- Model: Claude Haiku 5.5 (`claude-haiku-5-5`) through `@anthropic-ai/sdk`. The visitor's own key arrives per request
  in a header. Never store it, never log it, never put it in a URL.
- Functions are stateless. The case is an AES-GCM encrypted token (`CASE_SECRET` env var) the page carries back each
  turn, so the killer is never readable in the browser.
- Game rules are pure functions with tests beside them (`node --test`), as in group-games.

## Run and deploy

- `npm install`, then `npm test` (game rules and handlers) and `npm run check` (types).
- Local: put `CASE_SECRET=<openssl rand -base64 32>` in `.env` (gitignored), then `npm run dev` (Netlify CLI).
- Deploy: Netlify, publish dir `web`, functions in `netlify/functions` (both set in `netlify.toml`). Set
  `CASE_SECRET` on the site with `netlify env:set`. Changing it invalidates games in progress.
- Bump `?v=` in `web/index.html` when `style.css` or `app.js` changes.
- Never commit, push or deploy without asking.
