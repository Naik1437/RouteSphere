# Playwright role workflow evidence

Observed run: `PLAYWRIGHT_BASE_URL=http://localhost:3020 npm run test:e2e` against the existing local synthetic API stack. Chromium was launched headlessly by Playwright. Result: **5 passed, 0 failed** (14.0 seconds).

| Workflow | Observed UI action and result |
|---|---|
| Dispatcher | SVG map visible; assigned the prepared shipment; success notice displayed. |
| Driver | Posted a GPS update for the assigned synthetic shipment; success notice displayed. |
| Warehouse operator | Recorded the next `RECEIVED` warehouse event; success notice displayed. |
| Customer | Opened the owned shipment and read its latest location; success notice displayed. |
| Fleet administrator | Added a uniquely named synthetic vehicle; success notice displayed. |

The Playwright fixture creates unique synthetic users, vehicles, shipments and GPS events through the API. It does not reset or delete database records. No screenshot/video was captured. Test source: `tests/e2e/roles.spec.ts`; runner config: `playwright.config.ts`.
