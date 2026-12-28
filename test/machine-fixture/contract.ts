import { editor, obj } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";
import { testMachinePlugin } from "./plugin.ts";

export const TestMachine = testMachinePlugin.thing("machine", {
	implements: Machine,
	version: 1,
	make: { atLeast: editor },
	input: obj({}),
	ticks: {},
});
