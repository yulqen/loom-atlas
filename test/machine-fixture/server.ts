// Test-only Machine: the things layer and keeper are real, while the host needs only plainFetch for these tests.
import { contribute, defineFacet, type FolderPath } from "@earendil-works/pi-roam/v1";
import { plainFetch } from "@earendil-works/pi-roam/v1/environments";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import {
	type MachineHost,
	MachineHosts,
	machineGone,
	machineStatus,
} from "@earendil-works/pi-roam/v1/server/environments";
import { TestMachine } from "./contract.ts";
import { testMachinePlugin } from "./plugin.ts";

export default defineFacet((host) => {
	thingServer(host, TestMachine, {
		implement: ({ thing, self }) => ({ status: machineStatus(self, thing) }),
		deleted: (machine, ctx) => machineGone(machine, ctx),
	});
	contribute(host, testMachinePlugin.id("host"), (self) => {
		self.contribute(MachineHosts, {
			kind: TestMachine.name,
			connect: async () => ({
				host: {
					// These tests never touch files or commands; only the real HTTP fetch is used.
					env: null as unknown as MachineHost["env"],
					home: "/" as FolderPath,
					hidden: [],
					platform: "posix",
					uploads: "/tmp",
					fetch: plainFetch,
				},
				close: () => {},
			}),
		});
	});
});
