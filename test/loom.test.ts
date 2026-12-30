import assert from "node:assert/strict";
import { it } from "node:test";
import type { MachineFetch, MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	loomBlocks,
	loomBlocksByIds,
	loomCreateOutlineChild,
	loomHealth,
	loomMoveOutlineChild,
	loomNeighborhood,
	loomOutlineChildren,
	loomRelations,
	loomRemoveOutlineChild,
	loomReorderOutlineChildren,
	probeLoomEvents,
	writeBlock,
	writeLink,
} from "../loom.ts";

// The base the client builds its URLs on, whatever port the environment names.
const base = `http://127.0.0.1:${process.env.LEMON_LOOM_PORT ?? "8788"}`;

it("reads the port from LEMON_LOOM_PORT when the environment sets one", async () => {
	const previous = process.env.LEMON_LOOM_PORT;
	process.env.LEMON_LOOM_PORT = "8799";
	try {
		let asked = "";
		const fetcher: MachineFetch = async (input) => {
			asked = String(input);
			return Response.json({ ok: true, service: "loom" });
		};
		assert.deepEqual(await loomHealth(fetcher), { ok: true, service: "loom" });
		assert.equal(asked, "http://127.0.0.1:8799/api/health");
	} finally {
		if (previous === undefined) delete process.env.LEMON_LOOM_PORT;
		else process.env.LEMON_LOOM_PORT = previous;
	}
});

it("reads health through the supplied Machine fetch and omits the database path", async () => {
	let asked = "";
	const fetcher: MachineFetch = async (input) => {
		asked = String(input);
		return Response.json({ ok: true, service: "loom", dbPath: "/private/loom.sqlite" });
	};
	assert.deepEqual(await loomHealth(fetcher), { ok: true, service: "loom" });
	assert.equal(asked, `${base}/api/health`);
});

it("reads block summaries through the supplied Machine fetch", async () => {
	let asked = "";
	const fetcher: MachineFetch = async (input) => {
		asked = String(input);
		return Response.json([
			{
				id: "blk_one",
				kind: "thought",
				space: "general",
				title: "One",
				body: "Body",
				tags: [],
				createdAt: 1_000,
				updatedAt: 2_000,
				lastTouchedAt: 3_000,
			},
		]);
	};
	assert.deepEqual(await loomBlocks(fetcher, { query: "one", space: "general", limit: 1 }), [
		{
			id: "blk_one",
			kind: "thought",
			space: "general",
			title: "One",
			body: "Body",
			tags: [],
			createdAt: 1_000,
			updatedAt: 2_000,
			lastTouchedAt: 3_000,
		},
	]);
	assert.equal(asked, `${base}/api/blocks?q=one&space=general&limit=1`);
});

it("passes kind and all tags to Loom before its result limit", async () => {
	let asked = "";
	const fetcher: MachineFetch = async (input) => {
		asked = String(input);
		return Response.json([
			{
				id: "blk_three",
				kind: "entity",
				space: "general",
				title: "Three",
				body: "",
				tags: ["ai", "people"],
			},
		]);
	};
	const blocks = await loomBlocks(fetcher, {
		query: "one",
		space: "general",
		kind: "entity",
		tags: ["ai", "people"],
		limit: 1,
	});
	assert.equal(asked, `${base}/api/blocks?q=one&space=general&kinds=entity&tags=ai%2Cpeople&limit=1`);
	assert.deepEqual(
		blocks.map((block) => block.id),
		["blk_three"],
	);
});

it("preserves descendant-space results from Loom instead of post-filtering them exactly", async () => {
	let asked = "";
	const fetcher: MachineFetch = async (input) => {
		asked = String(input);
		return Response.json([
			{ id: "blk_one", kind: "thought", space: "journal/home", title: "One", body: "", tags: [] },
		]);
	};
	const blocks = await loomBlocks(fetcher, { space: "journal" });
	assert.equal(asked, `${base}/api/blocks?space=journal&limit=20`);
	assert.deepEqual(
		blocks.map((block) => block.id),
		["blk_one"],
	);
});

it("reads a neighborhood with its blocks and typed edges", async () => {
	let asked = "";
	const fetcher: MachineFetch = async (input) => {
		asked = String(input);
		return Response.json({
			block: { id: "blk_one", kind: "thought", space: "general", title: "One", body: "Body", tags: ["a"] },
			incoming: [
				{
					direction: "in",
					edge: { id: "edg_in", fromId: "blk_two", toId: "blk_one", rel: "mentions", note: "source" },
					block: { id: "blk_two", kind: "entity", space: "general", title: "Two", body: "Two body", tags: [] },
				},
			],
			outgoing: [
				{
					direction: "out",
					edge: { id: "edg_out", fromId: "blk_one", toId: "blk_three", rel: "raises_question", note: "" },
					block: {
						id: "blk_three",
						kind: "question",
						space: "general",
						title: "Three",
						body: "Three body",
						tags: [],
					},
				},
			],
			openQuestions: [],
			secondHop: [{ id: "blk_four", kind: "thought", space: "general", title: "Four", body: "Four body", tags: [] }],
			secondEdges: [{ id: "edg_two", fromId: "blk_two", toId: "blk_four", rel: "about", note: "" }],
		});
	};
	const result = await loomNeighborhood(fetcher, "blk one", 2);
	assert.equal(asked, `${base}/api/blocks/blk%20one/neighborhood?depth=2`);
	assert.deepEqual(result, {
		block: { id: "blk_one", kind: "thought", space: "general", title: "One", body: "Body", tags: ["a"] },
		incoming: [
			{
				direction: "in",
				edge: { id: "edg_in", fromId: "blk_two", toId: "blk_one", rel: "mentions", note: "source" },
				block: { id: "blk_two", kind: "entity", space: "general", title: "Two", body: "Two body", tags: [] },
			},
		],
		outgoing: [
			{
				direction: "out",
				edge: { id: "edg_out", fromId: "blk_one", toId: "blk_three", rel: "raises_question", note: "" },
				block: {
					id: "blk_three",
					kind: "question",
					space: "general",
					title: "Three",
					body: "Three body",
					tags: [],
					status: "open",
				},
			},
		],
		openQuestions: [],
		secondHop: [{ id: "blk_four", kind: "thought", space: "general", title: "Four", body: "Four body", tags: [] }],
		secondEdges: [{ id: "edg_two", fromId: "blk_two", toId: "blk_four", rel: "about", note: "" }],
	});
});

it("rejects an unexpected Loom response", async () => {
	const fetcher: MachineFetch = async () => Response.json({ ok: true, service: 42, dbPath: "x" });
	await assert.rejects(loomHealth(fetcher), /unexpected response/);
});

it("reports a fetch that times out before SSE headers arrive", async () => {
	const fetcher: MachineFetch = async (_input, init) =>
		new Promise<Response>((_resolve, reject) => {
			init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
		});
	const result = await probeLoomEvents(fetcher, 20);
	assert.deepEqual(result, {
		connected: false,
		contentType: "",
		outcome: "timeout-before-headers",
		bytes: 0,
	});
});

it("reports SSE headers that arrive before the first event", async () => {
	const fetcher: MachineFetch = async () =>
		new Response(new ReadableStream<Uint8Array>({ start: () => {} }), {
			headers: { "content-type": "text/event-stream" },
		});
	const result = await probeLoomEvents(fetcher, 20);
	assert.deepEqual(result, {
		connected: true,
		contentType: "text/event-stream",
		outcome: "timeout-after-headers",
		bytes: 0,
	});
});

it("reads the first SSE chunk when one arrives", async () => {
	const bytes = new TextEncoder().encode("data: {}\n\n");
	const fetcher: MachineFetch = async () =>
		new Response(
			new ReadableStream<Uint8Array>({
				start: (controller) => controller.enqueue(bytes),
			}),
			{ headers: { "content-type": "text/event-stream" } },
		);
	const result = await probeLoomEvents(fetcher, 1_000);
	assert.deepEqual(result, {
		connected: true,
		contentType: "text/event-stream",
		outcome: "data",
		bytes: bytes.byteLength,
	});
});

it("checks freshness before patching and sends only the tag delta alongside edited fields", async () => {
	const before = {
		id: "blk_one",
		space: "general",
		kind: "thought",
		title: "One",
		body: "",
		tags: ["ai", "old"],
		updatedAt: 10,
	};
	const input = {
		machine: "test" as MachineId,
		blockId: before.id,
		expectedUpdatedAt: 10,
		kind: "task" as const,
		title: "Revised",
		body: "Notes",
		tags: ["AI", "#New", "new"],
	};
	const writes: unknown[] = [];
	const fetcher: MachineFetch = async (url, init) => {
		assert.equal(String(url), `${base}/api/blocks/blk_one`);
		if (init?.method === "PATCH") writes.push(JSON.parse(String(init.body)));
		return Response.json(before);
	};
	await assert.rejects(writeBlock(fetcher, { ...input, expectedUpdatedAt: 9 }), /changed in Loom/);
	assert.equal(writes.length, 0);
	await writeBlock(fetcher, input);
	assert.deepEqual(writes, [{ kind: "task", title: "Revised", body: "Notes", addTags: ["new"], removeTags: ["old"] }]);
});

it("uses unfiltered Loom stats for all relationship names, not just the focused neighborhood", async () => {
	const fetcher: MachineFetch = async (url) => {
		assert.equal(String(url), `${base}/api/stats?includeArchived=true`);
		return Response.json({ blocks: 12, edgesByRel: { mentions: 12, about: 2, custom_link: 1 } });
	};
	assert.deepEqual(await loomRelations(fetcher), ["about", "custom_link", "mentions"]);
});

it("replaces a link by creating the new one, with its note, before deleting the old one", async () => {
	const edge = { id: "edg_old", fromId: "blk_a", toId: "blk_b", rel: "related_to" };
	const calls: string[] = [];
	const fetcher: MachineFetch = async (input, init) => {
		const url = new URL(String(input));
		const method = init?.method ?? "GET";
		calls.push(`${method} ${url.pathname}`);
		if (method === "GET")
			return Response.json(url.searchParams.get("rel") === "related_to" ? [{ ...edge, note: "why" }] : []);
		if (method === "DELETE") return Response.json({ ok: true });
		assert.deepEqual(JSON.parse(String(init?.body)), { fromId: "blk_a", toId: "blk_b", rel: "answers", note: "why" });
		return Response.json({ id: "edg_new", fromId: "blk_a", toId: "blk_b", rel: "answers", note: "why" });
	};
	const machine = "machine" as MachineId;
	await writeLink(fetcher, { machine, edge, link: { fromId: "blk_a", toId: "blk_b", rel: "answers" } });
	assert.deepEqual(calls, ["GET /api/edges", "GET /api/edges", "POST /api/edges", "DELETE /api/edges/edg_old"]);
	calls.length = 0;
	await assert.rejects(writeLink(fetcher, { machine, edge: { ...edge, id: "edg_stale" } }));
	await assert.rejects(writeLink(fetcher, { machine, link: edge }));
	assert.deepEqual(calls, ["GET /api/edges", "GET /api/edges"]);
});

it("reads a question’s status, filters by it, and patches it without resending an unchanged kind", async () => {
	const wire = { id: "blk_q", kind: "question", space: "general", title: "Q", body: "", tags: [], updatedAt: 5 };
	let asked = "";
	let patch: unknown;
	const fetcher: MachineFetch = async (input, init) => {
		asked = String(input);
		if (init?.method === "PATCH") patch = JSON.parse(String(init.body));
		const block = { ...wire, props: { status: "resolved" } };
		return Response.json(new URL(asked).pathname === "/api/blocks" ? [wire, block] : block);
	};
	const found = await loomBlocks(fetcher, { kind: "question", status: "open" });
	assert.deepEqual(
		found.map((block) => block.status),
		["open", "answered"],
	);
	assert.equal(new URL(asked).searchParams.get("status"), "open");
	const update = {
		machine: "machine" as MachineId,
		blockId: "blk_q",
		expectedUpdatedAt: 5,
		title: "Q",
		body: "",
		kind: "question" as const,
		tags: [],
	};
	await writeBlock(fetcher, { ...update, status: "answered" });
	assert.deepEqual(patch, { title: "Q", body: "", addTags: [], removeTags: [] });
	await writeBlock(fetcher, { ...update, status: "open" });
	assert.deepEqual(patch, { title: "Q", body: "", propsPatch: { status: "open" }, addTags: [], removeTags: [] });
});

it("moves a block only when its space changes", async () => {
	const wire = { id: "blk_a", kind: "thought", space: "work", title: "A", body: "", tags: [], updatedAt: 5 };
	let patch: unknown;
	const fetcher: MachineFetch = async (_input, init) => {
		if (init?.method === "PATCH") patch = JSON.parse(String(init.body));
		return Response.json(wire);
	};
	const update = {
		machine: "machine" as MachineId,
		blockId: "blk_a",
		expectedUpdatedAt: 5,
		title: "A",
		body: "",
		kind: "thought" as const,
		tags: [],
	};
	await writeBlock(fetcher, { ...update, space: "work" });
	assert.deepEqual(patch, { title: "A", body: "", addTags: [], removeTags: [] });
	await writeBlock(fetcher, { ...update, space: "health" });
	assert.deepEqual(patch, { title: "A", body: "", space: "health", addTags: [], removeTags: [] });
});

it("reads lazy outline children with position zero, overlays, revisions, and a cursor", async () => {
	let asked = "";
	const fetcher: MachineFetch = async (input) => {
		asked = String(input);
		return Response.json({
			parent: { id: "blk_root", kind: "question", space: "work", title: "Root", body: "", tags: [] },
			parentRevision: 4,
			children: [
				{
					block: { id: "blk_a", kind: "thought", space: "work", title: "A", body: "A", tags: [] },
					structuralEdge: {
						id: "edg_a_root",
						fromId: "blk_a",
						toId: "blk_root",
						rel: "child_of",
						note: "",
						position: 0,
					},
					overlays: [{ id: "edg_answer", fromId: "blk_a", toId: "blk_root", rel: "answers", note: "" }],
					childRevision: 2,
					hasChildren: true,
				},
			],
			nextCursor: { afterPosition: 0, afterEdgeId: "edg_a_root" },
		});
	};
	const result = await loomOutlineChildren(fetcher, {
		parentId: "blk root",
		limit: 1,
		afterPosition: -1,
		afterEdgeId: "edg_previous",
	});
	assert.equal(
		asked,
		`${base}/api/blocks/blk%20root/outline-children?limit=1&afterPosition=-1&afterEdgeId=edg_previous`,
	);
	assert.equal(result.parentRevision, 4);
	assert.equal(result.children[0]?.structuralEdge.position, 0);
	assert.equal(result.children[0]?.overlays[0]?.rel, "answers");
	assert.equal(result.children[0]?.overlays[0]?.position, undefined);
	assert.equal(result.children[0]?.childRevision, 2);
	assert.equal(result.children[0]?.hasChildren, true);
	assert.deepEqual(result.nextCursor, { afterPosition: 0, afterEdgeId: "edg_a_root" });
});

it("writes outline mutations without leaking Atlas machine args into Loom payloads", async () => {
	const calls: { method: string; path: string; body: Record<string, unknown> }[] = [];
	const fetcher: MachineFetch = async (input, init) => {
		const url = new URL(String(input));
		calls.push({ method: init?.method ?? "GET", path: url.pathname, body: JSON.parse(String(init?.body)) });
		return Response.json({
			structuralEdge: {
				id: "edg_new",
				fromId: "blk_a",
				toId: "blk_root",
				rel: "child_of",
				note: "",
				position: 0,
			},
			childRevision: 1,
			parentRevision: 2,
		});
	};
	const machine = "test" as MachineId;
	const created = await loomCreateOutlineChild(fetcher, {
		machine,
		parentId: "blk_root",
		expectedParentRevision: 2,
		placement: { position: "end" },
		block: { kind: "thought", title: "A", body: "A" },
		space: "",
	});
	assert.equal(created.structuralEdge?.position, 0);
	await loomMoveOutlineChild(fetcher, {
		machine,
		structuralEdgeId: "edg_new",
		toParentId: "blk_other",
		expected: { childRevision: 1, fromParentRevision: 2, toParentRevision: 3 },
		placement: { afterEdgeId: "edg_sibling" },
	});
	await loomReorderOutlineChildren(fetcher, {
		machine,
		parentId: "blk_root",
		expectedParentRevision: 2,
		orderedStructuralEdgeIds: ["edg_b", "edg_a"],
	});
	await loomRemoveOutlineChild(fetcher, {
		machine,
		structuralEdgeId: "edg_new",
		expectedChildRevision: 1,
		expectedParentRevision: 2,
	});
	assert.deepEqual(
		calls.map((call) => [call.method, call.path]),
		[
			["POST", "/api/blocks/blk_root/outline-children"],
			["POST", "/api/outline/move"],
			["POST", "/api/outline/reorder"],
			["POST", "/api/outline/remove"],
		],
	);
	for (const call of calls) assert.equal("machine" in call.body, false);
	assert.equal("parentId" in calls[0]!.body, false);
	assert.equal(calls[0]!.body.space, "");
	assert.equal(calls[1]!.body.structuralEdgeId, "edg_new");
	assert.equal(calls[2]!.body.parentId, "blk_root");
	assert.deepEqual(calls[2]!.body.orderedStructuralEdgeIds, ["edg_b", "edg_a"]);
	assert.equal(calls[3]!.body.expectedChildRevision, 1);
});

it("resolves inline targets in batches, deduplicates ids, and skips missing or archived blocks", async () => {
	const asked: string[] = [];
	const fetcher: MachineFetch = async (input) => {
		const url = new URL(String(input));
		asked.push(url.pathname);
		const id = decodeURIComponent(url.pathname.slice("/api/blocks/".length));
		if (id === "blk_missing") return new Response("not found", { status: 404 });
		return Response.json({
			id,
			kind: "entity",
			space: "general",
			title: id === "blk_gish" ? "Gish (Remastered)" : "Other",
			body: "",
			tags: [],
			archived: id === "blk_archived",
		});
	};
	const blocks = await loomBlocksByIds(fetcher, {
		ids: ["blk_gish", "blk_gish", "blk_missing", "blk_archived", "blk_other"],
	});
	assert.deepEqual(
		blocks.map((block) => block.id),
		["blk_gish", "blk_other"],
	);
	assert.equal(blocks[0]?.title, "Gish (Remastered)");
	assert.deepEqual(asked, [
		"/api/blocks/blk_gish",
		"/api/blocks/blk_missing",
		"/api/blocks/blk_archived",
		"/api/blocks/blk_other",
	]);
});
