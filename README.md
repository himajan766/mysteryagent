# Murder Mystery Agent

A murder mystery where Claude writes the case and plays every suspect. Question them in your own words, or let Holmes
ask for you, then name the killer before your guesses run out.

- **Play with your own Anthropic API key.** It stays in your browser tab and goes only to this site's functions, which
  pass it to Anthropic and keep nothing. A game costs a cent or two on Claude Haiku 5.5.
- **Or try the demo case:** a ready-made case with scripted answers, with no key needed.

Built as a static page plus Netlify Functions (TypeScript). The case is sealed in an encrypted token, so the killer
never reaches the browser.

## Run it locally

```sh
npm install
echo "CASE_SECRET=$(openssl rand -base64 32)" > .env
npm run dev      # Netlify CLI
npm test         # game rules and handlers
```

The earlier Python/Streamlit version is in this repo's history.
