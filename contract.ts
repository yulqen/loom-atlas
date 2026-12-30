// Wire shapes for Loom Atlas. These are data only: every facet can import them.
import {
	arr,
	type Brand,
	bool,
	editor,
	type IdOf,
	int,
	lit,
	method,
	num,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { MAX_CARD_H, MAX_CARD_W, MIN_CARD_H, MIN_CARD_W } from "./card-geometry.ts";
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

/** Versions 1 to 5 answered blocks without a question's status. */
const BlockSummaryV1 = obj(BlockFields);
export const QUESTION_STATUSES = ["open", "answered"] as const;
const questionStatus = oneOf(...QUESTION_STATUSES);
export const BlockSummary = obj({ ...BlockFields, status: opt(questionStatus) });

const SearchFilterFields = {
	query: opt(str({ min: 1, max: 200 })),
	space: opt(str({ min: 1, max: 200 })),
	kind: opt(str({ min: 1, max: 100 })),
};
export const AtlasTags = arr(str({ min: 1, max: 51, pattern: "^\\s*#?[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}\\s*$" }), {
	max: 20,
});

/** Stored/read filters keep their original schema so existing saved views never need a data-rewriting migration. */
export const AtlasFilters = obj({
	...SearchFilterFields,
	tags: arr(str({ min: 1, max: 100 }), { max: 20 }),
	relation: opt(str({ min: 1, max: 100 })),
});

/** New inputs are canonical Loom tags; normalization trims case/whitespace/# before these values are stored. */
export const AtlasFilterInput = obj({
	...SearchFilterFields,
	tags: AtlasTags,
	relation: opt(str({ min: 1, max: 100 })),
});

/** Version 1's search arguments, kept so its contract fingerprint and older holders stay unchanged. */
const BlockQueryV1 = obj({
	query: opt(str({ min: 1, max: 200 })),
	space: opt(str({ min: 1, max: 200 })),
	limit: opt(int({ min: 1, max: 200 })),
});

/** Loom applies kind and all tags before LIMIT; relation belongs to neighborhood filters. */
const blockQueryFields = {
	...SearchFilterFields,
	tags: opt(AtlasTags),
	limit: opt(int({ min: 1, max: 200 })),
};
const BlockQueryV2 = obj(blockQueryFields);
/** `status` keeps only questions that are open, or answered. */
export const BlockQuery = obj({ ...blockQueryFields, status: opt(questionStatus) });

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

/** The same two as versions 1 to 5 answered them. */
const NeighborSummaryV1 = obj({
	edge: EdgeSummary,
	direction: oneOf("in", "out"),
	block: BlockSummaryV1,
});

const NeighborhoodResultV1 = obj({
	block: BlockSummaryV1,
	incoming: arr(NeighborSummaryV1),
	outgoing: arr(NeighborSummaryV1),
	openQuestions: arr(BlockSummaryV1),
	secondHop: arr(BlockSummaryV1),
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
const NeighborhoodArgsV1 = obj({
	blockId: str({ min: 1, max: 200 }),
	depth: opt(union([lit(1), lit(2)])),
});
export const NeighborhoodArgs = obj({
	blockId: str({ min: 1, max: 200 }),
	depth: opt(union([lit(1), lit(2)])),
	filters: opt(AtlasFilterInput),
});
export const StoredMachine = union([MachineId, lit("")]);

export type SavedViewId = Brand<string, "lemon.loom.saved-view">;
export const SavedViewId = str<SavedViewId>({ min: 1, max: 100 });

/** Only geometry is stored: block content always comes afresh from Loom. */
export const SavedCard = obj({
	blockId: str({ min: 1, max: 200 }),
	x: num(),
	y: num(),
	w: num({ min: MIN_CARD_W, max: MAX_CARD_W }),
	h: num({ min: MIN_CARD_H, max: MAX_CARD_H }),
});

const SavedViewFields = {
	name: str({ min: 1, max: 80 }),
	blockId: opt(str({ min: 1, max: 200 })),
	depth: union([lit(1), lit(2)]),
	expanded: bool(),
	cards: arr(SavedCard, { max: 500 }),
};

export const SavedView = obj({ id: SavedViewId, ...SavedViewFields, filters: AtlasFilters });
export const SavedViewInput = obj({ id: opt(SavedViewId), ...SavedViewFields, filters: AtlasFilterInput });
export const SavedViewsState = obj({
	revision: int({ min: 0 }),
	views: arr(SavedView, { max: 50 }),
});
export const SaveViewArgs = obj({ view: SavedViewInput, expectedRevision: opt(int({ min: 0 })) });
export const SaveViewResult = obj({ view: SavedView, revision: int({ min: 0 }) });
export const DeleteViewArgs = obj({ id: SavedViewId, expectedRevision: int({ min: 0 }) });
export const RevisionResult = obj({ revision: int({ min: 0 }) });

const AtlasKindV1 = loomPlugin.thing("atlas", {
	version: 1,
	make: { atLeast: editor },
	input: AtlasInput,
	state: { machine: StoredMachine },
	methods: {
		health: method(obj({}), HealthResult),
		search: method(BlockQueryV1, arr(BlockSummaryV1)),
		neighborhood: method(NeighborhoodArgsV1, NeighborhoodResultV1),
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

/** Version 2 adds filtered search and shared saved views without changing any version-1 member's meaning. */
const AtlasKindV2 = AtlasKindV1.evolve((e) =>
	e
		.args("search", BlockQueryV2)
		.args("neighborhood", NeighborhoodArgs)
		.addState("savedViews", SavedViewsState)
		.addMethod("saveView", SaveViewArgs, SaveViewResult)
		.addMethod("deleteView", DeleteViewArgs, RevisionResult)
		.changeTick("read", {
			gives: ["machine", "health", "search", "neighborhood", "savedViews"],
		})
		.changeTick("edit", { gives: ["read", "configure", "saveView", "deleteView"] }),
);

export const BLOCK_KINDS = [
	"thought",
	"task",
	"quote",
	"question",
	"entity",
	"frame",
	"snippet",
	"line",
	"scene",
	"brief",
	"draft",
	"media",
	"audit",
] as const;
const blockId = str({ min: 1, max: 200, pattern: "^[a-zA-Z0-9_-]+$" });
const content = {
	machine: MachineId,
	kind: oneOf(...BLOCK_KINDS),
	title: str(),
	body: str(),
	tags: AtlasTags,
};
export const CreateBlock = obj({
	...content,
	space: str({ max: 200 }),
	links: arr(obj({ toId: blockId, rel: str({ pattern: "^[a-z][a-z0-9_]{0,39}$" }) }), { max: 50 }),
});
const existing = { machine: MachineId, blockId, expectedUpdatedAt: int({ min: 0 }) };
const UpdateBlockV3 = obj({ ...content, ...existing });
/** `status` opens or closes a question; left out, it stays as it is. */
const UpdateBlockV6 = obj({ ...content, ...existing, status: opt(questionStatus) });
/** `space` moves the block; left out, it stays where it is. */
export const UpdateBlock = obj({ ...content, ...existing, status: opt(questionStatus), space: opt(str({ max: 200 })) });
export const ArchiveBlock = obj({ ...existing, archived: bool() });
const AtlasKindV3 = AtlasKindV2.evolve((e) =>
	e
		.addMethod("createBlock", CreateBlock, BlockSummaryV1)
		.addMethod("updateBlock", UpdateBlockV3, BlockSummaryV1)
		.addMethod("archiveBlock", ArchiveBlock, BlockSummaryV1)
		.changeTick("edit", {
			gives: ["read", "configure", "saveView", "deleteView", "createBlock", "updateBlock", "archiveBlock"],
		}),
);

const AtlasKindV4 = AtlasKindV3.evolve((e) =>
	e
		.addMethod("relations", obj({}), arr(str()))
		.changeTick("read", { gives: ["machine", "health", "search", "neighborhood", "savedViews", "relations"] }),
);

const link = { fromId: blockId, toId: blockId, rel: str({ pattern: "^[a-z][a-z0-9_]{0,39}$" }) };
/** `edge` is the link to replace or remove, `link` the one to have instead: give either or both. */
export const EditLink = obj({
	machine: MachineId,
	edge: opt(obj({ id: str({ min: 1, max: 200 }), fromId: blockId, toId: blockId, rel: str({ min: 1, max: 100 }) })),
	link: opt(obj(link)),
});

const AtlasKindV5 = AtlasKindV4.evolve((e) =>
	e.addMethod("editLink", EditLink, obj({})).changeTick("edit", {
		gives: ["read", "configure", "saveView", "deleteView", "createBlock", "updateBlock", "archiveBlock", "editLink"],
	}),
);

/** Version 6 carries a question's open or answered status, and can filter by it and change it. */
const AtlasKindV6 = AtlasKindV5.evolve((e) =>
	e
		.args("search", BlockQuery)
		.result("search", arr(BlockSummary))
		.result("neighborhood", NeighborhoodResult)
		.result("createBlock", BlockSummary)
		.args("updateBlock", UpdateBlockV6)
		.result("updateBlock", BlockSummary)
		.result("archiveBlock", BlockSummary),
);

export const FacetsResult = obj({ spaces: arr(str()), tags: arr(str()) });

/** Version 7 lists the spaces and tags in Loom, for the filters to offer. */
const AtlasKindV7 = AtlasKindV6.evolve((e) =>
	e.addMethod("facets", obj({}), FacetsResult).changeTick("read", {
		gives: ["machine", "health", "search", "neighborhood", "savedViews", "relations", "facets"],
	}),
);

/** Version 8 lets an edit move a block to another space. */
export const AtlasKind = AtlasKindV7.evolve((e) => e.args("updateBlock", UpdateBlock));

export type AtlasId = IdOf<typeof AtlasKind>;
export const AtlasId = str<AtlasId>();
