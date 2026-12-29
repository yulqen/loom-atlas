# Loom Atlas

Read-only visualisation of Loom block graphs through Pi Roam Machines. Atlas runs in your existing Pi: its server code
uses a selected Machine's connection to reach Loom at `127.0.0.1:8788` on that Machine. Loom remains the source of
truth, and no graph data is copied into Pi.

## Current slice

- An **Atlas** thing with a Machine picker for creation and Settings.
- Permission checks on creation, reconfiguration, and every Loom request. A person needs Use on the Machine; a
  session's agents need Work.
- **Focus**, a full-page neighborhood view with block search, typed incoming and outgoing edges, open questions, and
  click-to-recenter navigation. Desktop uses a deterministic SVG layout; narrow screens use structured lists.
- **Dates and direct manipulation**: cards show locale-formatted Created, Updated, and Last touched timestamps where
  applicable. Graph cards can be dragged, resized from their bottom-right handle, or moved and resized with the
  keyboard. Edges follow their rectangles, and long content wraps or scrolls instead of being clipped. Positions are
  presentation state, not changes to Loom.
- Agent tools for Make, Health, Search, Neighborhood, and Configure under `lemon__loom__atlas`.
- Health, filtered block search, complete typed neighborhoods, and an SSE transport probe in the Loom client.

The earlier desktop → Radius Machine → amp → Loom transport results are recorded in
[`docs/transport-spike.md`](docs/transport-spike.md). The temporary diagnostic command has been removed now that the
Atlas kind's own live path passes.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

`npm run test:page` needs Chrome or Chromium (`CHROMIUM_BIN` names one it does not find itself). The browser tests
cover desktop and phone recentering and inline failures.

The Loom port defaults to 8788; `LEMON_LOOM_PORT` in the server's environment points the plugin at another Loom (the
host stays loopback on the selected Machine — no caller-supplied URL is accepted). The test fixtures bind an
ephemeral port and set it themselves, so the suite runs beside a real Loom.

## Known limitation

Loom's block search caps results at 200 and has no offset. Focus and filtered views work now; a robust whole-graph
Atlas will need composed filtered queries, a separate read-only projection, or eventually a small Loom API addition.
