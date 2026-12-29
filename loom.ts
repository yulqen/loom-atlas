// A minimal read-only Loom client. The fetch supplied by the server leaves from the selected Pi Roam Machine, so
// loopback here means loopback on that Machine, not on the machine running Pi's server. The port comes from the
// server's own environment (LEMON_LOOM_PORT, default 8788), never from a caller: development and tests point it at
// another Loom without weakening the fixed-loopback rule.
import { arr, bool, checkValue, int, obj, oneOf, opt, type Schema, type Static, str } from "@earendil-works/pi-roam/v1";
import type { MachineFetch } from "@earendil-works/pi-roam/v1/environments";
import type {
	BlockQuery,
	BlockSummary,
	EdgeSummary,
	EventsResult,
	HealthResult,
	NeighborhoodResult,
	NeighborSummary,
} from "./contract.ts";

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
