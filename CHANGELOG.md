## [Unreleased]

### Changed

- Outline: Back restores the previous scroll position, open branches, and Related disclosure after following a block.
- Outline: keep block search without the raw root ID field, hide the always-on writing instructions, and use a
  click-to-write row in the outline instead of an Add child button in the root header.
- Outline: keep Related previews left-aligned on one line, replace the visible breadcrumb trail with Back in the root
  header, and remove the Quick capture panel. New standalone blocks can still be created in Focus.

### Added

- Outline: delete the current root or a bullet without leaving Outline, and undo the archive in place. Descendants and links are preserved.

- Outline: load more `[[` matches from the keyboard or mouse; creation waits until no further search pages remain.

- Outline: **Load more** appends root search results when the Loom service supports pagination.

- Outline: HTTP and HTTPS URLs in root and bullet text open in a new browser tab without changing Loom link navigation.
- Outline: **Related (n)** shows the root's direct semantic neighbors separately from editable bullets. It starts
  collapsed when the root has structural children and open otherwise. Select a neighbor to hoist it without changing links.
- Outline: mid-body splits now create default `mentions` edges on the new sibling for valid inline references
  carried into the suffix while keeping all original edges intact; Backspace at the start of an empty draft
  discards it, and Backspace at the start of an untitled, childless, relationship-free sibling merges it atomically
  into the previous sibling on Loom servers advertising `canMerge`.
- Outline: type `[[` while writing to search and insert existing blocks — or explicitly create missing target blocks
  with a chosen kind in `general` — without leaving the bullet; new bullets persist their inline `mentions` links
  with creation.
- Outline: refined keyboard navigation across tree rows (arrow keys, Home/End, expand/collapse, Alt+↑/↓ reorder)
  and adjacent bullet editors (boundary ↑/↓, picker Home/End and Tab into target creation).
- Outline: write bullet bodies in place, position empty drafts without creating blocks, and keep typing while
  changes save. Row actions are under **•••**. Failed writes retain their drafts for retry.
- The canvas says how many links filters or the four-per-side limit are hiding, above the graph.
- Atlas v8: pick space and tags from lists in the New and Edit dialogs, or add new ones; Edit can move a block to
  another space.
- Atlas v7: pick the space, kind, tags and relationship filters from lists instead of typing them.
- Atlas v6: show, filter and set whether a question is open or answered; suggest the `answers` relationship.
- Atlas v5: add links between existing blocks, and change, reverse or remove links, on the canvas or in a block’s Edit dialog.
- Click empty canvas to create a block linked to the focused one, also while maximised.
- Atlas v4: choose existing relationship types from Loom’s graph statistics or enter a custom one per link.
- Atlas v3: edit blocks, create blocks with typed outgoing links, and archive with confirmation and undo.

- Text, space, kind, all-tag, and relationship filters, plus depth-two neighborhood results.
- Shared saved views with focus, filters, depth, expansion, and customized card geometry; Read applies and Edit mutates.
- Revision checks for saved-view updates/deletes and agent tools for listing and mutating views.
- Optional connection filters on the agent Neighborhood tool.

### Fixed

- Outline: Escape dismisses block search results without selecting a result or clearing the query.
- Outline: legacy structural cycles render as non-expandable back-references and cannot collapse an ancestor.
- Tags accept both comma and semicolon separators, with readable validation instead of raw schema-pattern errors.
- Apply view now reruns searches saved from the search screen instead of requiring another Search click.

### Changed

- Untitled blocks no longer repeat their first body line as a card heading or pre-filled Edit title; titles remain optional.
- Focus and Outline switch inside the current pane, keeping the current block.
- Outline splits a bullet at the caret with a single Loom transaction on servers that support it.

- Atlas kind v2 accepts version-1 search and neighborhood holders while adding optional filters.
- Loom receives kind and tag search filters natively before its result limit; descendant-space behavior is preserved.

- The Loom port is configurable through `LEMON_LOOM_PORT` in the server's environment (default 8788); the host stays
  loopback on the selected Machine. Test fixtures bind an ephemeral port, so the suite runs beside a real Loom.

## [0.1.0]

### Added

- Atlas things with permission-checked Pi Roam Machine connections.
- Block search and a responsive Focus neighborhood view with typed edges and click-to-recenter navigation.
- Agent tools for Atlas creation, health, search, neighborhoods, and Machine configuration.
- Locale-formatted Created, Updated, and Last touched timestamps on block cards.
- Draggable and resizable graph cards with keyboard alternatives, bounded geometry, and edges that follow them.
- Verified desktop Pi to amp Radius Machine transport, including Loom SSE streaming.
