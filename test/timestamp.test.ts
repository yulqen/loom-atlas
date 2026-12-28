import assert from "node:assert/strict";
import { it } from "node:test";
import { formatTimestamp } from "../timestamp.ts";

it("formats epoch milliseconds as a locale date and time in the requested zone", () => {
	assert.equal(formatTimestamp(0, "en-GB", "UTC"), "1 Jan 1970, 00:00");
	assert.equal(formatTimestamp(86_400_000, "en-GB", "UTC"), "2 Jan 1970, 00:00");
});
