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
