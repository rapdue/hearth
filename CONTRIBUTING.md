# Contributing

Issues and pull requests are welcome.

- `npm install`, `npm run web:build`, then `npm start` for the browser or `npm run app` for the
  desktop app. For work on the UI: `PORT=4467 npm start` and `npm run web:dev` (hot reload).
- `npm test` must pass, and in `web/`: `npm run check`, `npx vitest run --project server` and
  `npx playwright test`. New behaviour of the server modules gets a test in `test/`.
- The server is plain Node (`server.js` and its modules). The UI in `web/` is SvelteKit with
  Svelte 5 runes, TypeScript and Tailwind CSS; shared logic lives in `web/src/lib`.
- Code, comments and UI text are in English. A new UI string goes into
  `web/messages/en.json` and gets its German translation in `web/messages/de.json`.
