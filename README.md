# Loom Atlas

Read-only visualisation of Loom block graphs through Pi Roam Machines. Atlas runs in your existing Pi: its server code
uses a selected Machine's connection to reach Loom at `127.0.0.1:8788` on that Machine. Loom remains the source of
truth for blocks and edges; Atlas stores connection settings and saved-view state, not block bodies or graph snapshots.

## Current slice

- An **Atlas** thing with a Machine picker for creation and Settings.
- Permission checks on creation, reconfiguration, and every Loom request. A person needs Use on the Machine; a
  session's agents need Work.
- **Focus**, a full-page neighborhood explorer with text/space/kind/tag search, exact connection filters, relationship
  filtering, depth 1/2, typed incoming and outgoing edges, open questions, second-hop blocks, and click-to-recenter
  navigation. Desktop uses a deterministic SVG layout; narrow screens use structured lists.
- **Shared saved views**: a name, optional focus block, filters, depth, expansion state, and customized card geometry.
  Everyone with Read can list and apply them; Edit is required to create, update, or delete them. Updates and deletes
  check the latest revision so a stale window cannot silently overwrite newer work. Applying a view fetches fresh Loom
  content; search-screen views rerun their saved search automatically.
- **Dates and direct manipulation**: cards show locale-formatted Created, Updated, and Last touched timestamps where
  applicable. Graph cards can be dragged, resized from their bottom-right handle, or moved and resized with the
  keyboard. Edges follow their rectangles, and long content wraps or scrolls instead of being clipped. Geometry is
  saved in Atlas views, never written to Loom.
- Agent tools for Make, Health, Search, Neighborhood, Views, SaveView, DeleteView, and Configure under
  `lemon__loom__atlas` (Code Mode names the mutation tools `save_view` and `delete_view`). Neighborhood accepts the
  same connection filters as the UI; saved-view mutations use the Atlas's Edit permission and revision checks.
- Health, native filtered block search, complete typed neighborhoods, and an SSE transport probe in the Loom client.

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
cover desktop and phone recentering, direct manipulation, filters, saved-view restoration, viewer permissions, and
inline failures.

The Loom port defaults to 8788; `LEMON_LOOM_PORT` in the server's environment points the plugin at another Loom (the
host stays loopback on the selected Machine — no caller-supplied URL is accepted). The test fixtures bind an
ephemeral port and set it themselves, so the suite runs beside a real Loom.

## Known limitation

Loom's block search caps results at 200 and has no offset. Atlas sends text, space, kind, and all-tag filters to Loom
before that limit, and space retains Loom's descendant-space behavior. A robust whole-graph Atlas still needs
pagination, a separate read-only projection, or eventually a small Loom API addition.
