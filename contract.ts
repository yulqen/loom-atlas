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
	map as schemaMap,
	str,
	union,
	unknown,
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
export const AtlasOutlineView = loomPlugin.view("outline");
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
const AtlasKindV8 = AtlasKindV7.evolve((e) => e.args("updateBlock", UpdateBlock));

export const OutlineEdgeSummary = obj({
	id: str(),
	fromId: str(),
	toId: str(),
	rel: str(),
	note: str(),
	position: opt(int({ min: 0 })),
});

export const OutlineChildSummary = obj({
	block: BlockSummary,
	structuralEdge: OutlineEdgeSummary,
	overlays: arr(OutlineEdgeSummary),
	childRevision: int({ min: 0 }),
	hasChildren: bool(),
});

const outlineChildrenFields = {
	parent: BlockSummary,
	parentRevision: int({ min: 0 }),
	children: arr(OutlineChildSummary),
	nextCursor: opt(obj({ afterPosition: int({ min: 0 }), afterEdgeId: str({ min: 1, max: 200 }) })),
};
const OutlineChildrenV9 = obj(outlineChildrenFields);
const OutlineChildrenV12 = obj({ ...outlineChildrenFields, canSplit: opt(bool()) });
export const OutlineChildrenResult = obj({ ...outlineChildrenFields, canSplit: opt(bool()), canMerge: opt(bool()) });

export const OutlinePlacement = obj({
	position: opt(oneOf("start", "end")),
	afterEdgeId: opt(str({ min: 1, max: 200 })),
});

export const OutlineOverlayInput = obj({
	rel: str({ pattern: "^[a-z][a-z0-9_]{0,39}$" }),
	direction: opt(oneOf("child_to_parent", "parent_to_child")),
	note: opt(str()),
});

const outlineBlockFields = {
	kind: oneOf(...BLOCK_KINDS),
	title: opt(str()),
	body: str(),
	props: opt(schemaMap(unknown())),
	tags: opt(AtlasTags),
	sourceAgent: opt(str({ max: 100 })),
	sourceThread: opt(str({ max: 200 })),
	pinned: opt(bool()),
};
const OutlineBlockInputV9 = obj(outlineBlockFields);
export const OutlineBlockInput = obj({
	...outlineBlockFields,
	links: opt(arr(obj({ toId: blockId, rel: str({ pattern: "^[a-z][a-z0-9_]{0,39}$" }) }), { max: 50 })),
});

export const OutlineChildrenArgs = obj({
	parentId: blockId,
	limit: opt(int({ min: 1, max: 200 })),
	afterPosition: opt(int({ min: -1 })),
	afterEdgeId: opt(str({ min: 1, max: 200 })),
});

const createOutlineChildFields = {
	machine: MachineId,
	parentId: blockId,
	expectedParentRevision: int({ min: 0 }),
	placement: OutlinePlacement,
	space: opt(str({ max: 200 })),
	overlays: opt(arr(OutlineOverlayInput, { max: 50 })),
};
const CreateOutlineChildArgsV9 = obj({ ...createOutlineChildFields, block: OutlineBlockInputV9 });
export const CreateOutlineChildArgs = obj({ ...createOutlineChildFields, block: OutlineBlockInput });

export const MoveOutlineChildArgs = obj({
	machine: MachineId,
	structuralEdgeId: str({ min: 1, max: 200 }),
	toParentId: blockId,
	expected: obj({
		childRevision: int({ min: 0 }),
		fromParentRevision: int({ min: 0 }),
		toParentRevision: int({ min: 0 }),
	}),
	placement: OutlinePlacement,
});

export const ReorderOutlineChildrenArgs = obj({
	machine: MachineId,
	parentId: blockId,
	expectedParentRevision: int({ min: 0 }),
	orderedStructuralEdgeIds: arr(str({ min: 1, max: 200 }), { max: 200 }),
});

export const RemoveOutlineChildArgs = obj({
	machine: MachineId,
	structuralEdgeId: str({ min: 1, max: 200 }),
	expectedChildRevision: int({ min: 0 }),
	expectedParentRevision: int({ min: 0 }),
});

export const OutlineMutationResult = obj({
	structuralEdge: opt(OutlineEdgeSummary),
	childRevision: opt(int({ min: 0 })),
	parentRevision: opt(int({ min: 0 })),
	fromParentRevision: opt(int({ min: 0 })),
	toParentRevision: opt(int({ min: 0 })),
});

export const AssociateInlineArgs = obj({
	machine: MachineId,
	blockId: blockId,
	targetId: blockId,
	rel: str({ pattern: "^[a-z][a-z0-9_]{0,39}$" }),
	direction: opt(oneOf("outgoing", "incoming")),
	body: str(),
	expectedUpdatedAt: int({ min: 0 }),
});

export const AssociationResult = obj({
	block: BlockSummary,
	edge: OutlineEdgeSummary,
});

export const BlocksByIdsArgs = obj({
	ids: arr(blockId, { max: 200 }),
});

/** Version 9 adds lazy outline reads and atomic structural mutations without changing V1–V8 results. */
const AtlasKindV9 = AtlasKindV8.evolve((e) =>
	e
		.addMethod("outlineChildren", OutlineChildrenArgs, OutlineChildrenV9)
		.addMethod("createOutlineChild", CreateOutlineChildArgsV9, OutlineMutationResult)
		.addMethod("moveOutlineChild", MoveOutlineChildArgs, OutlineMutationResult)
		.addMethod("reorderOutlineChildren", ReorderOutlineChildrenArgs, OutlineMutationResult)
		.addMethod("removeOutlineChild", RemoveOutlineChildArgs, OutlineMutationResult)
		.changeTick("read", {
			gives: ["machine", "health", "search", "neighborhood", "savedViews", "relations", "facets", "outlineChildren"],
		})
		.changeTick("edit", {
			gives: [
				"read",
				"configure",
				"saveView",
				"deleteView",
				"createBlock",
				"updateBlock",
				"archiveBlock",
				"editLink",
				"createOutlineChild",
				"moveOutlineChild",
				"reorderOutlineChildren",
				"removeOutlineChild",
			],
		}),
);

/** Version 10 adds atomic body-plus-association writes for existing blocks. */
const AtlasKindV10 = AtlasKindV9.evolve((e) =>
	e.addMethod("associateInlineLink", AssociateInlineArgs, AssociationResult).changeTick("edit", {
		gives: [
			"read",
			"configure",
			"saveView",
			"deleteView",
			"createBlock",
			"updateBlock",
			"archiveBlock",
			"editLink",
			"createOutlineChild",
			"moveOutlineChild",
			"reorderOutlineChildren",
			"removeOutlineChild",
			"associateInlineLink",
		],
	}),
);

/** Version 11 resolves current titles for inline-link targets without widening V10 mutation shapes. */
const AtlasKindV11 = AtlasKindV10.evolve((e) =>
	e.addMethod("blocksByIds", BlocksByIdsArgs, arr(BlockSummary)).changeTick("read", {
		gives: [
			"machine",
			"health",
			"search",
			"neighborhood",
			"savedViews",
			"relations",
			"facets",
			"outlineChildren",
			"blocksByIds",
		],
	}),
);

const splitOutlineFields = {
	machine: MachineId,
	parentId: blockId,
	blockId,
	structuralEdgeId: blockId,
	expectedParentRevision: int({ min: 0 }),
	expectedChildRevision: int({ min: 0 }),
	expectedUpdatedAt: int({ min: 0 }),
	prefix: str({ min: 1 }),
	suffix: str({ min: 1 }),
};
const SplitOutlineArgsV12 = obj(splitOutlineFields);
export const SplitOutlineArgs = obj({
	...splitOutlineFields,
	suffixLinks: opt(arr(obj({ toId: blockId, rel: str({ pattern: "^[a-z][a-z0-9_]{0,39}$" }) }), { max: 50 })),
});
export const SplitOutlineResult = obj({
	original: BlockSummary,
	sibling: OutlineChildSummary,
	parentRevision: int({ min: 0 }),
});

export const MergeOutlineArgs = obj({
	machine: MachineId,
	parentId: blockId,
	targetBlockId: blockId,
	targetStructuralEdgeId: blockId,
	sourceBlockId: blockId,
	sourceStructuralEdgeId: blockId,
	expectedParentRevision: int({ min: 0 }),
	expectedSourceRevision: int({ min: 0 }),
	expectedTargetUpdatedAt: int({ min: 0 }),
	expectedSourceUpdatedAt: int({ min: 0 }),
});
export const MergeOutlineResult = obj({
	target: BlockSummary,
	archivedSource: BlockSummary,
	parentRevision: int({ min: 0 }),
});

/** V12 adds a guarded split; absence of the optional capability means an older Loom. */
const AtlasKindV12 = AtlasKindV11.evolve((e) =>
	e
		.result("outlineChildren", OutlineChildrenV12)
		.addMethod("splitOutlineChild", SplitOutlineArgsV12, SplitOutlineResult)
		.changeTick("edit", {
			gives: [
				"read",
				"configure",
				"saveView",
				"deleteView",
				"createBlock",
				"updateBlock",
				"archiveBlock",
				"editLink",
				"createOutlineChild",
				"moveOutlineChild",
				"reorderOutlineChildren",
				"removeOutlineChild",
				"associateInlineLink",
				"splitOutlineChild",
			],
		}),
);

/** V13 lets a new outline child carry its inline mentions in the same transaction. */
const AtlasKindV13 = AtlasKindV12.evolve((e) => e.args("createOutlineChild", CreateOutlineChildArgs));

/** V14 adds split suffix mentions (R-018) and safe Backspace merge into the previous sibling (Option B). */
const AtlasKindV14 = AtlasKindV13.evolve((e) =>
	e
		.result("outlineChildren", OutlineChildrenResult)
		.args("splitOutlineChild", SplitOutlineArgs)
		.addMethod("mergeOutlineChild", MergeOutlineArgs, MergeOutlineResult)
		.changeTick("edit", {
			gives: [
				"read",
				"configure",
				"saveView",
				"deleteView",
				"createBlock",
				"updateBlock",
				"archiveBlock",
				"editLink",
				"createOutlineChild",
				"moveOutlineChild",
				"reorderOutlineChildren",
				"removeOutlineChild",
				"associateInlineLink",
				"splitOutlineChild",
				"mergeOutlineChild",
			],
		}),
);

export const BlockSearchPageArgs = obj({
	...blockQueryFields,
	status: opt(questionStatus),
	offset: int({ min: 0, max: 1_000_000 }),
});
export const BlockSearchPage = obj({ blocks: arr(BlockSummary), nextOffset: opt(int({ min: 1, max: 1_000_000 })) });

/** V15 adds an opt-in page read without changing existing search callers. */
export const AtlasKind = AtlasKindV14.evolve((e) =>
	e.addMethod("searchPage", BlockSearchPageArgs, BlockSearchPage).changeTick("read", {
		gives: [
			"machine",
			"health",
			"search",
			"neighborhood",
			"savedViews",
			"relations",
			"facets",
			"outlineChildren",
			"blocksByIds",
			"searchPage",
		],
	}),
);

export type AtlasId = IdOf<typeof AtlasKind>;
export const AtlasId = str<AtlasId>();
