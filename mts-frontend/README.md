# MTS frontend

React/Vite frontend for MTS. The existing local API is http://127.0.0.1:8000/api.

Run npm ci, then npm run dev. The frontend opens at http://localhost:5173.

Checks: npm test, npm run lint, npm run build, and npm run test:browser.

See [browser checks](tests/browser/README.md) and [architecture](../docs/ARCHITECTURE.md). Pure helpers live in src/utils, React state helpers in src/hooks, screens in src/pages, and the public shell in src/layouts. Existing lifecycle/dependency lint warnings are retained where changing effects would alter behavior.
