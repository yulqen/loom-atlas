# Loom Atlas

Explore and edit Loom block graphs through Pi Roam Machines. Atlas runs in your existing Pi: its server code
uses a selected Machine's connection to reach Loom at `127.0.0.1:8788` on that Machine. Loom remains the source of
truth for blocks and edges; Atlas stores connection settings and saved-view state, not block bodies or graph snapshots.

## Writing in Outline

Switch from **Focus** to **Outline** without leaving the current pane or losing the current block. Search to open
an existing root, or use **New block** in Focus and then switch to Outline. Click **Write a bullet…** below the root
body or its existing outline to append a bullet. On a row, **•••** reveals Add child, Edit (including title and
kind), Hoist, links and other actions.

**Related (n)** shows the root's semantic neighbors as single-line links. Click one to open the full block as the
new root; **Back** beside the root's actions restores the previous block, open branches, Related disclosure, and scroll
position. Web URLs in Outline block text open in a new browser tab instead.

- Click a bullet's text or press F2 on a focused row to edit its **body**. The title stays separate and optional.
- Enter on a row or at the end of its text adds a sibling below its subtree. At the beginning of nonempty text,
  Enter inserts a sibling above. In the middle it splits into two siblings, preserving the original title,
  links and children on the first block and adding default `mentions` edges on the new sibling for any valid inline
  links carried into the suffix. The caret moves to the start of the second. Shift+Enter inserts a line.
  Mid-body splitting requires a Loom server advertising `canSplit`; an older server leaves the body unchanged.
- Backspace on an empty unsaved bullet discards it with zero writes and focuses the previous bullet. At the start
  of a saved bullet, Backspace merges it into its previous sibling only when the bullet is untitled, childless,
  single-parent, and free of semantic overlays or associations (appending its text and archiving the merged block
  atomically); otherwise Atlas refuses with a clear notice. Merging requires a Loom server advertising `canMerge`.
- Tab indents under the previous sibling; Shift+Tab outdents. An empty new bullet can be positioned before writing.
  Escape dismisses it without a write. Escape on a nonempty bullet leaves editing and flushes the change.
- New bullets are untitled `thought` blocks in their parent's space. Focus shows their body without a duplicate
  derived heading, and Edit leaves Title blank until you choose to add one. Search and link labels may still use
  the first body line as a display fallback; that fallback is not stored as a title. Atlas saves after a short typing pause or when
  leaving the editor. You can continue typing while writes are pending. On failure, keep the view open and retry;
  unsaved text is held in memory, not on disk. Discarding unsaved changes requires confirmation.
- While editing, type `[[` and continue with a title or content search. Exact title matches rank first; use ↑/↓,
  Home/End and Enter to insert an existing block at the caret, or Escape to leave the query as text. If no block
  matches (or no exact title matches), you can explicitly choose a kind and create the target block in `general`
  inline from the picker without leaving the bullet. The raw reference keeps the stable block ID and readable label.
  New bullets save their `mentions` links with the block; edits to saved bullets use Loom's atomic
  body-plus-association write.
- Use ↑/↓/←/→ and Home/End to move across rows and expand or collapse branches, boundary ↑/↓ to step between
  adjacent bullet editors, and Alt+↑/↓ to reorder siblings.

## Editing the graph

With **Edit** on the Atlas and **Use** on its Machine, choose **Edit** on any card to change its kind, tags,
title, or content. Click a canvas card’s title or body to edit directly in place. Save with Ctrl/⌘ + Enter or
cancel with Escape. Use **Focus** to recenter on a neighbor, or drag by the kind label to move a card.
Atlas checks the latest Loom timestamp before patching
and sends tag additions and removals. Loom does not offer atomic conditional updates.

**New block** starts in the focused block’s space with a removable outgoing `related_to` link back to it.
Each link has a dropdown listing the relationships in Loom across all spaces (including archived blocks),
refreshed when the editor opens. Choose **New relationship…** to type a custom name. Search for additional targets
to add more links. From search, **New block** starts without a link.
Clicking empty canvas does the same as **New block**, including while the canvas is maximised.
Loom creates the block and all links together. Atlas opens the new block; active filters still apply to its connections.

**Delete** on a card asks for confirmation, then archives the block in Loom for everyone. It disappears from ordinary
search and neighborhoods. **Undo delete** restores the most recently archived block and its links while this
Atlas stays open. Archiving clears pins, which Undo does not restore. No permanent block deletion API is available.

## Editing links

On the canvas, click a relationship label to change its type, reverse its direction or remove it (**Edit link** in
the phone lists). **Add link** connects the focused block to an existing one. A block’s **Edit** dialog lists all its
links and adds, changes or removes them, so any two blocks can be linked, whether or not either is focused. Those
link changes save immediately, apart from the block’s own fields. Loom cannot update a link in place, so
Atlas creates the new one, keeping the note, and then deletes the old one.

## Filters

Space, kind, tags and relationship are picked from what Loom holds. Tags take several (all must match) from a
searchable list. The New and Edit dialogs pick space and tags the same way, and also take new ones; choosing another
space in Edit moves the block.

## Questions

Question blocks show **open** or **answered**. Loom marks one answered when an `answers` link points to it, and reopens
it when the last one is removed; a question’s **Edit** dialog also sets it by hand. A search with Kind `question` can
be narrowed by status; saved views don’t keep that choice. This needs a Loom with the question lifecycle.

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

## Search limits

On Loom services that support pagination, Outline can **Load more** in 50-result pages in root search and
20-result pages in the inline `[[` picker.
Atlas V15 opts in with `GET /api/blocks?limit=50&offset=0`: Loom returns `{ blocks, nextOffset? }` and omits
`nextOffset` on the final page. The API bounds offsets to 0–1,000,000. A request without `offset` still returns a
plain array capped at 200; older Loom services also return the first page as a plain array, so Atlas doesn't show
**Load more** on those services.
Filters apply before paging, and space includes descendant spaces. Pages aren't a snapshot: edits between reads can
move blocks, so restart a search for fresh results. The inline picker returns focus to the bullet after **Load more**
and offers creation only after the returned pages are exhausted and no exact title match was found. Other search
surfaces remain unpaginated.
