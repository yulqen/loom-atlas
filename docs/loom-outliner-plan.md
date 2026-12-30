# Loom brainstorming outliner — exploration

- **Name:** New project idea (working document title: Loom brainstorming outliner; suggested title: Loom Outliner)
- **Scope:** Design a malleable root-block brainstorming outliner over Loom's typed block graph
- **Repository:** `/home/dev/code/loom-atlas` (with Loom core in `/home/dev/code/heebiejeebie/core`)
- **Status:** Outline, inline links, legacy associations and pane-local Focus ↔ Outline switching are applied. Phase 3A inline writing is live (R-019). Phase 3B atomic splitting is live (R-020). Phase 3C connected writing is complete and live: inline reference picking (R-021, R-023), inline missing-target creation and refined keyboard navigation (R-024), and split-suffix default `mentions` (D-026) plus safe Backspace merge (D-027) are all applied in Atlas and verified on the restarted Loom service (`canSplit: true`, `canMerge: true`, R-025). Untitled display duplication is fixed (R-022). U-013 (surfacing Focus related blocks in Outline), custom aliases, richer overlays, legacy-cycle browser fixture, and scale/live work remain open; export is deprioritized.

## Concept and design questions

### Working concept

An **outline view** is a malleable projection over Loom for brainstorming, not a separate note store or a long-form document generator:

- **Confirmed primary outcome:** associate ideas, branch into tangents, link to distant blocks, and bring the whole block domain together in a natural, malleable outliner-like UI. Atlas is useful infrastructure but not the desired end-state interaction.
- **Confirmed:** a view has a **root block**. Its descendants are blocks reachable by following mandatory `child -child_of→ parent` edges (D-011); children are found through incoming edges.
- **Confirmed:** any block can become the root of the current view. **Hoisting** changes focus; it does not copy or move blocks.
- **Confirmed:** a Loom space is not the outline boundary. New children inherit the parent's space at creation only (D-014); new roots default to `general` (D-021).
- Each persisted outline row is a typed Loom **block** with stable identity. **The bullet is the body** (D-022). A title is optional metadata, never a required first step.
- **Confirmed:** every indented row has a mandatory structural `child -child_of→ parent` relationship (D-011).
- Enter/Tab requires deterministic local sibling ordering and Move/reparenting; order is stored on `child_of` edges (D-012).
- **Confirmed distinction:** branching uses structural edges; inline titled links and other distant associations use separate, non-structural edges (`mentions` by default, D-019) and must not reparent or reorder either block (U-004, U-008).
- **Confirmed:** indented rows may carry explicit semantic overlays such as `answers` alongside mandatory `child_of`. Lemon chooses overlays from existing Loom relation types; this view reveals and edits legacy relations rather than generating semantics from block kinds (D-008, D-009).
- **Confirmed:** semantic meaning is independent of indentation. Move/outdent preserves overlays; Lemon removes them explicitly (D-010). Their UI representation is deliberately deferred.
- Inline titled links use confirmed stable-ID-plus-label raw syntax (D-013); custom alias rules remain deferred (U-004). Long-form document generation, Markdown export, and Assembly-style document arrangement are explicitly deprioritized.

### Questions the design must answer

1. **Resolved:** use a root block and its structural descendants as the outline view boundary; support hoisting any block.
2. **Storage resolved:** local order lives on `child_of` edges (D-012), implemented via D-015–D-018.
3. **Initial behavior resolved:** Tab/Shift-Tab moves an existing block and its subtree. Future structural Reference/Copy actions, multiple-parent policy, and cycle prevention UX remain open.
4. **Direction resolved:** `child -child_of→ parent` (D-011); children are rendered by traversing incoming edges.
5. **Partially resolved:** distant associations use non-structural typed edges (`mentions` default for inline links), surfaced via the row Associations panel and Link distant block editor without altering structural parenthood or sibling order (U-008, R-011, R-014).
6. **Implemented:** raw syntax is stable ID plus readable label (D-013), with current-title rendering, duplicate disambiguation, and explicit missing-target create/cancel (R-011, R-013). Custom aliases remain deferred (U-004).
7. **Partially resolved:** Enter/Tab, hoisting, tangent branching, distant association, and whole-domain navigation define the goal. Collapse, drag reorder, backlinks, and block refs remain unprioritized.
8. **Resolved:** new children inherit the parent's space (D-014, override allowed by D-018); new roots default to `general` (D-021); space never determines membership.
9. **Resolved:** indentation always guarantees `child_of`; semantic overlays are optional and explicitly chosen from existing Loom relation types (D-008, D-009).
10. **Partially resolved:** semantic meaning is independent of indentation and overlays are explicitly removable (D-010). Their UI representation and the large-list picker design are deferred (U-010).

### Proposed initial non-goals

- **Long-form document generation, Logseq-style Markdown export, and completing Assemblies are explicitly not priorities.** Lemon described export as conceptual and wants a brainstorming environment instead.
- No full Roam/Logseq clone, import/migration, AI synthesis, or general Markdown synchronization.
- No drag reorder, whole-domain scale guarantee, arbitrary-depth guarantee, or live multi-user collaboration in the first interaction spike.
- No claim that an Atlas-only prototype can provide persistent Enter/Tab ordering without a supporting mutation model.

## What exists today

### Loom Atlas — baseline `691ee30` → current `861ff15`

- Blocks already have ID, kind, space, title, body, tags, and timestamps; edges have ID, endpoints, relation, optional `position`, and note.
- V9–V12 Atlas contracts add lazy outline reads (`outlineChildren`), atomic create/move/reorder/remove/split (`createOutlineChild`, `moveOutlineChild`, `reorderOutlineChildren`, `removeOutlineChild`, `splitOutlineChild`), atomic inline association (`associateInlineLink`), and batch target lookup (`blocksByIds`).
- Outline UI provides pane-local Focus ↔ Outline switching, root search/hoisting with breadcrumbs, lazy expansion/pagination, body-first in-place writing (Phase 3A), atomic mid-body splitting (Phase 3B), inline `[[` reference picking (Phase 3C), row-level Associations panel, Link distant block editor, and explicit semantic overlays.
- Block search is still capped at 200 with no offset (U-005).
- SSE transport was probed successfully, but Atlas does not yet consume a live event stream: `README.md`, `docs/transport-spike.md`.

### Loom core — baseline `6f24a42` → migrated `user_version = 1`

- Version-1 schema adds `edges.position` (nullable, unique partial index `(to_id, position) WHERE rel = 'child_of' AND position IS NOT NULL`) and `blocks.outline_revision`, with deterministic backfill and FTS rebuild.
- Transactional outline endpoints: `GET/POST /api/blocks/{id}/outline-children`, `POST /api/outline/split`, `POST /api/outline/move`, `POST /api/outline/reorder`, `POST /api/outline/remove`, `POST /api/outline/associate`.
- Space search includes descendant spaces, returns at most 200 blocks, and has no block-search offset (U-005).
- Assemblies (`assemblies`, `assembly_items`) remain latent schema and explicitly deprioritized (D-007).

## Confirmed technical package & implementation contract (2026-12-30)

- **Direction:** `child -child_of→ parent` (D-011); children loaded via incoming `child_of` edges.
- **Order:** nullable `position` on `child_of` edges, dense integers reindexed in two-phase Loom-core transactions (D-012).
- **Concurrency:** `blocks.outline_revision` for optimistic structural concurrency (D-015).
- **Reads:** lazy keyset-paginated direct-children reads with `hasChildren`, `overlays`, and `canSplit` (D-016).
- **Legacy compatibility:** generic `child_of` writes append/reindex through the same service invariants (D-017).
- **Inline syntax:** `[[blk_01J...|Label]]` with stable ID as identity, cached label in body, current title rendered; default non-structural `mentions` edge; deleting text leaves edge intact (D-013, D-019, D-020).
- **Space:** new children inherit parent's space at creation only (explicit override allowed); new roots default to `general`; Move/outdent/hoisting never change space (D-014, D-018, D-021).
- **Writing loop:** body-first (`title` optional, D-022); mid-body Enter splits atomically at caret preserving original ID, title, links, and subtree (D-023); boundary Enter inserts blank sibling above/below (D-024); new empty bullets are local drafts until written (D-025).

## Decisions

| Decision | Rationale | Evidence / citations |
| --- | --- | --- |
| **D-001 — Confirmed:** use a root block and relationship-defined descendants as the outline view boundary. | Any block can then be hoisted without duplication; membership is graph-based rather than space-based. | Lemon design interview, 2026-12-30; U-001. |
| **D-002 — Confirmed:** space does not define outline membership. | Lemon considers space too limiting and probably unnecessary for this feature. | Lemon design interview, 2026-12-30; U-007. |
| **D-003 — Confirmed:** Enter/Tab outlining is the first interaction priority. | Ordered sibling insertion and Move/reparenting must be included in the first interaction model. | Lemon design interview, 2026-12-30; U-006. |
| **D-004 — Confirmed direction:** build on Loom rather than creating a separate authoritative note graph. | Preserves stable block identity and graph visibility. | Lemon's initial concept; Atlas `README.md`. |
| **D-005 — Confirmed for the initial spike:** Tab/Shift-Tab **moves** an existing block and its subtree rather than referencing or copying it. | Matches conventional Enter/Tab outlining and gives each block one canonical structural location for now. | Lemon design interview, 2026-12-30; U-002. |
| **D-006 — Confirmed:** the primary outcome is a **malleable brainstorming and association environment**, not long-form document generation. | Lemon wants to associate ideas, branch into tangents, link distant blocks, and navigate the whole domain. | Lemon design interview, 2026-12-30; U-006 and U-008. |
| **D-007 — Confirmed:** Markdown export, long-form document generation, Assembly completion, and document-specific arrangements are deprioritized. | Lemon described document generation as conceptual and explicitly not a priority. | Lemon design interview, 2026-12-30; U-003. |
| **D-008 — Confirmed:** every indented row has mandatory `child_of`; semantic relations are optional overlays, not replacements for structure. | Keeps hoisting, Move, descendants, and local order deterministic while allowing richer meaning. | Lemon design interview, 2026-12-30; U-009. |
| **D-009 — Confirmed:** semantic overlays are explicitly chosen from existing Loom relation types; legacy relations generated elsewhere are first-class data. | Lemon wants deliberate choice from the large existing relation list, not automatic kind-based semantics. | Lemon design interview, 2026-12-30; U-009 and U-010. |
| **D-010 — Confirmed:** semantic meaning is independent of indentation; Move/outdent preserves overlays and Lemon removes them explicitly. | Prevents structural editing from silently destroying legacy meaning; an outdented answer can still answer its question. | Lemon design interview, 2026-12-30; U-010. |
| **D-011 — Confirmed:** `child -child_of→ parent`; children are found through incoming `child_of` edges. | Natural relation direction; aligns existing `answers` semantics and current outgoing create-block links. | Lemon accepted T-001A on 2026-12-30. |
| **D-012 — Confirmed:** local sibling order is stored as position on `child_of` edges, initially dense integers reindexed in atomic Loom-core transactions. | Gives structure and order one authoritative record; semantic overlays carry no structural position. | Lemon accepted T-002D on 2026-12-30. |
| **D-013 — Confirmed:** inline raw syntax is stable ID plus readable label, `[[blk_…|Title]]`; ID is identity and label is cached display text. | Preserves identity across renames and duplicates while keeping raw text readable; current title is rendered. | Lemon accepted T-003C on 2026-12-30. |
| **D-014 — Confirmed:** new children inherit the parent's space at creation only; Move/outdent/hoisting never change space. | Preserves context without making space an outline-membership mechanism. | Lemon accepted T-004 on 2026-12-30. |
| **D-015 — Approved:** add `blocks.outline_revision` for optimistic structural concurrency. | Prevents stale structural writes without overloading millisecond content timestamps. | Lemon approved U-011A on 2026-12-30. |
| **D-016 — Approved:** use lazy, keyset-paginated direct-children reads. | Avoids recursive subtree cursor complexity and supports expansion on demand. | Lemon approved U-011B on 2026-12-30. |
| **D-017 — Approved:** generic legacy `child_of` writes append/reindex through the same service invariants. | Keeps older HTTP/MCP writers compatible without bypassing position, revision, or cycle rules. | Lemon approved U-011C on 2026-12-30. |
| **D-018 — Approved:** creation defaults to parent-space inheritance but allows an explicit override; Move never changes space. | Preserves context while permitting deliberate creation-time choices. | Lemon approved U-011D on 2026-12-30. |
| **D-019 — Confirmed:** the default inline association relation is `mentions`. | Gives inline references a consistent non-structural meaning while allowing explicit relation choice. | Lemon approved inline defaults on 2026-12-30. |
| **D-020 — Confirmed:** deleting inline link text leaves the association edge intact; edges are removed only explicitly. | Keeps semantic meaning independent of text and indentation, consistent with D-010. | Lemon approved inline defaults on 2026-12-30. |
| **D-021 — Confirmed:** new root blocks default to `general`; new children continue inheriting their parent's space at creation. | Supplies the required storage value for roots without making space an outline-membership mechanism. | Lemon approved inline defaults on 2026-12-30; U-007 resolved. |
| **D-022 — Confirmed: B, body-first.** Writing in Outline edits the body. Ordinary bullets need no title; preserve explicit titles independently. | Lemon wants frictionless writing. Display fallback is not a stored title. | Lemon's response after R-015. |
| **D-023 — Confirmed: A, split at the caret.** Enter in the middle of a body leaves the prefix on the original block, with its ID, title, existing relationships and children. The suffix becomes the next sibling, with the caret at its start. | Supports turning prose into separate thoughts without cut and paste. | Lemon: "I agree with A." |
| **D-024 — Confirmed:** Enter at the start of a nonempty body inserts a focused blank sibling above; at the end it inserts one below. | Keep the existing text, identity, title, relationships and subtree together at either boundary. | Lemon approved boundary behavior after D-023. |
| **D-025 — Confirmed:** new empty bullets are local drafts. Indent or outdent before writing; Escape discards the empty draft. Once the user writes, persist automatically. | Avoid creating empty blocks or speculative graph changes. Does not authorize deleting an existing block whose body becomes empty. | Lemon approved ephemeral empty bullets after D-023. |
| **D-026 — Confirmed (R-018):** mid-body Enter splits create default `mentions` edges from the new sibling to valid live inline targets carried into the suffix, while preserving all original edges on the source block (D-020, D-023). | Keeps backlinks accurate for inline references moved into the new sibling without copying unrelated semantic overlays or failing on missing/archived targets. | Lemon approved R-018 recommendation on 2026-12-30; implemented in R-025. |
| **D-027 — Confirmed (Option B):** Backspace on an empty unsaved draft discards it with zero writes and focuses the previous bullet; Backspace at offset 0 of a persisted bullet merges it into its previous sibling only when untitled, childless, single-parent, and free of semantic overlays/associations (appending body and archiving the source atomically), refusing otherwise with a clear notice. | Gives natural outliner Backspace joining for plain thoughts while protecting titled blocks, subtrees, overlays, and distant associations from accidental loss. | Lemon chose Option B on 2026-12-30; implemented in R-025. |
| **Open:** custom aliases, richer overlay UI, custom-relation policy, legacy-cycle browser fixture, scale/live behavior, and future structural references. | Product and scale decisions tracked in U-002, U-004, U-005, U-010. | Ongoing. |

## Open unknowns

Use stable IDs; never renumber an unknown after creating it.

- **U-001 — Resolved:** root block with structural descendants; any block can be hoisted; space is not the boundary.
- **U-002 — Partially resolved:** Move and `child -child_of→ parent` confirmed (D-005, D-011). Future Reference/Copy actions, multiple-parent policy, and browser fixture for legacy cycles remain open.
- **U-003 — Resolved for initial slice:** edge-position storage + atomic Loom-core transactions implemented and live (D-012, D-015–D-018).
- **U-004 — Implemented and hardened:** stable-ID `[[blk_…|Label]]` parser, current-title resolution, duplicate disambiguation, missing-target create/cancel, quick capture, hoisting, atomic existing-body association, and in-bullet writing picker complete. Custom aliases and unresolved-link visual treatment remain deferred.
- **U-005 — Open:** scale (block search 200-cap, no offset) and SSE live updates with resynchronization after dropped events.
- **U-006 — Partially resolved:** Enter/Tab Move, hoisting, tangent branching, inline/distant association, and body-first writing implemented. Collapse shortcuts, drag reorder, backlinks, and block refs remain unprioritized.
- **U-007 — Resolved:** parent space inherited at creation (D-014, D-018); new roots default to `general` (D-021).
- **U-008 — Partially resolved:** non-structural inline links (`mentions` default) and distant associations panel implemented (R-011, R-014); backlinks and rapid association polish remain open.
- **U-009 — Resolved:** mandatory `child_of` plus explicit semantic overlays from existing Loom relation types (D-008, D-009).
- **U-010 — Partially resolved:** independence and explicit removal confirmed (D-010); richer overlay presentation, large-list picker search, and custom-relation policy deferred.
- **U-011 — Resolved:** D-015–D-018 implemented, migrated, and verified live (R-008–R-010).
- **U-012 — Resolved:** body-first writing (3A), atomic splitting with suffix default `mentions` (3B + D-026), in-bullet `[[` linking & inline missing-target creation, refined keyboard navigation, and safe Option B Backspace merge (3C + D-027) are implemented and verified.
- **U-013 — Open (new, 2026-12-30):** Should existing non-`child_of` related blocks of the focused/hoisted block appear as bullets when switching from Focus (graph view) into Outline?
  - **Why it matters:** Most existing Loom blocks are connected by semantic relations (`answers`, `inspires`, `mentions`, `related_to`, etc.) rather than `child_of`. Today, switching from a well-connected Focus block to Outline shows an empty tree (and the root block doesn't even expose an Associations list), creating a jarring gap between legacy Loom graphs and the outliner.
  - **Design tension:** D-008/D-011/D-012 keep `child_of` as the sole ordered, acyclic structural edge so `Enter`/`Tab`/reorder/merge remain deterministic and never silently mutate semantic meaning (D-010). Non-`child_of` relations can be cyclic, bidirectional, and unordered.
  - **Candidate directions to evaluate with Lemon:**
    - **A. Visually distinct "Related / Connected" bullets section under the hoisted root** (e.g. hollow bullet `◦` + relation/direction badge, clickable to Hoist or expand, plus an explicit **"Bring into outline"** action that adds `child_of` when you actually want to structure/order it). Preserves D-008/D-010 cleanly while making legacy graphs immediately alive in Outline.
    - **B. View mode toggle (`Outline` vs `Outline + Related`)** showing non-`child_of` neighbors inline with distinct styling and explicit promotion to `child_of` on structural edits.
    - **C. Auto-project all direct neighbors as bullets** (needs explicit rules for deterministic ordering, cycles, and what `Tab`/reorder/merge do to a non-`child_of` edge).

## Research & verification log

- **R-001 – R-006:** Local Loom/Atlas capability survey, Logseq DB-graph `[[uuid]]` validation (`logseq/logseq@43cbc872`), T-001–T-004 evaluation, and U-011 contract constraints (2026-12-30).
- **R-007:** Browser runtime path (`/tmp/loom-atlas-outline-run` isolated copy with symlinked `node_modules`) and baseline Focus test failures documented.
- **R-008 – R-010:** Pristine backup (`853db39a…`), rehearsal migration, real DB migration to `user_version = 1` (457 blocks, FTS rebuilt, `integrity_check = ok`), and post-restart verification.
- **R-011 – R-014:** V10 atomic inline association + live verification (`f0506901…`), V11 rename/duplicate/missing-target hardening, row-level legacy Associations panel, and direct Focus ↔ Outline switcher (`cad8fc1`).
- **R-015 – R-018:** Body-first writing decision (D-022), atomic split safety (D-023), and open product decision on split-suffix backlinks (R-018: recommend adding default `mentions` for valid targets carried into the suffix; confirm with Lemon).
- **R-019:** Phase 3A body-first writing implemented and verified (46 unit tests, 13 Outline browser cases).
- **R-020:** Pane-local Focus ↔ Outline switching and Phase 3B atomic splitting implemented and verified (47 unit tests, 16 Outline browser cases, `canSplit: true` live check).
- **R-021:** Phase 3C in-bullet `[[` inline reference picking implemented and verified (48 unit tests, 20 Outline browser cases); Loom binary staged at `/home/dev/code/heebiejeebie/bin/loom` (`5647906453d5a6ef02a062fd71ce64e8ed985db222dba1e0dcbd70edf40a826b`).
- **R-022:** Untitled body-only Focus/Edit display duplication fixed (`test/outline-untitled-display.test.tsx`, 21 Outline browser cases).

### R-023 — Live verification of restarted Phase 3C Loom service (2026-12-30)

- **Main LLM decision:** external research **not needed**. Read-only local runtime checks verify the restarted binary.
- **Targeted question:** Is the restarted Loom service running the staged Phase 3C binary (`56479064…`), healthy, and advertising `canSplit: true` without mutating real data?
- **Evidence / citations:**
  - Process `1928532` (`/home/dev/code/heebiejeebie/bin/loom serve --addr 127.0.0.1:8788`).
  - `/proc/1928532/exe` and `/home/dev/code/heebiejeebie/bin/loom` share SHA-256 `5647906453d5a6ef02a062fd71ce64e8ed985db222dba1e0dcbd70edf40a826b`.
  - `GET http://127.0.0.1:8788/api/health` → `{"dbPath":"/home/dev/.local/share/loom/loom.sqlite","ok":true,"service":"loom"}`.
  - Read-only `GET /api/blocks/blk_01MB4AVF2GR0E8ZMSGYAYQH0GH/outline-children?limit=1` → `canSplit: true`, `parentRevision: 1`, `children: []`.
  - No real blocks or edges were created or modified.
  - Loom core `go test ./... -count=1` and `go vet ./...` pass; the 6 staged Phase 3B/3C files in `/home/dev/code/heebiejeebie` were committed on `master` as `2022fcc`.

### R-024 — Phase 3C follow-ups: inline missing-target creation and keyboard navigation (2026-12-30)

- **Main LLM decision:** external research **not needed**. Missing-target semantics were already established in U-004/R-013 (explicit kind choice, create in `general`, cancel/Escape creates nothing) and WAI-ARIA tree + outliner keyboard conventions apply locally.
- **Targeted question:** Can a writer create a missing target block directly from the in-bullet `[[` picker without losing focus or prematurely saving an incomplete draft, and navigate the outline tree and editors smoothly by keyboard?
- **Evidence / citations:**
  - Atlas changes in `inline-link-picker.tsx`, `outline-view.tsx`, `outline-writing.ts`, `outline-view.module.css`, `messages.ts`, `README.md`, `CHANGELOG.md`, `test/outline-inline-writing.test.tsx`, and `test/outline-navigation.test.tsx`. No Loom core changes or restart required.
  - Inline missing-target creation: pauses active-bullet autosave while the `[[` picker is open (preventing premature saves of half-typed `[[query`), shows explicit kind selection (`New target block kind`, default `thought`), `Create target block`, and `Cancel` when unmatched (plus an explicit `Create “query” as a new block…` toggle when partial matches exist with no exact title match). Pressing `Enter` in the textarea with no matches never creates a block implicitly; `Cancel` / `Escape` restores focus to the bullet at the caret without re-opening the picker (`dismissedPicker` guard on `onSelect`); target-creation errors stay inline in the picker for retry; new bullets still persist in a single atomic `createOutlineChild` with their `mentions` edge.
  - Keyboard navigation: added treeitem `ArrowUp`/`ArrowDown`/`Home`/`End`, `ArrowRight` (expand / enter first child), `ArrowLeft` (collapse / jump to parent) for both editors and viewers, `Alt+ArrowUp`/`Alt+ArrowDown` sibling reorder on clean rows/bullets, boundary `ArrowUp` (at offset 0) / `ArrowDown` (at body end) across adjacent bullet editors (discarding abandoned empty drafts with zero Loom writes), synchronous focus restoration via `useLayoutEffect`, and picker `Home`/`End`/`Tab`-to-create + `scrollIntoView` + `aria-controls`/`aria-activedescendant`.
  - Verification: `tsc -p .`, `biome check --error-on-warnings .`, `pi-roam plugin check .` (0 findings), `npm test` (48/48 unit tests), and all 15 Outline browser test suites (`test/outline-*.test.tsx`, **27/27 tests passed**, isolated copy with Node `26.15.1` and Chromium `1248`).
  - Deployment: applied `lemon.loom` via `pi-roam apply` (server, worker, web reloaded; no restart required). No Loom core changes.

### R-025 — Split-suffix `mentions` (D-026) and safe Backspace merge (D-027) (2026-12-30)

- **Main LLM decision:** external research **not needed**. Lemon confirmed both product rules (D-026, D-027), and local Loom transaction invariants and Atlas V14 contract evolution govern the implementation.
- **Targeted question:** Can mid-body splits atomically attach `mentions` links for valid inline targets moved into the suffix, and can Backspace at offset 0 safely join an untitled, childless, relationship-free sibling into its predecessor while rejecting unsafe merges?
- **Evidence / citations:**
  - Loom core changes in `/home/dev/code/heebiejeebie/core`: `internal/graph/outline_types.go` (`ErrMergeUnsafe`, `CanMerge`), `internal/graph/outline_read.go` (`CanMerge: true`), `internal/graph/outline_split.go` (`SuffixLinks` validation/filtering — skips missing or archived targets, rejects `child_of`), `internal/graph/outline_merge.go` (transactional `MergeOutlineChild`), `internal/api/server.go` (`POST /api/outline/merge`, `409 merge_unsafe`), and `internal/api/outline_test.go` (`TestOutlineSplitSuffixLinks`, `TestOutlineMergeSafeAndGuards`).
  - Atlas changes in `/home/dev/code/loom-atlas`: `contract.ts` (V14: `canMerge`, `SplitOutlineArgs.suffixLinks`, `mergeOutlineChild`), `loom.ts`, `server.ts`, `messages.ts`, `outline-writing.ts`, `outline-view.tsx`, `README.md`, `CHANGELOG.md`, `test/outline-view.node.ts`, `test/outline-split.test.tsx`, and `test/outline-merge.test.tsx`.
  - Verification: Loom `go vet ./...`, `go test ./... -count=1`, and `go test -race ./internal/db ./internal/graph ./internal/api -count=1` all passed. Atlas `npm run check` (`tsc`, `biome`, `pi-roam plugin check`: 0 findings across 67 files), `npm test` (48/48 unit tests), and all 16 Outline browser suites (`test/outline-*.test.tsx`, **30/30 tests passed**) passed.
  - Deployment: Loom binary installed at `/home/dev/code/heebiejeebie/bin/loom` (SHA-256 `9b4e9ae934048bd3ed456b6843f2d50cd152e07dbe1fc91be1aa9733db764511`); previous binary backed up at `/home/dev/code/heebiejeebie/bin/loom.before-merge-split-links.20261230T2138Z` (SHA-256 `5647906453d5a6ef02a062fd71ce64e8ed985db222dba1e0dcbd70edf40a826b`). No DB migration required. `lemon.loom` applied to Pi Roam; restarted Loom verified live on PID `1949795` (`ok: true`, `canSplit: true`, `canMerge: true`, zero real-data mutations).

## Proposed work

### Phase 0 — Structural, association, inline-link, and legacy-overlay semantics

- [x] Core brainstorming model, root/hoisting, space rules, Enter/Tab Move, mandatory `child_of`, explicit semantic overlays, and deprioritized export (D-001–D-014).
- [x] Implementation contract, migration rehearsal, real DB migration to `user_version = 1`, and live restarts (D-015–D-021, R-008–R-013).
- [ ] Defer U-010's overlay UI/picker presentation and resolve custom-relation policy when needed.
- [ ] Define and implement custom aliases if Lemon later wants them.
- [ ] Defer future structural Reference/Copy behavior and export unless Lemon reprioritizes them.
- [ ] Choose a working name and rename the Plan/document once the concept is confirmed.

### Phase 1 — Malleable brainstorming vertical slice

- [x] Loom core outline schema/API, Atlas V9–V11 contracts, Outline UI (hoisting, Enter/Tab/Shift-Tab Move, reorder, tangent branching, explicit overlays, Link distant block, whole-domain search, cycle prevention).
- [ ] Add a dedicated browser fixture for a legacy cycle back-reference; core cycle and multiple-parent tests already pass.

### Phase 2 — Inline titled links and deeper brainstorming

- [x] D-013 inline parser, current-title rendering, rename/duplicate/missing-target hardening, quick capture, atomic association, and row-level Associations panel (R-011–R-014).
- [ ] Define and implement custom aliases if Lemon later wants them.
- [ ] Add paginated/arbitrary-depth block search beyond the 200-block cap (U-005).
- [ ] Improve rapid association, backlinks, collapse, keyboard commands, and semantic-label presentation according to Lemon's observed workflow.
- [ ] **U-013:** Decide and implement how existing non-`child_of` related blocks of a focused/hoisted block appear as bullets when moving from Focus (graph view) into Outline.
- [ ] Add SSE consumption with resynchronization after dropped events if live updates become important (U-005).

### Phase 3A — Body-first writing (live, R-019)

- [x] In-place body editor, ephemeral empty drafts, continuous keyboard typing through slow writes, retry without data loss, optional independent title, and untitled body-only Focus/Edit display (R-019, R-022).

### Phase 3B — Atomic splitting (live, R-020)

- [x] Atomic mid-body Enter split (`POST /api/outline/split`), `canSplit` capability check, pane-local Focus ↔ Outline switching, stale rollback, and link-boundary protection.

### Phase 3C — Connected writing (complete & live, R-021, R-024, R-025)

- [x] First slice: type `[[` in a bullet, find and insert an existing Loom block at the caret, keep keyboard focus, and save the inline reference and its default `mentions` together (R-021, live binary verified in R-023).
- [x] Follow-up 1: create missing targets inline from the in-bullet `[[` picker (explicit kind selection, create in `general`, cancel/Escape creates nothing, error retry, keeps focus/caret, R-024).
- [x] Follow-up 2: refine keyboard navigation (tree arrow/Home/End navigation for editors and viewers, editor boundary ArrowUp/ArrowDown across bullets, Alt+ArrowUp/ArrowDown reorder, picker Home/End/Tab-to-create accessibility, R-024).
- [x] Follow-up 3: Backspace/merge semantics decided as Option B (D-027) and implemented across Loom core + Atlas V14 (`POST /api/outline/merge`, `canMerge`, R-025).
- [x] Follow-up 4: R-018 split-suffix backlinks decided (D-026) and implemented (`suffixLinks` default `mentions` on new sibling, preserving original edges, R-025).

## Validation checklist

- [x] Linking a distant block creates only the expected association edge; neither block's structural parent nor sibling order changes (R-011, R-014).
- [x] Title input can target a non-root block and stores the confirmed `[[blk_…|Title]]` form (D-013); duplicate titles are disambiguated and missing targets are handled explicitly (R-011, R-013).
- [x] Inline ID-plus-label references retain stable identity across target renames and render current titles unless a separate alias rule is confirmed (R-013).
- [ ] Full manual brainstorming sign-off by Lemon across hoisting, Move, overlays, inline links, splitting, and scale limits.
