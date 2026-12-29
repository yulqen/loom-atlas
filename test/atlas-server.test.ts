import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import {
	builtInPlugin,
	type KindServer,
	kindServer,
	pluginFacet,
	refused,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { AtlasKind } from "../contract.ts";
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
					outgoing: [],
					openQuestions: [],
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
	});
});

it("refuses Loom reads when the caller has Read on the Atlas but no Use on its Machine", async () => {
	const ann = await k.person("Ann");
	const atlas = await k.thingIn(k.pi, "amp", { machine });
	await k.role(k.pi, k.pi, { kind: "person", person: ann.person }, "viewer");
	await k.holding(ann, k.pi, atlas, async (ref, ctx) => {
		assert.ok(ref.health !== undefined);
		assert.equal(ref.configure, undefined);
		await refused(ref.health!({}, ctx), "forbidden");
	});
});

function block(id: string, kind: string, title: string) {
	return { id, kind, space: "general", title, body: `${title} body`, tags: [] };
}
