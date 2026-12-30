// Agent tools for Atlas things. Every call opens the thing as the agents with its tick; the server independently
// checks their Work on the Atlas's Machine before any Loom request.
import {
	agentTool,
	arr,
	defineFacet,
	int,
	lit,
	obj,
	oneOf,
	opt,
	str,
	union,
	Workspace,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	MAKER_NOTE,
	makeAsAgents,
	type SessionObjects,
	thingTools,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import {
	AtlasFilterInput,
	AtlasId,
	AtlasKind,
	AtlasTags,
	BlockSummary,
	HealthResult,
	NeighborhoodResult,
	QUESTION_STATUSES,
	RevisionResult,
	SavedViewId,
	SavedViewInput,
	SavedViewsState,
	SaveViewResult,
} from "./contract.ts";

export default defineFacet((_host, self) => {
	thingTools(self, AtlasKind, {
		description: "Loom Atlas: read-only search and neighborhood visualization through a Pi Roam Machine.",
		tools: ({ here }) => [
			make(here),
			health(),
			search(),
			neighborhood(),
			views(),
			saveView(),
			deleteView(),
			configure(),
		],
	});
});

const ATLAS_FROM = `\`atlas\` from ${agentTool(Workspace.name, "things")} or a make's answer`;

function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Makes a Loom Atlas in your session, or in a place (${WORKSPACE_FROM}), reading Loom on \`machine\` ` +
			`through that Machine's loopback interface. Answers \`{ atlas }\`. ${MAKER_NOTE}`,
		parameters: obj({
			workspace: opt(WorkspaceId),
			name: str({ min: 1, max: 200 }),
			machine: MachineId,
		}),
		structuredOutputSchema: obj({ atlas: AtlasId }),
		execute: async ({ workspace, name, machine }, _api, context) =>
			answered({
				atlas: await chord(
					(ctx) => makeAsAgents(here, workspace, AtlasKind, { name, input: { machine } }, ctx),
					context,
				),
			}),
	});
}

function health() {
	return defineTool({
		name: "health",
		description: `Checks Loom health through an Atlas's Machine (${ATLAS_FROM}). Answers \`{ ok, service }\`.`,
		parameters: obj({ atlas: AtlasId }),
		structuredOutputSchema: HealthResult,
		replay: "safe",
		execute: async ({ atlas }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const read = await getThingWith(AtlasKind, atlas, "read", ctx);
					return read.health({}, ctx);
				}, context),
			),
	});
}

function search() {
	return defineTool({
		name: "search",
		description: `Searches Loom blocks through an Atlas's Machine (${ATLAS_FROM}). Answers \`{ blocks }\`.`,
		parameters: obj({
			atlas: AtlasId,
			query: opt(str({ min: 1, max: 200 })),
			space: opt(str({ min: 1, max: 200 })),
			kind: opt(str({ min: 1, max: 100 })),
			tags: opt(AtlasTags),
			status: opt(oneOf(...QUESTION_STATUSES)),
			limit: opt(int({ min: 1, max: 200 })),
		}),
		structuredOutputSchema: obj({ blocks: arr(BlockSummary) }),
		replay: "safe",
		execute: async ({ atlas, ...query }, _api, context) =>
			answered({
				blocks: await chord(async (ctx) => {
					const read = await getThingWith(AtlasKind, atlas, "read", ctx);
					return read.search(query, ctx);
				}, context),
			}),
	});
}

function neighborhood() {
	return defineTool({
		name: "neighborhood",
		description:
			`Reads a block's typed incoming and outgoing neighborhood through an Atlas (${ATLAS_FROM}). ` +
			"Optional filters apply exact space/kind, all tags and relation to the returned connections.",
		parameters: obj({
			atlas: AtlasId,
			blockId: str({ min: 1, max: 200 }),
			depth: opt(union([lit(1), lit(2)])),
			filters: opt(AtlasFilterInput),
		}),
		structuredOutputSchema: NeighborhoodResult,
		replay: "safe",
		execute: async ({ atlas, ...args }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const read = await getThingWith(AtlasKind, atlas, "read", ctx);
					return read.neighborhood(args, ctx);
				}, context),
			),
	});
}

/** `views`: the shared saved views and their revision. */
function views() {
	return defineTool({
		name: "views",
		description: `Lists an Atlas's shared saved views (${ATLAS_FROM}). Answers \`{ revision, views }\`.`,
		parameters: obj({ atlas: AtlasId }),
		structuredOutputSchema: SavedViewsState,
		replay: "safe",
		execute: async ({ atlas }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const read = await getThingWith(AtlasKind, atlas, "read", ctx);
					return read.savedViews.value;
				}, context),
			),
	});
}

/** `saveView`: creates a view, or replaces the one named by its optional id. */
function saveView() {
	return defineTool({
		name: "save-view",
		description:
			`Creates or updates a shared saved view (${ATLAS_FROM}); needs Edit on the Atlas. ` +
			"The view stores its name, optional focus block, filters, depth, expansion and card geometry; saving a view does not change Loom. " +
			"expectedRevision is required when updating; creates may omit it.",
		parameters: obj({
			atlas: AtlasId,
			view: SavedViewInput,
			expectedRevision: opt(int({ min: 0 })),
		}),
		structuredOutputSchema: SaveViewResult,
		execute: async ({ atlas, view, expectedRevision }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const edit = await getThingWith(AtlasKind, atlas, "edit", ctx);
					return edit.saveView({ view, ...(expectedRevision === undefined ? {} : { expectedRevision }) }, ctx);
				}, context),
			),
	});
}

/** `deleteView`: removes one shared saved view. */
function deleteView() {
	return defineTool({
		name: "delete-view",
		description:
			`Deletes a shared saved view (${ATLAS_FROM}); needs Edit on the Atlas and its latest expectedRevision. ` +
			"Answers `{ revision }`.",
		parameters: obj({ atlas: AtlasId, id: SavedViewId, expectedRevision: int({ min: 0 }) }),
		structuredOutputSchema: RevisionResult,
		execute: async ({ atlas, id, expectedRevision }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const edit = await getThingWith(AtlasKind, atlas, "edit", ctx);
					return edit.deleteView({ id, expectedRevision }, ctx);
				}, context),
			),
	});
}

function configure() {
	return defineTool({
		name: "configure",
		description: `Changes the Machine an Atlas reads through (${ATLAS_FROM}); needs Edit on the Atlas and Work on the new Machine.`,
		parameters: obj({ atlas: AtlasId, machine: MachineId }),
		structuredOutputSchema: obj({ machine: MachineId }),
		execute: async ({ atlas, machine }, _api, context) =>
			answered({
				machine: await chord(async (ctx) => {
					const edit = await getThingWith(AtlasKind, atlas, "edit", ctx);
					return edit.configure({ machine }, ctx);
				}, context),
			}),
	});
}
