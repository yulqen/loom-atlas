import assert from "node:assert/strict";
import { it } from "node:test";
import type { MachineFetch, MachineId } from "@earendil-works/pi-roam/v1/environments";
import { loomBlocks, loomHealth, loomNeighborhood, loomRelations, probeLoomEvents, writeBlock } from "../loom.ts";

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
