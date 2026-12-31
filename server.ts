// Loom Atlas on the server: a configured Atlas kind whose methods check the caller's Machine access before every
// Loom request. The host stays loopback on the selected Machine and its port comes from the server's own
// environment (LEMON_LOOM_PORT, default 8788); no caller-supplied URL is accepted. Saved views are Atlas state, not
// Loom writes, and their mutations stay behind the kind's Edit tick.
import {
	type Caller,
	type Ctx,
	defineFacet,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type Reference,
	type Static,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { callerOfPrincipal, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import {
	checkMachine,
	MachineConnections,
	type MachineKeep,
	machineAnswer,
	machineFetch,
} from "@earendil-works/pi-roam/v1/server/environments";
import {
	AtlasKind,
	AtlasView,
	type BlockSummary,
	type NeighborhoodResult,
	type NeighborSummary,
	type RevisionResult,
	type SavedView,
	type SavedViewId,
	type SavedViewInput,
	SavedViewsState,
	StoredMachine,
} from "./contract.ts";
import { filterNeighborhood, normalizeFilters } from "./filters.ts";
import {
	loomAssociateInline,
	loomBlockSearchPage,
	loomBlocks,
	loomBlocksByIds,
	loomCreateOutlineChild,
	loomFacets,
	loomHealth,
	loomMergeOutlineChild,
	loomMoveOutlineChild,
	loomNeighborhood,
	loomOutlineChildren,
	loomRelations,
	loomRemoveOutlineChild,
	loomReorderOutlineChildren,
	loomSplitOutlineChild,
	writeBlock,
	writeLink,
} from "./loom.ts";
import { loomPlugin } from "./plugin.ts";

const AtlasMachine = loomPlugin.thingValue(AtlasKind, "machine", {
	version: 1,
	schema: StoredMachine,
	empty: "",
});

const AtlasSavedViews = loomPlugin.thingValue(AtlasKind, "saved-views", {
	version: 1,
	schema: SavedViewsState,
	empty: { revision: 0, views: [] },
});

export default defineFacet((host) => {
	serveAtlas(host);
});

type Summary = Static<typeof BlockSummary>;
const olderBlock = ({ status: _status, ...block }: Summary) => block;
const olderNeighbor = ({ block, ...neighbor }: Static<typeof NeighborSummary>) => ({
	...neighbor,
	block: olderBlock(block),
});
const olderSearch = {
	args: <T>(old: T) => old,
	result: (current: Summary[]) => current.map(olderBlock),
};
const olderNeighborhood = {
	result: (current: Static<typeof NeighborhoodResult>) => ({
		...current,
		block: olderBlock(current.block),
		incoming: current.incoming.map(olderNeighbor),
		outgoing: current.outgoing.map(olderNeighbor),
		openQuestions: current.openQuestions.map(olderBlock),
		secondHop: current.secondHop.map(olderBlock),
	}),
};
/** Version 1's neighborhood arguments had no filters; later versions' are today's. */
const firstNeighborhood = { ...olderNeighborhood, args: <T>(old: T) => old };
const olderMethods = {
	search: olderSearch,
	neighborhood: olderNeighborhood,
	createBlock: { result: olderBlock },
	updateBlock: { args: <T>(old: T) => old, result: olderBlock },
	archiveBlock: { result: olderBlock },
};

function serveAtlas(host: Parameters<typeof thingServer>[0]): void {
	thingServer(host, AtlasKind, {
		policy: { restrict: {} },
		values: [AtlasMachine, AtlasSavedViews],
		// Versions only widened arguments with optional fields, so older ones pass through. Their answers drop the
		// question status version 6 added.
		accepts: {
			1: { methods: { search: olderSearch, neighborhood: firstNeighborhood } },
			2: { methods: { search: olderSearch, neighborhood: olderNeighborhood } },
			3: { methods: olderMethods },
			4: { methods: olderMethods },
			5: { methods: olderMethods },
			6: { methods: { updateBlock: { args: <T>(old: T) => old } } },
			7: { methods: { updateBlock: { args: <T>(old: T) => old } } },
		},
		implement: ({ thing, workspace, caller, self }) => {
			const stored = AtlasMachine.at(self, thing);
			const saved = AtlasSavedViews.at(self, thing);
			const things = self.get(Things, {});
			const connections = self.registry(MachineConnections);
			const machine = (): MachineId => {
				const current = stored.value.value;
				if (current === "") throw invalid("args", "loom-atlas: this Atlas has no Machine configured");
				return current;
			};
			const fetcher = (ctx: Ctx<PiRoamPrincipal>) =>
				fetcherForCaller(things, connections.value, workspace, machine(), caller, ctx);
			const write = async (input: Parameters<typeof writeBlock>[1], ctx: Ctx<PiRoamPrincipal>) => {
				if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
				return writeBlock(await fetcher(ctx), input, ctx.abortSignal);
			};
			return {
				createBlock: write,
				updateBlock: write,
				archiveBlock: write,
				editLink: async (input, ctx) => {
					if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
					return writeLink(await fetcher(ctx), input, ctx.abortSignal);
				},
				machine: () => stored.value,
				savedViews: () => saved.value,
				relations: async (_args, ctx) => loomRelations(await fetcher(ctx), ctx.abortSignal),
				facets: async (_args, ctx) => loomFacets(await fetcher(ctx), ctx.abortSignal),
				health: async (_args, ctx) => loomHealth(await fetcher(ctx), ctx.abortSignal),
				search: async (query, ctx) => loomBlocks(await fetcher(ctx), query, ctx.abortSignal),
				searchPage: async (query, ctx) => loomBlockSearchPage(await fetcher(ctx), query, ctx.abortSignal),
				neighborhood: async ({ blockId, depth, filters }, ctx) => {
					const result = await loomNeighborhood(await fetcher(ctx), blockId, depth ?? 1, ctx.abortSignal);
					return filters === undefined ? result : filterNeighborhood(result, normalizeFilters(filters));
				},
				outlineChildren: async (input, ctx) => loomOutlineChildren(await fetcher(ctx), input, ctx.abortSignal),
				blocksByIds: async (input, ctx) => loomBlocksByIds(await fetcher(ctx), input, ctx.abortSignal),
				createOutlineChild: async (input, ctx) => {
					if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
					return loomCreateOutlineChild(await fetcher(ctx), input, ctx.abortSignal);
				},
				splitOutlineChild: async (input, ctx) => {
					if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
					return loomSplitOutlineChild(await fetcher(ctx), input, ctx.abortSignal);
				},
				mergeOutlineChild: async (input, ctx) => {
					if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
					return loomMergeOutlineChild(await fetcher(ctx), input, ctx.abortSignal);
				},
				moveOutlineChild: async (input, ctx) => {
					if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
					return loomMoveOutlineChild(await fetcher(ctx), input, ctx.abortSignal);
				},
				reorderOutlineChildren: async (input, ctx) => {
					if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
					return loomReorderOutlineChildren(await fetcher(ctx), input, ctx.abortSignal);
				},
				removeOutlineChild: async (input, ctx) => {
					if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
					return loomRemoveOutlineChild(await fetcher(ctx), input, ctx.abortSignal);
				},
				associateInlineLink: async (input, ctx) => {
					if (input.machine !== machine()) throw invalid("args", "The Atlas Machine changed. Reload this Atlas.");
					return loomAssociateInline(await fetcher(ctx), input, ctx.abortSignal);
				},
				configure: async ({ machine: next }, ctx) => {
					await checkCallerMachine(things, workspace, next, caller, ctx);
					await stored.update(() => next, ctx);
					return next;
				},
				saveView: async ({ view, expectedRevision }, ctx) => {
					const id = view.id ?? (uuidv7() as SavedViewId);
					const next = normalizeView(view, id);
					let written!: Static<typeof SavedView>;
					let revision = 0;
					await saved.update((current) => {
						checkViewRevision(current.revision, expectedRevision, view.id !== undefined);
						const index = current.views.findIndex((candidate) => candidate.id === id);
						if (view.id !== undefined && index < 0) {
							throw invalid("args", "loom-atlas: saved view does not exist", {
								message: "That saved view no longer exists. Reload the list and try again.",
							});
						}
						if (view.id === undefined && index >= 0) {
							throw invalid("args", "loom-atlas: saved view id already exists");
						}
						if (index < 0 && current.views.length >= 50) {
							throw invalid("args", "loom-atlas: an Atlas holds at most 50 saved views", {
								message: "This Atlas already has 50 saved views. Delete one before adding another.",
							});
						}
						if (
							current.views.some(
								(candidate) => candidate.id !== id && candidate.name.toLowerCase() === next.name.toLowerCase(),
							)
						) {
							throw invalid("args", "loom-atlas: saved view names are unique", {
								message: "Another saved view already uses that name.",
							});
						}
						const views = [...current.views];
						if (index < 0) views.push(next);
						else views[index] = next;
						written = next;
						revision = current.revision + 1;
						return { revision, views };
					}, ctx);
					return { view: written, revision };
				},
				deleteView: async ({ id, expectedRevision }, ctx): Promise<Static<typeof RevisionResult>> => {
					let revision = 0;
					await saved.update((current) => {
						checkViewRevision(current.revision, expectedRevision, true);
						if (!current.views.some((candidate) => candidate.id === id)) {
							throw invalid("args", "loom-atlas: saved view does not exist", {
								message: "That saved view no longer exists. Reload the list and try again.",
							});
						}
						revision = current.revision + 1;
						return {
							revision,
							views: current.views.filter((candidate) => candidate.id !== id),
						};
					}, ctx);
					return { revision };
				},
			};
		},
		making: async ({ thing, workspace, input }, ctx) => {
			const things = await ctx.get(Things, {});
			if (ctx.principal === undefined) throw forbidden("loom-atlas: making has no principal");
			const caller = callerOfPrincipal(ctx.principal);
			if (caller === undefined) throw forbidden("loom-atlas: making has no caller");
			await checkCallerMachine(things, workspace, input.machine, caller, ctx);
			await AtlasMachine.start(thing, input.machine, ctx);
			return { view: AtlasView };
		},
	});
}

function normalizeView(view: Static<typeof SavedViewInput>, id: SavedViewId): Static<typeof SavedView> {
	const name = view.name.trim();
	if (name === "") {
		throw invalid("args", "loom-atlas: saved view name is blank", { message: "Give the saved view a name." });
	}
	const blockId = clean(view.blockId);
	const filters = normalizeFilters(view.filters);
	const cardIds = new Set<string>();
	const cards = view.cards.map((card) => {
		if (card.blockId.trim() === "") {
			throw invalid("args", "loom-atlas: a saved card has no block id", {
				message: "Every saved card needs a block id.",
			});
		}
		if (cardIds.has(card.blockId)) {
			throw invalid("args", "loom-atlas: saved card block ids are unique", {
				message: "A saved view can hold only one layout adjustment per block.",
			});
		}
		cardIds.add(card.blockId);
		return { ...card };
	});
	return {
		id,
		name,
		...(blockId === undefined ? {} : { blockId }),
		filters,
		depth: view.depth,
		expanded: view.expanded,
		cards,
	};
}

function checkViewRevision(current: number, expected: number | undefined, required: boolean): void {
	if (required && expected === undefined) {
		throw invalid("args", "loom-atlas: expectedRevision is required for this saved-view mutation", {
			message: "Read the latest saved-view revision before changing this view.",
		});
	}
	if (expected !== undefined && current !== expected) {
		throw invalid("args", "Saved views changed in another window. Review the latest list before trying again.", {
			message: "Saved views changed in another window. Review the latest list before trying again.",
		});
	}
}

function clean(value: string | undefined): string | undefined {
	const trimmed = value?.trim();
	return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

async function fetcherForCaller(
	things: Reference<typeof Things>,
	keep: MachineKeep,
	workspace: WorkspaceId,
	machine: MachineId,
	caller: Caller,
	ctx: Ctx<PiRoamPrincipal>,
) {
	await checkCallerMachine(things, workspace, machine, caller, ctx);
	// machineFetch reaches the Machine afresh for each request; the caller check above is not a substitute for it.
	return machineFetch(things, () => keep, workspace, machine);
}

async function checkCallerMachine(
	things: Reference<typeof Things>,
	workspace: WorkspaceId,
	machine: MachineId,
	caller: Caller,
	ctx: Ctx<PiRoamPrincipal>,
) {
	const answer = await machineAnswer(things, workspace, machine, caller, ctx);
	checkMachine(machine, caller, answer);
}
