// Loom Atlas on the server: a configured Atlas kind whose methods check the caller's Machine access before every
// Loom request. Loom's host is fixed to loopback on the selected Machine and its port comes from the server's own
// environment (LEMON_LOOM_PORT); no caller-supplied URL is accepted.
import {
	type Caller,
	type Ctx,
	defineFacet,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type Reference,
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
import { AtlasKind, AtlasView, StoredMachine } from "./contract.ts";
import { loomBlocks, loomHealth, loomNeighborhood } from "./loom.ts";
import { loomPlugin } from "./plugin.ts";

const AtlasMachine = loomPlugin.thingValue(AtlasKind, "machine", {
	version: 1,
	schema: StoredMachine,
	empty: "",
});

export default defineFacet((host) => {
	serveAtlas(host);
});

function serveAtlas(host: Parameters<typeof thingServer>[0]): void {
	thingServer(host, AtlasKind, {
		values: [AtlasMachine],
		policy: { restrict: {} },
		implement: ({ thing, workspace, caller, self }) => {
			const stored = AtlasMachine.at(self, thing);
			const things = self.get(Things, {});
			const connections = self.registry(MachineConnections);
			const machine = (): MachineId => {
				const current = stored.value.value;
				if (current === "") throw invalid("args", "loom-atlas: this Atlas has no Machine configured");
				return current;
			};
			const fetcher = (ctx: Ctx<PiRoamPrincipal>) =>
				fetcherForCaller(things, connections.value, workspace, machine(), caller, ctx);
			return {
				machine: () => stored.value,
				health: async (_args, ctx) => loomHealth(await fetcher(ctx), ctx.abortSignal),
				search: async (query, ctx) => loomBlocks(await fetcher(ctx), query, ctx.abortSignal),
				neighborhood: async ({ blockId, depth }, ctx) =>
					loomNeighborhood(await fetcher(ctx), blockId, depth ?? 1, ctx.abortSignal),
				configure: async ({ machine: next }, ctx) => {
					await checkCallerMachine(things, workspace, next, caller, ctx);
					await stored.update(() => next, ctx);
					return next;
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
): Promise<void> {
	const answer = await machineAnswer(things, workspace, machine, caller, ctx);
	checkMachine(machine, caller, answer);
}
