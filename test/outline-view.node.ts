// Stateful Loom fixture for outline-view.test.tsx. It implements the V9 HTTP
// shapes with real ordering/revision changes so browser refreshes prove behavior.
import { createServer, type Server } from "node:http";

process.on("exit", () => void stopLoom());

type Block = {
	id: string;
	kind: string;
	space: string;
	title: string;
	body: string;
	tags: string[];
	props?: Record<string, unknown>;
	createdAt: number;
	updatedAt: number;
	lastTouchedAt: number;
	archived?: boolean;
};
type Edge = { id: string; fromId: string; toId: string; rel: string; note: string; position?: number };
type Child = {
	block: Block;
	structuralEdge: Edge;
	overlays: Edge[];
	childRevision: number;
};

let loom: Server | undefined;
let blocks = new Map<string, Block>();
let children = new Map<string, Child[]>();
let revisions = new Map<string, number>();
let counter = 0;
let associations: Edge[] = [];
let canSplit = true;
let canMerge = true;
let failNextSearchPage = false;
let paginatedSearch = true;

export async function setSplitSupport(supported: boolean) {
	canSplit = supported;
}

export async function setMergeSupport(supported: boolean) {
	canMerge = supported;
}

export async function resetLoom(): Promise<void> {
	counter = 0;
	canSplit = true;
	canMerge = true;
	failNextSearchPage = false;
	paginatedSearch = true;
	associations = [];
	blocks = new Map();
	children = new Map();
	revisions = new Map();
	const root = block("blk_one", "thought", "One", "general");
	const two = block("blk_two", "entity", "Two", "general");
	const three = block("blk_three", "question", "Open question", "general");
	const four = block("blk_four", "thought", "Four", "general");
	const pumpkins = block("blk_pumpkins", "entity", "Smashing Pumpkins", "general");
	const gish = block("blk_gish", "entity", "Gish", "general");
	const gishDuplicate = block("blk_gish_duplicate", "thought", "Gish", "work");
	three.props = { status: "answered" };
	three.body = "Open question body [[blk_gish|Gish]]";
	for (const item of [root, two, three, four, pumpkins, gish, gishDuplicate]) blocks.set(item.id, item);
	const answer: Edge = { id: "edg_answer", fromId: three.id, toId: root.id, rel: "answers", note: "" };
	children.set(root.id, [child(two, "edg_two", root.id, 0), child(three, "edg_three", root.id, 1, [answer])]);
	children.set(two.id, [child(four, "edg_four", two.id, 0)]);
	children.set(three.id, []);
	children.set(four.id, []);
	revisions.set(root.id, 1);
	revisions.set(two.id, 1);
	revisions.set(three.id, 1);
	revisions.set(four.id, 1);
	associations = [
		{
			id: "edg_legacy_inspires",
			fromId: "blk_pumpkins",
			toId: "blk_two",
			rel: "inspires",
			note: "legacy rationale",
		},
	];
}

// Model a pre-validation edge: current Loom refuses to create this through the write API.
export async function seedLegacyOutlineCycle(): Promise<void> {
	children.set("blk_four", [child(blocks.get("blk_one")!, "edg_legacy_cycle", "blk_four", 0)]);
}

export async function seedSearchPages(): Promise<void> {
	for (let index = 1; index <= 101; index++) {
		const item = block(`blk_page_${index}`, "thought", `Page match ${index}`, "general");
		blocks.set(item.id, item);
	}
	const other = block("blk_page_entity", "entity", "Page match entity", "general");
	blocks.set(other.id, other);
}

export async function seedInlineSearchPages(): Promise<void> {
	for (let index = 1; index <= 21; index++) {
		const item = block(`blk_crescent_${index}`, "thought", `Crescent target ${index}`, "general");
		blocks.set(item.id, item);
	}
	const exact = block("blk_crescent", "entity", "Crescent", "work");
	blocks.set(exact.id, exact);
}

export async function failNextContinuation(): Promise<void> {
	failNextSearchPage = true;
}

export async function setSearchPagination(supported: boolean): Promise<void> {
	paginatedSearch = supported;
}

export async function seedExtraSibling(): Promise<void> {
	const item = block("blk_five", "thought", "Five", "general");
	blocks.set(item.id, item);
	children.get("blk_one")!.push(child(item, "edg_five", "blk_one", 2));
}

export async function seedWebLinks(): Promise<void> {
	blocks.get("blk_one")!.body = "Root reference: https://example.com/root.";
	blocks.get("blk_two")!.body = "See https://example.org/bullet and [[blk_gish|Gish]].";
}

export async function seedRootConnections(): Promise<void> {
	const question = blocks.get("blk_three")!;
	question.title = "";
	question.body = "An untitled related block. ".repeat(30).trim();
	associations.push(
		{ id: "edg_root_mentions", fromId: "blk_one", toId: "blk_pumpkins", rel: "mentions", note: "" },
		{ id: "edg_root_inspires", fromId: "blk_pumpkins", toId: "blk_one", rel: "inspires", note: "" },
	);
}

export async function ensureLoom(): Promise<void> {
	if (loom === undefined) await startLoom();
	else await resetLoom();
}

export async function startLoom(): Promise<void> {
	await resetLoom();
	loom = createServer(async (request, response) => {
		const url = new URL(request.url ?? "/", "http://127.0.0.1:8788");
		response.setHeader("content-type", "application/json");
		try {
			if (url.pathname === "/api/health") {
				response.end(JSON.stringify({ ok: true, service: "loom" }));
				return;
			}
			if (url.pathname === "/api/facets") {
				response.end(JSON.stringify({ spaces: ["general", "work"], tags: ["ai", "focus", "people"] }));
				return;
			}
			if (url.pathname === "/api/stats") {
				response.end(JSON.stringify({ edgesByRel: { related_to: 4, mentions: 22, answers: 1, builds_on: 9 } }));
				return;
			}
			if (url.pathname === "/api/blocks" && request.method === "POST") {
				const input = await readJson(request);
				const id = `blk_root_${++counter}`;
				const created = block(id, input.kind, input.title ?? "", input.space || "general");
				created.body = input.body ?? "";
				created.tags = input.tags ?? [];
				created.props = input.props ?? {};
				blocks.set(id, created);
				children.set(id, []);
				revisions.set(id, 0);
				for (const link of input.links ?? []) {
					associations.push({
						id: `edg_link_${++counter}`,
						fromId: id,
						toId: link.toId,
						rel: link.rel,
						note: link.note ?? "",
					});
				}
				response.statusCode = 201;
				response.end(JSON.stringify(created));
				return;
			}
			if (url.pathname === "/api/blocks" && request.method === "GET") {
				const query = (url.searchParams.get("q") ?? "").toLowerCase();
				const kind = url.searchParams.get("kinds")?.toLowerCase();
				const space = url.searchParams.get("space");
				const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 20));
				const paged = paginatedSearch && url.searchParams.has("offset");
				const offset = paged ? Number(url.searchParams.get("offset")) : 0;
				if (offset > 0 && failNextSearchPage) {
					failNextSearchPage = false;
					response.writeHead(503).end("Search temporarily unavailable");
					return;
				}
				const matches = [...blocks.values()].filter(
					(candidate) =>
						!candidate.archived &&
						(kind === undefined || candidate.kind === kind) &&
						(space === null || candidate.space === space) &&
						(query === "" || `${candidate.title} ${candidate.body}`.toLowerCase().includes(query)),
				);
				const result = matches.slice(offset, offset + limit);
				const nextOffset = offset + limit < matches.length ? offset + limit : undefined;
				response.end(JSON.stringify(paged ? { blocks: result, nextOffset } : result));
				return;
			}
			if (url.pathname === "/api/edges" && request.method === "GET") {
				const fromId = url.searchParams.get("fromId");
				const toId = url.searchParams.get("toId");
				const rel = url.searchParams.get("rel");
				const edges = allEdges().filter(
					(edge) =>
						(fromId === null || edge.fromId === fromId) &&
						(toId === null || edge.toId === toId) &&
						(rel === null || edge.rel === rel),
				);
				response.end(JSON.stringify(edges));
				return;
			}
			if (url.pathname === "/api/edges" && request.method === "POST") {
				const input = await readJson(request);
				const edge: Edge = {
					id: `edg_overlay_${++counter}`,
					fromId: input.fromId,
					toId: input.toId,
					rel: input.rel,
					note: input.note ?? "",
				};
				const parentId = children.has(input.toId) ? input.toId : input.fromId;
				const childId = parentId === input.toId ? input.fromId : input.toId;
				const item = children.get(parentId)?.find((candidate) => candidate.block.id === childId);
				if (!item) {
					response.statusCode = 404;
					response.end(JSON.stringify({ error: "child not found" }));
					return;
				}
				item.overlays.push(edge);
				response.end(JSON.stringify(edge));
				return;
			}
			if (url.pathname.startsWith("/api/edges/") && request.method === "DELETE") {
				const id = decodeURIComponent(url.pathname.slice("/api/edges/".length));
				for (const item of allChildren()) {
					item.overlays = item.overlays.filter((edge) => edge.id !== id);
				}
				associations = associations.filter((edge) => edge.id !== id);
				response.end(JSON.stringify({ ok: true }));
				return;
			}

			const outlineMatch = url.pathname.match(/^\/api\/blocks\/([^/]+)\/outline-children$/);
			if (outlineMatch && request.method === "GET") {
				const parentId = decodeURIComponent(outlineMatch[1]!);
				const parent = blocks.get(parentId);
				if (!parent) {
					response.statusCode = 404;
					response.end(JSON.stringify({ error: "not found" }));
					return;
				}
				const afterPosition = Number(url.searchParams.get("afterPosition") ?? -1);
				const afterEdgeId = url.searchParams.get("afterEdgeId") ?? "";
				const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50));
				const filtered = (children.get(parentId) ?? [])
					.filter((item) => {
						const position = item.structuralEdge.position ?? 0;
						return (
							position > afterPosition || (position === afterPosition && item.structuralEdge.id > afterEdgeId)
						);
					})
					.sort(
						(a, b) =>
							(a.structuralEdge.position ?? 0) - (b.structuralEdge.position ?? 0) ||
							a.structuralEdge.id.localeCompare(b.structuralEdge.id),
					);
				const page = filtered.slice(0, limit);
				const hasMore = filtered.length > limit;
				const last = page.at(-1);
				response.end(
					JSON.stringify({
						parent,
						...(canSplit ? { canSplit: true } : {}),
						...(canMerge ? { canMerge: true } : {}),
						parentRevision: revisions.get(parentId) ?? 0,
						children: page.filter((item) => !item.block.archived).map(presentChild),
						...(hasMore && last?.structuralEdge.position !== undefined
							? {
									nextCursor: {
										afterPosition: last.structuralEdge.position,
										afterEdgeId: last.structuralEdge.id,
									},
								}
							: {}),
					}),
				);
				return;
			}
			if (outlineMatch && request.method === "POST") {
				const parentId = decodeURIComponent(outlineMatch[1]!);
				const parent = blocks.get(parentId);
				if (!parent) {
					response.statusCode = 404;
					response.end(JSON.stringify({ error: "not found" }));
					return;
				}
				const input = await readJson(request);
				if (input.expectedParentRevision !== (revisions.get(parentId) ?? 0)) {
					response.statusCode = 409;
					response.end(JSON.stringify({ error: "stale revision" }));
					return;
				}
				const id = `blk_new_${++counter}`;
				const created = block(id, input.block.kind, input.block.title ?? "", input.space?.trim() || parent.space);
				created.body = input.block.body ?? "";
				created.tags = input.block.tags ?? [];
				created.props = input.block.props ?? {};
				blocks.set(id, created);
				revisions.set(id, 1);
				const edge: Edge = {
					id: `edg_new_${counter}`,
					fromId: id,
					toId: parentId,
					rel: "child_of",
					note: "",
					position: 0,
				};
				const item: Child = { block: created, structuralEdge: edge, overlays: [], childRevision: 1 };
				for (const link of input.block.links ?? []) {
					associations.push({
						id: `edg_link_${++counter}`,
						fromId: id,
						toId: link.toId,
						rel: link.rel,
						note: link.note ?? "",
					});
				}
				for (const overlay of input.overlays ?? []) {
					const childToParent = (overlay.direction ?? "child_to_parent") === "child_to_parent";
					item.overlays.push({
						id: `edg_overlay_${++counter}`,
						fromId: childToParent ? id : parentId,
						toId: childToParent ? parentId : id,
						rel: overlay.rel,
						note: overlay.note ?? "",
					});
				}
				insertChild(parentId, item, input.placement ?? { position: "end" });
				const parentRevision = bumpRevision(parentId);
				response.statusCode = 201;
				response.end(JSON.stringify({ structuralEdge: edge, childRevision: 1, parentRevision }));
				return;
			}
			if (url.pathname === "/api/outline/split" && request.method === "POST" && canSplit) {
				const input = await readJson(request);
				const located = locate(input.structuralEdgeId);
				const original = located?.item.block;
				const parent = blocks.get(input.parentId);
				if (
					!located ||
					!original ||
					!parent ||
					input.blockId !== original.id ||
					located.parentId !== parent.id ||
					input.expectedParentRevision !== revisions.get(parent.id) ||
					input.expectedChildRevision !== revisions.get(original.id) ||
					input.expectedUpdatedAt !== original.updatedAt ||
					input.prefix + input.suffix !== original.body
				) {
					response.statusCode = 409;
					response.end(JSON.stringify({ code: "revision_conflict", error: "split source changed" }));
					return;
				}
				original.body = input.prefix;
				original.updatedAt += 1;
				const id = `blk_new_${++counter}`;
				const created = block(id, "thought", "", parent.space);
				created.body = input.suffix;
				blocks.set(id, created);
				revisions.set(id, 1);
				const sibling = child(created, `edg_new_${counter}`, parent.id, 0);
				for (const link of input.suffixLinks ?? []) {
					const target = blocks.get(link.toId);
					if (!target || target.archived || link.rel === "child_of") continue;
					associations.push({
						id: `edg_link_${++counter}`,
						fromId: id,
						toId: link.toId,
						rel: link.rel,
						note: link.note ?? "",
					});
				}
				insertChild(parent.id, sibling, { afterEdgeId: input.structuralEdgeId });
				response.statusCode = 201;
				response.end(
					JSON.stringify({ original, sibling: presentChild(sibling), parentRevision: bumpRevision(parent.id) }),
				);
				return;
			}
			if (url.pathname === "/api/outline/merge" && request.method === "POST" && canMerge) {
				const input = await readJson(request);
				const list = children.get(input.parentId) ?? [];
				const targetIndex = list.findIndex((item) => item.structuralEdge.id === input.targetStructuralEdgeId);
				const sourceIndex = list.findIndex((item) => item.structuralEdge.id === input.sourceStructuralEdgeId);
				const targetItem = targetIndex >= 0 ? list[targetIndex] : undefined;
				const sourceItem = sourceIndex >= 0 ? list[sourceIndex] : undefined;
				if (
					!targetItem ||
					!sourceItem ||
					targetItem.block.id !== input.targetBlockId ||
					sourceItem.block.id !== input.sourceBlockId ||
					sourceIndex !== targetIndex + 1
				) {
					response.statusCode = 409;
					response.end(JSON.stringify({ code: "stale_placement", error: "siblings changed" }));
					return;
				}
				if (
					input.expectedParentRevision !== revisions.get(input.parentId) ||
					input.expectedSourceRevision !== revisions.get(sourceItem.block.id) ||
					input.expectedTargetUpdatedAt !== targetItem.block.updatedAt ||
					input.expectedSourceUpdatedAt !== sourceItem.block.updatedAt
				) {
					response.statusCode = 409;
					response.end(JSON.stringify({ code: "revision_conflict", error: "merge source changed" }));
					return;
				}
				const hasChildren = (children.get(sourceItem.block.id) ?? []).length > 0;
				const hasOtherParent = allChildren().filter((item) => item.block.id === sourceItem.block.id).length > 1;
				const hasSemantic =
					sourceItem.overlays.length > 0 ||
					associations.some((edge) => edge.fromId === sourceItem.block.id || edge.toId === sourceItem.block.id);
				if (sourceItem.block.title.trim()) {
					response.statusCode = 409;
					response.end(JSON.stringify({ code: "merge_unsafe", error: "cannot merge a titled block" }));
					return;
				}
				if (hasChildren) {
					response.statusCode = 409;
					response.end(JSON.stringify({ code: "merge_unsafe", error: "cannot merge a block with children" }));
					return;
				}
				if (hasOtherParent) {
					response.statusCode = 409;
					response.end(
						JSON.stringify({ code: "merge_unsafe", error: "cannot merge a block with multiple parents" }),
					);
					return;
				}
				if (hasSemantic) {
					response.statusCode = 409;
					response.end(
						JSON.stringify({
							code: "merge_unsafe",
							error: "cannot merge a block with semantic overlays or associations",
						}),
					);
					return;
				}
				targetItem.block.body = targetItem.block.body + sourceItem.block.body;
				targetItem.block.updatedAt += 1;
				targetItem.block.lastTouchedAt += 1;
				sourceItem.block.archived = true;
				sourceItem.block.updatedAt += 1;
				sourceItem.block.lastTouchedAt += 1;
				children.set(
					input.parentId,
					list.filter((item) => item !== sourceItem),
				);
				reindex(input.parentId);
				bumpRevision(sourceItem.block.id);
				const parentRevision = bumpRevision(input.parentId);
				response.end(
					JSON.stringify({
						target: targetItem.block,
						archivedSource: sourceItem.block,
						parentRevision,
					}),
				);
				return;
			}
			if (url.pathname === "/api/outline/move" && request.method === "POST") {
				const input = await readJson(request);
				const located = locate(input.structuralEdgeId);
				if (!located) {
					response.statusCode = 404;
					response.end(JSON.stringify({ error: "not found" }));
					return;
				}
				const { parentId, item } = located;
				const fromParentId = parentId;
				const toParentId = input.toParentId;
				children.set(
					fromParentId,
					(children.get(fromParentId) ?? []).filter((candidate) => candidate !== item),
				);
				item.structuralEdge.toId = toParentId;
				insertChild(toParentId, item, input.placement ?? { position: "end" });
				reindex(fromParentId);
				item.childRevision += 1;
				const fromParentRevision = bumpRevision(fromParentId);
				const toParentRevision = fromParentId === toParentId ? fromParentRevision : bumpRevision(toParentId);
				response.end(
					JSON.stringify({
						structuralEdge: item.structuralEdge,
						childRevision: item.childRevision,
						parentRevision: toParentRevision,
						fromParentRevision,
						toParentRevision,
					}),
				);
				return;
			}
			if (url.pathname === "/api/outline/reorder" && request.method === "POST") {
				const input = await readJson(request);
				const current = children.get(input.parentId) ?? [];
				children.set(
					input.parentId,
					input.orderedStructuralEdgeIds
						.map((id: string) => current.find((item) => item.structuralEdge.id === id)!)
						.filter(Boolean),
				);
				reindex(input.parentId);
				response.end(JSON.stringify({ parentRevision: bumpRevision(input.parentId) }));
				return;
			}
			if (url.pathname === "/api/outline/remove" && request.method === "POST") {
				const input = await readJson(request);
				const located = locate(input.structuralEdgeId);
				if (!located) {
					response.statusCode = 404;
					response.end(JSON.stringify({ error: "not found" }));
					return;
				}
				const { parentId, item } = located;
				children.set(
					parentId,
					(children.get(parentId) ?? []).filter((candidate) => candidate !== item),
				);
				reindex(parentId);
				item.childRevision += 1;
				const childRevision = item.childRevision;
				const parentRevision = bumpRevision(parentId);
				response.end(JSON.stringify({ structuralEdge: item.structuralEdge, childRevision, parentRevision }));
				return;
			}

			if (url.pathname === "/api/outline/associate" && request.method === "POST") {
				const input = await readJson(request);
				const existing = blocks.get(input.blockId);
				const target = blocks.get(input.targetId);
				if (!existing || !target) {
					response.statusCode = 404;
					response.end(JSON.stringify({ error: "not found" }));
					return;
				}
				if (existing.updatedAt !== input.expectedUpdatedAt) {
					response.statusCode = 409;
					response.end(JSON.stringify({ code: "revision_conflict", error: "revision conflict" }));
					return;
				}
				existing.body = input.body;
				existing.updatedAt += 1;
				existing.lastTouchedAt += 1;
				const direction = input.direction ?? "outgoing";
				const edge: Edge = {
					id: `edg_link_${++counter}`,
					fromId: direction === "incoming" ? input.targetId : input.blockId,
					toId: direction === "incoming" ? input.blockId : input.targetId,
					rel: input.rel || "mentions",
					note: "",
				};
				associations.push(edge);
				response.end(JSON.stringify({ block: existing, edge }));
				return;
			}
			const blockMatch = url.pathname.match(/^\/api\/blocks\/([^/]+)$/);
			if (blockMatch) {
				const id = decodeURIComponent(blockMatch[1]!);
				const existing = blocks.get(id);
				if (!existing) {
					response.statusCode = 404;
					response.end(JSON.stringify({ error: "not found" }));
					return;
				}
				if (request.method === "PATCH") {
					const patch = await readJson(request);
					if (typeof patch.archived === "boolean") existing.archived = patch.archived;
					existing.title = patch.title ?? existing.title;
					existing.body = patch.body ?? existing.body;
					existing.kind = patch.kind ?? existing.kind;
					existing.space = patch.space ?? existing.space;
					existing.tags = [...existing.tags, ...(patch.addTags ?? [])].filter(
						(tag) => !patch.removeTags?.includes(tag),
					);
					existing.props = { ...existing.props, ...patch.propsPatch };
					existing.updatedAt += 1;
					existing.lastTouchedAt += 1;
				}
				response.end(JSON.stringify(existing));
				return;
			}
			const neighborhoodMatch = url.pathname.match(/^\/api\/blocks\/([^/]+)\/neighborhood$/);
			if (neighborhoodMatch) {
				const id = decodeURIComponent(neighborhoodMatch[1]!);
				const existing = blocks.get(id);
				if (!existing) {
					response.statusCode = 404;
					response.end(JSON.stringify({ error: "not found" }));
					return;
				}
				const edges = allEdges().filter(
					(edge) => !blocks.get(edge.fromId)?.archived && !blocks.get(edge.toId)?.archived,
				);
				const neighboring = (edge: Edge, direction: "in" | "out") => ({
					direction,
					edge,
					block: blocks.get(direction === "in" ? edge.fromId : edge.toId),
				});
				response.end(
					JSON.stringify({
						block: existing,
						incoming: edges.filter((edge) => edge.toId === id).map((edge) => neighboring(edge, "in")),
						outgoing: edges.filter((edge) => edge.fromId === id).map((edge) => neighboring(edge, "out")),
						openQuestions: [],
					}),
				);
				return;
			}
			response.statusCode = 404;
			response.end(JSON.stringify({ error: "not found" }));
		} catch (error) {
			response.statusCode = 400;
			response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
		}
	});
	await new Promise<void>((resolve, reject) => {
		loom!.once("error", reject);
		loom!.listen(0, "127.0.0.1", () => resolve());
	});
	const address = loom.address();
	if (address === null || typeof address === "string") throw new Error("fixture Loom has no port");
	process.env.LEMON_LOOM_PORT = String(address.port);
}

export async function findEdges(fromId: string, toId: string, rel: string): Promise<Edge[]> {
	return allEdges().filter((edge) => edge.fromId === fromId && edge.toId === toId && edge.rel === rel);
}

export async function findBlocks(title: string): Promise<Block[]> {
	return [...blocks.values()].filter((block) => block.title === title);
}

export async function blockBody(id: string): Promise<string | undefined> {
	return blocks.get(id)?.body;
}

export async function isArchived(id: string): Promise<boolean> {
	return !!blocks.get(id)?.archived;
}

export async function addAssociation(fromId: string, toId: string, rel: string): Promise<void> {
	associations.push({ id: `edg_assoc_${++counter}`, fromId, toId, rel, note: "" });
}

export async function stopLoom(): Promise<void> {
	const running = loom;
	loom = undefined;
	if (!running) return;
	running.closeAllConnections();
	await new Promise<void>((resolve) => running.close(() => resolve()));
}

function block(id: string, kind: string, title: string, space: string): Block {
	return {
		id,
		kind,
		space,
		title,
		body: `${title} body`,
		tags: [],
		createdAt: 0,
		updatedAt: 1,
		lastTouchedAt: 1,
	};
}

function child(item: Block, edgeId: string, parentId: string, position: number, overlays: Edge[] = []): Child {
	return {
		block: item,
		structuralEdge: { id: edgeId, fromId: item.id, toId: parentId, rel: "child_of", note: "", position },
		overlays,
		childRevision: 1,
	};
}

function presentChild(item: Child) {
	return {
		...item,
		childRevision: revisions.get(item.block.id) ?? item.childRevision,
		hasChildren: (children.get(item.block.id) ?? []).some((child) => !child.block.archived),
	};
}

function allChildren(): Child[] {
	return [...children.values()].flat();
}

function allEdges(): Edge[] {
	return [...allChildren().flatMap((item) => [item.structuralEdge, ...item.overlays]), ...associations];
}

function locate(edgeId: string): { parentId: string; item: Child } | undefined {
	for (const [parentId, items] of children) {
		const item = items.find((candidate) => candidate.structuralEdge.id === edgeId);
		if (item) return { parentId, item };
	}
	return undefined;
}

function insertChild(parentId: string, item: Child, placement: { position?: string; afterEdgeId?: string }): void {
	const items = children.get(parentId) ?? [];
	const without = items.filter((candidate) => candidate.structuralEdge.id !== item.structuralEdge.id);
	let index = without.length;
	if (placement.position === "start") index = 0;
	if (placement.afterEdgeId) {
		const after = without.findIndex((candidate) => candidate.structuralEdge.id === placement.afterEdgeId);
		if (after < 0) throw new Error("stale placement");
		index = after + 1;
	}
	without.splice(index, 0, item);
	children.set(parentId, without);
	reindex(parentId);
}

function reindex(parentId: string): void {
	for (const [index, item] of (children.get(parentId) ?? []).entries()) {
		item.structuralEdge.position = index;
	}
}

function bumpRevision(id: string): number {
	const next = (revisions.get(id) ?? 0) + 1;
	revisions.set(id, next);
	return next;
}

async function readJson(request: import("node:http").IncomingMessage): Promise<ReturnType<typeof JSON.parse>> {
	let body = "";
	for await (const chunk of request) body += chunk;
	return JSON.parse(body);
}
