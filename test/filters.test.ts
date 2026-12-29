import assert from "node:assert/strict";
import { it } from "node:test";
import type { Static } from "@earendil-works/pi-roam/v1";
import type { BlockSummary, NeighborhoodResult } from "../contract.ts";
import { filterNeighborhood, matchesBlock } from "../filters.ts";

it("matches exact kind and space and requires every requested tag", () => {
	const block = blockOf("blk_one", "entity", "general", ["ai", "people"]);
	assert.equal(matchesBlock(block, { kind: "entity", space: "general", tags: ["ai", "people"] }), true);
	assert.equal(matchesBlock(block, { kind: "ENTITY", tags: ["#AI", "PEOPLE"] }), true);
	assert.equal(matchesBlock(block, { kind: "thought" }), false);
	assert.equal(matchesBlock(block, { space: "journal" }), false);
	assert.equal(matchesBlock(block, { tags: ["ai", "missing"] }), false);
	assert.equal(matchesBlock(block, { tags: [] }), true);
});

it("filters direct neighbors and open questions without hiding the focus", () => {
	const result = filterNeighborhood(sample(), { tags: [], kind: "entity" });
	assert.equal(result.block.id, "blk_one");
	assert.deepEqual(
		result.incoming.map((neighbor) => neighbor.block.id),
		["blk_two"],
	);
	assert.deepEqual(result.outgoing, []);
	assert.deepEqual(result.openQuestions, []);
});

it("filters typed edges and removes second-hop blocks left without a matching connection", () => {
	const result = filterNeighborhood(sample(), { tags: [], relation: "raises_question" });
	assert.deepEqual(result.incoming, []);
	assert.deepEqual(
		result.outgoing.map((neighbor) => neighbor.block.id),
		["blk_three"],
	);
	assert.deepEqual(
		result.openQuestions.map((block) => block.id),
		["blk_three"],
	);
	assert.deepEqual(result.secondHop, []);
	assert.deepEqual(result.secondEdges, []);
});

it("removes an open question when its direct relationship is filtered out", () => {
	const result = filterNeighborhood(sample(), { tags: [], relation: "mentions" });
	assert.deepEqual(result.openQuestions, []);
});

it("keeps a matching second-hop path at depth two", () => {
	const result = filterNeighborhood(sample(), { tags: ["ai"], relation: "about" });
	assert.deepEqual(
		result.secondHop.map((block) => block.id),
		["blk_four"],
	);
	assert.deepEqual(
		result.secondEdges.map((edge) => edge.id),
		["edge_second"],
	);
});

function sample(): Static<typeof NeighborhoodResult> {
	return {
		block: blockOf("blk_one", "thought", "general", ["focus"]),
		incoming: [
			{
				direction: "in",
				edge: { id: "edge_in", fromId: "blk_two", toId: "blk_one", rel: "mentions", note: "" },
				block: blockOf("blk_two", "entity", "general", ["ai", "people"]),
			},
		],
		outgoing: [
			{
				direction: "out",
				edge: { id: "edge_out", fromId: "blk_one", toId: "blk_three", rel: "raises_question", note: "" },
				block: blockOf("blk_three", "question", "general", ["ai"]),
			},
		],
		openQuestions: [blockOf("blk_three", "question", "general", ["ai"])],
		secondHop: [blockOf("blk_four", "thought", "general", ["ai"])],
		secondEdges: [
			{ id: "edge_second", fromId: "blk_one", toId: "blk_four", rel: "about", note: "" },
			{ id: "edge_other", fromId: "blk_two", toId: "blk_four", rel: "mentions", note: "" },
		],
	};
}

function blockOf(id: string, kind: string, space: string, tags: string[]): Static<typeof BlockSummary> {
	return { id, kind, space, title: id, body: `${id} body`, tags };
}
