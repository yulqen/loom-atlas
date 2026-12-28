// Wire shapes for Loom Atlas. These are data only: every facet can import them.
import {
	arr,
	bool,
	editor,
	type IdOf,
	int,
	lit,
	method,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { messages } from "./messages.ts";
import { loomPlugin } from "./plugin.ts";

export const HealthResult = obj({
	ok: bool(),
	service: str(),
});

const BlockFields = {
	id: str(),
	kind: str(),
	space: str(),
	title: str(),
	body: str(),
	tags: arr(str()),
	createdAt: opt(int({ min: 0 })),
	updatedAt: opt(int({ min: 0 })),
	lastTouchedAt: opt(int({ min: 0 })),
};

export const BlockSummary = obj(BlockFields);

export const BlockQuery = obj({
	query: opt(str({ min: 1, max: 200 })),
	space: opt(str({ min: 1, max: 200 })),
	limit: opt(int({ min: 1, max: 200 })),
});

export const EdgeSummary = obj({
	id: str(),
	fromId: str(),
	toId: str(),
	rel: str(),
	note: str(),
});

export const NeighborSummary = obj({
	edge: EdgeSummary,
	direction: oneOf("in", "out"),
	block: BlockSummary,
});

export const NeighborhoodResult = obj({
	block: BlockSummary,
	incoming: arr(NeighborSummary),
	outgoing: arr(NeighborSummary),
	openQuestions: arr(BlockSummary),
	secondHop: arr(BlockSummary),
	secondEdges: arr(EdgeSummary),
});

export const EventsResult = obj({
	connected: bool(),
	contentType: str(),
	outcome: oneOf("data", "ended", "no-body", "timeout-after-headers", "timeout-before-headers"),
	bytes: int({ min: 0 }),
});

export const AtlasView = loomPlugin.view("focus");
export const AtlasInput = obj({ machine: MachineId });
export type AtlasInput = Static<typeof AtlasInput>;
export const NeighborhoodArgs = obj({
	blockId: str({ min: 1, max: 200 }),
	depth: opt(union([lit(1), lit(2)])),
});
export const StoredMachine = union([MachineId, lit("")]);

/** An Atlas: a read-only Loom graph workspace tied to one Pi Roam Machine. */
export const AtlasKind = loomPlugin.thing("atlas", {
	version: 1,
	make: { atLeast: editor },
	input: AtlasInput,
	state: { machine: StoredMachine },
	methods: {
		health: method(obj({}), HealthResult),
		search: method(BlockQuery, arr(BlockSummary)),
		neighborhood: method(NeighborhoodArgs, NeighborhoodResult),
		configure: method(obj({ machine: MachineId }), MachineId),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["machine", "health", "search", "neighborhood"],
			atLeast: viewer,
		},
		edit: { label: messages.message("tickEdit"), gives: ["read", "configure"], atLeast: editor },
	},
});

export type AtlasId = IdOf<typeof AtlasKind>;
export const AtlasId = str<AtlasId>();
