import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type Static, until } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	builtInPlugin,
	type KindServer,
	kindServer,
	pluginFacet,
	refused,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { AtlasKind, type SavedViewId, type SavedViewInput } from "../contract.ts";
import { loomPlugin } from "../plugin.ts";
import atlasServer from "../server.ts";
import { TestMachine } from "./machine-fixture/contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof AtlasKind>;
let loom: Server;
let machine: string;

beforeEach(async () => {
	loom = createServer((request, response) => {
		const url = new URL(request.url ?? "/", "http://127.0.0.1:8788");
		response.setHeader("content-type", "application/json");
		if (url.pathname === "/api/health") {
			response.end(JSON.stringify({ ok: true, service: "loom", dbPath: "/test/loom.sqlite" }));
			return;
		}
		if (url.pathname === "/api/blocks/blk_one" && request.method === "GET") {
			response.end(JSON.stringify(block("blk_one", "thought", "One")));
			return;
		}
		if (url.pathname === "/api/blocks/blk_one/outline-children" && request.method === "GET") {
			response.end(
				JSON.stringify({
					parent: block("blk_one", "thought", "One"),
					parentRevision: 3,
					children: [],
				}),
			);
			return;
		}
		if (url.pathname === "/api/blocks/blk_one/outline-children" && request.method === "POST") {
			response.end(
				JSON.stringify({
					structuralEdge: {
						id: "edg_new",
						fromId: "blk_new",
						toId: "blk_one",
						rel: "child_of",
						note: "",
						position: 0,
					},
					childRevision: 1,
					parentRevision: 4,
				}),
			);
			return;
		}
		if (["/api/outline/move", "/api/outline/reorder", "/api/outline/remove"].includes(url.pathname)) {
			response.end(JSON.stringify({ parentRevision: 4 }));
			return;
		}
		if (url.pathname === "/api/blocks") {
			response.end(JSON.stringify([block("blk_one", "thought", "One")]));
			return;
		}
		if (url.pathname === "/api/blocks/blk_one/neighborhood") {
			response.end(
				JSON.stringify({
					block: block("blk_one", "thought", "One"),
					incoming: [
						{
							direction: "in",
							edge: { id: "edg_in", fromId: "blk_two", toId: "blk_one", rel: "mentions", note: "" },
							block: block("blk_two", "entity", "Two"),
						},
					],
					outgoing: [
						{
							direction: "out",
							edge: {
								id: "edg_out",
								fromId: "blk_one",
								toId: "blk_three",
								rel: "raises_question",
								note: "",
							},
							block: block("blk_three", "question", "Three"),
						},
					],
					openQuestions: [block("blk_three", "question", "Three")],
				}),
			);
			return;
		}
		response.statusCode = 404;
		response.end(JSON.stringify({ error: "not found" }));
	});
	await new Promise<void>((resolve, reject) => {
		loom.once("error", reject);
		// An ephemeral port, so the fixture never collides with a real Loom on 8788 (development on amp).
		loom.listen(0, "127.0.0.1", () => resolve());
	});
	const address = loom.address();
	assert(address !== null && typeof address === "object");
	process.env.LEMON_LOOM_PORT = String(address.port);
	const environments = await pluginFacet(builtInPlugin("environments"), "server", context);
	const fixture = await pluginFacet(fileURLToPath(new URL("./machine-fixture", import.meta.url)), "server", context);
	k = await kindServer({ name: loomPlugin.name, root: ROOT, server: atlasServer }, AtlasKind, context, [
		environments,
		fixture,
	]);
	machine =
		(await k.things.placesIn(k.pi, context)).find((row) => row.kind === TestMachine.name)?.thing ??
		(await k.things.make(
			{
				kind: TestMachine.name,
				name: "Test Machine",
				workspace: k.pi,
				input: {},
				by: { kind: "plugin", plugin: loomPlugin.name },
			},
			context,
		));
});

afterEach(async () => {
	await k.close();
	loom.closeAllConnections();
	await new Promise<void>((resolve) => loom.close(() => resolve()));
});

it("reads Loom through a Machine the caller may use", async () => {
	const ann = await k.person("Ann");
	const atlas = await k.thingIn(k.pi, "amp", { machine });
	await k.holding(ann, k.pi, atlas, async (ref, ctx) => {
		await until(ref.machine!, (value) => value === machine, within("the Atlas Machine", ctx));
		assert.deepEqual(await ref.health!({}, ctx), { ok: true, service: "loom" });
		const blocks = await ref.search!({ query: "one", limit: 1 }, ctx);
		assert.deepEqual(
			blocks.map((block) => block.id),
			["blk_one"],
		);
		const neighborhood = await ref.neighborhood!({ blockId: "blk_one", depth: 1 }, ctx);
		assert.equal(neighborhood.block.id, "blk_one");
		assert.equal(neighborhood.incoming[0]?.edge.rel, "mentions");
		assert.equal(neighborhood.incoming[0]?.block.id, "blk_two");
		const filtered = await ref.neighborhood!(
			{ blockId: "blk_one", depth: 1, filters: { relation: "mentions", tags: [] } },
			ctx,
		);
		assert.equal(filtered.incoming.length, 1);
		assert.equal(filtered.outgoing.length, 0);
		assert.equal(filtered.openQuestions.length, 0);
	});
});

it("refuses Loom reads when the caller has Read on the Atlas but no Use on its Machine", async () => {
	const ann = await k.person("Ann");
	const atlas = await k.thingIn(k.pi, "amp", { machine });
	await k.role(k.pi, k.pi, { kind: "person", person: ann.person }, "viewer");
	await k.holding(ann, k.pi, atlas, async (ref, ctx) => {
		assert.ok(ref.health !== undefined);
		assert.ok(ref.savedViews !== undefined);
		assert.equal(ref.configure, undefined);
		assert.equal(ref.saveView, undefined);
		assert.equal(ref.deleteView, undefined);
		assert.equal(ref.createBlock, undefined);
		assert.equal(ref.updateBlock, undefined);
		assert.equal(ref.archiveBlock, undefined);
		assert.ok(ref.outlineChildren !== undefined);
		assert.equal(ref.createOutlineChild, undefined);
		assert.equal(ref.splitOutlineChild, undefined);
		assert.equal(ref.moveOutlineChild, undefined);
		assert.equal(ref.reorderOutlineChildren, undefined);
		assert.equal(ref.removeOutlineChild, undefined);
		await refused(ref.health!({}, ctx), "forbidden");
		await refused(ref.outlineChildren!({ parentId: "blk_one" }, ctx), "forbidden");
	});
});

it("saves, normalizes, updates and deletes shared views", async () => {
	const ann = await k.person("Ann");
	const atlas = await k.thingIn(k.pi, "amp", { machine });
	await k.holding(ann, k.pi, atlas, async (ref, ctx) => {
		assert.equal(ref.savedViews!.value.revision, 0);
		assert.equal(ref.savedViews!.value.views.length, 0);
		const { view: first, revision: firstRevision } = await ref.saveView!({ view: viewInput("  Research  ") }, ctx);
		assert.equal(firstRevision, 1);
		assert.equal(first.name, "Research");
		assert.deepEqual(first.filters, {
			query: "one",
			space: "general",
			kind: "thought",
			relation: "mentions",
			tags: ["ai", "people"],
		});
		const { view: second } = await ref.saveView!({ view: viewInput("Second") }, ctx);
		assert.notEqual(second.id, first.id);
		const { view: updated } = await ref.saveView!(
			{
				view: { ...viewInput("Research updated"), id: first.id, depth: 1, cards: [] },
				expectedRevision: 2,
			},
			ctx,
		);
		assert.equal(updated.depth, 1);
		assert.equal(updated.expanded, true);
		assert.equal(ref.savedViews!.value.revision, 3);
		assert.deepEqual(
			ref.savedViews!.value.views.map((view) => view.name),
			["Research updated", "Second"],
		);
		assert.deepEqual(await ref.deleteView!({ id: second.id, expectedRevision: 3 }, ctx), { revision: 4 });
		assert.deepEqual(
			ref.savedViews!.value.views.map((view) => view.id),
			[first.id],
		);
	});
});

it("serializes concurrent saves and refuses duplicate names and card ids", async () => {
	const ann = await k.person("Ann");
	const atlas = await k.thingIn(k.pi, "amp", { machine });
	await k.holding(ann, k.pi, atlas, async (ref, ctx) => {
		const [{ view: first }] = await Promise.all([
			ref.saveView!({ view: viewInput("First") }, ctx),
			ref.saveView!({ view: viewInput("Second") }, ctx),
		]);
		assert.equal(ref.savedViews!.value.revision, 2);
		assert.equal(ref.savedViews!.value.views.length, 2);
		await refused(ref.saveView!({ view: viewInput(" first ") }, ctx), "invalid");
		await refused(
			ref.saveView!({ view: { ...viewInput("Stale"), id: first.id }, expectedRevision: 1 }, ctx),
			"invalid",
		);
		await refused(ref.saveView!({ view: { ...viewInput("Missing revision"), id: first.id } }, ctx), "invalid");
		await refused(ref.deleteView!({ id: first.id, expectedRevision: 1 }, ctx), "invalid");
		const duplicateCards = viewInput("Duplicate cards");
		duplicateCards.cards.push({ ...duplicateCards.cards[0]! });
		await refused(ref.saveView!({ view: duplicateCards }, ctx), "invalid");
		await refused(
			ref.deleteView!(
				{
					id: "01900000-0000-7000-8000-000000000000" as SavedViewId,
					expectedRevision: 2,
				},
				ctx,
			),
			"invalid",
		);
		assert.equal(ref.savedViews!.value.revision, 2);
	});
});

it("keeps saved views and the Machine when the kind reloads", async () => {
	const ann = await k.person("Ann");
	const atlas = await k.thingIn(k.pi, "amp", { machine });
	let id: SavedViewId | undefined;
	await k.holding(ann, k.pi, atlas, async (ref, ctx) => {
		id = (await ref.saveView!({ view: viewInput("Persistent") }, ctx)).view.id;
	});
	await k.reload();
	await k.holding(ann, k.pi, atlas, async (ref, ctx) => {
		await until(ref.machine!, (value) => value === machine, within("the Atlas Machine", ctx));
		assert.equal(ref.savedViews!.value.revision, 1);
		assert.equal(ref.savedViews!.value.views[0]?.id, id);
		assert.equal(ref.savedViews!.value.views[0]?.name, "Persistent");
	});
});

function viewInput(name: string): Static<typeof SavedViewInput> {
	return {
		name,
		blockId: "blk_one",
		filters: {
			query: " one ",
			space: " general ",
			kind: " thought ",
			relation: " mentions ",
			tags: [" ai ", "people", "ai"],
		},
		depth: 2,
		expanded: true,
		cards: [{ blockId: "blk_one", x: 10.5, y: 20, w: 300, h: 240 }],
	};
}

function block(id: string, kind: string, title: string) {
	return { id, kind, space: "general", title, body: `${title} body`, tags: [] };
}

it("exposes V9 outline reads and atomic edits through the configured Machine", async () => {
	const ann = await k.person("Ann");
	const outlineMachine = machine as MachineId;
	const atlas = await k.thingIn(k.pi, "amp", { machine });
	await k.holding(ann, k.pi, atlas, async (ref, ctx) => {
		const resolved = await ref.blocksByIds!({ ids: ["blk_one", "blk_missing"] }, ctx);
		assert.deepEqual(
			resolved.map((block) => block.id),
			["blk_one"],
		);
		const children = await ref.outlineChildren!({ parentId: "blk_one", afterPosition: -1 }, ctx);
		assert.equal(children.parentRevision, 3);
		assert.equal(children.canSplit, undefined);
		await refused(
			ref.splitOutlineChild!(
				{
					machine: "missing" as MachineId,
					parentId: "blk_one",
					blockId: "blk_two",
					structuralEdgeId: "edg_two",
					expectedParentRevision: 3,
					expectedChildRevision: 1,
					expectedUpdatedAt: 1,
					prefix: "left",
					suffix: "right",
				},
				ctx,
			),
			"invalid",
		);
		assert.deepEqual(children.children, []);
		const created = await ref.createOutlineChild!(
			{
				machine: outlineMachine,
				parentId: "blk_one",
				expectedParentRevision: 3,
				placement: { position: "end" },
				block: { kind: "thought", title: "New", body: "New" },
			},
			ctx,
		);
		assert.equal(created.structuralEdge?.position, 0);
		assert.equal(created.parentRevision, 4);
		assert.deepEqual(
			await ref.moveOutlineChild!(
				{
					machine: outlineMachine,
					structuralEdgeId: "edg_new",
					toParentId: "blk_one",
					expected: { childRevision: 1, fromParentRevision: 4, toParentRevision: 4 },
					placement: { position: "start" },
				},
				ctx,
			),
			{ parentRevision: 4 },
		);
		assert.deepEqual(
			await ref.reorderOutlineChildren!(
				{
					machine: outlineMachine,
					parentId: "blk_one",
					expectedParentRevision: 4,
					orderedStructuralEdgeIds: ["edg_new"],
				},
				ctx,
			),
			{ parentRevision: 4 },
		);
		assert.deepEqual(
			await ref.removeOutlineChild!(
				{
					machine: outlineMachine,
					structuralEdgeId: "edg_new",
					expectedChildRevision: 1,
					expectedParentRevision: 4,
				},
				ctx,
			),
			{ parentRevision: 4 },
		);
		await refused(
			ref.createOutlineChild!(
				{
					machine: "missing" as MachineId,
					parentId: "blk_one",
					expectedParentRevision: 4,
					placement: { position: "end" },
					block: { kind: "thought", title: "Wrong machine", body: "Wrong machine" },
				},
				ctx,
			),
			"invalid",
		);
	});
});
