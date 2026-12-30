// Node-only mock Loom for focus-view.test.tsx. The page bundle turns these exports into calls into the test process.
import { createServer, type Server } from "node:http";

let loom: Server | undefined;

export async function startLoom(): Promise<void> {
	let created: (ReturnType<typeof block> & { archived: boolean }) | undefined;
	let links: { toId: string; rel: string }[] = [];
	loom = createServer(async (request, response) => {
		const url = new URL(request.url ?? "/", "http://127.0.0.1:8788");
		response.setHeader("content-type", "application/json");
		if (request.method === "POST" && url.pathname === "/api/blocks") {
			let body = "";
			for await (const chunk of request) body += chunk;
			const input = JSON.parse(body);
			created = {
				...block("blk_new", input.kind, input.title),
				body: input.body,
				tags: input.tags,
				archived: false,
			};
			links = input.links;
			response.end(JSON.stringify(created));
			return;
		}
		if (created && url.pathname === "/api/blocks/blk_new") {
			if (request.method === "PATCH") {
				let body = "";
				for await (const chunk of request) body += chunk;
				const patch = JSON.parse(body);
				created = {
					...created,
					...patch,
					updatedAt: created.updatedAt + 1,
					tags: [...created.tags, ...(patch.addTags ?? [])].filter((tag) => !patch.removeTags?.includes(tag)),
				};
			}
			response.end(JSON.stringify(created));
			return;
		}
		if (created && url.pathname === "/api/blocks/blk_new/neighborhood") {
			response.end(
				JSON.stringify({
					block: created,
					incoming: [],
					outgoing: links.map((link) => neighbor(link.toId, "thought", link.toId, "out", link.rel)),
					openQuestions: [],
				}),
			);
			return;
		}
		if (url.pathname === "/api/facets") {
			response.end(
				JSON.stringify({ spaces: ["general"], tags: ["ai", "focus", "people"], kinds: ["thought"], rels: [] }),
			);
			return;
		}
		if (url.pathname === "/api/stats") {
			response.end(JSON.stringify({ edgesByRel: { related_to: 4, builds_on: 9, mentions: 22, about: 2 } }));
			return;
		}
		if (url.pathname === "/api/health") {
			response.end(JSON.stringify({ ok: true, service: "loom", dbPath: "/test/loom.sqlite" }));
			return;
		}
		if (url.pathname === "/api/blocks") {
			const query = (url.searchParams.get("q") ?? "").toLowerCase();
			const space = url.searchParams.get("space");
			const kind = url.searchParams.get("kinds")?.toLowerCase();
			const tags = (url.searchParams.get("tags") ?? "")
				.split(",")
				.map((tag) => tag.trim().replace(/^#/, "").toLowerCase())
				.filter((tag) => tag !== "");
			const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 20));
			const blocks = [
				...(created && !created.archived ? [created] : []),
				block("blk_one", "thought", "One"),
				block("blk_two", "entity", "Two"),
				block("blk_three", "question", "Open question"),
			]
				.filter(
					(candidate) =>
						(space === null || candidate.space === space) &&
						(kind === undefined || candidate.kind === kind) &&
						tags.every((tag) => candidate.tags.includes(tag)) &&
						(query === "" ||
							`${candidate.title} ${candidate.body} ${candidate.tags.join(" ")}`.toLowerCase().includes(query)),
				)
				.slice(0, limit);
			response.end(JSON.stringify(blocks));
			return;
		}
		if (url.pathname === "/api/blocks/blk_one/neighborhood") {
			response.end(
				JSON.stringify({
					block: block("blk_one", "thought", "One"),
					incoming: [
						neighbor(
							"blk_two",
							"entity",
							"Arthur Mensch interview — Mistral's direction of travel",
							"in",
							"mentions",
						),
					],
					outgoing: [neighbor("blk_three", "question", "Open question", "out", "raises_question")],
					openQuestions: [block("blk_three", "question", "Open question")],
					...(url.searchParams.get("depth") === "2"
						? {
								secondHop: [block("blk_four", "thought", "Four")],
								secondEdges: [
									{
										id: "edge-second-about",
										fromId: "blk_one",
										toId: "blk_four",
										rel: "about",
										note: "",
									},
									{
										id: "edge-second-mentions",
										fromId: "blk_two",
										toId: "blk_four",
										rel: "mentions",
										note: "",
									},
								],
							}
						: {}),
				}),
			);
			return;
		}
		if (url.pathname === "/api/blocks/blk_two/neighborhood") {
			response.end(
				JSON.stringify({
					block: block("blk_two", "entity", "Two"),
					incoming: [],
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
		loom!.once("error", reject);
		// An ephemeral port, so the fixture never collides with a real Loom on 8788 (development on amp).
		loom!.listen(0, "127.0.0.1", () => resolve());
	});
	const address = loom!.address();
	if (address === null || typeof address === "string") throw new Error("fixture Loom has no port");
	process.env.LEMON_LOOM_PORT = String(address.port);
}

export async function stopLoom(): Promise<void> {
	const running = loom;
	loom = undefined;
	if (running === undefined) return;
	running.closeAllConnections();
	await new Promise<void>((resolve) => running.close(() => resolve()));
}

function block(id: string, kind: string, title: string) {
	return {
		id,
		kind,
		space: "general",
		title,
		body: `${title} body`,
		tags: id === "blk_one" ? ["ai", "focus"] : id === "blk_two" ? ["ai", "people"] : ["ai"],
		createdAt: 0,
		updatedAt: 86_400_000,
		lastTouchedAt: 172_800_000,
	};
}

function neighbor(id: string, kind: string, title: string, direction: "in" | "out", rel: string) {
	return {
		direction,
		edge: {
			id: `edge-${id}`,
			fromId: direction === "in" ? id : "blk_one",
			toId: direction === "in" ? "blk_one" : id,
			rel,
			note: "",
		},
		block: block(id, kind, title),
	};
}
