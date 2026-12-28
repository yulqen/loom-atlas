// Agent tools for Atlas things. Every call opens the thing as the agents with its tick; the server independently
// checks their Work on the Atlas's Machine before any Loom request.
import {
	agentTool,
	arr,
	defineFacet,
	int,
	lit,
	obj,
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
import { AtlasId, AtlasKind, BlockSummary, HealthResult, NeighborhoodResult } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingTools(self, AtlasKind, {
		description: "Loom Atlas: read-only search and neighborhood visualization through a Pi Roam Machine.",
		tools: ({ here }) => [make(here), health(), search(), neighborhood(), configure()],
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
		description: `Reads a block's typed incoming and outgoing neighborhood through an Atlas (${ATLAS_FROM}).`,
		parameters: obj({
			atlas: AtlasId,
			blockId: str({ min: 1, max: 200 }),
			depth: opt(union([lit(1), lit(2)])),
		}),
		structuredOutputSchema: NeighborhoodResult,
		replay: "safe",
		execute: async ({ atlas, blockId, depth }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const read = await getThingWith(AtlasKind, atlas, "read", ctx);
					return read.neighborhood({ blockId, ...(depth === undefined ? {} : { depth }) }, ctx);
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
