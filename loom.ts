// A minimal Loom client. The fetch supplied by the server leaves from the selected Pi Roam Machine, so
// loopback here means loopback on that Machine, not on the machine running Pi's server. The port comes from the
// server's own environment (LEMON_LOOM_PORT, default 8788), never from a caller: development and tests point it at
// another Loom without weakening the fixed-loopback rule.
import {
	arr,
	bool,
	checkValue,
	int,
	invalid,
	obj,
	oneOf,
	opt,
	type Schema,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import type { MachineFetch } from "@earendil-works/pi-roam/v1/environments";
import type {
	ArchiveBlock,
	BlockQuery,
	BlockSummary,
	CreateBlock,
	EdgeSummary,
	EventsResult,
	HealthResult,
	NeighborhoodResult,
	NeighborSummary,
	UpdateBlock,
} from "./contract.ts";
import { normalizeFilters } from "./filters.ts";

// Read per call, so a test process can point the client at its fixture Loom after binding it.
function loomBase(): string {
	return `http://127.0.0.1:${process.env.LEMON_LOOM_PORT ?? "8788"}`;
}
const REQUEST_MS = 10_000;

/** Loom may add fields: the wire schemas check what Atlas reads and allow the rest. */
function open<T>(schema: Schema<T>): Schema<T> {
	return { ...schema, additionalProperties: true } as Schema<T>;
}

const WireHealth = open(
	obj({
		ok: bool(),
		service: str(),
	}),
);

const WireBlock = open(
	obj({
		id: str(),
		archived: opt(bool()),
		kind: str(),
		space: str(),
		title: str(),
		body: str(),
		tags: arr(str()),
		createdAt: opt(int({ min: 0 })),
		updatedAt: opt(int({ min: 0 })),
		lastTouchedAt: opt(int({ min: 0 })),
	}),
);

const WireEdge = open(
	obj({
		id: str(),
		fromId: str(),
		toId: str(),
		rel: str(),
		note: str(),
	}),
);

const WireNeighbor = open(
	obj({
		edge: WireEdge,
		direction: oneOf("in", "out"),
		block: WireBlock,
	}),
);

const WireNeighborhood = open(
	obj({
		block: WireBlock,
		incoming: arr(WireNeighbor),
		outgoing: arr(WireNeighbor),
		openQuestions: arr(WireBlock),
		secondHop: opt(arr(WireBlock)),
		secondEdges: opt(arr(WireEdge)),
	}),
);

export async function loomHealth(fetcher: MachineFetch, signal?: AbortSignal): Promise<Static<typeof HealthResult>> {
	const response = await fetcher(new URL("/api/health", loomBase()), { signal: requestSignal(signal) });
	const wire = await readJson(response, WireHealth);
	return { ok: wire.ok, service: wire.service };
}

/** Loom groups all edges in stats, independent of the search limit and current filters. */
export async function loomRelations(fetcher: MachineFetch, signal?: AbortSignal): Promise<string[]> {
	const response = await fetcher(new URL("/api/stats?includeArchived=true", loomBase()), {
		signal: requestSignal(signal),
	});
	const stats = await readJson(response, open(obj({ edgesByRel: open(obj({})) })));
	return Object.keys(stats.edgesByRel)
		.filter((rel) => /^[a-z][a-z0-9_]{0,39}$/.test(rel))
		.sort();
}

export async function loomBlocks(
	fetcher: MachineFetch,
	query: Static<typeof BlockQuery>,
	signal?: AbortSignal,
): Promise<Static<typeof BlockSummary>[]> {
	const url = new URL("/api/blocks", loomBase());
	if (query.query !== undefined) url.searchParams.set("q", query.query);
	if (query.space !== undefined) url.searchParams.set("space", query.space);
	if (query.kind !== undefined) url.searchParams.set("kinds", query.kind);
	if ((query.tags?.length ?? 0) > 0) url.searchParams.set("tags", query.tags!.join(","));
	// Loom applies every search filter before LIMIT. In particular, space includes descendant spaces and tags are
	// all-required, so Atlas must not post-filter these results with different semantics.
	url.searchParams.set("limit", String(query.limit ?? 20));
	const response = await fetcher(url, { signal: requestSignal(signal) });
	const wire = await readJson(response, arr(WireBlock));
	return wire.map(blockOf);
}

export async function loomNeighborhood(
	fetcher: MachineFetch,
	blockId: string,
	depth: 1 | 2,
	signal?: AbortSignal,
): Promise<Static<typeof NeighborhoodResult>> {
	const url = new URL(`/api/blocks/${encodeURIComponent(blockId)}/neighborhood`, loomBase());
	url.searchParams.set("depth", String(depth));
	const response = await fetcher(url, { signal: requestSignal(signal) });
	const wire = await readJson(response, WireNeighborhood);
	if (wire.block.archived)
		throw invalid("args", "This block is archived.", {
			message: "This block is archived. Return to search to open another block.",
		});
	return {
		block: blockOf(wire.block),
		incoming: wire.incoming.map(neighborOf),
		outgoing: wire.outgoing.map(neighborOf),
		openQuestions: wire.openQuestions.map(blockOf),
		secondHop: wire.secondHop?.map(blockOf) ?? [],
		secondEdges: wire.secondEdges?.map(edgeOf) ?? [],
	};
}

function blockOf(block: Static<typeof WireBlock>): Static<typeof BlockSummary> {
	return {
		id: block.id,
		kind: block.kind,
		space: block.space,
		title: block.title,
		body: block.body,
		tags: block.tags,
		...(block.createdAt === undefined ? {} : { createdAt: block.createdAt }),
		...(block.updatedAt === undefined ? {} : { updatedAt: block.updatedAt }),
		...(block.lastTouchedAt === undefined ? {} : { lastTouchedAt: block.lastTouchedAt }),
	};
}

function edgeOf(edge: Static<typeof WireEdge>): Static<typeof EdgeSummary> {
	return { id: edge.id, fromId: edge.fromId, toId: edge.toId, rel: edge.rel, note: edge.note };
}

function neighborOf(neighbor: Static<typeof WireNeighbor>): Static<typeof NeighborSummary> {
	return { edge: edgeOf(neighbor.edge), direction: neighbor.direction, block: blockOf(neighbor.block) };
}

/**
 * Opens Loom's SSE stream and reads at most its first chunk. No graph mutation is needed: if no event arrives, the
 * timeout distinguishes headers that streamed immediately from a fetch that buffered the response before resolving.
 */
export async function probeLoomEvents(
	fetcher: MachineFetch,
	timeoutMs: number,
	signal?: AbortSignal,
): Promise<Static<typeof EventsResult>> {
	const timeout = AbortSignal.timeout(timeoutMs);
	const combined = signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
	let response: Response | undefined;
	let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
	try {
		response = await fetcher(new URL("/api/events", loomBase()), {
			headers: { Accept: "text/event-stream" },
			signal: combined,
		});
		if (!response.ok) throw new Error(`Loom events returned HTTP ${response.status}`);
		const contentType = response.headers.get("content-type") ?? "";
		if (response.body === null) return { connected: true, contentType, outcome: "no-body", bytes: 0 };
		reader = response.body.getReader();
		try {
			const first = await readChunk(reader, combined);
			return {
				connected: true,
				contentType,
				outcome: first.done ? "ended" : "data",
				bytes: first.value?.byteLength ?? 0,
			};
		} catch (error) {
			if (timeout.aborted && !signal?.aborted) {
				return { connected: true, contentType, outcome: "timeout-after-headers", bytes: 0 };
			}
			throw error;
		}
	} catch (error) {
		if (timeout.aborted && !signal?.aborted) {
			return {
				connected: false,
				contentType: "",
				outcome: "timeout-before-headers",
				bytes: 0,
			};
		}
		throw error;
	} finally {
		await reader?.cancel().catch(() => undefined);
	}
}

function requestSignal(signal: AbortSignal | undefined): AbortSignal {
	const timeout = AbortSignal.timeout(REQUEST_MS);
	return signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
}

/** A body implementation must reject a read on abort; racing also covers simple bodies and test streams. */
async function readChunk(
	reader: ReadableStreamDefaultReader<Uint8Array>,
	signal: AbortSignal,
): Promise<ReadableStreamReadResult<Uint8Array>> {
	signal.throwIfAborted();
	let onAbort: (() => void) | undefined;
	const aborted = new Promise<never>((_resolve, reject) => {
		onAbort = () => reject(signal.reason);
		signal.addEventListener("abort", onAbort, { once: true });
	});
	try {
		return await Promise.race([reader.read(), aborted]);
	} finally {
		if (onAbort !== undefined) signal.removeEventListener("abort", onAbort);
	}
}

async function readJson<T>(response: Response, schema: Schema<T>): Promise<T> {
	if (!response.ok) {
		const body = (await response.text()).slice(0, 300);
		throw new Error(`Loom returned HTTP ${response.status}${body === "" ? "" : `: ${body}`}`);
	}
	const value: unknown = await response.json();
	const problem = checkValue(schema, value);
	if (problem !== undefined) throw new Error(`Loom returned an unexpected response: ${problem}`);
	// checkValue validated the wire input against this schema.
	return value as T;
}

export async function writeBlock(
	fetcher: MachineFetch,
	input: Static<typeof CreateBlock | typeof UpdateBlock | typeof ArchiveBlock>,
	signal?: AbortSignal,
): Promise<Static<typeof BlockSummary>> {
	const creating = !("blockId" in input);
	const url = new URL(creating ? "/api/blocks" : `/api/blocks/${encodeURIComponent(input.blockId)}`, loomBase());
	let payload: object;
	if ("title" in input && !input.title.trim() && !input.body.trim())
		throw invalid("args", "A block needs a title or content.");
	if (creating) {
		const { title, body, kind, space, links } = input;
		// Loom writes links in the same transaction as the new block.
		payload = { title, body, kind, space, links, tags: normalizeFilters(input).tags };
	} else {
		// Loom has no conditional PATCH. Check freshness immediately before sending the tag delta.
		const before = await readJson(await fetcher(url, { signal: requestSignal(signal) }), WireBlock);
		if (
			before.id !== input.blockId ||
			before.updatedAt !== input.expectedUpdatedAt ||
			!!before.archived !== ("archived" in input && !input.archived)
		) {
			const message = "This block changed in Loom. Reopen it before making changes.";
			throw invalid("args", message, { message });
		}
		if ("archived" in input) payload = { archived: input.archived };
		else {
			const { title, body, kind } = input;
			const tags = normalizeFilters(input).tags;
			payload = {
				title,
				body,
				kind,
				addTags: tags.filter((tag) => !before.tags.includes(tag)),
				removeTags: before.tags.filter((tag) => !tags.includes(tag)),
			};
		}
	}
	const response = await fetcher(url, {
		method: creating ? "POST" : "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(payload),
		signal: requestSignal(signal),
	});
	return blockOf(await readJson(response, WireBlock));
}
