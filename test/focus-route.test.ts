import assert from "node:assert/strict";
import { it } from "node:test";
import { FocusRoute } from "../focus-route.ts";

it("parses and formats the focused block in the view's address", () => {
	assert.deepEqual(FocusRoute.parse([]), { value: {}, inner: [] });
	assert.deepEqual(FocusRoute.parse(["blk_one"]), { value: { blockId: "blk_one" }, inner: [] });
	assert.equal(FocusRoute.parse(["blk_one", "extra"]), undefined);
	assert.deepEqual(FocusRoute.format({}), []);
	assert.deepEqual(FocusRoute.format({ blockId: "blk_one" }), ["blk_one"]);
});

it("round trips pane-local mode changes without losing the block or reinterpreting a valid ID", () => {
	for (const mode of ["outline", "focus"] as const) {
		for (const value of [{ mode }, { mode, blockId: "blk_one" }]) {
			assert.deepEqual(FocusRoute.parse(FocusRoute.format(value)), { value, inner: [] });
		}
	}
	assert.deepEqual(FocusRoute.parse(["outline"])?.value, { blockId: "outline" });
});
